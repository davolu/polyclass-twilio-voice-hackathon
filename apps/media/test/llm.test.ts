import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { loadConfig, missingLiveEnv } from "../src/config.js";
import { ANTHROPIC_DEFAULT_MODEL, ANTHROPIC_VERSION, AnthropicTranslator } from "../src/providers/anthropic.js";

const liveBase = {
  POLYCLASS_MODE: "live",
  PUBLIC_BASE_URL: "https://media.example.test",
  ELEVENLABS_API_KEY: "el",
  ELEVENLABS_VOICE_ID: "voice",
  TWILIO_ACCOUNT_SID: "AC",
  TWILIO_AUTH_TOKEN: "token",
  TWILIO_NUMBER: "+15555550199",
};

describe("LLM provider selection", () => {
  it("uses Anthropic when the key is set and no provider is named", () => {
    const config = loadConfig({ ...liveBase, ANTHROPIC_API_KEY: "sk-ant" });
    assert.equal(config.llmProvider, "anthropic");
    assert.equal(config.llmApiKey, "sk-ant");
    assert.equal(config.llmModel, ANTHROPIC_DEFAULT_MODEL);
    assert.equal(config.llmBaseUrl, "https://api.anthropic.com");
    assert.deepEqual(missingLiveEnv(config), []);
  });

  it("keeps Gemini when that provider is selected, even if an Anthropic key is also present", () => {
    const config = loadConfig({
      ...liveBase,
      LLM_PROVIDER: "gemini",
      ANTHROPIC_API_KEY: "sk-ant",
      GEMINI_API_KEY: "gem",
    });
    assert.equal(config.llmProvider, "gemini");
    assert.equal(config.llmApiKey, "gem");
    assert.equal(config.llmModel, "gemini-2.5-flash");
    assert.equal(config.llmBaseUrl, "https://generativelanguage.googleapis.com/v1beta/openai/");
  });

  it("requires the key for the selected provider in live mode", () => {
    const anthropic = loadConfig({ ...liveBase, LLM_PROVIDER: "anthropic" });
    assert.ok(missingLiveEnv(anthropic).includes("ANTHROPIC_API_KEY"));

    const gemini = loadConfig({ ...liveBase, LLM_PROVIDER: "gemini" });
    assert.ok(missingLiveEnv(gemini).includes("GEMINI_API_KEY or LLM_API_KEY"));

    const openai = loadConfig({ ...liveBase, LLM_PROVIDER: "openai", OPENAI_API_KEY: "sk" });
    assert.equal(openai.llmProvider, "openai");
    assert.equal(openai.llmModel, "gpt-4o-mini");
    assert.equal(missingLiveEnv(openai).includes("OPENAI_API_KEY or LLM_API_KEY"), false);
  });
});

describe("Anthropic Messages API", () => {
  it("streams text deltas from the Messages API", async () => {
    let seenUrl = "";
    let seenKey = "";
    let seenVersion = "";
    let seenBody: { model?: string; stream?: boolean; system?: string; messages?: { role: string }[] } = {};
    const sse = [
      'event: message_start\ndata: {"type":"message_start","message":{"content":[]}}\n\n',
      'event: content_block_delta\ndata: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"Bon"}}\n\n',
      'data: {"type":"content_block_delta","index":0,"delta":{"type":"text_delta","text":"jour."}}\n\n',
      'event: message_stop\ndata: {"type":"message_stop"}\n\n',
    ].join("");
    const bytes = new TextEncoder().encode(sse);
    const translator = new AnthropicTranslator({
      apiKey: "sk-ant-test",
      fetchImpl: (async (input, init) => {
        seenUrl = String(input);
        const headers = new Headers(init?.headers);
        seenKey = headers.get("x-api-key") ?? "";
        seenVersion = headers.get("anthropic-version") ?? "";
        seenBody = JSON.parse(String(init?.body)) as typeof seenBody;
        const split = 40;
        const body = new ReadableStream<Uint8Array>({
          start(controller) {
            controller.enqueue(bytes.subarray(0, split));
            controller.enqueue(bytes.subarray(split));
            controller.close();
          },
        });
        return new Response(body, { status: 200, headers: { "content-type": "text/event-stream" } });
      }) as typeof fetch,
    });

    const text = await translator.translate("Hello everyone in class.", "en", "fr");
    assert.equal(text, "Bonjour.");
    assert.equal(seenUrl, "https://api.anthropic.com/v1/messages");
    assert.equal(seenKey, "sk-ant-test");
    assert.equal(seenVersion, ANTHROPIC_VERSION);
    assert.equal(seenBody.model, "claude-haiku-4-5");
    assert.equal(seenBody.stream, true);
    assert.match(seenBody.system ?? "", /French/);
    assert.equal(seenBody.messages?.[0]?.role, "user");
  });
});
