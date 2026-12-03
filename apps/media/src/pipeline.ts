import { splitReadyClauses } from "@polyclass/shared";
import type { LanguageCode } from "@polyclass/shared";
import type { SttProvider, Translator, TtsProvider } from "./providers/types.js";

export type SpokenLine = {
  source: string;
  translations: Partial<Record<LanguageCode, string>>;
};

export type PipelineDeps = {
  stt: SttProvider;
  tts: TtsProvider;
  translator: Translator;
  voiceId: string;
  activeLanguages: () => LanguageCode[];
  onPartial: (text: string) => void;
  onLine: (line: SpokenLine) => void;
  onAudio: (language: LanguageCode, pcm16: Int16Array, sampleRate: number) => void;
  onError?: (error: Error) => void;
};

/**
 * Teacher audio → Scribe → clause cut → translate active languages → TTS fan-out.
 * English listeners receive the original PCM (passthrough) from `pushPcm`.
 * A clause is committed as soon as the partial transcript ends a sentence,
 * or after a short silence, so the room is not waiting on a full paragraph.
 */
export class LecturePipeline {
  private stt: ReturnType<SttProvider["open"]> | null = null;
  private chain: Promise<void> = Promise.resolve();
  private marks = 0;
  private silence: ReturnType<typeof setTimeout> | null = null;
  private recent: string[] = [];

  constructor(private readonly deps: PipelineDeps) {}

  start(): void {
    this.stt = this.deps.stt.open({
      language: "en",
      onPartial: (text) => this.onPartial(text),
      onCommitted: (text) => this.onCommitted(text),
      onError: (error) => this.deps.onError?.(error),
    });
  }

  pushPcm(pcm: Int16Array, sampleRate: number): void {
    this.stt?.sendPcm(pcm, sampleRate);
    if (pcm.length === 0) return;
    if (this.deps.activeLanguages().includes("en")) {
      this.deps.onAudio("en", pcm, sampleRate);
    }
  }

  /** Feed a finished sentence. Used by MOCK mode and tests, without Scribe. */
  injectTranscript(text: string): void {
    const { ready, rest } = splitReadyClauses(text);
    const pieces = [...ready];
    if (rest.trim()) pieces.push(rest.trim());
    for (const piece of pieces) this.schedule(piece);
  }

  idle(): Promise<void> {
    return this.chain;
  }

  close(): void {
    if (this.silence) clearTimeout(this.silence);
    this.stt?.close();
    this.stt = null;
  }

  private onPartial(text: string): void {
    this.deps.onPartial(text);
    if (this.silence) clearTimeout(this.silence);
    const { ready } = splitReadyClauses(text);
    if (ready.length > this.marks) {
      this.marks = ready.length;
      this.stt?.commit();
      return;
    }
    if (text.trim()) {
      this.silence = setTimeout(() => this.stt?.commit(), 700);
    }
  }

  private onCommitted(text: string): void {
    if (this.silence) clearTimeout(this.silence);
    this.marks = 0;
    this.deps.onPartial("");
    const { ready, rest } = splitReadyClauses(text);
    const pieces = [...ready];
    if (rest.trim()) pieces.push(rest.trim());
    for (const piece of pieces) this.schedule(piece);
  }

  private schedule(source: string): void {
    const key = source.trim();
    if (!key || this.recent.at(-1) === key) return;
    this.recent.push(key);
    if (this.recent.length > 24) this.recent.shift();
    this.chain = this.chain
      .then(() => this.dispatch(key))
      .catch((error: unknown) => {
        this.deps.onError?.(error instanceof Error ? error : new Error(String(error)));
      });
  }

  private async dispatch(source: string): Promise<void> {
    const targets = this.deps.activeLanguages().filter((code) => code !== "en");
    const translations: Partial<Record<LanguageCode, string>> = { en: source };
    await Promise.all(
      targets.map(async (language) => {
        try {
          translations[language] = await this.deps.translator.translate(source, "en", language);
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          this.deps.onError?.(new Error(`Translation error: ${message}`));
        }
      }),
    );
    this.deps.onLine({ source, translations });
    await Promise.all(
      targets.map(async (language) => {
        const spoken = translations[language];
        if (!spoken) return;
        try {
          let emitted = false;
          const audio = await this.deps.tts.synthesize({
            text: spoken,
            language,
            voiceId: this.deps.voiceId || "mock-voice",
            onChunk: (pcm, sampleRate) => {
              emitted = true;
              this.deps.onAudio(language, pcm, sampleRate);
            },
          });
          if (!emitted && audio.pcm16.length > 0) {
            this.deps.onAudio(language, audio.pcm16, audio.sampleRate);
          }
        } catch (error) {
          const message = error instanceof Error ? error.message : String(error);
          this.deps.onError?.(new Error(message.startsWith("TTS error") ? message : `TTS error: ${message}`));
        }
      }),
    );
  }
}
