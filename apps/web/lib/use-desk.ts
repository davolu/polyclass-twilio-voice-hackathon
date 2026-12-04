"use client";

import { useSyncExternalStore, useEffect, useRef, useState } from "react";
import { LECTURE, SAMPLE_CLASS_TITLE, base64ToPcm16, emptyCounts, isLanguageCode } from "@polyclass/shared";
import type { ClassQuestion, ClassRecap, LanguageCode, ServerEvent, TranscriptLine } from "@polyclass/shared";
import { MEDIA_UNREACHABLE, unreachableAfter } from "./connection";
import { pcm16ToBase64, startTeacherMic, type MicCapture } from "./mic";
import {
  MEDIA_WS_URL,
  PUBLIC_PHONE,
  askLocal,
  countsOf,
  endClass,
  getRoomState,
  getServerRoomState,
  hydrateRoom,
  listenLocal,
  rememberPhone,
  startClass,
  subscribeRoom,
} from "./room";

export type Desk = {
  source: "device" | "media";
  mode: "mock" | "live";
  ready: boolean;
  phase: "idle" | "live" | "ended";
  code: string | null;
  title: string;
  startedAt: number | null;
  partial: string;
  lines: TranscriptLine[];
  questions: ClassQuestion[];
  counts: Record<LanguageCode, number>;
  phoneNumber: string | null;
  recap: ClassRecap | null;
  error: string | null;
  connected: boolean;
  start: (title: string) => void;
  end: () => void;
  listen: (language: LanguageCode, phone?: string) => void;
  ask: (language: LanguageCode, text?: string) => void;
  savePhone: (language: LanguageCode, phone: string) => boolean;
};

