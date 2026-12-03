import { isLanguageCode, languageByCode } from "@polyclass/shared";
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

  translate(text: string, source: string, target: string): Promise<string> {
    return this.complete([
      { role: "system", content: translationSystem(source, target) },
      { role: "user", content: text },
    ]);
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
  return `You translate live classroom speech from ${label(source)} to ${label(target)}. Return only the words a teacher would speak. Keep names, numbers, and tone. Do not add quotes, labels, or notes.`;
}

export function summarySystem(language: string): string {
  return `Write a class recap in ${label(language)}. Two short sentences, then three key points on separate lines starting with a hyphen. Plain text, under 420 characters. No title.`;
}
