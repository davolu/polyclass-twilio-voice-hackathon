import { splitReadyClauses } from "@polyclass/shared";
import type { LanguageCode } from "@polyclass/shared";
import type { SttProvider, Translator, TtsProvider } from "./providers/types.js";
import { normalizeSpokenLanguage, UtteranceCursor } from "./utterance.js";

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
 * Partials update the studio only. Speech is translated once, from the
 * unseen suffix of a committed transcript, so a growing "many, many" is
 * not spoken again.
 */
export class LecturePipeline {
  private stt: ReturnType<SttProvider["open"]> | null = null;
  private chain: Promise<void> = Promise.resolve();
  private readonly cursor = new UtteranceCursor();
  private pause: ReturnType<typeof setTimeout> | null = null;
  private hardCap: ReturnType<typeof setTimeout> | null = null;
  private keepalive: ReturnType<typeof setInterval> | null = null;
  private lastPartial = "";
  private lastAudioAt = 0;

  constructor(private readonly deps: PipelineDeps) {}

  start(): void {
    this.stt = this.deps.stt.open({
      language: "auto",
      onPartial: (text) => this.onPartial(text),
      onCommitted: (text, languageCode) => this.onCommitted(text, languageCode),
      onError: (error) => this.deps.onError?.(error),
    });
    this.lastAudioAt = Date.now();
    // Scribe drops the session after about 15s without audio. Silence well
    // before that keeps the socket alive when the teacher has not spoken yet.
    const timer = setInterval(() => {
      if (Date.now() - this.lastAudioAt < 10_000) return;
      this.lastAudioAt = Date.now();
      this.stt?.sendPcm(new Int16Array(1600), 16_000);
    }, 5_000);
    timer.unref?.();
    this.keepalive = timer;
  }

  /** Teacher audio goes to Scribe only. Listeners hear TTS, never the raw mic. */
  pushPcm(pcm: Int16Array, sampleRate: number): void {
    if (pcm.length === 0) return;
    this.lastAudioAt = Date.now();
    this.stt?.sendPcm(pcm, sampleRate);
  }

  /** Feed a finished sentence. Used by MOCK mode and tests, without Scribe. */
  injectTranscript(text: string, spoken: LanguageCode = "en"): void {
    const { ready, rest } = splitReadyClauses(text);
    const pieces = [...ready];
    if (rest.trim()) pieces.push(rest.trim());
    for (const piece of pieces) this.schedule(piece, spoken);
  }

  idle(): Promise<void> {
    return this.chain;
  }

  close(): void {
    this.clearSpeechTimers();
    if (this.keepalive) clearInterval(this.keepalive);
    this.keepalive = null;
    this.stt?.close();
    this.stt = null;
  }

  /**
   * Partials are captions only. Scribe repeats the same partial about once a
   * second during silence, so only new words restart the pause. A continuous
   * run is committed by nine seconds so listeners are not left waiting.
   */
  private onPartial(text: string): void {
    this.deps.onPartial(text);
    const folded = text.replace(/[^\p{L}\p{N}]+/gu, " ").trim().toLowerCase();
    if (folded === this.lastPartial && this.pause) return;
    this.lastPartial = folded;
    if (this.pause) clearTimeout(this.pause);
    this.pause = null;
    if (!folded) return;
    if (!this.hardCap) this.hardCap = setTimeout(() => this.commitSpeech(), 9_000);
    this.pause = setTimeout(() => this.commitSpeech(), 1_100);
  }

  private commitSpeech(): void {
    if (this.pause) clearTimeout(this.pause);
    if (this.hardCap) clearTimeout(this.hardCap);
    this.pause = null;
    this.hardCap = null;
    this.stt?.commit();
  }

  private clearSpeechTimers(): void {
    if (this.pause) clearTimeout(this.pause);
    if (this.hardCap) clearTimeout(this.hardCap);
    this.pause = null;
    this.hardCap = null;
  }

  private onCommitted(text: string, languageCode?: string): void {
    this.clearSpeechTimers();
    this.lastPartial = "";
    this.deps.onPartial("");
    const next = this.cursor.take(text);
    if (next) this.schedule(next, normalizeSpokenLanguage(languageCode));
  }

  private schedule(source: string, spoken: LanguageCode): void {
    const key = source.trim();
    if (!key) return;
    this.chain = this.chain
      .then(() => this.dispatch(key, spoken))
      .catch((error: unknown) => {
        this.deps.onError?.(error instanceof Error ? error : new Error(String(error)));
      });
  }

  private async dispatch(source: string, spokenLanguage: LanguageCode): Promise<void> {
    const targets = this.deps.activeLanguages();
    const translations: Partial<Record<LanguageCode, string>> = {};
    await Promise.all(
      targets.map(async (language) => {
        if (language === spokenLanguage) {
          translations[language] = source;
          return;
        }
        try {
          const translated = await this.deps.translator.translate(source, spokenLanguage, language);
          if (translated) translations[language] = translated;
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