export function useDesk(role: "teacher" | "student" = "student"): Desk {
  const local = useSyncExternalStore(subscribeRoom, getRoomState, getServerRoomState);
  const remote = MEDIA_WS_URL.length > 0;
  const [ready, setReady] = useState(false);
  const [remoteDesk, setRemoteDesk] = useState<RemoteSlice>(emptyRemote);
  const socket = useRef<WebSocket | null>(null);
  const codeRef = useRef<string | null>(null);
  const session = useRef<LiveSession>({});

  useEffect(() => {
    hydrateRoom();
    setReady(true);
  }, []);

  useEffect(() => {
    if (!remote) return;
    let stopped = false;
    let generation = 0;
    let attempts = 0;
    let retry: number | undefined;
    const clearRetry = () => {
      if (retry !== undefined) window.clearTimeout(retry);
      retry = undefined;
    };
    const connect = () => {
      if (stopped) return;
      const mine = ++generation;
      const ws = new WebSocket(MEDIA_WS_URL);
      socket.current = ws;
      ws.onopen = () => {
        if (stopped || mine !== generation) return;
        attempts = 0;
        setRemoteDesk((current) => ({
          ...current,
          connected: true,
          error: current.error === MEDIA_UNREACHABLE ? null : current.error,
        }));
        const saved = session.current;
        if (saved.title) ws.send(JSON.stringify({ type: "start", title: saved.title }));
        else if (saved.listen) ws.send(JSON.stringify({ type: "listen", ...saved.listen }));
      };
      ws.onmessage = (event) => {
        if (stopped || mine !== generation) return;
        let message: ServerEvent;
        try {
          message = JSON.parse(String(event.data)) as ServerEvent;
        } catch {
          return;
        }
        setRemoteDesk((current) => {
          const next = reduceRemote(current, message);
          if (ws.readyState === WebSocket.OPEN && next.error === MEDIA_UNREACHABLE) {
            return { ...next, error: null, connected: true };
          }
          return next.connected ? next : { ...next, connected: true };
        });
      };
      // The browser gives this event no status. It also fires while transcripts
      // are still arriving, so a real drop is decided in onclose.
      ws.onerror = () => undefined;
      ws.onclose = () => {
        if (stopped || mine !== generation) return;
        if (socket.current === ws) socket.current = null;
        attempts += 1;
        const notice = unreachableAfter(attempts);
        setRemoteDesk((current) => ({
          ...current,
          connected: false,
          error: notice ?? (current.error === MEDIA_UNREACHABLE ? null : current.error),
        }));
        clearRetry();
        const delay = Math.min(8000, 400 * 2 ** Math.min(attempts - 1, 4));
        retry = window.setTimeout(connect, delay);
      };
    };
    connect();
    return () => {
      stopped = true;
      generation += 1;
      clearRetry();
      const ws = socket.current;
      socket.current = null;
      ws?.close();
    };
  }, [remote]);

  useEffect(() => {
    codeRef.current = remote ? remoteDesk.code : local.code;
  }, [remote, remoteDesk.code, local.code]);

  useEffect(() => {
    if (!remote || role !== "teacher" || remoteDesk.phase !== "live") return;
    let capture: MicCapture | null = null;
    let cancelled = false;
    void startTeacherMic((pcm, sampleRate) => {
      const ws = socket.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) return;
      ws.send(JSON.stringify({ type: "audio", pcm16: pcm16ToBase64(pcm), sampleRate }));
    })
      .then((mic) => {
        if (cancelled) mic.stop();
        else capture = mic;
      })
      .catch((error: unknown) => {
        const message = error instanceof Error ? error.message : "Microphone failed";
        setRemoteDesk((current) => ({ ...current, error: `Microphone error: ${message}` }));
      });
    return () => {
      cancelled = true;
      capture?.stop();
    };
  }, [remote, role, remoteDesk.phase]);

  useEffect(() => {
    if (!remote || remoteDesk.mode !== "mock" || remoteDesk.phase !== "live") return;
    let index = remoteDesk.lines.length;
    const timer = window.setInterval(() => {
      const line = LECTURE[index];
      if (!line || socket.current?.readyState !== WebSocket.OPEN) return;
      socket.current.send(JSON.stringify({ type: "inject", text: line.en }));
      index += 1;
      if (index >= LECTURE.length) window.clearInterval(timer);
    }, 3800);
    return () => window.clearInterval(timer);
  }, [remote, remoteDesk.mode, remoteDesk.phase, remoteDesk.code]);

  if (!remote) {
    return {
      source: "device",
      mode: "mock",
      ready,
      phase: local.phase,
      code: local.code,
      title: local.title,
      startedAt: local.startedAt,
      partial: local.partial,
      lines: local.lines,
      questions: local.questions,
      counts: countsOf(local),
      phoneNumber: PUBLIC_PHONE || null,
      recap: local.recap,
      error: null,
      connected: true,
      start: startClass,
      end: endClass,
      listen: (language, phone) => {
        listenLocal(language);
        if (phone) rememberPhone(language, phone);
      },
      ask: askLocal,
      savePhone: rememberPhone,
    };
  }

  return {
    source: "media",
    mode: remoteDesk.mode,
    ready,
    phase: remoteDesk.phase,
    code: remoteDesk.code,
    title: remoteDesk.title,
    startedAt: remoteDesk.startedAt,
    partial: remoteDesk.partial,
    lines: remoteDesk.lines,
    questions: remoteDesk.questions,
    counts: remoteDesk.counts,
    phoneNumber: remoteDesk.phoneNumber ?? (PUBLIC_PHONE || null),
    recap: remoteDesk.recap,
    error: remoteDesk.error,
    connected: remoteDesk.connected,
    start: (title) => {
      session.current = { title };
      send(socket.current, { type: "start", title });
    },
    end: () => {
      session.current = {};
      send(socket.current, { type: "end" });
    },
    listen: (language, phone) => {
      const code = codeRef.current;
      if (!code) return;
      session.current = { listen: { code, language, phone } };
      send(socket.current, { type: "listen", code, language, phone });
    },
    ask: (_language, text) => send(socket.current, { type: "question", text: text?.trim() || "" }),
    savePhone: (language, phone) => {
      const code = codeRef.current;
      if (!code) return false;
      session.current = { listen: { code, language, phone } };
      send(socket.current, { type: "listen", code, language, phone });
      return true;
    },
  };
}

