import WebSocket from "ws";
import { SCRIBE_REALTIME_URL, pcm16ToBase64 } from "@polyclass/shared";
import { logEvent } from "../log.js";
import type { SttHandlers, SttProvider, SttSession } from "./types.js";

type ScribeMessage = {
  message_type?: string;
  text?: string;
  language_code?: string;
  error?: string;
  message?: string;
};

/**
 * ElevenLabs Scribe realtime.
 * https://elevenlabs.io/docs/api-reference/speech-to-text/v-1-speech-to-text-realtime
 *
 * Audio is base64 PCM. `commit_strategy=manual`: the lecture pipeline commits
 * when a clause is ready, which is what keeps mouth-to-ear inside a couple of seconds.
 * Auth is the `xi-api-key` header (the `ws` client can set it; the browser WebSocket cannot).
 */
export class ElevenLabsStt implements SttProvider {
  constructor(private readonly options: { apiKey: string; model: string }) {}

  open(handlers: SttHandlers): SttSession {
    let closed = false;
    let generation = 0;
    let failures = 0;
    let announced = false;
    let reconnectTimer: ReturnType<typeof setTimeout> | null = null;
    let ws: WebSocket | null = null;
    let open = false;
    const queued: string[] = [];
    let pending = new Int16Array(0);
    let sampleRate = 16_000;

    const send = (payload: unknown) => {
      const raw = JSON.stringify(payload);
      if (open && ws && ws.readyState === WebSocket.OPEN) ws.send(raw);
      else queued.push(raw);
    };
    const flush = (commit: boolean) => {
      // Scribe realtime rejects a bare `{ message_type: "commit" }`. Commit by
      // flagging the next audio chunk. A short silence frame covers a commit
      // that arrives after the buffer was already sent.
      const audio = pending.length > 0 ? pending : new Int16Array(commit ? 160 : 0);
      if (audio.length === 0) return;
      pending = new Int16Array(0);
      send({
        message_type: "input_audio_chunk",
        audio_base_64: pcm16ToBase64(audio),
        commit,
        sample_rate: sampleRate,
      });
    };
    const connect = () => {
      if (closed) return;
      const mine = ++generation;
      open = false;
      const url = new URL(SCRIBE_REALTIME_URL);
      url.searchParams.set("model_id", this.options.model);
      url.searchParams.set("include_language_detection", "true");
      url.searchParams.set("commit_strategy", "manual");
      if (handlers.language && handlers.language !== "auto") {
        url.searchParams.set("language_code", handlers.language);
      }
      const socket = new WebSocket(url, { headers: { "xi-api-key": this.options.apiKey } });
      ws = socket;
      let thisOpened = false;
      socket.on("open", () => {
        if (mine !== generation || closed) return;
        thisOpened = true;
        open = true;
        failures = 0;
        logEvent("stt_connected", { model: this.options.model, language: handlers.language });
        for (const raw of queued) socket.send(raw);
        queued.length = 0;
      });
      socket.on("message", (data) => {
        if (mine !== generation) return;
        let message: ScribeMessage;
        try {
          message = JSON.parse(data.toString()) as ScribeMessage;
        } catch {
          return;
        }
        if (message.message_type === "partial_transcript" && message.text) {
          handlers.onPartial(message.text, message.language_code);
        }
        if (
          (message.message_type === "committed_transcript" ||
            message.message_type === "final_transcript" ||
            message.message_type === "committed_transcript_with_timestamps") &&
          message.text
        ) {
          handlers.onCommitted(message.text, message.language_code);
        }
        if (message.message_type === "error" || message.message_type === "auth_error" || message.error) {
          const detail = message.error || message.message || message.message_type || "Scribe error";
          if (message.message_type === "auth_error") closed = true;
          handlers.onError?.(new Error(`STT error: ${detail}`));
        }
      });
      socket.on("error", (error) => {
        if (mine !== generation) return;
        const detail = error instanceof Error ? error.message : String(error);
        handlers.onError?.(new Error(`STT error: ${detail}`));
      });
      socket.on("close", (code) => {
        if (mine !== generation || closed) return;
        open = false;
        failures += 1;
        if (!thisOpened && !announced) {
          announced = true;
          handlers.onError?.(new Error(`STT error: Scribe closed before the session started (${code})`));
        }
        if (failures > 8) {
          handlers.onError?.(new Error(`STT error: Scribe stayed closed (${code})`));
          return;
        }
        logEvent("stt_reconnect", { code, attempt: failures });
        const delay = Math.min(5_000, 400 * failures);
        reconnectTimer = setTimeout(() => connect(), delay);
        reconnectTimer.unref?.();
      });
    };
    connect();

    return {
      sendPcm(pcm, rate) {
        sampleRate = rate;
        const next = new Int16Array(pending.length + pcm.length);
        next.set(pending, 0);
        next.set(pcm, pending.length);
        pending = next;
        if (pending.length >= Math.max(1, Math.floor(rate / 10))) flush(false);
      },
      commit() {
        flush(true);
      },
      close() {
        closed = true;
        if (reconnectTimer) clearTimeout(reconnectTimer);
        generation += 1;
        ws?.close();
      },
    };
  }
}
