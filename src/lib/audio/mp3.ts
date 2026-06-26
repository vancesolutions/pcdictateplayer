import lameAllJs from "lamejs/lame.all.js?raw";

export const RECORDING_SAMPLE_RATE = 22050;
export const RECORDING_BITRATE_KBPS = 96;
export const RECORDING_CHANNELS = 1;

type Lamejs = {
  Mp3Encoder: new (
    channels: number,
    sampleRate: number,
    kbps: number,
  ) => {
    encodeBuffer: (samples: Int16Array) => Int8Array;
    flush: () => Int8Array;
  };
};

let cachedLamejs: Lamejs | null = null;

function getLamejs(): Lamejs {
  if (cachedLamejs) return cachedLamejs;

  const factory = new Function(`${lameAllJs}\nreturn lamejs;`) as () => Lamejs;
  const lamejs = factory();
  if (typeof lamejs?.Mp3Encoder !== "function") {
    throw new Error("Failed to initialize MP3 encoder");
  }

  cachedLamejs = lamejs;
  return lamejs;
}

function resample(
  input: Float32Array,
  inputRate: number,
  outputRate: number,
): Float32Array {
  if (input.length === 0) return new Float32Array(0);
  if (inputRate === outputRate) return input;

  const ratio = inputRate / outputRate;
  const outputLength = Math.max(1, Math.floor(input.length / ratio));
  const output = new Float32Array(outputLength);

  for (let i = 0; i < outputLength; i++) {
    const srcIndex = i * ratio;
    const idx = Math.floor(srcIndex);
    const frac = srcIndex - idx;
    const a = input[idx] ?? 0;
    const b = input[idx + 1] ?? a;
    output[i] = a + (b - a) * frac;
  }

  return output;
}

function floatTo16BitMono(input: Float32Array): Int16Array {
  const output = new Int16Array(input.length);
  for (let i = 0; i < input.length; i++) {
    const sample = Math.max(-1, Math.min(1, input[i]));
    output[i] = sample < 0 ? sample * 0x8000 : sample * 0x7fff;
  }
  return output;
}

export function encodePcmToMp3Buffer(
  pcm: Float32Array,
  sourceSampleRate: number,
): ArrayBuffer {
  if (pcm.length === 0) {
    throw new Error("No audio was captured. Check microphone permissions and try again.");
  }

  const lamejs = getLamejs();
  const resampled = resample(pcm, sourceSampleRate, RECORDING_SAMPLE_RATE);
  const samples = floatTo16BitMono(resampled);

  const encoder = new lamejs.Mp3Encoder(
    RECORDING_CHANNELS,
    RECORDING_SAMPLE_RATE,
    RECORDING_BITRATE_KBPS,
  );

  const blockSize = 1152;
  const mp3Parts: Uint8Array[] = [];

  for (let i = 0; i < samples.length; i += blockSize) {
    const chunk = samples.subarray(i, i + blockSize);
    const encoded = encoder.encodeBuffer(chunk);
    if (encoded.length > 0) mp3Parts.push(new Uint8Array(encoded));
  }

  const flush = encoder.flush();
  if (flush.length > 0) mp3Parts.push(new Uint8Array(flush));

  const totalLength = mp3Parts.reduce((sum, part) => sum + part.length, 0);
  const output = new Uint8Array(totalLength);
  let offset = 0;
  for (const part of mp3Parts) {
    output.set(part, offset);
    offset += part.length;
  }

  if (output.length === 0) {
    throw new Error("MP3 encoding produced an empty file.");
  }

  return output.buffer;
}
