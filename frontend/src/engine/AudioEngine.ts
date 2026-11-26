import { usePlayheadStore } from '@/store/usePlayheadStore';
import { useStudioStore } from '@/store/useStudioStore';
import { Clip } from '@/types/core';

interface ActiveVoice {
  clipId: string;
  trackId: string;
  source: AudioBufferSourceNode;
  gain: GainNode;
}

export interface AudioEngineStats {
  bufferCacheHits: number;
  bufferCacheMisses: number;
  decodeFailures: number;
  lastDecodeMs: number;
  lastWaveformMs: number;
  activeVoices: number;
}

type WebkitWindow = Window & { webkitAudioContext?: typeof AudioContext };

const STOP_RAMP_SECONDS = 0.015;
const SCRUB_SLICE_SECONDS = 0.1;
const SCRUB_MIN_INTERVAL_MS = 60;
const SEEK_DRIFT_TOLERANCE_FRAMES_RATIO = 0.25;

/**
 * High-performance Web Audio engine.
 * - Buffer pool keyed by clip.sourceUrl (decoded once, shared by playback + waveform extraction).
 * - Normalized RMS waveform peak extraction (cached per buffer + resolution).
 * - Playhead-synchronized playback with click-free stops (short gain ramp).
 * - 100 ms scrub preview while the playhead is dragged on a paused timeline.
 * - Per-track mute awareness driven by useStudioStore.tracks.
 */
export class AudioEngine {
  private static instance: AudioEngine | null = null;

  private context: AudioContext | null = null;
  private masterGain: GainNode | null = null;
  private splitter: ChannelSplitterNode | null = null;
  private analyserL: AnalyserNode | null = null;
  private analyserR: AnalyserNode | null = null;
  private readonly meterBufL = new Float32Array(256);
  private readonly meterBufR = new Float32Array(256);
  private readonly bufferPool = new Map<string, AudioBuffer>();
  private readonly inflight = new Map<string, Promise<AudioBuffer | null>>();
  private readonly failedUrls = new Set<string>();
  private readonly peakCache = new WeakMap<AudioBuffer, Map<number, Float32Array>>();

  private voices: ActiveVoice[] = [];
  private scrubVoice: ActiveVoice | null = null;
  private lastScrubAtMs = 0;

  private playbackAnchorContextTime = 0;
  private playbackAnchorFrame = 0;
  private playbackFps = 30;
  private unsubPlayhead: (() => void) | null = null;
  private unsubStudio: (() => void) | null = null;

  private stats: AudioEngineStats = {
    bufferCacheHits: 0,
    bufferCacheMisses: 0,
    decodeFailures: 0,
    lastDecodeMs: 0,
    lastWaveformMs: 0,
    activeVoices: 0,
  };

  private constructor() {
    this.connectStores();
  }

  public static getInstance(): AudioEngine {
    if (!AudioEngine.instance) {
      AudioEngine.instance = new AudioEngine();
    }
    return AudioEngine.instance;
  }

  public getStats(): AudioEngineStats {
    return { ...this.stats, activeVoices: this.voices.length };
  }

  private getContext(): AudioContext | null {
    if (this.context) return this.context;
    if (typeof window === 'undefined') return null;
    const Ctor = window.AudioContext || (window as WebkitWindow).webkitAudioContext;
    if (!Ctor) return null;
    this.context = new Ctor();
    this.masterGain = this.context.createGain();
    this.splitter = this.context.createChannelSplitter(2);
    this.analyserL = this.context.createAnalyser();
    this.analyserR = this.context.createAnalyser();
    this.analyserL.fftSize = 256;
    this.analyserR.fftSize = 256;
    this.masterGain.connect(this.context.destination);
    this.masterGain.connect(this.splitter);
    this.splitter.connect(this.analyserL, 0);
    this.splitter.connect(this.analyserR, 1);
    return this.context;
  }

