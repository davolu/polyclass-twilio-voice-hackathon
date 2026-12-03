import type { MediaConfig } from "../config.js";
import { AnthropicTranslator } from "./anthropic.js";
import { ElevenLabsStt } from "./elevenlabs-stt.js";
import { ElevenLabsTts } from "./elevenlabs-tts.js";
import { OpenAiCompatibleTranslator } from "./llm.js";
import { MockStt, MockTranslator, MockTts } from "./mock.js";
import type { SttProvider, Translator, TtsProvider } from "./types.js";

export function createTranslator(config: MediaConfig): Translator {
  if (config.llmProvider === "anthropic") {
    return new AnthropicTranslator({
      apiKey: config.llmApiKey,
      model: config.llmModel,
      baseUrl: config.llmBaseUrl,
    });
  }
  return new OpenAiCompatibleTranslator({
    apiKey: config.llmApiKey,
    baseUrl: config.llmBaseUrl,
    model: config.llmModel,
  });
}

export type Providers = {
  stt: SttProvider;
  tts: TtsProvider;
  translator: Translator;
};

export function createProviders(config: MediaConfig): Providers {
  if (config.mode === "mock") {
    return {
      stt: new MockStt(),
      tts: new MockTts({ defaultModel: config.ttsModel, yorubaModel: config.yorubaTtsModel }),
      translator: new MockTranslator(),
    };
  }
  return {
    stt: new ElevenLabsStt({ apiKey: config.elevenKey, model: config.sttModel }),
    tts: new ElevenLabsTts({
      apiKey: config.elevenKey,
      defaultModel: config.ttsModel,
      yorubaModel: config.yorubaTtsModel,
    }),
    translator: createTranslator(config),
  };
}
