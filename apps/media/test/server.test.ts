import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { TTS_MODEL_V3_CONVERSATIONAL } from "@polyclass/shared";
import type { ServerEvent } from "@polyclass/shared";
import WebSocket from "ws";
import { loadConfig, originAllowed } from "../src/config.js";
import { createProviders } from "../src/providers/factory.js";
import { MockTts } from "../src/providers/mock.js";
import { decideRelay, relayFrames } from "../src/relay.js";
import { startServer, type RunningServer } from "../src/server.js";
import { inboundTwiml } from "../src/twiml.js";

describe("studio origin", () => {
  it("allows the production site and a comma-separated list", () => {
    assert.equal(originAllowed("https://polyclass.vercel.app", "http://localhost:3000"), true);
    assert.equal(originAllowed("https://evil.example", "http://localhost:3000"), false);
    assert.equal(
      originAllowed("https://preview.example", "https://polyclass.vercel.app,https://preview.example"),
      true,
    );
  });
});

describe("dial-in relay", () => {
  it("confirms a spoken language and hands the call to the media stream", () => {
    const decision = decideRelay(
      { type: "prompt", voicePrompt: "Yoruba", last: true },
      { classCode: "DEMO" },
    );
    assert.equal(decision?.handoff?.language, "yo");
    const frames = relayFrames(decision!).map((frame) => JSON.parse(frame) as { type: string; handoffData?: string });
    assert.equal(frames[0]?.type, "text");
    assert.equal(frames[1]?.type, "end");
    const handoff = JSON.parse(frames[1]?.handoffData ?? "{}") as { language?: string };
    assert.equal(handoff.language, "yo");
  });

  it("does not join a student when no class is live", () => {
    const decision = decideRelay({ type: "dtmf", digit: "5" }, { classCode: null });
    assert.equal(decision?.handoff, undefined);
    assert.match(decision?.say ?? "", /isn't a live class/);
  });

  it("builds Conversation Relay TwiML with DTMF and a handoff action", () => {
    const xml = inboundTwiml("wss://media.example.test/ws/twilio/relay", "https://media.example.test/twiml/handoff");
    assert.match(xml, /<ConversationRelay/);
    assert.match(xml, /dtmfDetection="true"/);
    assert.match(xml, /ttsProvider="Google"/);
    assert.match(xml, /action="https:\/\/media.example.test\/twiml\/handoff"/);
  });
});

describe("media server", () => {
  const config = loadConfig({
    POLYCLASS_MODE: "mock",
    PORT: "0",
    PUBLIC_BASE_URL: "https://media.example.test",
    WEB_ORIGIN: "http://localhost:3000",
    TWILIO_NUMBER: "+15555550199",
  });
  const tts = new MockTts({ defaultModel: config.ttsModel, yorubaModel: config.yorubaTtsModel });
  const providers = createProviders(config);
  providers.tts = tts;
  let running: RunningServer | undefined;

  it("serves health, a live class, translations, and the phone handoff", async () => {
    running = await startServer(config, providers);
    const base = `http://127.0.0.1:${running.port}`;
    const health = (await (await fetch(`${base}/health`)).json()) as { ok: boolean; mode: string };
    assert.equal(health.ok, true);
    assert.equal(health.mode, "mock");

    const inbound = await fetch(`${base}/twiml/inbound`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: "CallSid=CA1",
    });
    assert.match(await inbound.text(), /wss:\/\/media.example.test\/ws\/twilio\/relay/);

    const teacher = new WebSocket(`${base.replace("http", "ws")}/ws/ui`);
    const teacherEvents = collect(teacher);
    await opened(teacher);
    const ready = await waitFor(teacherEvents, (event) => event.type === "ready");
    assert.equal(ready.type, "ready");
    teacher.send(JSON.stringify({ type: "start", title: "How Bees Make Honey" }));
    const started = await waitFor(teacherEvents, (event) => event.type === "snapshot");
    assert.equal(started.type, "snapshot");
    if (started.type !== "snapshot") return;
    const code = started.snapshot.code;

    const french = new WebSocket(`${base.replace("http", "ws")}/ws/ui`);
    const frenchEvents = collect(french);
    await opened(french);
    french.send(JSON.stringify({ type: "listen", code, language: "fr", phone: "+14155552671" }));
    const yoruba = new WebSocket(`${base.replace("http", "ws")}/ws/ui`);
    const yorubaEvents = collect(yoruba);
    await opened(yoruba);
    yoruba.send(JSON.stringify({ type: "listen", code, language: "yo" }));
    await waitFor(teacherEvents, (event) => event.type === "counts" && event.counts.yo > 0 && event.counts.fr > 0);

    teacher.send(
      JSON.stringify({
        type: "inject",
        text: "Bees visit flowers and collect a sweet liquid called nectar.",
      }),
    );
    const line = await waitFor(frenchEvents, (event) => event.type === "line");
    assert.equal(line.type, "line");
    if (line.type === "line") assert.match(line.line.translations.fr ?? "", /nectar/i);
    const audio = await waitFor(yorubaEvents, (event) => event.type === "audio" && event.language === "yo");
    assert.equal(audio.type, "audio");
    if (audio.type === "audio") assert.ok(audio.pcm16.length > 0);
    assert.ok(tts.calls.some((call) => call.language === "yo" && call.model === TTS_MODEL_V3_CONVERSATIONAL));

    const handoff = await fetch(`${base}/twiml/handoff`, {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        HandoffData: JSON.stringify({ role: "student", language: "es", classCode: code }),
        CallSid: "CA999",
      }),
    });
    const handoffXml = await handoff.text();
    assert.match(handoffXml, /<Stream /);
    assert.match(handoffXml, /value="es"/);

    const callMe = (await (
      await fetch(`${base}/api/call-me`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ to: "+14155552671" }),
      })
    ).json()) as { mock: boolean };
    assert.equal(callMe.mock, true);

    const silence = Buffer.alloc(3200).toString("base64");
    teacher.send(JSON.stringify({ type: "audio", pcm16: silence, sampleRate: 16000 }));
    await new Promise((resolve) => setTimeout(resolve, 150));
    assert.equal(
      teacherEvents.some((event) => event.type === "error"),
      false,
    );

    teacher.send(JSON.stringify({ type: "end" }));
    const ended = await waitFor(teacherEvents, (event) => event.type === "ended");
    assert.equal(ended.type, "ended");
    if (ended.type === "ended") {
      assert.match(ended.recap.summaries.sw ?? "", /asali/i);
      assert.equal(ended.recap.sms[0]?.status, "mocked");
      assert.equal(ended.recap.sms[0]?.to, "+14155552671");
    }
    const recap = (await (await fetch(`${base}/api/classes/${code}/recap`)).json()) as {
      recap: { code: string };
    };
    assert.equal(recap.recap.code, code);
    teacher.close();
    french.close();
    yoruba.close();
  });

  after(async () => {
    await running?.close();
  });
});

function opened(ws: WebSocket): Promise<void> {
  if (ws.readyState === WebSocket.OPEN) return Promise.resolve();
  return new Promise((resolve, reject) => {
    ws.once("open", () => resolve());
    ws.once("error", reject);
  });
}

function collect(ws: WebSocket): ServerEvent[] {
  const events: ServerEvent[] = [];
  ws.on("message", (data) => {
    events.push(JSON.parse(data.toString()) as ServerEvent);
  });
  return events;
}

async function waitFor(events: ServerEvent[], predicate: (event: ServerEvent) => boolean): Promise<ServerEvent> {
  const deadline = Date.now() + 4000;
  while (Date.now() < deadline) {
    const found = events.find(predicate);
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 20));
  }
  throw new Error(`timed out waiting for a media event (saw ${events.map((event) => event.type).join(", ")})`);
}