  public getLevels(): { leftDb: number; rightDb: number; peakDb: number; active: boolean } {
    const masterDb = useStudioStore.getState().audioMix?.master ?? 0;
    if (this.masterGain && this.context) {
      const lin = Math.max(0, Math.min(2, Math.pow(10, masterDb / 20)));
      this.masterGain.gain.setTargetAtTime(lin, this.context.currentTime, 0.02);
    }
    if (!this.analyserL || !this.analyserR || (this.voices.length === 0 && !this.scrubVoice)) {
      return { leftDb: -60, rightDb: -60, peakDb: -60, active: false };
    }
    this.analyserL.getFloatTimeDomainData(this.meterBufL);
    this.analyserR.getFloatTimeDomainData(this.meterBufR);
    let sumL = 0;
    let sumR = 0;
    let peak = 0;
    for (let i = 0; i < this.meterBufL.length; i++) {
      const l = this.meterBufL[i];
      const r = this.meterBufR[i];
      sumL += l * l;
      sumR += r * r;
      const p = Math.max(Math.abs(l), Math.abs(r));
      if (p > peak) peak = p;
    }
    const rmsL = Math.sqrt(sumL / this.meterBufL.length);
    const rmsR = Math.sqrt(sumR / this.meterBufR.length);
    const toDb = (amp: number) => (amp <= 1e-4 ? -60 : Math.max(-60, Math.min(6, 20 * Math.log10(amp))));
    return {
      leftDb: toDb(rmsL),
      rightDb: toDb(rmsR),
      peakDb: toDb(peak),
      active: peak > 1e-4,
    };
  }

  private async ensureRunning(ctx: AudioContext): Promise<void> {
    if (ctx.state === 'suspended') {
      try {
        await ctx.resume();
      } catch (_) {
        // Autoplay policy may reject until a user gesture occurs; playback retries next start.
      }
    }
  }

  private static toFetchUrl(rawPath: string): string {
    const trimmed = rawPath.trim();
    if (/^[a-zA-Z]:[\\/]/.test(trimmed) || trimmed.startsWith('\\\\')) {
      return `/api/bridge/media-file?path=${encodeURIComponent(trimmed)}`;
    }
    if (trimmed.startsWith('/') && !trimmed.startsWith('/api/')) {
      return `/api/bridge/media-file?path=${encodeURIComponent(trimmed)}`;
    }
    return trimmed;
  }

  private async readAudioBytes(url: string): Promise<ArrayBuffer | null> {
    if (url.startsWith('blob:') || url.startsWith('data:')) {
      const res = await fetch(url);
      if (!res.ok) return null;
      return res.arrayBuffer();
    }
    const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
    if (api && typeof api.readAudioFile === 'function') {
      const response = await api.readAudioFile(url);
      if (response && response.status === 'success' && response.buffer) {
        return response.buffer.slice().buffer as ArrayBuffer;
      }
      return null;
    }
    const res = await fetch(AudioEngine.toFetchUrl(url));
    if (!res.ok) return null;
    return res.arrayBuffer();
  }

  /** Fetches and decodes local audio into an AudioBuffer, cached by source URL. */
  public async decodeAudioFromUrl(url: string): Promise<AudioBuffer | null> {
    if (!url || this.failedUrls.has(url)) return null;

    const cached = this.bufferPool.get(url);
    if (cached) {
      this.stats.bufferCacheHits++;
      return cached;
    }

    const pending = this.inflight.get(url);
    if (pending) return pending;

    const ctx = this.getContext();
    if (!ctx) return null;

    this.stats.bufferCacheMisses++;
    const task = (async (): Promise<AudioBuffer | null> => {
      const started = performance.now();
      try {
        const bytes = await this.readAudioBytes(url);
        if (!bytes || bytes.byteLength === 0) {
          this.failedUrls.add(url);
          this.stats.decodeFailures++;
          return null;
        }
        const decoded = await ctx.decodeAudioData(bytes);
        this.bufferPool.set(url, decoded);
        this.stats.lastDecodeMs = performance.now() - started;
        return decoded;
      } catch (_) {
        this.failedUrls.add(url);
        this.stats.decodeFailures++;
        return null;
      } finally {
        this.inflight.delete(url);
      }
    })();

    this.inflight.set(url, task);
    return task;
  }

