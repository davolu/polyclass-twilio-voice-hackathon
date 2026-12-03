"use client";

import {
  LECTURE,
  SAMPLE_CLASS_TITLE,
  SUMMARIES,
  createClassCode,
  createId,
  emptyCounts,
  isE164,
  mockTranslate,
  normalizeE164,
  sampleQuestion,
} from "@polyclass/shared";
import type { ClassQuestion, ClassRecap, LanguageCode, TranscriptLine } from "@polyclass/shared";

export const MEDIA_WS_URL = process.env.NEXT_PUBLIC_MEDIA_WS_URL ?? "";
export const PUBLIC_PHONE = process.env.NEXT_PUBLIC_TWILIO_NUMBER ?? "";

type Presence = { tabId: string; language: LanguageCode };

export type RoomState = {
  phase: "idle" | "live" | "ended";
  code: string | null;
  title: string;
  startedAt: number | null;
  endedAt: number | null;
  partial: string;
  lines: TranscriptLine[];
  questions: ClassQuestion[];
  simulated: Record<LanguageCode, number>;
  presence: Presence[];
  phones: { phone: string; language: LanguageCode }[];
  recap: ClassRecap | null;
  updatedAt: number;
};

const STORAGE_KEY = "polyclass.room.v1";
const TAB_ID = Math.random().toString(36).slice(2, 10);

const SCRIPT_JOINS: { line: number; language: LanguageCode }[] = [
  { line: 0, language: "fr" },
  { line: 1, language: "sw" },
  { line: 2, language: "yo" },
  { line: 2, language: "ha" },
  { line: 3, language: "es" },
  { line: 4, language: "en" },
];

function idleState(): RoomState {
  return {
    phase: "idle",
    code: null,
    title: SAMPLE_CLASS_TITLE,
    startedAt: null,
    endedAt: null,
    partial: "",
    lines: [],
    questions: [],
    simulated: emptyCounts(),
    presence: [],
    phones: [],
    recap: null,
    updatedAt: 0,
  };
}

const SERVER_SNAPSHOT = idleState();
let state: RoomState = SERVER_SNAPSHOT;
let lineIndex = 0;
let timer: ReturnType<typeof setTimeout> | null = null;
const listeners = new Set<() => void>();
let hydrated = false;

function publish(broadcast = true): void {
  state = { ...state, updatedAt: Date.now() };
  if (typeof window !== "undefined") {
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    if (broadcast) {
      channel?.postMessage({ kind: "state", tabId: TAB_ID, state });
    }
  }
  for (const listener of listeners) listener();
}

