export const LANGUAGE_CODES = ["en", "fr", "es", "yo", "ha", "sw"] as const;

export type LanguageCode = (typeof LANGUAGE_CODES)[number];

export type Language = {
  code: LanguageCode;
  /** English name, used in the teacher studio. */
  name: string;
  /** Name in the language itself, used on the join screen. */
  nativeName: string;
  /** BCP-47 tag for browser speech and Twilio. */
  bcp47: string;
  /** DTMF digit a caller presses during Conversation Relay. */
  digit: string;
  /** Spoken aliases, compared after accents are stripped. */
  aliases: string[];
  /** English audio is forwarded as-is. Other languages are translated and resynthesized. */
  passthrough: boolean;
};

export const LANGUAGES: readonly Language[] = [
  {
    code: "en",
    name: "English",
    nativeName: "English",
    bcp47: "en-US",
    digit: "6",
    aliases: ["english", "ingles"],
    passthrough: true,
  },
  {
    code: "fr",
    name: "French",
    nativeName: "Français",
    bcp47: "fr-FR",
    digit: "1",
    aliases: ["french", "francais"],
    passthrough: false,
  },
  {
    code: "es",
    name: "Spanish",
    nativeName: "Español",
    bcp47: "es-ES",
    digit: "2",
    aliases: ["spanish", "espanol"],
    passthrough: false,
  },
  {
    code: "yo",
    name: "Yoruba",
    nativeName: "Yorùbá",
    bcp47: "yo-NG",
    digit: "3",
    aliases: ["yoruba", "yorùbá"],
    passthrough: false,
  },
  {
    code: "ha",
    name: "Hausa",
    nativeName: "Hausa",
    bcp47: "ha-NG",
    digit: "4",
    aliases: ["hausa"],
    passthrough: false,
  },
  {
    code: "sw",
    name: "Swahili",
    nativeName: "Kiswahili",
    bcp47: "sw-KE",
    digit: "5",
    aliases: ["swahili", "kiswahili"],
    passthrough: false,
  },
];

const BY_CODE = new Map(LANGUAGES.map((language) => [language.code, language]));

export function isLanguageCode(value: string): value is LanguageCode {
  return BY_CODE.has(value as LanguageCode);
}

export function languageByCode(code: LanguageCode): Language {
  const language = BY_CODE.get(code);
  if (!language) {
    throw new Error(`Unknown language: ${code}`);
  }
  return language;
}

export function emptyCounts(): Record<LanguageCode, number> {
  return { en: 0, fr: 0, es: 0, yo: 0, ha: 0, sw: 0 };
}

/** Strip accents so "français" and "francais" match the same alias. */
export function foldSpeech(value: string): string {
  return value
    .toLowerCase()
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[^a-z0-9\s]/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

export type DialChoice =
  | { role: "teacher" }
  | { role: "student"; language: LanguageCode };

/**
 * Map a keypad press or a short spoken answer from Conversation Relay
 * onto a classroom role. Digit 9, or the word "teacher", starts the lecture leg.
 */
export function languageFromDialInput(input: {
  digit?: string;
  speech?: string;
}): DialChoice | null {
  const digit = input.digit?.trim();
  if (digit === "9") return { role: "teacher" };
  if (digit) {
    const match = LANGUAGES.find((language) => language.digit === digit);
    if (match) return { role: "student", language: match.code };
  }

  const speech = foldSpeech(input.speech ?? "");
  if (!speech) return null;
  if (/\bteacher\b/.test(speech) || /\bi am teaching\b/.test(speech)) {
    return { role: "teacher" };
  }
  for (const language of LANGUAGES) {
    if (language.aliases.some((alias) => speech.includes(foldSpeech(alias)))) {
      return { role: "student", language: language.code };
    }
  }
  return null;
}