  /** Returns the already-decoded buffer for a URL without triggering a decode. */
  public getCachedBuffer(url: string): AudioBuffer | null {
    return this.bufferPool.get(url) ?? null;
  }

  /**
   * Computes normalized (0..1) RMS amplitude peaks, averaged across channels.
   */
  public extractWaveformPeaks(buffer: AudioBuffer, numPeaks = 200): Float32Array {
    const count = Math.max(1, Math.floor(numPeaks));
    let perBuffer = this.peakCache.get(buffer);
    if (!perBuffer) {
      perBuffer = new Map<number, Float32Array>();
      this.peakCache.set(buffer, perBuffer);
    }
    const hit = perBuffer.get(count);
    if (hit) return hit;

    const started = performance.now();
    const totalSamples = buffer.length;
    const channels = buffer.numberOfChannels;
    const peaks = new Float32Array(count);

    for (let ch = 0; ch < channels; ch++) {
      const data = buffer.getChannelData(ch);
      for (let i = 0; i < count; i++) {
        const start = Math.floor((i * totalSamples) / count);
        const end = Math.max(start + 1, Math.floor(((i + 1) * totalSamples) / count));
        let sumSquares = 0;
        let n = 0;
        for (let s = start; s < end && s < totalSamples; s++) {
          const v = data[s];
          sumSquares += v * v;
          n++;
        }
        peaks[i] += n > 0 ? Math.sqrt(sumSquares / n) : 0;
      }
    }

    let maxPeak = 0;
    for (let i = 0; i < count; i++) {
      peaks[i] /= Math.max(1, channels);
      if (peaks[i] > maxPeak) maxPeak = peaks[i];
    }
    if (maxPeak > 0) {
      for (let i = 0; i < count; i++) {
        peaks[i] /= maxPeak;
      }
    }

    perBuffer.set(count, peaks);
    this.stats.lastWaveformMs = performance.now() - started;
    return peaks;
  }

  /** Convenience: decode (cached) then extract peaks. */
  public async getBufferedPeaks(url: string, numPeaks = 200): Promise<Float32Array | null> {
    const buffer = await this.decodeAudioFromUrl(url);
    return buffer ? this.extractWaveformPeaks(buffer, numPeaks) : null;
  }

  private isTrackMuted(trackId: string): boolean {
    return useStudioStore.getState().tracks[trackId]?.muted === true;
  }

  /** Immediately silences (with ramp) or allows voices on a track. */
  public setTrackMute(trackId: string, muted: boolean): void {
    if (muted) {
      const remaining: ActiveVoice[] = [];
      for (const voice of this.voices) {
        if (voice.trackId === trackId) {
          this.releaseVoice(voice);
        } else {
          remaining.push(voice);
        }
      }
      this.voices = remaining;
      return;
    }
    if (usePlayheadStore.getState().isPlaying) {
      void this.startPlayback();
    }
  }

  private releaseVoice(voice: ActiveVoice): void {
    const ctx = this.context;
    if (!ctx) return;
    const now = ctx.currentTime;
    try {
      voice.gain.gain.cancelScheduledValues(now);
      voice.gain.gain.setValueAtTime(voice.gain.gain.value, now);
      voice.gain.gain.linearRampToValueAtTime(0, now + STOP_RAMP_SECONDS);
      voice.source.stop(now + STOP_RAMP_SECONDS + 0.005);
    } catch (_) {
      // Source may already be stopped or never started.
    }
    voice.source.onended = () => {
      try {
        voice.source.disconnect();
        voice.gain.disconnect();
      } catch (_) {
        // Already disconnected.
      }
    };
  }

