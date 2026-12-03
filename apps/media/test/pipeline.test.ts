import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { LanguageCode } from "@polyclass/shared";
import { TTS_MODEL_V3_CONVERSATIONAL, TTS_MODEL_V4_TURBO } from "@polyclass/shared";
import { LecturePipeline } from "../src/pipeline.js";
import { MockTranslator, MockTts } from "../src/providers/mock.js";
import type { SttHandlers, SttProvider } from "../src/providers/types.js";
import { OpenAiCompatibleTranslator } from "../src/providers/llm.js";

class ScriptedStt implements SttProvider {
  handlers: SttHandlers | null = null;
  commits = 0;

  open(handlers: SttHandlers) {
    this.handlers = handlers;
    return {
      sendPcm: () => undefined,
      commit: () => {
        this.commits += 1;
      },
      close: () => undefined,
    };
  }

  partial(text: string): void {
    this.handlers?.onPartial(text);
  }

  committed(text: string): void {
    this.handlers?.onCommitted(text);
  }
}

describe("lecture pipeline", () => {
  it("translates a committed clause for active languages and skips English TTS", async () => {
    const stt = new ScriptedStt();
    const tts = new MockTts();
    const audio: { language: LanguageCode; samples: number }[] = [];
    const lines: { source: string; fr?: string; yo?: string }[] = [];
    const pipeline = new LecturePipeline({
      stt,
      tts,
      translator: new MockTranslator(),
      voiceId: "clone",
      activeLanguages: () => ["en", "fr", "yo"],
      onPartial: () => undefined,
      onLine: (line) => lines.push({ source: line.source, fr: line.translations.fr, yo: line.translations.yo }),
      onAudio: (language, pcm) => audio.push({ language, samples: pcm.length }),
    });
    pipeline.start();
    const sentence = "The vaccine shows the body a harmless piece of the virus.";
    stt.partial(sentence);
    assert.equal(stt.commits, 1);
    stt.committed(sentence);
    await pipeline.idle();
    pipeline.close();

    assert.equal(lines.length, 1);
    assert.match(lines[0]?.fr ?? "", /vaccin/i);
    assert.match(lines[0]?.yo ?? "", /Àjẹsára|àjẹsára/);
    assert.deepEqual(
      tts.calls.map((call) => call.model),
      [TTS_MODEL_V4_TURBO, TTS_MODEL_V3_CONVERSATIONAL],
    );
    assert.ok(audio.some((frame) => frame.language === "fr" && frame.samples > 0));
    assert.ok(audio.some((frame) => frame.language === "yo"));
    assert.equal(audio.some((frame) => frame.language === "en"), false);

    pipeline.pushPcm(Int16Array.from([0, 1000, -1000, 500]), 8000);
    assert.ok(audio.some((frame) => frame.language === "en"));
  });

  it("does not synthesize a language nobody joined", async () => {
    const stt = new ScriptedStt();
    const tts = new MockTts();
    const pipeline = new LecturePipeline({
      stt,
      tts,
      translator: new MockTranslator(),
      voiceId: "clone",
      activeLanguages: () => ["fr"],
      onPartial: () => undefined,
      onLine: () => undefined,
      onAudio: () => undefined,
    });
    pipeline.start();
    pipeline.injectTranscript("Good morning, everyone.");
    await pipeline.idle();
    pipeline.close();
    assert.deepEqual(tts.calls.map((call) => call.language), ["fr"]);
  });
});

describe("OpenAI-compatible translator", () => {
  it("posts to Gemini's chat completions path", async () => {
    let seenUrl = "";
    let seenAuth = "";
    let seenModel = "";
    const translator = new OpenAiCompatibleTranslator({
      apiKey: "test-key",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta/openai/",
      model: "gemini-2.5-flash",
      fetchImpl: (async (input, init) => {
        seenUrl = String(input);
        seenAuth = new Headers(init?.headers).get("authorization") ?? "";
        seenModel = JSON.parse(String(init?.body)).model as string;
        return new Response(JSON.stringify({ choices: [{ message: { content: "Bonjour." } }] }), { status: 200 });
      }) as typeof fetch,
    });
    const text = await translator.translate("Hello.", "en", "fr");
    assert.equal(text, "Bonjour.");
    assert.equal(seenUrl, "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    assert.equal(seenAuth, "Bearer test-key");
    assert.equal(seenModel, "gemini-2.5-flash");
  });
});
