import { lookupLectureLine, SAMPLE_QUESTIONS, SUMMARIES } from "./lecture";
import type { LanguageCode } from "./languages";
import { isLanguageCode } from "./languages";
import { normalizeLine } from "./lecture";

export function mockTranslate(text: string, source: string, target: string): string {
  const trimmed = text.trim();
  if (!trimmed) return "";
  if (source === target) return trimmed;
  if (!isLanguageCode(target)) return trimmed;

  if (source === "en") {
    const line = lookupLectureLine(trimmed);
    if (line && target !== "en") return line[target];
  }

  if (target === "en" && isLanguageCode(source) && source !== "en") {
    const sample = SAMPLE_QUESTIONS[source];
    if (sample && normalizeLine(sample.original) === normalizeLine(trimmed)) {
      return sample.english;
    }
  }

  return trimmed;
}

export function mockSummarize(_transcript: string, language: string): string {
  if (isLanguageCode(language)) return SUMMARIES[language];
  return SUMMARIES.en;
}

export function sampleQuestion(language: LanguageCode): { original: string; english: string } {
  if (language === "en") {
    return {
      original: "Can the vaccine make you sick?",
      english: "Can the vaccine make you sick?",
    };
  }
  return SAMPLE_QUESTIONS[language];
}
