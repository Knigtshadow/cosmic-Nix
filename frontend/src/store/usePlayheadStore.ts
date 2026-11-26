import { create } from 'zustand';

export interface PlayheadState {
  currentFrame: number;
  isPlaying: boolean;
  fps: number;
  playbackFps: number;
  ramPrebaking: boolean;
  ramCacheRevision: number;
  totalFrames: number;
  workArea: [number, number];
  loopWorkArea: boolean;
  setCurrentFrame: (frame: number) => void;
  setWorkArea: (start: number, end: number) => void;
  setLoopWorkArea: (loop: boolean) => void;
  setPlaybackFps: (fps: number) => void;
  setRamPrebaking: (on: boolean) => void;
  bumpRamCacheRevision: () => void;
  play: () => void;
  pause: () => void;
  togglePlay: () => void;
  stepForward: (frames?: number) => void;
  stepBackward: (frames?: number) => void;
}

let rafId: number | null = null;
let lastTimestamp: number | null = null;
let frameAccumulator = 0;

function stopClock(): void {
  if (rafId !== null) {
    cancelAnimationFrame(rafId);
    rafId = null;
  }
  lastTimestamp = null;
  frameAccumulator = 0;
}

function clampFrame(frame: number, totalFrames: number): number {
  return Math.max(0, Math.min(totalFrames, Math.round(frame)));
}

export const usePlayheadStore = create<PlayheadState>((set, get) => {
  const tick = (timestamp: number): void => {
    const state = get();
    if (!state.isPlaying) {
      stopClock();
      return;
    }

    if (lastTimestamp === null) {
      lastTimestamp = timestamp;
      rafId = requestAnimationFrame(tick);
      return;
    }

    const deltaSeconds = Math.min(0.1, Math.max(0, (timestamp - lastTimestamp) / 1000));
    lastTimestamp = timestamp;
    frameAccumulator += deltaSeconds * state.fps;

    const wholeFrames = Math.floor(frameAccumulator);
    if (wholeFrames >= 1) {
      frameAccumulator -= wholeFrames;
      const nextFrame = state.currentFrame + wholeFrames;
      const [waStart, waEnd] = state.workArea;
      if (state.loopWorkArea && waEnd > waStart && nextFrame >= waEnd) {
        set({ currentFrame: waStart });
        rafId = requestAnimationFrame(tick);
        return;
      }
      if (nextFrame >= state.totalFrames) {
        set({ currentFrame: state.totalFrames, isPlaying: false });
        stopClock();
        return;
      }
      set({ currentFrame: nextFrame });
    }

    rafId = requestAnimationFrame(tick);
  };

  const startClock = (): void => {
    stopClock();
    if (typeof requestAnimationFrame === 'function') {
      rafId = requestAnimationFrame(tick);
    }
  };

  return {
    currentFrame: 0,
    isPlaying: false,
    fps: 30,
    playbackFps: 0,
    ramPrebaking: false,
    ramCacheRevision: 0,
    totalFrames: 900,
    workArea: [0, 900],
    loopWorkArea: true,

    setCurrentFrame: (frame: number) =>
      set((state) => {
        frameAccumulator = 0;
        return { currentFrame: clampFrame(frame, state.totalFrames) };
      }),

    setWorkArea: (start: number, end: number) =>
      set((state) => {
        const clampedStart = clampFrame(Math.min(start, end - 1), Math.max(0, state.totalFrames - 1));
        const clampedEnd = Math.max(clampedStart + 1, clampFrame(end, state.totalFrames));
        return { workArea: [clampedStart, clampedEnd] };
      }),

    setLoopWorkArea: (loop: boolean) => set({ loopWorkArea: loop }),
    setPlaybackFps: (playbackFps: number) => set({ playbackFps }),
    setRamPrebaking: (ramPrebaking: boolean) => set({ ramPrebaking }),
    bumpRamCacheRevision: () => set((s) => ({ ramCacheRevision: s.ramCacheRevision + 1 })),

    play: () => {
      const state = get();
      if (state.isPlaying) return;
      const [waStart, waEnd] = state.workArea;
      if (state.loopWorkArea && waEnd > waStart && (state.currentFrame < waStart || state.currentFrame >= waEnd)) {
        set({ currentFrame: waStart, isPlaying: true });
      } else if (state.currentFrame >= state.totalFrames) {
        set({ currentFrame: 0, isPlaying: true });
      } else {
        set({ isPlaying: true });
      }
      startClock();
    },

    pause: () => {
      stopClock();
      set({ isPlaying: false });
    },

    togglePlay: () => {
      if (get().isPlaying) {
        get().pause();
      } else {
        get().play();
      }
    },

    stepForward: (frames = 1) =>
      set((state) => {
        frameAccumulator = 0;
        return { currentFrame: clampFrame(state.currentFrame + frames, state.totalFrames) };
      }),

    stepBackward: (frames = 1) =>
      set((state) => {
        frameAccumulator = 0;
        return { currentFrame: clampFrame(state.currentFrame - frames, state.totalFrames) };
      }),
  };
});
