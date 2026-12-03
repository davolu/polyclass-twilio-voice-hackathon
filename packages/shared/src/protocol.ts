import type { LanguageCode } from "./languages";

export type TranscriptLine = {
  id: string;
  source: string;
  translations: Partial<Record<LanguageCode, string>>;
  at: number;
};

export type ClassQuestion = {
  id: string;
  language: LanguageCode;
  original: string;
  english: string;
  from: string;
  at: number;
};

export type SmsReceipt = {
  to: string;
  language: LanguageCode;
  status: "sent" | "mocked" | "failed";
  error?: string;
};

export type ClassRecap = {
  code: string;
  title: string;
  startedAt: string;
  endedAt: string;
  lineCount: number;
  summaries: Partial<Record<LanguageCode, string>>;
  lines: TranscriptLine[];
  questions: ClassQuestion[];
  sms: SmsReceipt[];
};

export type ClassSnapshot = {
  code: string;
  title: string;
  status: "live" | "ended";
  startedAt: string;
  endedAt?: string;
  partial: string;
  lines: TranscriptLine[];
  questions: ClassQuestion[];
  counts: Record<LanguageCode, number>;
  phoneNumber: string | null;
  joinPath: string;
  recap?: ClassRecap;
};

export type ClientEvent =
  | { type: "start"; title?: string }
  | { type: "end" }
  | { type: "listen"; code: string; language: LanguageCode; phone?: string; name?: string }
  | { type: "unlisten" }
  | { type: "question"; text: string }
  | { type: "inject"; text: string }
  | { type: "audio"; pcm16: string; sampleRate: number };

export type ServerEvent =
  | { type: "ready"; mode: "mock" | "live"; phoneNumber: string | null; active: ClassSnapshot | null }
  | { type: "snapshot"; snapshot: ClassSnapshot }
  | { type: "partial"; text: string }
  | { type: "line"; line: TranscriptLine }
  | { type: "question"; question: ClassQuestion }
  | { type: "counts"; counts: Record<LanguageCode, number> }
  | { type: "audio"; language: LanguageCode; pcm16: string; sampleRate: number }
  | { type: "ended"; recap: ClassRecap }
  | { type: "error"; message: string };

export function createId(prefix: string): string {
  return `${prefix}_${Math.random().toString(36).slice(2, 10)}`;
}

export function createClassCode(): string {
  const alphabet = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
  let code = "";
  for (let i = 0; i < 4; i += 1) {
    code += alphabet[Math.floor(Math.random() * alphabet.length)];
  }
  return code;
}
