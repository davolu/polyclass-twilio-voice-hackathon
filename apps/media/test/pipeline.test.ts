import assert from "node:assert/strict";
import { describe, it } from "node:test";
import type { LanguageCode } from "@polyclass/shared";
import { TTS_MODEL_V3_CONVERSATIONAL, TTS_MODEL_V4_TURBO } from "@polyclass/shared";
import { LecturePipeline } from "../src/pipeline.js";
import { MockTranslator, MockTts } from "../src/providers/mock.js";
import type { SttHandlers, SttProvider } from "../src/providers/types.js";
import { OpenAiCompatibleTranslator } from "../src/providers/llm.js";
import { sanitizeTranslation } from "../src/translation-guard.js";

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

  committed(text: string, languageCode?: string): void {
    this.handlers?.onCommitted(text, languageCode);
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
    const sentence = "Bees visit flowers and collect a sweet liquid called nectar.";
    stt.partial(sentence);
    stt.partial("many, many, many");
    assert.equal(lines.length, 0);
    await new Promise((resolve) => setTimeout(resolve, 1200));
    assert.equal(stt.commits, 1);
    stt.committed(sentence);
    await pipeline.idle();
    stt.committed(sentence);
    stt.committed(`${sentence} They carry the nectar home to the hive.`);
    await pipeline.idle();
    pipeline.close();

    assert.deepEqual(
      lines.map((line) => line.source),
      [sentence, "They carry the nectar home to the hive."],
    );
    assert.equal(tts.calls.length, 6);
    assert.deepEqual(
      tts.calls.filter((call) => call.language === "en").map((call) => call.text),
      [sentence, "They carry the nectar home to the hive."],
    );
    assert.match(lines[0]?.fr ?? "", /nectar/i);
    assert.match(lines[0]?.yo ?? "", /néktà|òdòdò/);
    assert.deepEqual(
      tts.calls.map((call) => call.model),
      [
        TTS_MODEL_V4_TURBO,
        TTS_MODEL_V4_TURBO,
        TTS_MODEL_V3_CONVERSATIONAL,
        TTS_MODEL_V4_TURBO,
        TTS_MODEL_V4_TURBO,
        TTS_MODEL_V3_CONVERSATIONAL,
      ],
    );
    assert.ok(audio.some((frame) => frame.language === "fr" && frame.samples > 0));
    assert.ok(audio.some((frame) => frame.language === "en" && frame.samples > 0));
    pipeline.pushPcm(Int16Array.from([0, 1000, -1000, 500]), 8000);
    assert.equal(audio.some((frame) => frame.samples === 4), false);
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

describe("every listener language", () => {
  it("speaks each sentence once per language and passes the original through when it matches", async () => {
    const stt = new ScriptedStt();
    const tts = new MockTts();
    const translations: { source: string; target: string }[] = [];
    const pipeline = new LecturePipeline({
      stt,
      tts,
      translator: {
        async translate(text, source, target) {
          translations.push({ source, target });
          return `(${target}) ${text}`;
        },
        async summarize() {
          return "";
        },
      },
      voiceId: "clone",
      activeLanguages: () => ["en", "fr", "es", "yo", "ha", "sw"],
      onPartial: () => undefined,
      onLine: () => undefined,
      onAudio: () => undefined,
    });
    pipeline.start();
    const english = "Bees visit flowers and collect a sweet liquid called nectar.";
    stt.committed(english, "eng");
    await pipeline.idle();
    assert.equal(translations.length, 5);
    assert.equal(translations.some((call) => call.target === "en"), false);
    assert.equal(tts.calls.filter((call) => call.language === "en" && call.text === english).length, 1);
    for (const language of ["fr", "es", "yo", "ha", "sw"]) {
      assert.equal(tts.calls.filter((call) => call.language === language).length, 1);
    }

    const french = "Les abeilles visitent les fleurs et récoltent le nectar.";
    stt.committed(french, "fra");
    await pipeline.idle();
    pipeline.close();
    assert.equal(translations.filter((call) => call.source === "fr" && call.target === "en").length, 1);
    assert.equal(translations.some((call) => call.source === "fr" && call.target === "fr"), false);
    assert.equal(tts.calls.filter((call) => call.language === "fr" && call.text === french).length, 1);
    assert.equal(tts.calls.filter((call) => call.language === "en" && call.text.startsWith("(en)")).length, 1);
  });
});

describe("repeated finals", () => {
  it("speaks a growing transcript only once", async () => {
    const stt = new ScriptedStt();
    const tts = new MockTts();
    const lines: string[] = [];
    const pipeline = new LecturePipeline({
      stt,
      tts,
      translator: new MockTranslator(),
      voiceId: "clone",
      activeLanguages: () => ["fr"],
      onPartial: () => undefined,
      onLine: (line) => lines.push(line.source),
      onAudio: () => undefined,
    });
    pipeline.start();
    stt.partial("many");
    stt.partial("many, many");
    stt.committed("many, many, many");
    stt.committed("many, many, many");
    await pipeline.idle();
    pipeline.close();
    assert.deepEqual(lines, ["many, many, many"]);
    assert.equal(tts.calls.length, 1);
  });
});

describe("translation guard", () => {
  it("drops English meta replies and keeps a French translation", () => {
    assert.equal(
      sanitizeTranslation("Hello class.", "fr", "I'm ready to translate to French."),
      "",
    );
    assert.equal(sanitizeTranslation("Hello class.", "fr", "Here is the translation: Bonjour."), "Bonjour.");
    assert.equal(sanitizeTranslation("Hello class.", "fr", "Bonjour à toutes et à tous."), "Bonjour à toutes et à tous.");
    assert.equal(sanitizeTranslation("Hello class.", "fr", "Hello class."), "");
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
    const text = await translator.translate("Hello everyone in class.", "en", "fr");
    assert.equal(text, "Bonjour.");
    assert.equal(seenUrl, "https://generativelanguage.googleapis.com/v1beta/openai/chat/completions");
    assert.equal(seenAuth, "Bearer test-key");
    assert.equal(seenModel, "gemini-2.5-flash");
  });
});
