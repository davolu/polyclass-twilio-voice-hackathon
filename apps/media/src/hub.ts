import {
  LANGUAGE_CODES,
  SAMPLE_CLASS_TITLE,
  createClassCode,
  createId,
  emptyCounts,
  isE164,
  isLanguageCode,
  normalizeE164,
  pcm16ToBase64,
  telephonyPayloads,
} from "@polyclass/shared";
import type {
  ClassQuestion,
  ClassRecap,
  ClassSnapshot,
  LanguageCode,
  ServerEvent,
  SmsReceipt,
  TranscriptLine,
} from "@polyclass/shared";
import type { MediaConfig } from "./config.js";
import { LecturePipeline } from "./pipeline.js";
import type { Providers } from "./providers/factory.js";
import type { SttSession } from "./providers/types.js";
import { logEvent } from "./log.js";
import { sendRecapSms } from "./sms.js";

type Send = (event: ServerEvent) => void;

type UiMember = {
  id: string;
  role: "teacher" | "student";
  language: LanguageCode | null;
  phone?: string;
  name: string;
  send: Send;
};

type PhoneLeg = {
  id: string;
  role: "teacher" | "student";
  language: LanguageCode;
  from?: string;
  sendMulaw: (payload: string) => void;
  question?: SttSession;
};

type Room = {
  code: string;
  title: string;
  status: "live" | "ended";
  startedAt: string;
  endedAt?: string;
  partial: string;
  lines: TranscriptLine[];
  questions: ClassQuestion[];
  ui: Map<string, UiMember>;
  phones: Map<string, PhoneLeg>;
  pipeline: LecturePipeline | null;
  recap?: ClassRecap;
};

export class ClassHub {
  private readonly rooms = new Map<string, Room>();
  private liveCode: string | null = null;
  private audioBytes = 0;
  private audioLoggedAt = 0;

  constructor(
    private readonly config: MediaConfig,
    private readonly providers: Providers,
  ) {}

  current(): ClassSnapshot | null {
    const room = this.liveRoom();
    return room ? this.snapshot(room) : null;
  }

  get(code: string): ClassSnapshot | null {
    const room = this.rooms.get(code.toUpperCase());
    return room ? this.snapshot(room) : null;
  }

  recap(code: string): ClassRecap | null {
    return this.rooms.get(code.toUpperCase())?.recap ?? null;
  }

  start(title?: string): ClassSnapshot {
    const existing = this.liveRoom();
    if (existing) return this.snapshot(existing);
    let code = createClassCode();
    while (this.rooms.has(code)) code = createClassCode();
    const room: Room = {
      code,
      title: title?.trim() || SAMPLE_CLASS_TITLE,
      status: "live",
      startedAt: new Date().toISOString(),
      partial: "",
      lines: [],
      questions: [],
      ui: new Map(),
      phones: new Map(),
      pipeline: null,
    };
    room.pipeline = new LecturePipeline({
      stt: this.providers.stt,
      tts: this.providers.tts,
      translator: this.providers.translator,
      voiceId: this.config.voiceId,
      activeLanguages: () => this.activeLanguages(room),
      onPartial: (text) => {
        room.partial = text;
        if (text) logEvent("stt_partial", { code: room.code, chars: text.length });
        this.broadcast(room, { type: "partial", text });
      },
      onLine: (spoken) => {
        const line: TranscriptLine = {
          id: createId("line"),
          source: spoken.source,
          translations: spoken.translations,
          at: Date.now(),
        };
        room.lines.push(line);
        if (room.lines.length > 200) room.lines.shift();
        const languages = Object.entries(spoken.translations)
          .filter((entry) => entry[1])
          .map((entry) => entry[0])
          .join(",");
        logEvent("clause", { code: room.code, chars: spoken.source.length, languages });
        this.broadcast(room, { type: "line", line });
      },
      onAudio: (language, pcm, sampleRate) => this.fanoutAudio(room, language, pcm, sampleRate),
      onError: (error) => {
        const message = error.message.startsWith("STT error") || error.message.startsWith("TTS error") || error.message.startsWith("Translation error")
          ? error.message
          : `Pipeline error: ${error.message}`;
        logEvent("pipeline_error", { code: room.code, message });
        this.broadcast(room, { type: "error", message });
      },
    });
    room.pipeline.start();
    this.rooms.set(code, room);
    this.liveCode = code;
    return this.snapshot(room);
  }

