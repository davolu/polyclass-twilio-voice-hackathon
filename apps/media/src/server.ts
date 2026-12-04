import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { SAMPLE_CLASS_TITLE, base64ToPcm16, mulawToPcm16 } from "@polyclass/shared";
import type { ClientEvent, LanguageCode, ServerEvent } from "@polyclass/shared";
import { isE164, isLanguageCode, normalizeE164 } from "@polyclass/shared";
import twilio from "twilio";
import { WebSocketServer, type RawData, type WebSocket } from "ws";
import type { MediaConfig } from "./config.js";
import { originAllowed, wsBase } from "./config.js";
import { logEvent } from "./log.js";
import { createProviders, type Providers } from "./providers/factory.js";
import { ClassHub, languageOf } from "./hub.js";
import { decideRelay, relayFrames } from "./relay.js";
import { placeCallMe } from "./sms.js";
import { goodbyeTwiml, inboundTwiml, lectureStreamTwiml } from "./twiml.js";

export type RunningServer = {
  port: number;
  hub: ClassHub;
  close: () => Promise<void>;
};

type TwilioStart = {
  event?: string;
  streamSid?: string;
  start?: {
    streamSid?: string;
    callSid?: string;
    customParameters?: Record<string, string>;
  };
  media?: { payload?: string };
  dtmf?: { digit?: string };
};

export async function startServer(config: MediaConfig, providers: Providers = createProviders(config)): Promise<RunningServer> {
  const hub = new ClassHub(config, providers);
  const sockets = new WebSocketServer({ noServer: true });
  const server = createServer((req, res) => {
    void handleHttp(req, res, config, hub).catch((error: unknown) => {
      const message = error instanceof Error ? error.message : "Server error";
      sendJson(res, 500, { error: message });
    });
  });

  server.on("upgrade", (req, socket, head) => {
    const url = new URL(req.url ?? "/", "http://localhost");
    if (!url.pathname.startsWith("/ws/")) {
      socket.destroy();
      return;
    }
    sockets.handleUpgrade(req, socket, head, (ws) => {
      if (url.pathname === "/ws/ui") attachUi(ws, url, req, config, hub);
      else if (url.pathname === "/ws/twilio/media") attachMedia(ws, hub);
      else if (url.pathname === "/ws/twilio/relay") attachRelay(ws, hub);
      else ws.close(1008, "unknown path");
    });
  });

  sockets.on("connection", (ws) => {
    const alive = ws as WebSocket & { isAlive?: boolean };
    alive.isAlive = true;
    alive.on("pong", () => {
      alive.isAlive = true;
    });
  });
  const heartbeat = setInterval(() => {
    for (const client of sockets.clients) {
      const alive = client as WebSocket & { isAlive?: boolean };
      if (alive.isAlive === false) {
        alive.terminate();
        continue;
      }
      alive.isAlive = false;
      alive.ping();
    }
  }, 20_000);
  heartbeat.unref();

  await new Promise<void>((resolve) => {
    server.listen(config.port, "0.0.0.0", () => resolve());
  });
  const address = server.address();
  const port = typeof address === "object" && address ? address.port : config.port;
  return {
    port,
    hub,
    close: () =>
      new Promise((resolve, reject) => {
        clearInterval(heartbeat);
        for (const client of sockets.clients) client.close();
        providers.tts.close?.();
        sockets.close();
        server.close((error) => (error ? reject(error) : resolve()));
      }),
  };
}

