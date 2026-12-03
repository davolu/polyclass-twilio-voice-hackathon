/**
 * Prove a live media server turns teacher speech into translated audio.
 *
 *   node scripts/live-audio.mjs --url wss://media.example/ws/ui --wav speech.wav
 *
 * The WAV should be 16-bit mono PCM. Speech is required: a tone will not
 * produce a transcript. The script never prints API keys.
 */
import { readFileSync } from "node:fs";
import WebSocket from "ws";

const args = new Map();
for (let i = 2; i < process.argv.length; i += 2) {
  args.set(process.argv[i], process.argv[i + 1]);
}
const url = args.get("--url") || process.env.MEDIA_WS_URL;
const wavPath = args.get("--wav");
if (!url || !wavPath) {
  console.error("Usage: node scripts/live-audio.mjs --url wss://host/ws/ui --wav speech.wav");
  process.exit(1);
}

const wav = readWav(wavPath);
console.log(JSON.stringify({ event: "wav", sampleRate: wav.sampleRate, samples: wav.pcm.length }));

const teacher = new WebSocket(url, { headers: { Origin: "https://polyclass.vercel.app" } });
const teacherEvents = [];
teacher.on("message", (data) => teacherEvents.push(JSON.parse(data.toString())));
await opened(teacher);
await waitFor(teacherEvents, (event) => event.type === "ready", 8000);
teacher.send(JSON.stringify({ type: "start", title: "How Bees Make Honey" }));
const started = await waitFor(teacherEvents, (event) => event.type === "snapshot", 8000);
const code = started.snapshot.code;
console.log(JSON.stringify({ event: "class", code }));

const student = new WebSocket(url, { headers: { Origin: "https://polyclass.vercel.app" } });
const studentEvents = [];
student.on("message", (data) => studentEvents.push(JSON.parse(data.toString())));
await opened(student);
student.send(JSON.stringify({ type: "listen", code, language: "fr" }));
await waitFor(studentEvents, (event) => event.type === "snapshot", 8000);

const frame = Math.floor(wav.sampleRate / 10);
for (let offset = 0; offset < wav.pcm.length; offset += frame) {
  const slice = wav.pcm.subarray(offset, Math.min(wav.pcm.length, offset + frame));
  const bytes = Buffer.from(slice.buffer, slice.byteOffset, slice.byteLength);
  teacher.send(JSON.stringify({ type: "audio", pcm16: bytes.toString("base64"), sampleRate: wav.sampleRate }));
  await new Promise((resolve) => setTimeout(resolve, 100));
}
console.log(JSON.stringify({ event: "audio_sent", samples: wav.pcm.length }));

const deadline = Date.now() + 25000;
let audio = null;
let failure = null;
while (Date.now() < deadline) {
  failure =
    teacherEvents.find((event) => event.type === "error") ||
    studentEvents.find((event) => event.type === "error") ||
    null;
  audio = studentEvents.find((event) => event.type === "audio") || null;
  if (failure || audio) break;
  await new Promise((resolve) => setTimeout(resolve, 50));
}
const line = studentEvents.find((event) => event.type === "line");
console.log(
  JSON.stringify({
    event: "result",
    audioBytes: audio ? audio.pcm16.length : 0,
    french: line?.type === "line" ? line.line.translations.fr : undefined,
    error: failure?.message,
  }),
);
teacher.send(JSON.stringify({ type: "end" }));
teacher.close();
student.close();
if (failure || !audio) process.exit(1);

function readWav(path) {
  const file = readFileSync(path);
  if (file.toString("ascii", 0, 4) !== "RIFF") throw new Error("Not a WAV file");
  let offset = 12;
  let sampleRate = 16000;
  let data;
  while (offset + 8 <= file.length) {
    const id = file.toString("ascii", offset, offset + 4);
    const size = file.readUInt32LE(offset + 4);
    const start = offset + 8;
    if (id === "fmt ") {
      sampleRate = file.readUInt32LE(start + 4);
      const channels = file.readUInt16LE(start + 2);
      const bits = file.readUInt16LE(start + 14);
      if (channels !== 1 || bits !== 16) throw new Error(`Need 16-bit mono WAV, got ${channels}ch ${bits}-bit`);
    }
    if (id === "data") data = file.subarray(start, start + size);
    offset = start + size + (size % 2);
  }
  if (!data) throw new Error("WAV has no data chunk");
  return { sampleRate, pcm: new Int16Array(data.buffer, data.byteOffset, Math.floor(data.byteLength / 2)) };
}

function opened(ws) {
  if (ws.readyState === WebSocket.OPEN) return Promise.resolve();
  return new Promise((resolve, reject) => {
    ws.once("open", () => resolve());
    ws.once("error", reject);
  });
}

async function waitFor(events, predicate, timeout) {
  const deadline = Date.now() + timeout;
  while (Date.now() < deadline) {
    const found = events.find(predicate);
    if (found) return found;
    await new Promise((resolve) => setTimeout(resolve, 50));
  }
  throw new Error(`timed out; saw ${events.map((event) => event.type).join(",") || "nothing"}`);
}