  joinUi(member: UiMember, code?: string): void {
    if (member.role === "teacher") {
      const room = this.liveRoom();
      if (room) room.ui.set(member.id, member);
      return;
    }
    if (!code || !member.language) return;
    const room = this.rooms.get(code.toUpperCase());
    if (!room || room.status !== "live") {
      member.send({ type: "error", message: "That class is not live." });
      return;
    }
    room.ui.set(member.id, member);
    member.send({ type: "snapshot", snapshot: this.snapshot(room) });
    this.broadcast(room, { type: "counts", counts: this.counts(room) });
  }

  leaveUi(id: string): void {
    for (const room of this.rooms.values()) {
      if (!room.ui.delete(id)) continue;
      this.broadcast(room, { type: "counts", counts: this.counts(room) });
    }
  }

  async ask(code: string, input: { language: LanguageCode; text: string; from: string }): Promise<void> {
    const room = this.rooms.get(code.toUpperCase());
    const text = input.text.trim();
    if (!room || room.status !== "live" || !text) return;
    const english =
      input.language === "en" ? text : await this.providers.translator.translate(text, input.language, "en");
    const question: ClassQuestion = {
      id: createId("q"),
      language: input.language,
      original: text,
      english,
      from: input.from,
      at: Date.now(),
    };
    room.questions.push(question);
    this.broadcast(room, { type: "question", question });
  }

  inject(code: string, text: string): void {
    if (this.config.mode !== "mock") return;
    const room = this.rooms.get(code.toUpperCase());
    room?.pipeline?.injectTranscript(text);
  }

  pushTeacherAudio(pcm: Int16Array, sampleRate: number): void {
    const room = this.liveRoom();
    if (!room) return;
    this.audioBytes += pcm.byteLength;
    const now = Date.now();
    if (now - this.audioLoggedAt > 1000) {
      logEvent("teacher_audio", {
        code: room.code,
        bytes: this.audioBytes,
        sampleRate,
        listeners: this.listenerTotal(room),
      });
      this.audioLoggedAt = now;
    }
    room.pipeline?.pushPcm(pcm, sampleRate);
  }

  attachPhone(leg: PhoneLeg & { classCode?: string }): void {
    let room = leg.classCode ? this.rooms.get(leg.classCode.toUpperCase()) : this.liveRoom();
    if (leg.role === "teacher" && (!room || room.status !== "live")) {
      this.start(SAMPLE_CLASS_TITLE);
      room = this.liveRoom();
    }
    if (!room || room.status !== "live") return;
    room.phones.set(leg.id, leg);
    if (leg.role === "student") this.broadcast(room, { type: "counts", counts: this.counts(room) });
  }

  detachPhone(id: string): void {
    for (const room of this.rooms.values()) {
      const leg = room.phones.get(id);
      if (!leg) continue;
      leg.question?.close();
      room.phones.delete(id);
      this.broadcast(room, { type: "counts", counts: this.counts(room) });
    }
  }

  armQuestion(legId: string): void {
    for (const room of this.rooms.values()) {
      const leg = room.phones.get(legId);
      if (!leg || leg.role !== "student") continue;
      leg.question?.close();
      leg.question = this.providers.stt.open({
        language: leg.language,
        onPartial: () => undefined,
        onCommitted: (text) => {
          void this.ask(room.code, { language: leg.language, text, from: leg.from ?? "Phone" });
        },
      });
    }
  }

  finishQuestion(legId: string): void {
    for (const room of this.rooms.values()) {
      const leg = room.phones.get(legId);
      if (!leg?.question) continue;
      leg.question.commit();
      leg.question.close();
      leg.question = undefined;
    }
  }

  pushQuestionAudio(legId: string, pcm: Int16Array, sampleRate: number): void {
    for (const room of this.rooms.values()) {
      room.phones.get(legId)?.question?.sendPcm(pcm, sampleRate);
    }
  }