function attachUi(ws: WebSocket, url: URL, req: IncomingMessage, config: MediaConfig, hub: ClassHub): void {
  const origin = header(req, "origin") ?? "";
  if (!originAllowed(origin || undefined, config.webOrigin)) {
    logEvent("ui_rejected", { origin: origin || "none" });
    ws.close(1008, "origin");
    return;
  }
  logEvent("ui_connected", { origin: origin || "none" });
  const id = `ui_${Math.random().toString(36).slice(2, 10)}`;
  let role: "teacher" | "student" = "student";
  let language: LanguageCode | null = null;
  let code: string | undefined;
  const send = (event: ServerEvent) => {
    if (ws.readyState === ws.OPEN) ws.send(JSON.stringify(event));
  };
  send({ type: "ready", mode: config.mode, phoneNumber: config.twilio.number || null, active: hub.current() });

  ws.on("message", (data) => {
    const event = parseClientEvent(data);
    if (!event) {
      send({ type: "error", message: "Unreadable message." });
      return;
    }
    if (event.type === "start") {
      role = "teacher";
      const snapshot = hub.start(event.title);
      code = snapshot.code;
      hub.joinUi({ id, role, language: null, name: "Teacher", send }, code);
      logEvent("class_started", { code: snapshot.code, title: snapshot.title });
      send({ type: "snapshot", snapshot });
      return;
    }
    if (event.type === "end") {
      void hub.end(code);
      return;
    }
    if (event.type === "listen") {
      if (!isLanguageCode(event.language)) {
        send({ type: "error", message: "Pick a language." });
        return;
      }
      role = "student";
      language = event.language;
      code = event.code.toUpperCase();
      hub.joinUi(
        {
          id,
          role,
          language,
          phone: event.phone,
          name: event.name?.trim() || "Student",
          send,
        },
        code,
      );
      logEvent("listener_joined", { code, language, phone: Boolean(event.phone) });
      return;
    }
    if (event.type === "audio") {
      if (role !== "teacher" || !code) {
        send({ type: "error", message: "Only the teacher can send lesson audio." });
        return;
      }
      try {
        const pcm = base64ToPcm16(event.pcm16);
        hub.pushTeacherAudio(pcm, event.sampleRate || 16000);
      } catch (error) {
        const message = error instanceof Error ? error.message : "Bad audio frame";
        send({ type: "error", message: `Audio error: ${message}` });
      }
      return;
    }
    if (event.type === "unlisten") {
      hub.leaveUi(id);
      return;
    }
    if (event.type === "question") {
      if (!code || !language) {
        send({ type: "error", message: "Join a language before asking." });
        return;
      }
      void hub.ask(code, { language, text: event.text, from: "Student" });
      return;
    }
    if (event.type === "inject") {
      if (config.mode !== "mock" || !code) {
        send({ type: "error", message: "inject is only available in MOCK mode." });
        return;
      }
      hub.inject(code, event.text);
    }
  });
  ws.on("close", (code) => {
    logEvent("ui_closed", { code });
    hub.leaveUi(id);
  });
}

function attachMedia(ws: WebSocket, hub: ClassHub): void {
  let legId: string | null = null;
  let role: "teacher" | "student" = "student";
  let streamSid = "";
  ws.on("message", (data) => {
    let message: TwilioStart;
    try {
      message = JSON.parse(data.toString()) as TwilioStart;
    } catch {
      return;
    }
    if (message.event === "start") {
      const params = message.start?.customParameters ?? {};
      role = params.role === "teacher" ? "teacher" : "student";
      const language = languageOf(params.language, "en");
      streamSid = message.start?.streamSid ?? message.streamSid ?? "";
      legId = message.start?.callSid || streamSid || `leg_${Math.random().toString(36).slice(2, 8)}`;
      logEvent("twilio_stream_start", {
        role,
        language,
        classCode: params.classCode || hub.liveClassCode() || "",
      });
      hub.attachPhone({
        id: legId,
        role,
        language,
        classCode: params.classCode,
        sendMulaw: (payload) => {
          if (ws.readyState === ws.OPEN) {
            ws.send(JSON.stringify({ event: "media", streamSid, media: { payload } }));
          }
        },
      });
      return;
    }
    if (message.event === "media" && message.media?.payload && legId) {
      const pcm = mulawToPcm16(Buffer.from(message.media.payload, "base64"));
      if (role === "teacher") hub.pushTeacherAudio(pcm, 8000);
      else hub.pushQuestionAudio(legId, pcm, 8000);
      return;
    }
    if (message.event === "dtmf" && legId) {
      const digit = message.dtmf?.digit;
      if (digit === "*") hub.armQuestion(legId);
      if (digit === "#") hub.finishQuestion(legId);
      return;
    }
    if (message.event === "stop" && legId) {
      hub.detachPhone(legId);
      legId = null;
    }
  });
  ws.on("close", () => {
    if (legId) hub.detachPhone(legId);
  });
}

