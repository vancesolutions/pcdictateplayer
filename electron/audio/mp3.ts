import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { getLamejs } = require("./load-lamejs.cjs");

export const RECORDING_SAMPLE_RATE = 22050;
export const RECORDING_BITRATE_KBPS = 96;
export const RECORDING_CHANNELS = 1;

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
): Buffer {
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
  const mp3Parts: Buffer[] = [];

  for (let i = 0; i < samples.length; i += blockSize) {
    const chunk = samples.subarray(i, i + blockSize);
    const encoded = encoder.encodeBuffer(chunk);
    if (encoded.length > 0) mp3Parts.push(Buffer.from(encoded));
  }

  const flush = encoder.flush();
  if (flush.length > 0) mp3Parts.push(Buffer.from(flush));

  const output = Buffer.concat(mp3Parts);
  if (output.length === 0) {
    throw new Error("MP3 encoding produced an empty file.");
  }

  return output;
}