  public stopAll(): void {
    for (const voice of this.voices) {
      this.releaseVoice(voice);
    }
    this.voices = [];
    this.stopScrub();
  }

  private stopScrub(): void {
    if (this.scrubVoice) {
      this.releaseVoice(this.scrubVoice);
      this.scrubVoice = null;
    }
  }

  private audioClips(): Clip[] {
    return useStudioStore
      .getState()
      .clips.filter((c) => (c.type === 'audio' || c.type === 'video') && Boolean(c.sourceUrl));
  }

  /** Schedules every unmuted audio clip that is active now or begins later, aligned to the playhead. */
  public async startPlayback(): Promise<void> {
    const ctx = this.getContext();
    if (!ctx) return;
    await this.ensureRunning(ctx);

    const playhead = usePlayheadStore.getState();
    if (!playhead.isPlaying) return;

    // Replace any existing voices to keep a single coherent schedule.
    for (const voice of this.voices) {
      this.releaseVoice(voice);
    }
    this.voices = [];
    this.stopScrub();

    const fps = Math.max(1, playhead.fps);
    const frame = playhead.currentFrame;
    const anchorTime = ctx.currentTime + 0.02;
    this.playbackAnchorContextTime = anchorTime;
    this.playbackAnchorFrame = frame;
    this.playbackFps = fps;

    for (const clip of this.audioClips()) {
      if (this.isTrackMuted(clip.trackId)) continue;
      const clipEnd = clip.startFrame + clip.durationFrames;
      if (clipEnd <= frame) continue;

      const url = clip.sourceUrl as string;
      const buffer = await this.decodeAudioFromUrl(url);
      if (!buffer) continue;
      if (!usePlayheadStore.getState().isPlaying) return;

      const clipStartSec = clip.startFrame / fps;
      const playheadSec = frame / fps;
      const clipDurationSec = clip.durationFrames / fps;

      let when: number;
      let offset: number;
      let duration: number;
      if (frame >= clip.startFrame) {
        offset = playheadSec - clipStartSec;
        when = anchorTime;
        duration = clipDurationSec - offset;
      } else {
        offset = 0;
        when = anchorTime + (clipStartSec - playheadSec);
        duration = clipDurationSec;
      }
      if (offset >= buffer.duration || duration <= 0) continue;
      duration = Math.min(duration, buffer.duration - offset);

      const voice = this.createVoice(ctx, clip, buffer);
      try {
        voice.source.start(when, offset, duration);
        this.voices.push(voice);
      } catch (_) {
        // Invalid scheduling parameters; skip this clip.
      }
    }
  }

  private createVoice(ctx: AudioContext, clip: Clip, buffer: AudioBuffer): ActiveVoice {
    const source = ctx.createBufferSource();
    source.buffer = buffer;
    const gain = ctx.createGain();
    gain.gain.value = Math.max(0, Math.min(4, clip.gain ?? 1));
    source.connect(gain);
    gain.connect(this.masterGain ?? ctx.destination);
    return { clipId: clip.id, trackId: clip.trackId, source, gain };
  }