function attachRelay(ws: WebSocket, hub: ClassHub): void {
  ws.on("message", (data) => {
    let message: { type?: string; digit?: string; voicePrompt?: string; last?: boolean };
    try {
      message = JSON.parse(data.toString()) as typeof message;
    } catch {
      return;
    }
    const decision = decideRelay(message, { classCode: hub.liveClassCode() });
    if (!decision) return;
    if (decision.handoff?.role === "teacher" && !decision.handoff.classCode) {
      decision.handoff.classCode = hub.start(SAMPLE_CLASS_TITLE).code;
    }
    for (const frame of relayFrames(decision)) {
      if (ws.readyState === ws.OPEN) ws.send(frame);
    }
  });
}

async function handleHttp(req: IncomingMessage, res: ServerResponse, config: MediaConfig, hub: ClassHub): Promise<void> {
  const url = new URL(req.url ?? "/", "http://localhost");
  cors(res, config.webOrigin);
  if (req.method === "OPTIONS") {
    res.writeHead(204);
    res.end();
    return;
  }
  if (req.method === "GET" && url.pathname === "/health") {
    sendJson(res, 200, { ok: true, service: "polyclass-media", mode: config.mode });
    return;
  }
  if (req.method === "GET" && url.pathname === "/api/classes/current") {
    sendJson(res, 200, { class: hub.current() });
    return;
  }
  const classMatch = url.pathname.match(/^\/api\/classes\/([A-Za-z0-9]+)(\/recap|\/end)?$/);
  if (classMatch && classMatch[1] !== "current") {
    const code = classMatch[1] ?? "";
    const action = classMatch[2] ?? "";
    if (req.method === "GET" && action === "/recap") {
      const recap = hub.recap(code);
      if (!recap) {
        sendJson(res, 404, { error: "No recap yet." });
        return;
      }
      sendJson(res, 200, { recap });
      return;
    }
    if (req.method === "POST" && action === "/end") {
      const recap = await hub.end(code);
      sendJson(res, 200, { recap });
      return;
    }
    if (req.method === "GET" && action === "") {
      const snapshot = hub.get(code);
      if (!snapshot) {
        sendJson(res, 404, { error: "Class not found." });
        return;
      }
      sendJson(res, 200, { class: snapshot });
      return;
    }
  }

  const body = req.method === "POST" ? await readBody(req) : "";
  const form = body.startsWith("{") ? {} : Object.fromEntries(new URLSearchParams(body));

  if (req.method === "POST" && (url.pathname === "/twiml/inbound" || url.pathname === "/twiml/client" || url.pathname === "/twiml/handoff")) {
    if (!twilioAuthorized(req, form, config, url.pathname)) {
      sendText(res, 403, "Forbidden", "text/plain");
      return;
    }
  }

  if (req.method === "POST" && url.pathname === "/twiml/inbound") {
    sendText(res, 200, inboundTwiml(`${wsBase(config)}/ws/twilio/relay`, `${config.publicBaseUrl}/twiml/handoff`), "text/xml");
    return;
  }
  if (req.method === "POST" && url.pathname === "/twiml/client") {
    sendText(res, 200, clientResponse(form, config, hub), "text/xml");
    return;
  }
  if (req.method === "POST" && url.pathname === "/twiml/handoff") {
    sendText(res, 200, handoffResponse(form, config, hub), "text/xml");
    return;
  }
  if (req.method === "POST" && url.pathname === "/api/call-me") {
    const json = parseJson(body) as { to?: string };
    const to = json.to ? normalizeE164(json.to) : "";
    if (!isE164(to)) {
      sendJson(res, 400, { error: "Provide a phone number in E.164 format, like +14155552671." });
      return;
    }
    const result = await placeCallMe(config, to);
    sendJson(res, 200, { ok: true, ...result });
    return;
  }
  sendJson(res, 404, { error: "Not found" });
}

