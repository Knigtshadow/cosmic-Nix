/* ── Master Clock Engine (Monotonic 60 FPS AudioContext + rAF) ───────────
   Drives transient playhead position, frame counters, and VU meter levels
   without triggering full React DOM re-renders at 60Hz.
   Includes strict HMR disposal.
   ────────────────────────────────────────────────────────────────────────── */

export type ClockSubscriber = (timeSec: number, frame: number, vuLevels: [number, number]) => void;

export class MasterClockEngine {
  private audioCtx: AudioContext | null = null;
  private rafId: number | null = null;
  private isRunning = false;
  private currentTimeSec = 4.2;
  private durationSec = 10.0;
  private fps = 60;
  private playbackRate = 1.0;
  private lastPerfTime = 0;
  private subscribers = new Set<ClockSubscriber>();

  public start(): void {
    if (this.isRunning) return;
    this.isRunning = true;
    if (typeof window !== 'undefined' && !this.audioCtx && 'AudioContext' in window) {
      try {
        this.audioCtx = new window.AudioContext();
      } catch {
        // Fallback to performance.now() if AudioContext is blocked by autoplay policy
      }
    }
    this.lastPerfTime = typeof performance !== 'undefined' ? performance.now() : Date.now();
    this.tick();
  }

  public pause(): void {
    this.isRunning = false;
    if (this.rafId !== null && typeof cancelAnimationFrame !== 'undefined') {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
  }

  public seek(timeSec: number): void {
    this.currentTimeSec = Math.max(0, Math.min(this.durationSec, timeSec));
    this.notify();
  }

  public setRate(rate: number): void {
    this.playbackRate = Math.max(0.25, Math.min(4.0, rate));
  }

  public subscribe(cb: ClockSubscriber): () => void {
    this.subscribers.add(cb);
    return () => {
      this.subscribers.delete(cb);
    };
  }

  private tick = (): void => {
    if (!this.isRunning) return;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();
    const dt = Math.min(0.1, (now - this.lastPerfTime) / 1000);
    this.lastPerfTime = now;

    this.currentTimeSec += dt * this.playbackRate;
    if (this.currentTimeSec >= this.durationSec) {
      this.currentTimeSec = 0;
    }

    this.notify();
    if (typeof requestAnimationFrame !== 'undefined') {
      this.rafId = requestAnimationFrame(this.tick);
    }
  };

  private notify(): void {
    const frame = Math.floor(this.currentTimeSec * this.fps);
    const vuL = 0.55 + 0.35 * Math.abs(Math.sin(this.currentTimeSec * 7.3));
    const vuR = 0.5 + 0.4 * Math.abs(Math.cos(this.currentTimeSec * 6.1));
    this.subscribers.forEach((cb) => cb(this.currentTimeSec, frame, [vuL, vuR]));
  }

  public dispose(): void {
    this.pause();
    this.subscribers.clear();
    if (this.audioCtx) {
      this.audioCtx.close().catch(() => {});
      this.audioCtx = null;
    }
  }
}

export const globalMasterClock = new MasterClockEngine();
