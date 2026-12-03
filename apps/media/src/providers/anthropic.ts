import { isSpeakable } from "../utterance.js";
import { sanitizeTranslation } from "../translation-guard.js";
import type { Translator } from "./types.js";
import { summarySystem, translationSystem } from "./llm.js";

/**
 * Claude Haiku 4.5 on the Messages API.
 * https://platform.claude.com/docs/en/models/haiku-4-5/overview
 *
 * `claude-haiku-4-5` is the Claude API alias. It resolves to the pinned
 * snapshot `claude-haiku-4-5-20251001`. Streaming is `stream: true` on
 * POST /v1/messages, with `anthropic-version: 2026-10-21`.
 * https://platform.claude.com/docs/en/build-with-claude/streaming
 */
export const ANTHROPIC_DEFAULT_MODEL = "claude-haiku-4-5";
export const ANTHROPIC_HAIKU_SNAPSHOT = "claude-haiku-4-5-20251001";
export const ANTHROPIC_VERSION = "2026-10-21";

type AnthropicEvent = {
  type?: string;
  delta?: { type?: string; text?: string };
  error?: { message?: string };
};

export class AnthropicTranslator implements Translator {
  constructor(
    private readonly options: {
      apiKey: string;
      model?: string;
      baseUrl?: string;
      fetchImpl?: typeof fetch;
    },
  ) {}

  async translate(text: string, source: string, target: string): Promise<string> {
    if (!isSpeakable(text)) return "";
    const raw = await this.complete(translationSystem(source, target), text);
    return sanitizeTranslation(source, target, raw);
  }

  async summarize(transcript: string, language: string): Promise<string> {
    const text = await this.complete(summarySystem(language), transcript || "The class just ended.");
    if (!text) throw new Error("Anthropic returned an empty completion");
    return text;
  }

  private async complete(system: string, user: string): Promise<string> {
    const base = (this.options.baseUrl || "https://api.anthropic.com").replace(/\/$/, "");
    const response = await (this.options.fetchImpl ?? fetch)(`${base}/v1/messages`, {
      method: "POST",
      headers: {
        "x-api-key": this.options.apiKey,
        "anthropic-version": ANTHROPIC_VERSION,
        "content-type": "application/json",
      },
      body: JSON.stringify({
        model: this.options.model || ANTHROPIC_DEFAULT_MODEL,
        max_tokens: 1024,
        system,
        messages: [{ role: "user", content: user }],
        stream: true,
      }),
    });
    if (!response.ok) {
      const detail = await response.text();
      throw new Error(`Anthropic ${response.status}: ${detail.slice(0, 280)}`);
    }
    if (!response.body) throw new Error("Anthropic returned an empty stream");
    return (await readAnthropicStream(response.body)).trim();
  }
}

/** Concatenate `text_delta` events from a Messages API SSE stream. */
export async function readAnthropicStream(body: ReadableStream<Uint8Array>): Promise<string> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let pending = "";
  let text = "";
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    pending += decoder.decode(chunk.value, { stream: true });
    const lines = pending.split("\n");
    pending = lines.pop() ?? "";
    for (const line of lines) text += textFromSseLine(line);
  }
  if (pending) text += textFromSseLine(pending);
  return text;
}

function textFromSseLine(line: string): string {
  const trimmed = line.trim();
  if (!trimmed.startsWith("data:")) return "";
  const data = trimmed.slice(5).trim();
  if (!data || data === "[DONE]") return "";
  let event: AnthropicEvent;
  try {
    event = JSON.parse(data) as AnthropicEvent;
  } catch {
    return "";
  }
  if (event.type === "error") {
    throw new Error(event.error?.message || "Anthropic stream error");
  }
  if (event.type === "content_block_delta" && event.delta?.type === "text_delta") {
    return event.delta.text ?? "";
  }
  return "";
}
