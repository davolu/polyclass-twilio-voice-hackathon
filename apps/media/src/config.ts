export type Mode = "mock" | "live";

export type LlmProvider = "anthropic" | "gemini" | "openai";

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
  llmProvider: LlmProvider;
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
  const llmProvider = resolveLlmProvider(env);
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
    llmProvider,
    llmApiKey: llmKeyFor(llmProvider, env),
    llmBaseUrl: llmBaseUrlFor(llmProvider, env),
    llmModel: trim(env.LLM_MODEL) || defaultLlmModel(llmProvider),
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
  if (!config.llmApiKey) missing.push(requiredLlmKey(config.llmProvider));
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

const ALWAYS_ALLOWED_ORIGINS = ["https://polyclass.vercel.app"];

/** Browser studio sockets. WEB_ORIGIN may be a comma-separated list. */
export function originAllowed(origin: string | undefined, allowed: string): boolean {
  if (!origin) return true;
  const permitted = new Set(
    [...allowed.split(","), ...ALWAYS_ALLOWED_ORIGINS].map((item) => item.trim()).filter(Boolean),
  );
  if (permitted.has(origin)) return true;
  try {
    const host = new URL(origin).hostname;
    return host === "localhost" || host === "127.0.0.1";
  } catch {
    return false;
  }
}

/**
 * An explicit LLM_PROVIDER wins. With no provider set, an Anthropic key selects
 * Claude. Otherwise the classroom stays on Gemini's OpenAI-compatible endpoint.
 */
export function resolveLlmProvider(env: NodeJS.ProcessEnv): LlmProvider {
  const explicit = trim(env.LLM_PROVIDER).toLowerCase();
  if (explicit === "anthropic" || explicit === "gemini" || explicit === "openai") return explicit;
  if (trim(env.ANTHROPIC_API_KEY)) return "anthropic";
  return "gemini";
}

export function defaultLlmModel(provider: LlmProvider): string {
  if (provider === "anthropic") return "claude-haiku-4-5";
  if (provider === "openai") return "gpt-4o-mini";
  return "gemini-2.5-flash";
}

export function requiredLlmKey(provider: LlmProvider): string {
  if (provider === "anthropic") return "ANTHROPIC_API_KEY";
  if (provider === "openai") return "OPENAI_API_KEY or LLM_API_KEY";
  return "GEMINI_API_KEY or LLM_API_KEY";
}

function llmKeyFor(provider: LlmProvider, env: NodeJS.ProcessEnv): string {
  if (provider === "anthropic") return trim(env.ANTHROPIC_API_KEY);
  if (provider === "openai") return trim(env.OPENAI_API_KEY) || trim(env.LLM_API_KEY);
  return trim(env.GEMINI_API_KEY) || trim(env.LLM_API_KEY);
}

function llmBaseUrlFor(provider: LlmProvider, env: NodeJS.ProcessEnv): string {
  const configured = trim(env.LLM_BASE_URL);
  if (provider === "anthropic") return (configured || "https://api.anthropic.com").replace(/\/$/, "");
  if (configured) return configured;
  if (provider === "openai") return "https://api.openai.com/v1/";
  return "https://generativelanguage.googleapis.com/v1beta/openai/";
}
