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

  constructor(private readonly deps: PipelineDeps) {}

  start(): void {
    this.stt = this.deps.stt.open({
      language: "auto",
      onPartial: (text) => this.onPartial(text),
      onCommitted: (text, languageCode) => this.onCommitted(text, languageCode),
      onError: (error) => this.deps.onError?.(error),
    });
  }

  /** Teacher audio goes to Scribe only. Listeners hear TTS, never the raw mic. */
  pushPcm(pcm: Int16Array, sampleRate: number): void {
    if (pcm.length === 0) return;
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
    if (this.pause) clearTimeout(this.pause);
    this.stt?.close();
    this.stt = null;
  }

  /**
   * Partials are captions only. After the teacher pauses, one commit asks
   * Scribe for a finalized segment. That segment is the only thing spoken.
   */
  private onPartial(text: string): void {
    this.deps.onPartial(text);
    if (this.pause) clearTimeout(this.pause);
    if (!text.trim()) return;
    this.pause = setTimeout(() => this.stt?.commit(), 1100);
  }

  private onCommitted(text: string, languageCode?: string): void {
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
    for (const language of targets) {
      const spoken = translations[language];
      if (!spoken) continue;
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
    }
  }
}
