const TARGET_RATE = 16_000;

export type MicCapture = {
  stop: () => void;
};

/**
 * Capture the teacher microphone and hand 16 kHz PCM to the media socket.
 * The studio used to open only a control channel, so a live class had a room
 * and no audio.
 */
export async function startTeacherMic(onPcm: (pcm16: Int16Array, sampleRate: number) => void): Promise<MicCapture> {
  if (!navigator.mediaDevices?.getUserMedia) {
    throw new Error("This browser cannot use the microphone.");
  }
  const stream = await navigator.mediaDevices.getUserMedia({
    audio: { echoCancellation: true, noiseSuppression: true, channelCount: 1 },
    video: false,
  });
  const context = new AudioContext();
  const source = context.createMediaStreamSource(stream);
  const processor = context.createScriptProcessor(4096, 1, 1);
  const silent = context.createGain();
  silent.gain.value = 0;
  processor.onaudioprocess = (event) => {
    const input = event.inputBuffer.getChannelData(0);
    const pcm = downsampleTo16k(input, context.sampleRate);
    if (pcm.length > 0) onPcm(pcm, TARGET_RATE);
  };
  source.connect(processor);
  processor.connect(silent);
  silent.connect(context.destination);
  if (context.state === "suspended") await context.resume();
  return {
    stop() {
      processor.onaudioprocess = null;
      processor.disconnect();
      source.disconnect();
      silent.disconnect();
      stream.getTracks().forEach((track) => track.stop());
      void context.close();
    },
  };
}

export function pcm16ToBase64(pcm: Int16Array): string {
  const bytes = new Uint8Array(pcm.buffer, pcm.byteOffset, pcm.byteLength);
  let binary = "";
  for (let i = 0; i < bytes.length; i += 1) binary += String.fromCharCode(bytes[i] ?? 0);
  return btoa(binary);
}

function downsampleTo16k(input: Float32Array, sampleRate: number): Int16Array {
  if (sampleRate === TARGET_RATE) return floatToPcm(input);
  const ratio = sampleRate / TARGET_RATE;
  const length = Math.floor(input.length / ratio);
  const out = new Int16Array(length);
  for (let i = 0; i < length; i += 1) {
    const start = Math.floor(i * ratio);
    const end = Math.min(input.length, Math.floor((i + 1) * ratio));
    let sum = 0;
    for (let j = start; j < end; j += 1) sum += input[j] ?? 0;
    out[i] = floatSample(sum / Math.max(1, end - start));
  }
  return out;
}

function floatToPcm(input: Float32Array): Int16Array {
  const out = new Int16Array(input.length);
  for (let i = 0; i < input.length; i += 1) out[i] = floatSample(input[i] ?? 0);
  return out;
}

function floatSample(value: number): number {
  const clamped = Math.max(-1, Math.min(1, value));
  return clamped < 0 ? Math.round(clamped * 0x8000) : Math.round(clamped * 0x7fff);
}
