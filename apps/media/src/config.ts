export type Mode = "mock" | "live";

export type MediaConfig = {
  mode: Mode;
  port: number;
  publicBaseUrl: string;
  webOrigin: string;
  elevenKey: string;
  voiceId: string;
  sttModel: string;
  ttsModel: string;
  yorubaTtsModel: string;
  llmApiKey: string;
  llmBaseUrl: string;
  llmModel: string;
  twilio: {
    accountSid: string;
    authToken: string;
    apiKey: string;
    apiSecret: string;
    number: string;
  };
};

function trim(value: string | undefined): string {
  return value?.trim() ?? "";
}

export function loadConfig(env: NodeJS.ProcessEnv = process.env): MediaConfig {
  const mode: Mode = env.POLYCLASS_MODE === "live" ? "live" : "mock";
  const port = Number(env.PORT ?? 8787);
  const publicBaseUrl = trim(env.PUBLIC_BASE_URL) || `http://localhost:${port}`;
  const llmKey = trim(env.LLM_API_KEY) || trim(env.GEMINI_API_KEY) || trim(env.OPENAI_API_KEY);
  const provider = trim(env.LLM_PROVIDER) || "gemini";
  const defaultBase =
    provider === "openai"
      ? "https://api.openai.com/v1/"
      : "https://generativelanguage.googleapis.com/v1beta/openai/";
  return {
    mode,
    port,
    publicBaseUrl: publicBaseUrl.replace(/\/$/, ""),
    webOrigin: trim(env.WEB_ORIGIN) || "http://localhost:3000",
    elevenKey: trim(env.ELEVENLABS_API_KEY),
    voiceId: trim(env.ELEVENLABS_VOICE_ID),
    sttModel: trim(env.ELEVENLABS_STT_MODEL) || "scribe_v2_realtime",
    ttsModel: trim(env.ELEVENLABS_TTS_MODEL) || "eleven_v4_turbo",
    yorubaTtsModel: trim(env.ELEVENLABS_TTS_MODEL_YORUBA) || "eleven_v3_conversational",
    llmApiKey: llmKey,
    llmBaseUrl: trim(env.LLM_BASE_URL) || defaultBase,
    llmModel: trim(env.LLM_MODEL) || (provider === "openai" ? "gpt-4o-mini" : "gemini-2.5-flash"),
    twilio: {
      accountSid: trim(env.TWILIO_ACCOUNT_SID),
      authToken: trim(env.TWILIO_AUTH_TOKEN),
      apiKey: trim(env.TWILIO_API_KEY),
      apiSecret: trim(env.TWILIO_API_SECRET),
      number: trim(env.TWILIO_NUMBER),
    },
  };
}

export function missingLiveEnv(config: MediaConfig): string[] {
  const missing: string[] = [];
  if (!config.elevenKey) missing.push("ELEVENLABS_API_KEY");
  if (!config.voiceId) missing.push("ELEVENLABS_VOICE_ID");
  if (!config.llmApiKey) missing.push("LLM_API_KEY or GEMINI_API_KEY");
  if (!config.twilio.accountSid) missing.push("TWILIO_ACCOUNT_SID");
  if (!config.twilio.authToken) missing.push("TWILIO_AUTH_TOKEN");
  if (!config.twilio.number) missing.push("TWILIO_NUMBER");
  if (!config.publicBaseUrl.startsWith("https://") && !config.publicBaseUrl.includes("localhost")) {
    missing.push("PUBLIC_BASE_URL (https URL of this media server)");
  }
  return missing;
}

export function wsBase(config: MediaConfig): string {
  return config.publicBaseUrl.replace(/^http/, "ws");
}
