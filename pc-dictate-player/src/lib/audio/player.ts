export class AudioPlayer {
  private audio = new Audio();
  private onTimeUpdate: ((seconds: number) => void) | null = null;
  private onEnded: (() => void) | null = null;
  private onPlayStateChange: ((playing: boolean) => void) | null = null;

  constructor() {
    this.audio.addEventListener("timeupdate", () => {
      this.onTimeUpdate?.(this.audio.currentTime);
    });
    this.audio.addEventListener("ended", () => {
      this.onPlayStateChange?.(false);
      this.onEnded?.();
    });
    this.audio.addEventListener("play", () => this.onPlayStateChange?.(true));
    this.audio.addEventListener("pause", () => {
      if (!this.audio.ended) this.onPlayStateChange?.(false);
    });
  }

  setCallbacks(callbacks: {
    onTimeUpdate?: (seconds: number) => void;
    onEnded?: () => void;
    onPlayStateChange?: (playing: boolean) => void;
  }): void {
    this.onTimeUpdate = callbacks.onTimeUpdate ?? null;
    this.onEnded = callbacks.onEnded ?? null;
    this.onPlayStateChange = callbacks.onPlayStateChange ?? null;
  }

  load(url: string): void {
    this.audio.pause();
    this.audio.src = url;
    this.audio.load();
  }

  async play(): Promise<void> {
    await this.audio.play();
  }

  pause(): void {
    this.audio.pause();
  }

  seek(seconds: number): void {
    if (!Number.isFinite(this.audio.duration)) return;
    this.audio.currentTime = Math.max(0, Math.min(seconds, this.audio.duration));
  }

  seekBy(deltaSeconds: number): void {
    this.seek(this.audio.currentTime + deltaSeconds);
  }

  getCurrentTime(): number {
    return this.audio.currentTime;
  }

  getDuration(): number {
    return Number.isFinite(this.audio.duration) ? this.audio.duration : 0;
  }

  stop(): void {
    this.audio.pause();
    this.audio.currentTime = 0;
  }

  destroy(): void {
    this.audio.pause();
    this.audio.src = "";
  }
}
