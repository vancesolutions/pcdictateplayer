import { RECORDING_MIME_TYPE } from "./format";

export type RecorderState = "idle" | "recording" | "paused";

export interface RecordingResult {
  pcm: Float32Array;
  sampleRate: number;
  duration: number;
  mimeType: string;
}

function mergeChunks(chunks: Float32Array[]): Float32Array {
  const totalLength = chunks.reduce((sum, chunk) => sum + chunk.length, 0);
  const merged = new Float32Array(totalLength);
  let offset = 0;
  for (const chunk of chunks) {
    merged.set(chunk, offset);
    offset += chunk.length;
  }
  return merged;
}

export class AudioRecorder {
  private stream: MediaStream | null = null;
  private audioContext: AudioContext | null = null;
  private analyser: AnalyserNode | null = null;
  private sourceNode: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;
  private pcmChunks: Float32Array[] = [];
  private elapsedBeforePause = 0;
  private segmentStart = 0;

  state: RecorderState = "idle";

  async start(): Promise<void> {
    if (this.state !== "idle") return;

    this.stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
        channelCount: 1,
      },
    });

    this.audioContext = new AudioContext();
    if (this.audioContext.state === "suspended") {
      await this.audioContext.resume();
    }

    this.analyser = this.audioContext.createAnalyser();
    this.analyser.fftSize = 256;
    this.analyser.smoothingTimeConstant = 0.55;

    this.processor = this.audioContext.createScriptProcessor(4096, 1, 1);
    this.silentGain = this.audioContext.createGain();
    this.silentGain.gain.value = 0;

    this.sourceNode = this.audioContext.createMediaStreamSource(this.stream);
    this.sourceNode.connect(this.analyser);
    this.analyser.connect(this.processor);
    this.processor.connect(this.silentGain);
    this.silentGain.connect(this.audioContext.destination);

    this.pcmChunks = [];
    this.processor.onaudioprocess = (event) => {
      if (this.state !== "recording") return;
      const input = event.inputBuffer.getChannelData(0);
      this.pcmChunks.push(new Float32Array(input));
    };

    this.segmentStart = performance.now();
    this.elapsedBeforePause = 0;
    this.state = "recording";
  }

  pause(): void {
    if (this.state !== "recording") return;
    this.elapsedBeforePause += performance.now() - this.segmentStart;
    this.state = "paused";
  }

  resume(): void {
    if (this.state !== "paused") return;
    this.segmentStart = performance.now();
    this.state = "recording";
  }

  getElapsedSeconds(): number {
    if (this.state === "idle") return 0;
    const elapsedMs =
      this.state === "recording"
        ? this.elapsedBeforePause + (performance.now() - this.segmentStart)
        : this.elapsedBeforePause;
    return Math.floor(elapsedMs / 1000);
  }

  getVuLevels(barCount: number): number[] {
    if (!this.analyser || this.state !== "recording") {
      return Array(barCount).fill(0);
    }

    const data = new Uint8Array(this.analyser.frequencyBinCount);
    this.analyser.getByteFrequencyData(data);

    const barSize = Math.max(1, Math.floor(data.length / barCount));
    const levels: number[] = [];

    for (let i = 0; i < barCount; i++) {
      let sum = 0;
      const start = i * barSize;
      const end = Math.min(start + barSize, data.length);
      for (let j = start; j < end; j++) sum += data[j];
      levels.push(((sum / (end - start)) / 255) * 100);
    }

    return levels;
  }

  async stop(): Promise<RecordingResult> {
    if (this.state === "idle") throw new Error("Not recording");

    const duration = Math.max(1, this.getElapsedSeconds());
    const sampleRate = this.audioContext?.sampleRate ?? 48000;
    const pcm = mergeChunks(this.pcmChunks);

    this.cleanup();
    this.state = "idle";
    return { pcm, sampleRate, duration, mimeType: RECORDING_MIME_TYPE };
  }

  private cleanup(): void {
    if (this.processor) this.processor.onaudioprocess = null;
    this.processor?.disconnect();
    this.silentGain?.disconnect();
    this.sourceNode?.disconnect();
    this.analyser?.disconnect();
    this.stream?.getTracks().forEach((track) => track.stop());
    void this.audioContext?.close();

    this.stream = null;
    this.audioContext = null;
    this.analyser = null;
    this.sourceNode = null;
    this.processor = null;
    this.silentGain = null;
    this.pcmChunks = [];
    this.elapsedBeforePause = 0;
  }
}