  /** Plays a 100 ms preview slice at the given absolute timeline position (seconds). */
  public async scrubPlayhead(positionSec: number): Promise<void> {
    const nowMs = performance.now();
    if (nowMs - this.lastScrubAtMs < SCRUB_MIN_INTERVAL_MS) return;
    this.lastScrubAtMs = nowMs;

    const ctx = this.getContext();
    if (!ctx) return;
    await this.ensureRunning(ctx);

    const fps = Math.max(1, usePlayheadStore.getState().fps);
    const frame = Math.round(positionSec * fps);
    const target = this.audioClips().find(
      (c) =>
        !this.isTrackMuted(c.trackId) &&
        frame >= c.startFrame &&
        frame < c.startFrame + c.durationFrames
    );
    if (!target) return;

    const buffer = await this.decodeAudioFromUrl(target.sourceUrl as string);
    if (!buffer) return;

    const offset = positionSec - target.startFrame / fps;
    if (offset < 0 || offset >= buffer.duration) return;
    const duration = Math.min(SCRUB_SLICE_SECONDS, buffer.duration - offset);

    this.stopScrub();
    const voice = this.createVoice(ctx, target, buffer);
    const now = ctx.currentTime;
    const targetGain = voice.gain.gain.value;
    voice.gain.gain.setValueAtTime(0, now);
    voice.gain.gain.linearRampToValueAtTime(targetGain, now + 0.005);
    voice.gain.gain.setValueAtTime(targetGain, now + Math.max(0.005, duration - STOP_RAMP_SECONDS));
    voice.gain.gain.linearRampToValueAtTime(0, now + duration);
    try {
      voice.source.start(now, offset, duration);
      this.scrubVoice = voice;
      voice.source.onended = () => {
        try {
          voice.source.disconnect();
          voice.gain.disconnect();
        } catch (_) {
          // Already disconnected.
        }
        if (this.scrubVoice === voice) this.scrubVoice = null;
      };
    } catch (_) {
      // Ignore invalid scrub scheduling.
    }
  }

  private connectStores(): void {
    let prevPlaying = usePlayheadStore.getState().isPlaying;
    let prevFrame = usePlayheadStore.getState().currentFrame;

    this.unsubPlayhead = usePlayheadStore.subscribe((state) => {
      const playing = state.isPlaying;
      const frame = state.currentFrame;

      if (playing && !prevPlaying) {
        void this.startPlayback();
      } else if (!playing && prevPlaying) {
        this.stopAll();
      } else if (playing && this.context && this.voices.length > 0) {
        const elapsed = this.context.currentTime - this.playbackAnchorContextTime;
        const expectedFrame = this.playbackAnchorFrame + elapsed * this.playbackFps;
        if (Math.abs(frame - expectedFrame) > this.playbackFps * SEEK_DRIFT_TOLERANCE_FRAMES_RATIO + 1) {
          void this.startPlayback();
        }
      } else if (!playing && frame !== prevFrame) {
        void this.scrubPlayhead(frame / Math.max(1, state.fps));
      }

      prevPlaying = playing;
      prevFrame = frame;
    });

    let prevMuted = this.collectMutedTracks();
    this.unsubStudio = useStudioStore.subscribe((state) => {
      const nextMuted = new Set<string>();
      for (const [trackId, flags] of Object.entries(state.tracks)) {
        if (flags.muted) nextMuted.add(trackId);
      }
      for (const trackId of nextMuted) {
        if (!prevMuted.has(trackId)) this.setTrackMute(trackId, true);
      }
      for (const trackId of prevMuted) {
        if (!nextMuted.has(trackId)) this.setTrackMute(trackId, false);
      }
      prevMuted = nextMuted;
    });
  }

  public dispose(): void {
    this.stopAll();
    this.unsubPlayhead?.();
    this.unsubPlayhead = null;
    this.unsubStudio?.();
    this.unsubStudio = null;
    this.bufferPool.clear();
    this.inflight.clear();
    if (this.context) {
      const ctx = this.context;
      this.context = null;
      void ctx.close().catch(() => {});
    }
    if (AudioEngine.instance === this) {
      AudioEngine.instance = null;
    }
  }

  private collectMutedTracks(): Set<string> {
    const muted = new Set<string>();
    for (const [trackId, flags] of Object.entries(useStudioStore.getState().tracks)) {
      if (flags.muted) muted.add(trackId);
    }
    return muted;
  }
}

const hot = (import.meta as unknown as { hot?: { dispose: (cb: () => void) => void } }).hot;
hot?.dispose(() => {
  AudioEngine.getInstance().dispose();
});
