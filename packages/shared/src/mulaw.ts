/**
 * ITU G.711 μ-law. Twilio Media Streams uses 8 kHz mono μ-law
 * (`audio/x-mulaw`). ElevenLabs returns 16 kHz PCM, which we downsample
 * before handing it to a phone leg.
 */

const BIAS = 0x84;
const CLIP = 32635;

export function encodeMulawSample(sample: number): number {
  let value = sample < 0 ? -sample : sample;
  let sign = 0;
  if (sample < 0) sign = 0x80;
  if (value > CLIP) value = CLIP;
  value += BIAS;
  let exponent = 7;
  for (let mask = 0x4000; (value & mask) === 0 && exponent > 0; exponent -= 1, mask >>= 1) {
    /* find the highest set bit */
  }
  const mantissa = (value >> (exponent + 3)) & 0x0f;
  return (~(sign | (exponent << 4) | mantissa)) & 0xff;
}

export function decodeMulawSample(mulaw: number): number {
  const value = (~mulaw) & 0xff;
  const sign = value & 0x80;
  const exponent = (value >> 4) & 0x07;
  const mantissa = value & 0x0f;
  let sample = ((mantissa << 3) + BIAS) << exponent;
  sample -= BIAS;
  return sign ? -sample : sample;
}

export function pcm16ToMulaw(pcm: Int16Array): Uint8Array {
  const out = new Uint8Array(pcm.length);
  for (let i = 0; i < pcm.length; i += 1) {
    out[i] = encodeMulawSample(pcm[i] ?? 0);
  }
  return out;
}

export function mulawToPcm16(mulaw: Uint8Array): Int16Array {
  const out = new Int16Array(mulaw.length);
  for (let i = 0; i < mulaw.length; i += 1) {
    out[i] = decodeMulawSample(mulaw[i] ?? 0xff);
  }
  return out;
}

/** 16 kHz → 8 kHz by averaging adjacent samples. */
export function downsampleBy2(pcm: Int16Array): Int16Array {
  const length = Math.floor(pcm.length / 2);
  const out = new Int16Array(length);
  for (let i = 0; i < length; i += 1) {
    const a = pcm[i * 2] ?? 0;
    const b = pcm[i * 2 + 1] ?? a;
    out[i] = (a + b) / 2;
  }
  return out;
}

/** 8 kHz → 16 kHz by repeating each sample. Scribe accepts 8 kHz directly; this is for local preview. */
export function upsampleBy2(pcm: Int16Array): Int16Array {
  const out = new Int16Array(pcm.length * 2);
  for (let i = 0; i < pcm.length; i += 1) {
    const sample = pcm[i] ?? 0;
    out[i * 2] = sample;
    out[i * 2 + 1] = sample;
  }
  return out;
}

/** Twilio plays outbound media in 20 ms frames: 160 μ-law bytes at 8 kHz. */
export function frameMulaw(mulaw: Uint8Array, frameBytes = 160): Uint8Array[] {
  const frames: Uint8Array[] = [];
  for (let offset = 0; offset < mulaw.length; offset += frameBytes) {
    const end = Math.min(offset + frameBytes, mulaw.length);
    if (end - offset === frameBytes) {
      frames.push(mulaw.slice(offset, end));
      continue;
    }
    const padded = new Uint8Array(frameBytes);
    padded.fill(0xff);
    padded.set(mulaw.subarray(offset, end));
    frames.push(padded);
  }
  return frames;
}

/** Build 20 ms Twilio media payloads from 8 kHz or 16 kHz PCM. */
export function telephonyPayloads(pcm: Int16Array, sampleRate: number): string[] {
  const pcm8k = sampleRate > 8000 ? downsampleBy2(pcm) : pcm;
  return frameMulaw(pcm16ToMulaw(pcm8k)).map((frame) => bytesToBase64(frame));
}

export function pcm16ToTwilioPayloads(pcm16k: Int16Array): string[] {
  return telephonyPayloads(pcm16k, 16_000);
}

export function pcm16ToBase64(pcm: Int16Array): string {
  return bytesToBase64(new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength));
}

export function base64ToPcm16(value: string): Int16Array {
  const bytes = base64ToBytes(value);
  const copy = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(copy).set(bytes);
  return new Int16Array(copy);
}

function bytesToBase64(bytes: Uint8Array): string {
  if (typeof Buffer !== "undefined") {
    return Buffer.from(bytes).toString("base64");
  }
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i] ?? 0);
  return btoa(binary);
}

function base64ToBytes(value: string): Uint8Array {
  if (typeof Buffer !== "undefined") {
    return new Uint8Array(Buffer.from(value, "base64"));
  }
  const binary = atob(value);
  const out = new Uint8Array(binary.length);
  for (let i = 0; i < binary.length; i += 1) out[i] = binary.charCodeAt(i);
  return out;
}
