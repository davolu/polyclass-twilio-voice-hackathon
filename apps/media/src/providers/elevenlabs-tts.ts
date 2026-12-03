import WebSocket from "ws";
import { TEXT_TO_DIALOGUE_URL, TTS_OUTPUT_FORMAT, TTS_SAMPLE_RATE, ttsModelForLanguage } from "@polyclass/shared";
import { logEvent } from "../log.js";
import type { TtsProvider, TtsRequest, TtsResult } from "./types.js";

type DialogueMessage = {
  audio?: string;
  audio_base64?: string;
  audioBase64?: string;
  is_final?: boolean;
  isFinal?: boolean;
  is_final_audio_for_turn?: boolean;
  error?: string;
  message?: string;
  detail?: { message?: string };
};

type SocketState = {
  ws: WebSocket;
  open: Promise<void>;
  queue: Promise<void>;
};

/**
 * Eleven v4 Turbo (and v3 Conversational for Yoruba) over the Text to Dialogue WebSocket.
 * https://elevenlabs.io/docs/api-reference/text-to-dialogue/ttd-websocket
 *
 * One socket per language room. The first frame registers the cloned voice.
 * Each clause is flushed immediately: the server otherwise waits for ~40 characters
 * and 8 words, which is too slow for a live class.
 */
export class ElevenLabsTts implements TtsProvider {
  private readonly sockets = new Map<string, SocketState>();

  constructor(
    private readonly options: {
      apiKey: string;
      defaultModel?: string;
      yorubaModel?: string;
    },
  ) {}

  async synthesize(request: TtsRequest): Promise<TtsResult> {
    try {
      return await this.enqueue(request, { omitLanguageCode: request.language === "yo" });
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (!/unsupported_language/i.test(message)) throw error;
      logEvent("tts_language_fallback", { language: request.language, model: "eleven_v4_turbo" });
      return await this.enqueue(request, { omitLanguageCode: true, model: "eleven_v4_turbo" });
    }
  }

  private enqueue(request: TtsRequest, options: { omitLanguageCode: boolean; model?: string }): Promise<TtsResult> {
    const state = this.socketFor(request.language, request.voiceId, options);
    const run = state.queue.then(() => this.speak(state, request));
    state.queue = run.then(
      () => undefined,
      () => undefined,
    );
    return run;
  }

  close(): void {
    for (const state of this.sockets.values()) {
      if (state.ws.readyState === WebSocket.OPEN) {
        state.ws.send(JSON.stringify({ close_socket: true }));
        state.ws.close();
      }
    }
    this.sockets.clear();
  }

  private socketFor(
    language: string,
    voiceId: string,
    options: { omitLanguageCode: boolean; model?: string },
  ): SocketState {
    const model =
      options.model ||
      ttsModelForLanguage(language, {
        defaultModel: this.options.defaultModel,
        yorubaModel: this.options.yorubaModel,
      });
    const key = `${model}:${language}:${options.omitLanguageCode ? "text" : "code"}`;
    const existing = this.sockets.get(key);
    if (existing && existing.ws.readyState !== WebSocket.CLOSED) return existing;
    const url = new URL(TEXT_TO_DIALOGUE_URL);
    url.searchParams.set("model_id", model);
    url.searchParams.set("output_format", TTS_OUTPUT_FORMAT);
    if (!options.omitLanguageCode) url.searchParams.set("language_code", language);
    const ws = new WebSocket(url, { headers: { "xi-api-key": this.options.apiKey } });
    const state: SocketState = {
      ws,
      open: new Promise((resolve, reject) => {
        ws.once("open", () => {
          ws.send(JSON.stringify({ voices: [voiceId] }));
          resolve();
        });
        ws.once("error", (error) => reject(error instanceof Error ? error : new Error(String(error))));
      }),
      queue: Promise.resolve(),
    };
    const timer = setInterval(() => {
      if (ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify({ keep_alive: true }));
    }, 15_000);
    ws.on("close", () => {
      clearInterval(timer);
      if (this.sockets.get(key) === state) this.sockets.delete(key);
    });
    this.sockets.set(key, state);
    return state;
  }

  private async speak(state: SocketState, request: TtsRequest): Promise<TtsResult> {
    await state.open;
    const pieces: Int16Array[] = [];
    const audio = await new Promise<void>((resolve, reject) => {
      const timer = setTimeout(() => {
        cleanup();
        reject(new Error(`TTS timed out for ${request.language}`));
      }, 12_000);
      const onMessage = (data: WebSocket.RawData) => {
        let message: DialogueMessage;
        try {
          message = JSON.parse(data.toString()) as DialogueMessage;
        } catch {
          return;
        }
        if (message.error || message.detail?.message) {
          cleanup();
          reject(new Error(message.error || message.detail?.message || message.message || "TTS error"));
          return;
        }
        const encoded = message.audio || message.audio_base64 || message.audioBase64;
        if (encoded) {
          const pcm16 = decodePcm16(encoded);
          pieces.push(pcm16);
          request.onChunk?.(pcm16, TTS_SAMPLE_RATE);
        }
        if (message.is_final || message.isFinal || message.is_final_audio_for_turn) {
          cleanup();
          resolve();
        }
      };
      const onError = (error: Error) => {
        cleanup();
        reject(error);
      };
      const cleanup = () => {
        clearTimeout(timer);
        state.ws.off("message", onMessage);
        state.ws.off("error", onError);
      };
      state.ws.on("message", onMessage);
      state.ws.on("error", onError);
      state.ws.send(
        JSON.stringify({
          inputs: [{ text: request.text, voice_id: request.voiceId, new_turn: false }],
        }),
      );
      state.ws.send(JSON.stringify({ flush: true }));
    });
    void audio;
    const pcm16 = concat(pieces);
    logEvent("tts_audio", { language: request.language, bytes: pcm16.byteLength });
    return { pcm16, sampleRate: TTS_SAMPLE_RATE };
  }
}

function decodePcm16(encoded: string): Int16Array {
  const bytes = Buffer.from(encoded, "base64");
  const copy = new ArrayBuffer(bytes.byteLength - (bytes.byteLength % 2));
  new Uint8Array(copy).set(bytes.subarray(0, copy.byteLength));
  return new Int16Array(copy);
}

function concat(pieces: Int16Array[]): Int16Array {
  const length = pieces.reduce((sum, piece) => sum + piece.length, 0);
  const out = new Int16Array(length);
  let offset = 0;
  for (const piece of pieces) {
    out.set(piece, offset);
    offset += piece.length;
  }
  return out;
}
