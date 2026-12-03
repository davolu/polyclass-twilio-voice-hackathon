import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { splitReadyClauses } from "../src/chunker.js";
import { languageFromDialInput } from "../src/languages.js";
import { mockSummarize, mockTranslate } from "../src/mock-translate.js";
import { STT_MODEL_SCRIBE_REALTIME, ttsModelForLanguage, TTS_MODEL_V3_CONVERSATIONAL, TTS_MODEL_V4_TURBO } from "../src/models.js";
import { decodeMulawSample, encodeMulawSample, pcm16ToMulaw, pcm16ToTwilioPayloads } from "../src/mulaw.js";
import { buildSmsBody, isE164 } from "../src/sms.js";

describe("clause chunker", () => {
  it("keeps a short greeting together until the sentence ends", () => {
    const early = splitReadyClauses("Good morning, everyone");
    assert.deepEqual(early.ready, []);
    assert.equal(early.rest, "Good morning, everyone");

    const done = splitReadyClauses("Good morning, everyone. Today we begin.");
    assert.deepEqual(done.ready, ["Good morning, everyone.", "Today we begin."]);
    assert.equal(done.rest, "");
  });

  it("emits a long comma clause and holds the unfinished tail", () => {
    const result = splitReadyClauses(
      "The vaccine shows the body a harmless piece, and the class continues",
    );
    assert.equal(result.ready.length, 1);
    assert.match(result.ready[0] ?? "", /harmless piece,/);
    assert.match(result.rest, /class continues/);
  });

  it("forces a cut when a clause runs long without punctuation", () => {
    const words = Array.from({ length: 20 }, (_, index) => `word${index}`);
    const result = splitReadyClauses(words.join(" "), { maxWords: 18 });
    assert.equal(result.ready.length, 1);
    assert.equal(result.ready[0]?.split(/\s+/).length, 18);
    assert.equal(result.rest.split(/\s+/).length, 2);
  });
});

describe("speech models", () => {
  it("uses Eleven v4 Turbo by default and v3 Conversational for Yoruba", () => {
    for (const code of ["en", "fr", "es", "ha", "sw"]) {
      assert.equal(ttsModelForLanguage(code), TTS_MODEL_V4_TURBO);
    }
    assert.equal(ttsModelForLanguage("yo"), TTS_MODEL_V3_CONVERSATIONAL);
    assert.equal(STT_MODEL_SCRIBE_REALTIME, "scribe_v2_realtime");
  });

  it("honors model overrides from the environment", () => {
    assert.equal(
      ttsModelForLanguage("yo", { yorubaModel: "eleven_v4_turbo" }),
      "eleven_v4_turbo",
    );
    assert.equal(ttsModelForLanguage("fr", { defaultModel: "eleven_v4" }), "eleven_v4");
  });
});

describe("dial-in language choice", () => {
  it("maps DTMF and spoken names", () => {
    assert.deepEqual(languageFromDialInput({ digit: "1" }), { role: "student", language: "fr" });
    assert.deepEqual(languageFromDialInput({ digit: "3" }), { role: "student", language: "yo" });
    assert.deepEqual(languageFromDialInput({ digit: "9" }), { role: "teacher" });
    assert.deepEqual(languageFromDialInput({ speech: "Français, please" }), {
      role: "student",
      language: "fr",
    });
    assert.deepEqual(languageFromDialInput({ speech: "I am the teacher" }), { role: "teacher" });
    assert.equal(languageFromDialInput({ speech: "hmm" }), null);
  });
});

describe("mock translation", () => {
  it("returns the prepared classroom line and question", () => {
    const french = mockTranslate(
      "The vaccine shows the body a harmless piece of the virus.",
      "en",
      "fr",
    );
    assert.match(french, /vaccin/i);
    const english = mockTranslate("Est-ce que le vaccin peut rendre malade ?", "fr", "en");
    assert.match(english, /sick/);
    assert.match(mockSummarize("anything", "sw"), /Chanjo/);
  });
});

describe("μ-law", () => {
  it("encodes silence as 0xff and round-trips speech-level samples", () => {
    assert.equal(encodeMulawSample(0), 0xff);
    assert.equal(decodeMulawSample(0xff), 0);
    const original = Int16Array.from([0, 800, -1600, 4000, -12000]);
    const restored = original.map((sample) => decodeMulawSample(encodeMulawSample(sample)));
    original.forEach((sample, index) => {
      const back = restored[index] ?? 0;
      assert.ok(Math.abs(back - sample) < Math.max(80, Math.abs(sample) * 0.08), `${sample} -> ${back}`);
    });
    const payloads = pcm16ToTwilioPayloads(new Int16Array(3200));
    assert.ok(payloads.length > 1);
    assert.equal(Buffer.from(payloads[0] ?? "", "base64").length, 160);
    assert.equal(pcm16ToMulaw(Int16Array.from([0]))[0], 0xff);
  });
});

describe("sms", () => {
  it("builds a bounded recap and checks E.164", () => {
    const body = buildSmsBody("fr", "x".repeat(800));
    assert.ok(body.length <= 480);
    assert.match(body, /^Polyclass recap \(Français\)/);
    assert.equal(isE164("+14155552671"), true);
    assert.equal(isE164("4155552671"), false);
  });
});