  async end(code?: string): Promise<ClassRecap | null> {
    const room = code ? this.rooms.get(code.toUpperCase()) : this.liveRoom();
    if (!room || room.status !== "live") return room?.recap ?? null;
    room.status = "ended";
    room.endedAt = new Date().toISOString();
    room.pipeline?.close();
    room.pipeline = null;
    if (this.liveCode === room.code) this.liveCode = null;
    const transcript = room.lines.map((line) => line.source).join(" ");
    const summaries: ClassRecap["summaries"] = {};
    await Promise.all(
      LANGUAGE_CODES.map(async (language) => {
        try {
          summaries[language] = await this.providers.translator.summarize(transcript, language);
        } catch (error) {
          console.error(`[polyclass] summary ${language}: ${error instanceof Error ? error.message : error}`);
        }
      }),
    );
    const recipients = this.recipients(room);
    let sms: SmsReceipt[] = [];
    try {
      sms = await sendRecapSms(this.config, recipients, summaries);
    } catch (error) {
      console.error(`[polyclass] sms: ${error instanceof Error ? error.message : error}`);
    }
    const recap: ClassRecap = {
      code: room.code,
      title: room.title,
      startedAt: room.startedAt,
      endedAt: room.endedAt,
      lineCount: room.lines.length,
      summaries,
      lines: room.lines,
      questions: room.questions,
      sms,
    };
    room.recap = recap;
    this.broadcast(room, { type: "ended", recap });
    return recap;
  }

  liveClassCode(): string | null {
    return this.liveRoom()?.code ?? null;
  }

  private liveRoom(): Room | null {
    if (!this.liveCode) return null;
    const room = this.rooms.get(this.liveCode);
    return room?.status === "live" ? room : null;
  }

  private activeLanguages(room: Room): LanguageCode[] {
    return LANGUAGE_CODES.filter((language) => this.counts(room)[language] > 0);
  }

  private listenerTotal(room: Room): number {
    return Object.values(this.counts(room)).reduce((sum, count) => sum + count, 0);
  }

  private counts(room: Room): Record<LanguageCode, number> {
    const counts = emptyCounts();
    for (const member of room.ui.values()) {
      if (member.role === "student" && member.language) counts[member.language] += 1;
    }
    for (const leg of room.phones.values()) {
      if (leg.role === "student") counts[leg.language] += 1;
    }
    return counts;
  }

  private recipients(room: Room): { phone: string; language: LanguageCode }[] {
    const seen = new Set<string>();
    const list: { phone: string; language: LanguageCode }[] = [];
    const add = (phone: string | undefined, language: LanguageCode | null) => {
      if (!phone || !language) return;
      const normalized = normalizeE164(phone);
      if (!isE164(normalized) || seen.has(normalized)) return;
      seen.add(normalized);
      list.push({ phone: normalized, language });
    };
    for (const member of room.ui.values()) add(member.phone, member.language ?? "en");
    for (const leg of room.phones.values()) add(leg.from, leg.language);
    return list;
  }

  private fanoutAudio(room: Room, language: LanguageCode, pcm: Int16Array, sampleRate: number): void {
    const payloads = telephonyPayloads(pcm, sampleRate);
    for (const leg of room.phones.values()) {
      if (leg.role !== "student" || leg.language !== language) continue;
      for (const payload of payloads) leg.sendMulaw(payload);
    }
    const pcm16 = pcm16ToBase64(pcm);
    for (const member of room.ui.values()) {
      if (member.role !== "student" || member.language !== language) continue;
      member.send({ type: "audio", language, pcm16, sampleRate });
    }
  }

  private broadcast(room: Room, event: ServerEvent): void {
    for (const member of room.ui.values()) member.send(event);
  }

  private snapshot(room: Room): ClassSnapshot {
    return {
      code: room.code,
      title: room.title,
      status: room.status,
      startedAt: room.startedAt,
      endedAt: room.endedAt,
      partial: room.partial,
      lines: room.lines,
      questions: room.questions,
      counts: this.counts(room),
      phoneNumber: this.config.twilio.number || null,
      joinPath: `/join/${room.code}`,
      recap: room.recap,
    };
  }
}

export function languageOf(value: string | undefined, fallback: LanguageCode = "en"): LanguageCode {
  return value && isLanguageCode(value) ? value : fallback;
}
