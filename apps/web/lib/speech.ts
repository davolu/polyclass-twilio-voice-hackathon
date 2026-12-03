const spoken = new Set<string>();

export function speakLine(id: string, text: string, bcp47: string): void {
  if (spoken.has(id) || typeof window === "undefined" || !text.trim()) return;
  const synth = window.speechSynthesis;
  if (!synth) return;
  spoken.add(id);
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = bcp47;
  utterance.rate = 1;
  const prefix = bcp47.slice(0, 2).toLowerCase();
  const voice = synth.getVoices().find((item) => item.lang.toLowerCase().startsWith(prefix));
  if (voice) utterance.voice = voice;
  synth.speak(utterance);
}

export function browserCanSpeak(bcp47: string): boolean {
  if (typeof window === "undefined" || !window.speechSynthesis) return false;
  const prefix = bcp47.slice(0, 2).toLowerCase();
  return window.speechSynthesis.getVoices().some((voice) => voice.lang.toLowerCase().startsWith(prefix));
}
