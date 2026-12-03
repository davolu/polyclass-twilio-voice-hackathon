import { SAMPLE_QUESTIONS, TTS_SAMPLE_RATE, ttsModelForLanguage } from "@polyclass/shared";
import type { LanguageCode } from "@polyclass/shared";
import { mockSummarize, mockTranslate } from "@polyclass/shared";
import type { SttHandlers, SttProvider, SttSession, Translator, TtsProvider, TtsRequest, TtsResult } from "./types.js";

const TONE: Record<string, number> = { en: 392, fr: 440, es: 494, yo: 523, ha: 587, sw: 659 };

export function toneFor(language: string, sampleRate = TTS_SAMPLE_RATE): Int16Array {
  const frequency = TONE[language] ?? 440;
  const length = Math.floor(sampleRate * 0.12);
  const pcm = new Int16Array(length);
  for (let i = 0; i < length; i += 1) {
    const envelope = Math.sin((Math.PI * i) / length);
    pcm[i] = Math.round(Math.sin((2 * Math.PI * frequency * i) / sampleRate) * 5000 * envelope);
  }
  return pcm;
}

/** Records which TTS model each language would have used, and returns a short tone. */
export class MockTts implements TtsProvider {
  readonly calls: { language: string; model: string; text: string }[] = [];

  constructor(private readonly models?: { defaultModel?: string; yorubaModel?: string }) {}

  async synthesize(request: TtsRequest): Promise<TtsResult> {
    const model = ttsModelForLanguage(request.language, this.models);
    this.calls.push({ language: request.language, model, text: request.text });
    const pcm16 = toneFor(request.language);
    request.onChunk?.(pcm16, TTS_SAMPLE_RATE);
    return { pcm16, sampleRate: TTS_SAMPLE_RATE };
  }
}

export class MockTranslator implements Translator {
  async translate(text: string, source: string, target: string): Promise<string> {
    return mockTranslate(text, source, target);
  }

  async summarize(transcript: string, language: string): Promise<string> {
    return mockSummarize(transcript, language);
  }
}

/**
 * In MOCK mode, teacher audio does not hit Scribe. `inject` on the class session
 * feeds the pipeline. Question commits return the sample question for that language
 * so a phone leg can still be exercised without a key.
 */
export class MockStt implements SttProvider {
  open(handlers: SttHandlers): SttSession {
    return {
      sendPcm() {
        /* Teacher audio is not transcribed in mock mode. Use inject, or the browser MOCK studio. */
      },
      commit() {
        if (handlers.language !== "en" && handlers.language in SAMPLE_QUESTIONS) {
          handlers.onCommitted(SAMPLE_QUESTIONS[handlers.language as Exclude<LanguageCode, "en">].original);
        }
      },
      close() {
        /* nothing to release */
      },
    };
  }
}