function clientResponse(form: Record<string, string>, config: MediaConfig, hub: ClassHub): string {
  const role = form.role === "teacher" ? "teacher" : "student";
  const classCode = (form.classCode || hub.liveClassCode() || "").toUpperCase();
  const room = classCode ? hub.get(classCode) : hub.current();
  if (!room || room.status !== "live") {
    return goodbyeTwiml("Polyclass does not have a live class right now.");
  }
  const language = isLanguageCode(form.language ?? "") ? (form.language as LanguageCode) : "en";
  return lectureStreamTwiml({
    streamUrl: `${wsBase(config)}/ws/twilio/media`,
    role,
    classCode: room.code,
    language: role === "student" ? language : undefined,
  });
}

function handoffResponse(form: Record<string, string>, config: MediaConfig, hub: ClassHub): string {
  let handoff: { role?: string; language?: string; classCode?: string | null } = {};
  if (form.HandoffData) {
    try {
      handoff = JSON.parse(form.HandoffData) as typeof handoff;
    } catch {
      return goodbyeTwiml("Sorry, Polyclass could not join that class.");
    }
  }
  if (handoff.role === "teacher") {
    const snapshot = handoff.classCode ? hub.get(handoff.classCode) : null;
    const room = snapshot?.status === "live" ? snapshot : hub.start(SAMPLE_CLASS_TITLE);
    return lectureStreamTwiml({
      streamUrl: `${wsBase(config)}/ws/twilio/media`,
      role: "teacher",
      classCode: room.code,
    });
  }
  if (handoff.role === "student" && isLanguageCode(handoff.language ?? "") && handoff.classCode) {
    const room = hub.get(handoff.classCode);
    if (!room || room.status !== "live") return goodbyeTwiml("That class is no longer live.");
    return lectureStreamTwiml({
      streamUrl: `${wsBase(config)}/ws/twilio/media`,
      role: "student",
      classCode: room.code,
      language: handoff.language as LanguageCode,
    });
  }
  return goodbyeTwiml("Goodbye from Polyclass.");
}

function parseClientEvent(data: RawData): ClientEvent | null {
  try {
    const value = JSON.parse(data.toString()) as ClientEvent;
    if (!value || typeof value !== "object" || !("type" in value)) return null;
    return value;
  } catch {
    return null;
  }
}

function twilioAuthorized(req: IncomingMessage, params: Record<string, string>, config: MediaConfig, pathname: string): boolean {
  if (config.mode !== "live") return true;
  const signature = header(req, "x-twilio-signature");
  if (!signature || !config.twilio.authToken) return false;
  const url = `${config.publicBaseUrl}${pathname}`;
  return twilio.validateRequest(config.twilio.authToken, signature, url, params);
}

function header(req: IncomingMessage, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

function cors(res: ServerResponse, origin: string): void {
  res.setHeader("Access-Control-Allow-Origin", origin);
  res.setHeader("Access-Control-Allow-Methods", "GET,POST,OPTIONS");
  res.setHeader("Access-Control-Allow-Headers", "Content-Type");
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body);
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Content-Length": Buffer.byteLength(payload) });
  res.end(payload);
}

function sendText(res: ServerResponse, status: number, body: string, type: string): void {
  res.writeHead(status, { "Content-Type": `${type}; charset=utf-8` });
  res.end(body);
}

function readBody(req: IncomingMessage): Promise<string> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let size = 0;
    req.on("data", (chunk: Buffer) => {
      size += chunk.length;
      if (size > 1_000_000) {
        reject(new Error("Request body is too large"));
        req.destroy();
        return;
      }
      chunks.push(chunk);
    });
    req.on("end", () => resolve(Buffer.concat(chunks).toString("utf8")));
    req.on("error", reject);
  });
}

function parseJson(body: string): unknown {
  if (!body) return {};
  try {
    return JSON.parse(body) as unknown;
  } catch {
    return {};
  }
}
