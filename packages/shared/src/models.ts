/**
 * Speech model ids checked against ElevenLabs docs on 3 Dec 2026:
 * https://elevenlabs.io/docs/overview/models
 *
 * Eleven v4 Turbo (`eleven_v4_turbo`) is the realtime Text-to-Dialogue model
 * (~100ms median). Its published language list includes English, French,
 * Spanish, Hausa, and Swahili. Yoruba (`yo`) is not on that list.
 *
 * Yoruba is published for Eleven v3 and Eleven v3 Conversational
 * (`eleven_v3_conversational`, ~165ms, the Text-to-Dialogue WebSocket default).
 * Polyclass therefore synthesizes Yoruba on v3 Conversational and every other
 * classroom language on v4 Turbo.
 *
 * Scribe realtime (`scribe_v2_realtime`) is the streaming STT model the lecture
 * pipeline opens. `scribe_v3_live` is the documented successor and can be
 * selected with ELEVENLABS_STT_MODEL.
 */
export const TTS_MODEL_V4_TURBO = "eleven_v4_turbo";
export const TTS_MODEL_V3_CONVERSATIONAL = "eleven_v3_conversational";
export const STT_MODEL_SCRIBE_REALTIME = "scribe_v2_realtime";

export const SCRIBE_REALTIME_URL = "wss://api.elevenlabs.io/v1/speech-to-text/realtime";
export const TEXT_TO_DIALOGUE_URL = "wss://api.elevenlabs.io/v1/text-to-dialogue/stream-input";

/** PCM returned by the dialogue socket. Twilio listeners are resampled to 8 kHz μ-law. */
export const TTS_OUTPUT_FORMAT = "pcm_16000";
export const TTS_SAMPLE_RATE = 16_000;

export function ttsModelForLanguage(
  language: string,
  overrides?: { defaultModel?: string; yorubaModel?: string },
): string {
  if (language === "yo") {
    return overrides?.yorubaModel || TTS_MODEL_V3_CONVERSATIONAL;
  }
  return overrides?.defaultModel || TTS_MODEL_V4_TURBO;
}
