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
const frenchWav = args.get("--wav-fr");
const listeners = (args.get("--listeners") || "fr,es,yo").split(",").map((item) => item.trim()).filter(Boolean);
const holdSeconds = Number(args.get("--hold-seconds") || "0");
if (!url || !wavPath) {
  console.error("Usage: node scripts/live-audio.mjs --url wss://host/ws/ui --wav speech.wav [--wav-fr french.wav] [--listeners fr,es,yo] [--hold-seconds 120]");
  process.exit(1);
}

const englishCase = await runCase({
  url,
  wav: readWav(wavPath),
  listeners,
  label: "english-teacher",
  holdSeconds,
});
let frenchCase = { ok: true, problems: [] };
if (frenchWav) {
  frenchCase = await runCase({
    url,
    wav: readWav(frenchWav),
    listeners: ["en"],
    label: "french-teacher",
    allowEnglish: true,
  });
}
if (!englishCase.ok || !frenchCase.ok) process.exit(1);

async function runCase({ url: socketUrl, wav, listeners: languages, label, allowEnglish = false, holdSeconds = 0 }) {
  console.log(JSON.stringify({ event: "wav", label, sampleRate: wav.sampleRate, samples: wav.pcm.length, listeners: languages }));
  const teacher = new WebSocket(socketUrl, { headers: { Origin: "https://polyclass.vercel.app" } });
  const teacherEvents = [];
  teacher.on("message", (data) => teacherEvents.push(JSON.parse(data.toString())));
  await opened(teacher);
  await waitFor(teacherEvents, (event) => event.type === "ready", 8000);
  teacher.send(JSON.stringify({ type: "start", title: "How Bees Make Honey" }));
  const started = await waitFor(teacherEvents, (event) => event.type === "snapshot", 8000);
  const code = started.snapshot.code;
  const students = [];
  for (const language of languages) {
    const student = new WebSocket(socketUrl, { headers: { Origin: "https://polyclass.vercel.app" } });
    const events = [];
    student.on("message", (data) => events.push(JSON.parse(data.toString())));
    await opened(student);
    student.send(JSON.stringify({ type: "listen", code, language }));
    await waitFor(events, (event) => event.type === "snapshot" || event.type === "error", 8000);
    students.push({ language, student, events });
  }
  const frame = Math.floor(wav.sampleRate / 10);
  for (let offset = 0; offset < wav.pcm.length; offset += frame) {
    const slice = wav.pcm.subarray(offset, Math.min(wav.pcm.length, offset + frame));
    const bytes = Buffer.from(slice.buffer, slice.byteOffset, slice.byteLength);
    teacher.send(JSON.stringify({ type: "audio", pcm16: bytes.toString("base64"), sampleRate: wav.sampleRate }));
    await new Promise((resolve) => setTimeout(resolve, 80));
  }
  const deadline = Date.now() + 35000;
  let lastGrowth = Date.now();
  let seen = 0;
  const problems = [];
  while (Date.now() < deadline) {
    const failure = teacherEvents.find((event) => event.type === "error");
    if (failure) problems.push(`teacher:${failure.message}`);
    let count = 0;
    for (const item of students) {
      const studentError = item.events.find((event) => event.type === "error");
      if (studentError) problems.push(`${item.language}:${studentError.message}`);
      count += item.events.filter((event) => event.type === "line").length;
    }
    if (problems.length > 0) break;
    if (count !== seen) {
      seen = count;
      lastGrowth = Date.now();
    }
    const everyoneSpoke = students.every((item) => item.events.some((event) => event.type === "line" && event.type !== "x"));
    if (everyoneSpoke && seen > 0 && Date.now() - lastGrowth > 5000) break;
    await new Promise((resolve) => setTimeout(resolve, 100));
  }
  const report = {};
  for (const item of students) {
    const lines = item.events
      .filter((event) => event.type === "line")
      .map((event) => String(event.line.translations[item.language] || "").trim())
      .filter(Boolean);
    const audioBytes = item.events.filter((event) => event.type === "audio").reduce((sum, event) => sum + event.pcm16.length, 0);
    const folded = lines.map((line) => line.toLowerCase().replace(/\s+/g, " ").trim());
    for (let i = 0; i < folded.length; i += 1) {
      if (/ready to translate|here is the translation|i'm ready|i am ready|translation:/.test(folded[i])) {
        problems.push(`${item.language}:meta:${lines[i]}`);
      }
      if (!allowEnglish && item.language !== "en" && isEnglishMeta(lines[i])) problems.push(`${item.language}:english:${lines[i]}`);
      for (let j = 0; j < i; j += 1) {
        if (folded[i] === folded[j]) problems.push(`${item.language}:duplicate:${lines[i]}`);
        if (folded[j].length > 12 && folded[i].includes(folded[j])) problems.push(`${item.language}:echo:${lines[j]}`);
      }
    }
    if (lines.length === 0 || audioBytes === 0) problems.push(`${item.language}:missing`);
    report[item.language] = { sentences: lines, audioBytes };
  }
  if (holdSeconds > 0 && problems.length === 0) {
    const until = Date.now() + holdSeconds * 1000;
    let logged = 0;
    while (Date.now() < until) {
      if (teacher.readyState !== WebSocket.OPEN) problems.push("teacher:closed");
      for (const item of students) {
        if (item.student.readyState !== WebSocket.OPEN) problems.push(`${item.language}:closed`);
        const studentError = item.events.find((event) => event.type === "error");
        if (studentError) problems.push(`${item.language}:${studentError.message}`);
      }
      const failure = teacherEvents.find((event) => event.type === "error");
      if (failure) problems.push(`teacher:${failure.message}`);
      if (problems.length > 0) break;
      const left = Math.round((until - Date.now()) / 1000);
      if (left % 30 === 0 && left !== logged) {
        logged = left;
        console.log(JSON.stringify({ event: "hold", label, secondsLeft: left }));
      }
      await new Promise((resolve) => setTimeout(resolve, 1000));
    }
  }
  for (const item of students) item.student.close();
  if (teacher.readyState === WebSocket.OPEN) teacher.send(JSON.stringify({ type: "end" }));
  await waitFor(teacherEvents, (event) => event.type === "ended" || event.type === "error", 8000).catch(() => undefined);
  teacher.close();
  console.log(JSON.stringify({ event: "result", label, report, problems }));
  return { ok: problems.length === 0, problems };
}

function isEnglishMeta(text) {
  const words = text.toLowerCase().split(/[^a-z']+/).filter(Boolean);
  if (words.length === 0) return false;
  const stops = new Set(["the", "a", "to", "of", "and", "is", "i", "you", "ready", "translate", "translation", "here", "sure"]);
  const english = words.filter((word) => stops.has(word)).length;
  const french = /[àâçéèêëîïôùûüœ]|\b(les|des|une|est|fleurs|miel|abeilles|nectar|ruche)\b/i.test(text);
  return english / words.length >= 0.5 && !french;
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
