import type { LanguageCode } from "./languages";
import { languageByCode } from "./languages";

const SMS_LIMIT = 480;

export function buildSmsBody(language: LanguageCode, summary: string): string {
  const name = languageByCode(language).nativeName;
  const body = `Polyclass recap (${name}): ${summary.trim()}`;
  if (body.length <= SMS_LIMIT) return body;
  return `${body.slice(0, SMS_LIMIT - 1).trimEnd()}…`;
}

export function isE164(value: string): boolean {
  return /^\+[1-9]\d{7,14}$/.test(value.replace(/[\s()-]/g, ""));
}

export function normalizeE164(value: string): string {
  const compact = value.replace(/[\s()-]/g, "");
  return compact.startsWith("+") ? compact : `+${compact}`;
}