type RemoteSlice = {
  mode: "mock" | "live";
  phase: "idle" | "live" | "ended";
  code: string | null;
  title: string;
  startedAt: number | null;
  partial: string;
  lines: TranscriptLine[];
  questions: ClassQuestion[];
  counts: Record<LanguageCode, number>;
  phoneNumber: string | null;
  recap: ClassRecap | null;
  error: string | null;
  connected: boolean;
};

type LiveSession = {
  title?: string;
  listen?: { code: string; language: LanguageCode; phone?: string };
};

const emptyRemote: RemoteSlice = {
  mode: "mock",
  phase: "idle",
  code: null,
  title: SAMPLE_CLASS_TITLE,
  startedAt: null,
  partial: "",
  lines: [],
  questions: [],
  counts: emptyCounts(),
  phoneNumber: null,
  recap: null,
  error: null,
  connected: false,
};

function reduceRemote(current: RemoteSlice, message: ServerEvent): RemoteSlice {
  if (message.type === "ready") {
    const active = message.active;
    return {
      ...current,
      mode: message.mode,
      phoneNumber: message.phoneNumber,
      ...(active ? snapshotSlice(active) : {}),
    };
  }
  if (message.type === "snapshot") return { ...current, ...snapshotSlice(message.snapshot) };
  if (message.type === "partial") return { ...current, partial: message.text };
  if (message.type === "line") return { ...current, partial: "", lines: [...current.lines, message.line] };
  if (message.type === "question") return { ...current, questions: [...current.questions, message.question] };
  if (message.type === "counts") return { ...current, counts: message.counts };
  if (message.type === "audio") {
    if (current.mode === "live") player.play(base64ToPcm16(message.pcm16), message.sampleRate);
    return current;
  }
  if (message.type === "ended") {
    return { ...current, phase: "ended", partial: "", recap: message.recap };
  }
  if (message.type === "error") return { ...current, error: message.message };
  return current;
}

function snapshotSlice(snapshot: {
  code: string;
  title: string;
  status: "live" | "ended";
  startedAt: string;
  partial: string;
  lines: TranscriptLine[];
  questions: ClassQuestion[];
  counts: Record<LanguageCode, number>;
  phoneNumber: string | null;
  recap?: ClassRecap;
}): Partial<RemoteSlice> {
  return {
    phase: snapshot.status,
    code: snapshot.code,
    title: snapshot.title,
    startedAt: Date.parse(snapshot.startedAt),
    partial: snapshot.partial,
    lines: snapshot.lines,
    questions: snapshot.questions,
    counts: snapshot.counts,
    phoneNumber: snapshot.phoneNumber,
    recap: snapshot.recap ?? null,
  };
}

function send(ws: WebSocket | null, payload: unknown): void {
  if (ws && ws.readyState === WebSocket.OPEN) ws.send(JSON.stringify(payload));
}

const player = {
  ctx: null as AudioContext | null,
  at: 0,
  play(pcm: Int16Array, sampleRate: number) {
    if (typeof window === "undefined" || pcm.length === 0) return;
    const ctx = this.ctx ?? new AudioContext();
    this.ctx = ctx;
    if (ctx.state === "suspended") void ctx.resume();
    const buffer = ctx.createBuffer(1, pcm.length, sampleRate);
    const channel = buffer.getChannelData(0);
    for (let i = 0; i < pcm.length; i += 1) channel[i] = (pcm[i] ?? 0) / 32768;
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    source.connect(ctx.destination);
    const now = ctx.currentTime;
    if (this.at < now + 0.02) this.at = now + 0.04;
    source.start(this.at);
    this.at += buffer.duration;
  },
};

export function isLiveLanguage(value: string | null): value is LanguageCode {
  return Boolean(value && isLanguageCode(value));
}