export function subscribeRoom(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function getRoomState(): RoomState {
  return state;
}

export function getServerRoomState(): RoomState {
  return SERVER_SNAPSHOT;
}

export function countsOf(room: RoomState): Record<LanguageCode, number> {
  const counts = emptyCounts();
  for (const code of Object.keys(room.simulated) as LanguageCode[]) {
    counts[code] += room.simulated[code] ?? 0;
  }
  for (const person of room.presence) counts[person.language] += 1;
  return counts;
}

export function hydrateRoom(): void {
  if (hydrated || typeof window === "undefined") return;
  hydrated = true;
  const raw = window.localStorage.getItem(STORAGE_KEY);
  if (raw) {
    try {
      const saved = JSON.parse(raw) as RoomState;
      if (saved && saved.updatedAt >= state.updatedAt) {
        state = saved;
        lineIndex = saved.lines.length;
        for (const listener of listeners) listener();
      }
    } catch {
      /* ignore a damaged local snapshot */
    }
  }
  const owner = window.sessionStorage.getItem("polyclass.owner");
  if (state.phase === "live" && owner === state.code) resume();
}

export function startClass(title: string): void {
  if (timer) clearTimeout(timer);
  lineIndex = 0;
  state = {
    ...idleState(),
    phase: "live",
    code: createClassCode(),
    title: title.trim() || SAMPLE_CLASS_TITLE,
    startedAt: Date.now(),
  };
  if (typeof window !== "undefined") window.sessionStorage.setItem("polyclass.owner", state.code ?? "");
  publish();
  schedule(500);
}

export function endClass(): void {
  if (state.phase !== "live" || !state.code || !state.startedAt) return;
  if (timer) clearTimeout(timer);
  timer = null;
  const endedAt = Date.now();
  const summaries = { ...SUMMARIES };
  const sms = state.phones.map((entry) => ({
    to: entry.phone,
    language: entry.language,
    status: "mocked" as const,
  }));
  const recap: ClassRecap = {
    code: state.code,
    title: state.title,
    startedAt: new Date(state.startedAt).toISOString(),
    endedAt: new Date(endedAt).toISOString(),
    lineCount: state.lines.length,
    summaries,
    lines: state.lines,
    questions: state.questions,
    sms,
  };
  state = { ...state, phase: "ended", endedAt, partial: "", recap };
  publish();
}

export function releaseLocal(): void {
  state = { ...state, presence: state.presence.filter((person) => person.tabId !== TAB_ID) };
  publish();
  channel?.postMessage({ kind: "presence", tabId: TAB_ID, present: false });
}

export function listenLocal(language: LanguageCode): () => void {
  state = {
    ...state,
    presence: [...state.presence.filter((person) => person.tabId !== TAB_ID), { tabId: TAB_ID, language }],
  };
  publish();
  channel?.postMessage({ kind: "presence", tabId: TAB_ID, language, present: true });
  return () => {
    state = { ...state, presence: state.presence.filter((person) => person.tabId !== TAB_ID) };
    publish();
    channel?.postMessage({ kind: "presence", tabId: TAB_ID, present: false });
  };
}

export function askLocal(language: LanguageCode, text?: string): void {
  if (state.phase !== "live") return;
  const spoken = text?.trim();
  const sample = spoken
    ? { original: spoken, english: mockTranslate(spoken, language, "en") }
    : sampleQuestion(language);
  const question: ClassQuestion = {
    id: createId("q"),
    language,
    original: sample.original,
    english: sample.english,
    from: "Student",
    at: Date.now(),
  };
  state = { ...state, questions: [...state.questions, question] };
  publish();
}

export function rememberPhone(language: LanguageCode, phone: string): boolean {
  const normalized = normalizeE164(phone);
  if (!isE164(normalized)) return false;
  state = {
    ...state,
    phones: [...state.phones.filter((entry) => entry.phone !== normalized), { phone: normalized, language }],
  };
  publish();
  return true;
}

function schedule(delay: number): void {
  timer = setTimeout(() => {
    if (state.phase !== "live") return;
    const line = LECTURE[lineIndex];
    if (!line) return;
    const words = line.en.split(" ");
    state = { ...state, partial: `${words.slice(0, Math.min(4, words.length)).join(" ")}…` };
    publish();
    timer = setTimeout(() => {
      if (state.phase !== "live") return;
      const transcript: TranscriptLine = {
        id: createId("line"),
        source: line.en,
        translations: {
          en: line.en,
          fr: line.fr,
          es: line.es,
          yo: line.yo,
          ha: line.ha,
          sw: line.sw,
        },
        at: Date.now(),
      };
      const simulated = { ...state.simulated };
      for (const join of SCRIPT_JOINS) {
        if (join.line === lineIndex) simulated[join.language] += 1;
      }
      lineIndex += 1;
      state = { ...state, partial: "", lines: [...state.lines, transcript], simulated };
      publish();
      if (lineIndex < LECTURE.length) schedule(2600);
    }, 850);
  }, delay);
}

function resume(): void {
  if (timer || state.phase !== "live") return;
  lineIndex = state.lines.length;
  if (lineIndex < LECTURE.length) schedule(900);
}

let channel: BroadcastChannel | null = null;
if (typeof window !== "undefined") {
  channel = new BroadcastChannel("polyclass-room");
  channel.onmessage = (event: MessageEvent<{ kind: string; tabId: string; state?: RoomState; language?: LanguageCode; present?: boolean }>) => {
    const message = event.data;
    if (!message || message.tabId === TAB_ID) return;
    if (message.kind === "state" && message.state && message.state.updatedAt > state.updatedAt) {
      state = message.state;
      lineIndex = state.lines.length;
      for (const listener of listeners) listener();
      return;
    }
    if (message.kind === "presence") {
      const rest = state.presence.filter((person) => person.tabId !== message.tabId);
      state = {
        ...state,
        presence: message.present && message.language ? [...rest, { tabId: message.tabId, language: message.language }] : rest,
      };
      publish(false);
    }
  };
  window.addEventListener("storage", (event) => {
    if (event.key !== STORAGE_KEY || !event.newValue) return;
    try {
      const saved = JSON.parse(event.newValue) as RoomState;
      if (saved.updatedAt > state.updatedAt) {
        state = saved;
        for (const listener of listeners) listener();
      }
    } catch {
      /* ignore */
    }
  });
}
