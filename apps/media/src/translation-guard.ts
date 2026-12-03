const META =
  /\b(i['’]?m ready|i am ready|ready to translate|here(?:'s| is) the translation|translation:|as an ai|let me translate|i can translate|sure,|certainly,|of course,|happy to help|nothing to translate)\b/i;

const ENGLISH_WORDS = new Set(
  "the a an to of and is are was were be been being i i'm im you your we they it this that ready translate translation here sure yes okay".split(
    " ",
  ),
);

const TARGET_HINTS: Record<string, RegExp> = {
  fr: /[àâæçéèêëîïôùûüœ]|\b(le|la|les|des|une|un|est|et|vous|je|dans|pour|avec|fleurs|miel|abeilles|nectar)\b/i,
  es: /[áéíóúñ¿¡]|\b(el|la|los|las|una|un|es|y|que|en|con|flores|miel|abejas|néctar)\b/i,
  yo: /[ẹọṣáéíóúàèìòùń]|\b(óyin|oyin|òdòdò|néktà|wọ́n|àwọn)\b/i,
  ha: /[ƙɗɓ]|\b(zuma|nektar|furanni|suna|da|zuwa)\b/i,
  sw: /\b(asali|nyuki|maua|nekta|na|kwa|hadi|wanabeba)\b/i,
};

/** Keep a translation only when it is the target-language speech itself. */
export function sanitizeTranslation(source: string, targetLanguage: string, output: string): string {
  const text = output
    .trim()
    .replace(/^["“”']+|["“”']+$/g, "")
    .replace(/^here(?:'s| is) the translation\s*:?\s*/i, "")
    .replace(/^(translation|traduction|traducción)\s*:\s*/i, "")
    .trim();
  if (!text || META.test(text)) return "";
  const sameAsSource = normalize(text) === normalize(source);
  if (sameAsSource && targetLanguage !== source) return "";
  if (targetLanguage !== "en" && looksEnglish(text) && !hasTargetSignal(targetLanguage, text)) return "";
  return text;
}

function normalize(value: string): string {
  return value.toLowerCase().replace(/[^\p{L}\p{N}\s]/gu, "").replace(/\s+/g, " ").trim();
}

function looksEnglish(text: string): boolean {
  const words = text.toLowerCase().split(/[^\p{L}\p{N}']+/u).filter(Boolean);
  if (words.length === 0) return false;
  const english = words.filter((word) => ENGLISH_WORDS.has(word)).length;
  return english / words.length >= 0.5;
}

function hasTargetSignal(language: string, text: string): boolean {
  const hint = TARGET_HINTS[language];
  return hint ? hint.test(text) : true;
}
