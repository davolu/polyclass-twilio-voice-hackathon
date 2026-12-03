const STRONG = new Set([".", "!", "?"]);
const WEAK = new Set([",", ":", ";"]);

export type ChunkOptions = {
  /** Weak breaks (comma, colon, semicolon) are kept until a clause has this many words. */
  minWords?: number;
  /** Force a cut once the unfinished buffer reaches this many words, so a long clause cannot stall the room. */
  maxWords?: number;
};

export function countWords(text: string): number {
  const trimmed = text.trim();
  if (!trimmed) return 0;
  return trimmed.split(/\s+/).length;
}

/**
 * Pull finished clauses out of a growing transcript.
 * Strong punctuation always closes a clause. A comma closes one only after
 * `minWords`, which keeps "Good morning, everyone." together when the comma
 * is still too early to speak on its own.
 * Target: one clause is enough for a 1.5–2.5s mouth-to-ear budget.
 */
export function splitReadyClauses(
  input: string,
  options: ChunkOptions = {},
): { ready: string[]; rest: string } {
  const minWords = options.minWords ?? 4;
  const maxWords = options.maxWords ?? 18;
  let rest = input.replace(/\s+/g, " ").trim();
  const ready: string[] = [];

  while (rest) {
    let cut = -1;
    for (let i = 0; i < rest.length; i += 1) {
      const ch = rest[i] ?? "";
      if (!STRONG.has(ch) && !WEAK.has(ch)) continue;
      const words = countWords(rest.slice(0, i + 1));
      if (STRONG.has(ch) && words >= 1) {
        cut = i;
        break;
      }
      if (WEAK.has(ch) && words >= minWords) {
        cut = i;
        break;
      }
    }

    if (cut >= 0) {
      ready.push(rest.slice(0, cut + 1).trim());
      rest = rest.slice(cut + 1).trim();
      continue;
    }

    const words = rest.split(/\s+/);
    if (words.length >= maxWords) {
      const head = words.slice(0, maxWords);
      const joined = head.join(" ");
      const comma = joined.lastIndexOf(",");
      if (comma >= 12) {
        ready.push(joined.slice(0, comma + 1).trim());
        const after = joined.slice(comma + 1).trim();
        const tail = words.slice(maxWords).join(" ");
        rest = `${after} ${tail}`.trim();
      } else {
        ready.push(joined);
        rest = words.slice(maxWords).join(" ");
      }
      continue;
    }

    break;
  }

  return { ready, rest };
}
