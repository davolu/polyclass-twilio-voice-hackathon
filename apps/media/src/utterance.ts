import type { LanguageCode } from "@polyclass/shared";

const SPOKEN: Record<string, LanguageCode> = {
  en: "en",
  eng: "en",
  english: "en",
  fr: "fr",
  fra: "fr",
  fre: "fr",
  french: "fr",
  es: "es",
  spa: "es",
  spanish: "es",
  yo: "yo",
  yor: "yo",
  yoruba: "yo",
  ha: "ha",
  hau: "ha",
  hausa: "ha",
  sw: "sw",
  swa: "sw",
  swahili: "sw",
};

/** Map a Scribe language_code (ISO 639-1 or 639-3) onto a classroom language. */
export function normalizeSpokenLanguage(code: string | undefined | null): LanguageCode {
  if (!code) return "en";
  const key = code.toLowerCase().split("-")[0] ?? "";
  return SPOKEN[key] ?? "en";
}

const NOISE = /^(uh+|um+|ah+|er+|hmm+|oh|ok|okay|yeah|yes|no)\.?$/i;

/** Drop empty, filler, and one-word noise. Real clauses have at least a few letters. */
export function isSpeakable(text: string): boolean {
  const trimmed = text.replace(/\s+/g, " ").trim();
  if (!trimmed || NOISE.test(trimmed)) return false;
  const words = trimmed.split(" ").filter(Boolean);
  if (words.length < 2 && trimmed.replace(/[^\p{L}\p{N}]/gu, "").length < 8) return false;
  return true;
}

/**
 * Scribe often commits a growing transcript: "many", then "many, many".
 * Only the unseen suffix is returned, and an exact repeat is dropped.
 */
export class UtteranceCursor {
  private spoken = "";

  take(committed: string): string {
    const text = committed.replace(/\s+/g, " ").trim();
    if (!text) return "";
    const spoken = this.spoken;
    let next = "";
    if (!spoken) next = text;
    else if (text === spoken || spoken.endsWith(text) || spoken.includes(text)) next = "";
    else if (text.startsWith(spoken)) next = text.slice(spoken.length).replace(/^[\s,;:.-]+/, "").trim();
    else next = text;

    const advanced = !spoken || text.startsWith(spoken) ? text : `${spoken} ${text}`.trim();
    if (!next || !isSpeakable(next)) {
      if (advanced.length >= spoken.length) this.spoken = advanced;
      return "";
    }
    this.spoken = advanced;
    return next;
  }
}
