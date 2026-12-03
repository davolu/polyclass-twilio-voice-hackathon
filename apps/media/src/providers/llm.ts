import { isLanguageCode, languageByCode } from "@polyclass/shared";
import { isSpeakable } from "../utterance.js";
import { sanitizeTranslation } from "../translation-guard.js";
import type { Translator } from "./types.js";

type ChatMessage = { role: "system" | "user"; content: string };

type Completion = {
  choices?: { message?: { content?: string | null } }[];
};

/**
 * OpenAI-compatible chat completions.
 * Gemini's default base is https://generativelanguage.googleapis.com/v1beta/openai/
 * (POST .../chat/completions). OpenAI uses https://api.openai.com/v1/.
 */
export class OpenAiCompatibleTranslator implements Translator {
  constructor(
    private readonly options: {
      apiKey: string;
      baseUrl: string;
      model: string;
      fetchImpl?: typeof fetch;
    },
  ) {}

  async translate(text: string, source: string, target: string): Promise<string> {
    if (!isSpeakable(text)) return "";
    const raw = await this.complete([
      { role: "system", content: translationSystem(source, target) },
      { role: "user", content: text },
    ]);
    return sanitizeTranslation(source, target, raw);
  }

  summarize(transcript: string, language: string): Promise<string> {
    return this.complete([
      { role: "system", content: summarySystem(language) },
      { role: "user", content: transcript || "The class just ended." },
    ]);
  }

  private async complete(messages: ChatMessage[]): Promise<string> {
    const base = this.options.baseUrl.endsWith("/") ? this.options.baseUrl : `${this.options.baseUrl}/`;
    const response = await (this.options.fetchImpl ?? fetch)(new URL("chat/completions", base), {
      method: "POST",
      headers: {
        Authorization: `Bearer ${this.options.apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        model: this.options.model,
        temperature: 0.2,
        messages,
      }),
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`LLM ${response.status}: ${detail.slice(0, 280)}`);
    }
    const body = (await response.json()) as Completion;
    const content = body.choices?.[0]?.message?.content?.trim();
    if (!content) throw new Error("LLM returned an empty completion");
    return content;
  }
}

export function label(code: string): string {
  return isLanguageCode(code) ? languageByCode(code).name : code;
}

export function translationSystem(source: string, target: string): string {
  return [
    `Translate the user's classroom speech from ${label(source)} into ${label(target)}.`,
    "Output ONLY the translation in the target language.",
    "No preamble, no English, no commentary, no quotes, and no labels.",
    "If there is nothing to translate, output an empty string.",
  ].join(" ");
}

export function summarySystem(language: string): string {
  return `Write a class recap in ${label(language)}. Two short sentences, then three key points on separate lines starting with a hyphen. Plain text, under 420 characters. No title.`;
}
