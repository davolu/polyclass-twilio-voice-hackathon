/**
 * Speak five separate sentences into a live class while the mic stays open.
 *
 *   node scripts/live-sentences.mjs --url wss://host/ws/ui
 *
 * Each sentence is real speech, followed by a few seconds of silence. A line
 * that only appears after the teacher stops fails the run. The script never
 * prints API keys.
 */
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import WebSocket from "ws";

const SENTENCES = [
  "Bees visit flowers and collect a sweet liquid called nectar.",
  "They carry that nectar home to the hive.",
  "House bees pass the nectar from one mouth to another.",
  "Their wings fan the nectar until it thickens into honey.",
  "One clear story reaches every student in the room.",
];

const args = new Map();
for (let i = 2; i < process.argv.length; i += 2) args.set(process.argv[i], process.argv[i + 1]);
const url = args.get("--url") || process.env.MEDIA_WS_URL;
const listeners = (args.get("--listeners") || "fr,es").split(",").map((item) => item.trim()).filter(Boolean);
const gapMs = Number(args.get("--gap-ms") || "4000");
const leadMs = Number(args.get("--lead-ms") || "12000");
const limitMs = Number(args.get("--limit-ms") || "4000");
if (!url) {
  console.error("Usage: node scripts/live-sentences.mjs --url wss://host/ws/ui [--listeners fr,es] [--gap-ms 4000] [--lead-ms 12000]");
  process.exit(1);
}

const clips = SENTENCES.map((text) => ({ text, wav: readWav(speak(text)) }));
const teacher = new WebSocket(url, { headers: { Origin: "https://polyclass.vercel.app" } });
const teacherEvents = [];
teacher.on("message", (data) => teacherEvents.push(JSON.parse(data.toString())));
await opened(teacher);
await waitFor(teacherEvents, (event) => event.type === "ready", 8000);
teacher.send(JSON.stringify({ type: "start", title: "How Bees Make Honey" }));
const started = await waitFor(teacherEvents, (event) => event.type === "snapshot", 8000);
const code = started.snapshot.code;
const students = [];
for (const language of listeners) {
  const student = new WebSocket(url, { headers: { Origin: "https://polyclass.vercel.app" } });
  const events = [];
  student.on("message", (data) => {
    const event = JSON.parse(data.toString());
    event.__at = Date.now();
    events.push(event);
  });
  await opened(student);
  student.send(JSON.stringify({ type: "listen", code, language }));
  await waitFor(events, (event) => event.type === "snapshot" || event.type === "error", 8000);
  students.push({ language, student, events, lines: [], audioAt: [] });
}

await streamSilence(teacher, 16000, leadMs);
const ends = [];
for (const clip of clips) {
  await streamPcm(teacher, clip.wav.pcm, clip.wav.sampleRate);
  const ended = Date.now();
  ends.push(ended);
  await streamSilence(teacher, clip.wav.sampleRate, gapMs);
}

const problems = [];
const timings = [];
for (let index = 0; index < clips.length; index += 1) {
  const row = { sentence: clips[index].text, listeners: {} };
  for (const item of students) {
    const lines = item.events.filter((event) => event.type === "line");
    const line = lines[index];
    const lineAt = line?.__at || 0;
    const audioAt = firstAudioAfter(item.events, lineAt || ends[index]);
    const lineMs = lineAt ? lineAt - ends[index] : null;
    const audioMs = audioAt ? audioAt - ends[index] : null;
    row.listeners[item.language] = {
      lineMs,
      audioMs,
      text: line ? String(line.line.translations[item.language] || "").trim() : "",
    };
    if (lineMs === null || lineMs < 0 || lineMs > limitMs) problems.push(`${item.language}:sentence${index + 1}:line:${lineMs}`);
    if (audioMs === null || audioMs < 0 || audioMs > limitMs) problems.push(`${item.language}:sentence${index + 1}:audio:${audioMs}`);
    const error = item.events.find((event) => event.type === "error");
    if (error) problems.push(`${item.language}:${error.message}`);
  }
  const teacherError = teacherEvents.find((event) => event.type === "error");
  if (teacherError) problems.push(`teacher:${teacherError.message}`);
  timings.push(row);
}

if (teacher.readyState === WebSocket.OPEN) teacher.send(JSON.stringify({ type: "end" }));
for (const item of students) item.student.close();
teacher.close();
console.log(JSON.stringify({ event: "sentences", gapMs, leadMs, limitMs, timings, problems }));
if (problems.length > 0) process.exit(1);

function firstAudioAfter(events, after) {
  for (const event of events) {
    if (event.type === "audio" && event.__at >= after) return event.__at;
  }
  return 0;
}

function speak(text) {
  const dir = speak.dir || (speak.dir = mkdtempSync(join(tmpdir(), "polyclass-sentences-")));
  const file = join(dir, `${SENTENCES.indexOf(text)}.wav`);
  const result = spawnSync("espeak-ng", ["-v", "en", "-s", "150", "-w", file, text], { encoding: "utf8" });
  if (result.status !== 0) throw new Error(result.stderr || "espeak-ng failed");
  return file;
}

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

async function streamPcm(ws, pcm, sampleRate) {
  const frame = Math.floor(sampleRate / 10);
  for (let offset = 0; offset < pcm.length; offset += frame) {
    const slice = pcm.subarray(offset, Math.min(pcm.length, offset + frame));
    const bytes = Buffer.from(slice.buffer, slice.byteOffset, slice.byteLength);
    ws.send(JSON.stringify({ type: "audio", pcm16: bytes.toString("base64"), sampleRate }));
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
}

async function streamSilence(ws, sampleRate, ms) {
  const samples = Math.floor((sampleRate * ms) / 1000);
  await streamPcm(ws, new Int16Array(samples), sampleRate);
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
