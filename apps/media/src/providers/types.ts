export type SttHandlers = {
  /** BCP-47 or ISO code. Use "auto" so Scribe detects the teacher's language. */
  language: string;
  onPartial: (text: string, languageCode?: string) => void;
  onCommitted: (text: string, languageCode?: string) => void;
  onError?: (error: Error) => void;
};

export type SttSession = {
  sendPcm: (pcm: Int16Array, sampleRate: number) => void;
  commit: () => void;
  close: () => void;
};

export type SttProvider = {
  open: (handlers: SttHandlers) => SttSession;
};

export type TtsRequest = {
  text: string;
  language: string;
  voiceId: string;
  onChunk?: (pcm16: Int16Array, sampleRate: number) => void;
};

export type TtsResult = {
  pcm16: Int16Array;
  sampleRate: number;
};

export type TtsProvider = {
  synthesize: (request: TtsRequest) => Promise<TtsResult>;
  close?: () => void;
};

export type Translator = {
  translate: (text: string, source: string, target: string) => Promise<string>;
  summarize: (transcript: string, language: string) => Promise<string>;
};
