// WebCodecs-based video frame decoder
// Connects to Flask backend render_engine.py for frame extraction
// Falls back to Canvas-based decoding when WebCodecs unavailable

export interface VideoFrame {
  timestamp: number;   // presentation timestamp (seconds)
  width: number;
  height: number;
  data: ImageBitmap | HTMLCanvasElement | ImageData | null;
  format: 'rgba' | 'yuv' | 'jpg' | 'png';
  duration?: number;   // frame duration in seconds
}

export interface VideoDecoderConfig {
  codec: string;          // 'avc1' | 'hev1' | 'vp08' | etc.
  width: number;
  height: number;
  bitrate?: number;
  framerate: number;
  codedWidth?: number;
  codedHeight?: number;
  hardwareAcceleration?: 'no-preference' | 'prefer-hardware' | 'require-hardware';
}

export interface PlaybackState {
  status: 'idle' | 'loading' | 'playing' | 'paused' | 'seeking' | 'error';
  currentTime: number;
  duration: number;
  fps: number;
  videoWidth: number;
  videoHeight: number;
  isLooping: boolean;
  playbackRate: number;
  bufferedRanges: TimeRanges | null;
  error?: string;
}

export interface FrameRequest {
  timestamp: number;
  width?: number;
  height?: number;
  format?: 'rgba' | 'jpg' | 'png';
}

// ============================================================
// WebCodecs Decoder (preferred path)
// ============================================================

// WebCodecs types are available on window when supported
// Using dynamic access to avoid compile-time errors when WebCodecs not available

let decoderInstance: any = null;
let pendingFrames: Map<number, VideoFrame> = new Map();

function isWebCodecsSupported(): boolean {
  return typeof VideoDecoder === 'function' && typeof ImageBitmap === 'function';
}

async function initWebCodecsDecoder(config: VideoDecoderConfig): Promise<boolean> {
  if (!isWebCodecsSupported()) return false;

  try {
    const VideoDecoderClass = window.VideoDecoder as typeof VideoDecoder;

    const decoder = new VideoDecoderClass({
      output: (frame: any) => {
        const frameData: VideoFrame = {
          timestamp: frame.timestamp / 1000,
          width: frame.displayWidth,
          height: frame.displayHeight,
          data: null,
          format: 'rgba',
          duration: 1 / config.framerate,
        };
        // Create ImageBitmap from the coded video frame
        if (frame.codedType === 'key' || frame.codedType === 'delta') {
          try {
            const bitmap = frame.createImageBitmap();
            frameData.data = bitmap;
          } catch {
            // Fallback: create canvas
            const canvas = document.createElement('canvas');
            canvas.width = frame.displayWidth;
            canvas.height = frame.displayHeight;
            const ctx = canvas.getContext('2d');
            if (ctx) {
              // For YUV frames we'd need conversion; for now mark as unsupported
            }
          }
        }
        pendingFrames.set(frameData.timestamp, frameData);
      },
      error: (e: any) => {
        console.error('VideoDecoder error:', e);
      },
    });

    decoderInstance = decoder;
    return true;
  } catch (e) {
    console.warn('WebCodecs init failed:', e);
    return false;
  }
}

async function decodeFrame(decoder: VideoDecoder, codedFrame: any): Promise<void> {
  if (!decoder) return;
  try {
    decoder.decode(codedFrame);
  } catch (e) {
    console.warn('Frame decode error:', e);
  }
}

// ============================================================
// Canvas-based fallback decoder
// ============================================================

export function createCanvasFrame(width: number, height: number): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function drawFrameToCanvas(canvas: HTMLCanvasElement, frameData: ArrayBuffer | Uint8Array, format: string): boolean {
  const ctx = canvas.getContext('2d');
  if (!ctx) return false;

  if (format === 'png' || format === 'jpg') {
    try {
      const arrayBuf = frameData instanceof Uint8Array
        ? (frameData.buffer instanceof ArrayBuffer ? frameData.buffer : new ArrayBuffer(frameData.length))
        : (frameData instanceof ArrayBuffer ? frameData : new ArrayBuffer(0));
      const blob = new Blob([arrayBuf], { type: format === 'png' ? 'image/png' : 'image/jpeg' });
      const url = URL.createObjectURL(blob);
      const img = new Image();
      img.onload = () => {
        ctx.drawImage(img, 0, 0);
        URL.revokeObjectURL(url);
      };
      img.src = url;
      return true;
    } catch {
      return false;
    }
  }

  if (format === 'rgba') {
    try {
      const imageData = new ImageData(new Uint8ClampedArray(frameData), canvas.width, canvas.height);
      ctx.putImageData(imageData, 0, 0);
      return true;
    } catch {
      return false;
    }
  }

  return false;
}

// ============================================================
// Backend frame fetcher (via Flask API)
// ============================================================

export interface FrameFetchOptions {
  projectId: string;
  nodeId: string;
  timestamp: number;    // seconds
  width?: number;
  height?: number;
  format?: 'rgba' | 'jpg' | 'png';
}

export async function fetchFrameFromBackend(options: FrameFetchOptions): Promise<VideoFrame | null> {
  const { projectId, nodeId, timestamp, width = 640, height = 360, format = 'jpg' } = options;

  try {
    const params = new URLSearchParams({
      project_id: projectId,
      node_id: nodeId,
      timestamp: timestamp.toString(),
      width: width.toString(),
      height: height.toString(),
      format,
    });

    const response = await fetch(`/api/render/frame?${params}`, {
      method: 'GET',
      headers: { 'Accept': 'application/octet-stream' },
    });

    if (!response.ok) {
      throw new Error(`Frame fetch failed: ${response.status} ${response.statusText}`);
    }

    const buffer = await response.arrayBuffer();

    // Decode based on format
    if (format === 'jpg' || format === 'png') {
      const blob = new Blob([buffer], { type: format === 'jpg' ? 'image/jpeg' : 'image/png' });
      const bitmap = await createImageBitmap(blob);
      return {
        timestamp,
        width,
        height,
        data: bitmap,
        format,
        duration: 1 / 24,
      };
    }

    if (format === 'rgba') {
      const canvas = createCanvasFrame(width, height);
      drawFrameToCanvas(canvas, new Uint8Array(buffer), 'rgba');
      return {
        timestamp,
        width,
        height,
        data: canvas,
        format: 'rgba',
        duration: 1 / 24,
      };
    }

    return null;
  } catch (e) {
    console.warn('Backend frame fetch failed:', e);
    return null;
  }
}

// ============================================================
// Frame cache (LRU)
// ============================================================

export class FrameCache {
  private cache: Map<string, { frame: VideoFrame; timestamp: number }> = new Map();
  private maxSize: number;

  constructor(maxSize: number = 60) {
    this.maxSize = maxSize;
  }

  get(key: string): VideoFrame | undefined {
    const entry = this.cache.get(key);
    if (entry) {
      entry.timestamp = Date.now();
      return entry.frame;
    }
    return undefined;
  }

  set(key: string, frame: VideoFrame): void {
    if (this.cache.size >= this.maxSize) {
      // Evict oldest
      let oldestKey: string | null = null;
      let oldestTime = Infinity;
      for (const [k, v] of this.cache.entries()) {
        if (v.timestamp < oldestTime) {
          oldestTime = v.timestamp;
          oldestKey = k;
        }
      }
      if (oldestKey) {
        const entry = this.cache.get(oldestKey);
        if (entry?.frame.data && typeof entry.frame.data === 'object' && 'close' in entry.frame.data) {
          (entry.frame.data as ImageBitmap).close();
        }
        this.cache.delete(oldestKey);
      }
    }
    this.cache.set(key, { frame, timestamp: Date.now() });
  }

  clear(): void {
    for (const entry of this.cache.values()) {
      if (entry.frame.data && typeof entry.frame.data === 'object' && 'close' in entry.frame.data) {
        (entry.frame.data as ImageBitmap).close();
      }
    }
    this.cache.clear();
  }

  size(): number { return this.cache.size; }
}

// ============================================================
// Preview Player (Canvas-based)
// ============================================================

export interface PreviewPlayerOptions {
  canvas: HTMLCanvasElement;
  container?: HTMLElement;
  onTimeUpdate?: (currentTime: number) => void;
  onFrameReady?: (frame: VideoFrame) => void;
  onPlaybackStateChanged?: (state: PlaybackState) => void;
  backendUrl?: string;  // override default backend URL
}

export class PreviewPlayer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D | null = null;
  private container?: HTMLElement;
  private playbackState: PlaybackState = {
    status: 'idle',
    currentTime: 0,
    duration: 0,
    fps: 24,
    videoWidth: 0,
    videoHeight: 0,
    isLooping: false,
    playbackRate: 1,
    bufferedRanges: null,
  };
  private frameCache: FrameCache;
  private animationId: number | null = null;
  private lastFrameTime: number = 0;
  private seekQueue: number[] = [];
  private isSeeking = false;
  private onTimeUpdate?: (currentTime: number) => void;
  private onFrameReady?: (frame: VideoFrame) => void;
  private onPlaybackStateChanged?: (state: PlaybackState) => void;
  private backendUrl: string;
  private projectId?: string;
  private nodeId?: string;
  private currentFrame?: VideoFrame;
  private _isFullscreen = false;
  private _isMuted = false;

  constructor(options: PreviewPlayerOptions) {
    this.canvas = options.canvas;
    this.ctx = options.canvas.getContext('2d', { alpha: false });
    this.container = options.container;
    this.onTimeUpdate = options.onTimeUpdate;
    this.onFrameReady = options.onFrameReady;
    this.onPlaybackStateChanged = options.onPlaybackStateChanged;
    this.backendUrl = options.backendUrl || '';
    this.frameCache = new FrameCache(120);
  }

  async load(projectId: string, nodeId: string): Promise<boolean> {
    this.projectId = projectId;
    this.nodeId = nodeId;
    this.playbackState.status = 'loading';
    this.notifyState();

    try {
      // Fetch video metadata from backend
      const metaResponse = await fetch(`/api/render/metadata?project_id=${projectId}&node_id=${nodeId}`);
      if (!metaResponse.ok) throw new Error('Metadata fetch failed');

      const meta = await metaResponse.json();
      this.playbackState.duration = meta.duration || 0;
      this.playbackState.fps = meta.fps || 24;
      this.playbackState.videoWidth = meta.width || this.canvas.width;
      this.playbackState.videoHeight = meta.height || this.canvas.height;
      this.playbackState.status = 'idle';
      this.notifyState();

      // Set canvas size
      this.canvas.width = this.playbackState.videoWidth;
      this.canvas.height = this.playbackState.videoHeight;

      // Draw first frame
      const firstFrame = await this.fetchAndDrawFrame(0);
      if (firstFrame) {
        this.currentFrame = firstFrame;
        this.playbackState.currentTime = 0;
        this.notifyState();
        return true;
      }

      return false;
    } catch (e) {
      console.error('Player load error:', e);
      this.playbackState.status = 'error';
      this.playbackState.error = String(e);
      this.notifyState();
      return false;
    }
  }

  private async fetchAndDrawFrame(timestamp: number): Promise<VideoFrame | null> {
    // Check cache first
    const cacheKey = `${this.projectId}_${this.nodeId}_${timestamp.toFixed(3)}`;
    const cached = this.frameCache.get(cacheKey);
    if (cached) {
      this.drawFrame(cached);
      this.currentFrame = cached;
      if (this.onFrameReady) this.onFrameReady(cached);
      return cached;
    }

    // Fetch from backend
    const frame = await fetchFrameFromBackend({
      projectId: this.projectId!,
      nodeId: this.nodeId!,
      timestamp,
      width: this.playbackState.videoWidth,
      height: this.playbackState.videoHeight,
      format: 'jpg',
    });

    if (frame) {
      this.frameCache.set(cacheKey, frame);
      this.drawFrame(frame);
      this.currentFrame = frame;
      if (this.onFrameReady) this.onFrameReady(frame);
      return frame;
    }

    return null;
  }

  private drawFrame(frame: VideoFrame): void {
    if (!this.ctx || !this.canvas) return;

    this.ctx.clearRect(0, 0, this.canvas.width, this.canvas.height);

    if (frame.data instanceof ImageBitmap) {
      this.ctx.drawImage(frame.data, 0, 0, this.canvas.width, this.canvas.height);
      // Don't close — we need to keep it for display
    } else if (frame.data instanceof HTMLCanvasElement) {
      this.ctx.drawImage(frame.data, 0, 0, this.canvas.width, this.canvas.height);
    } else if (frame.data instanceof ImageData) {
      this.ctx.putImageData(frame.data, 0, 0);
    }
  }

  play(): void {
    if (this.playbackState.status === 'playing') return;
    if (this.playbackState.status === 'error') return;

    this.playbackState.status = 'playing';
    this.playbackState.playbackRate = 1;
    this.notifyState();

    if (this.animationId !== null) {
      cancelAnimationFrame(this.animationId);
    }

    this.lastFrameTime = performance.now();
    this.tick();
  }

  private tick(): void {
    if (this.playbackState.status !== 'playing') return;

    const now = performance.now();
    const elapsed = (now - this.lastFrameTime) / 1000;
    const frameDuration = 1 / this.playbackState.fps;
    const advance = elapsed * this.playbackState.playbackRate;

    this.playbackState.currentTime += advance;

    if (this.playbackState.currentTime >= this.playbackState.duration) {
      if (this.playbackState.isLooping) {
        this.playbackState.currentTime = 0;
      } else {
        this.pause();
        this.playbackState.currentTime = this.playbackState.duration;
        this.notifyState();
        return;
      }
    }

    this.lastFrameTime = now;
    this.fetchAndDrawFrame(this.playbackState.currentTime);
    this.notifyState();

    this.animationId = requestAnimationFrame(() => this.tick());
  }

  pause(): void {
    if (this.playbackState.status !== 'playing') return;
    this.playbackState.status = 'paused';
    this.notifyState();
    if (this.animationId !== null) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }
  }

  seek(time: number): void {
    time = Math.max(0, Math.min(time, this.playbackState.duration));
    this.playbackState.currentTime = time;
    this.isSeeking = true;
    this.notifyState();

    this.fetchAndDrawFrame(time).then(() => {
      this.isSeeking = false;
      this.notifyState();
    });
  }

  getCurrentTime(): number { return this.playbackState.currentTime; }
  getDuration(): number { return this.playbackState.duration; }
  getState(): PlaybackState { return { ...this.playbackState }; }
  get isLooping(): boolean { return this.playbackState.isLooping; }
  get isFullscreen(): boolean { return false; }
  get isMuted(): boolean { return false; }

  setPlaybackRate(rate: number): void {
    this.playbackState.playbackRate = rate;
  }

  setLoop(enabled: boolean): void {
    this.playbackState.isLooping = enabled;
  }

  setLooping(enabled: boolean): void {
    this.playbackState.isLooping = enabled;
  }

  toggleMute(): void {
    // No-op: mute not applicable for frame-based playback
  }

  setFullscreen(fullscreen: boolean): void {
    // No-op: fullscreen not applicable
  }

  stop(): void {
    this.pause();
    this.seek(0);
  }

  destroy(): void {
    if (this.animationId !== null) {
      cancelAnimationFrame(this.animationId);
      this.animationId = null;
    }
    this.frameCache.clear();
    this.playbackState.status = 'idle';
    this.notifyState();
  }

  private notifyState(): void {
    if (this.onPlaybackStateChanged) {
      this.onPlaybackStateChanged({ ...this.playbackState });
    }
    if (this.onTimeUpdate) {
      this.onTimeUpdate(this.playbackState.currentTime);
    }
  }
}

// ============================================================
// WebCodecs-enabled advanced player (when supported)
// ============================================================

export class AdvancedVideoPlayer extends PreviewPlayer {
  private decoder: VideoDecoder | null = null;
  private codedFrameQueue: any[] = [];
  private decodeResolve: ((value: void) => void) | null = null;

  async load(projectId: string, nodeId: string): Promise<boolean> {
    // Try WebCodecs first
    if (isWebCodecsSupported()) {
      const ok = await initWebCodecsDecoder({
        codec: 'avc1',
        width: 640,
        height: 360,
        framerate: 24,
      });
      if (ok) {
        // WebCodecs path
        return super.load(projectId, nodeId);
      }
    }
    // Fall back to Canvas
    return super.load(projectId, nodeId);
  }
}

// ============================================================
// FFmpeg pipeline helper (calls backend FFmpeg)
// ============================================================

export interface FFmpegJob {
  id: string;
  input: string;
  output: string;
  args: string[];
  status: 'pending' | 'running' | 'complete' | 'failed';
  progress: number;
  startTime?: number;
  endTime?: number;
}

export async function submitFFmpegJob(job: Omit<FFmpegJob, 'id' | 'status' | 'progress' | 'startTime'>): Promise<FFmpegJob> {
  const id = `ffmpeg_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
  const fullJob: FFmpegJob = {
    ...job,
    id,
    status: 'pending',
    progress: 0,
    startTime: Date.now(),
  };

  try {
    const response = await fetch('/api/render/ffmpeg-job', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(fullJob),
    });

    if (!response.ok) throw new Error(`FFmpeg job submission failed: ${response.status}`);

    const result = await response.json();
    return {
      ...fullJob,
      id: result.id || id,
      status: 'running',
      progress: 0,
      startTime: Date.now(),
    };
  } catch (e) {
    return {
      ...fullJob,
      id,
      status: 'failed',
      progress: 0,
      startTime: Date.now(),
    };
  }
}

export async function getFFmpegJobStatus(jobId: string): Promise<FFmpegJob | null> {
  try {
    const response = await fetch(`/api/render/ffmpeg-job/${jobId}`);
    if (!response.ok) return null;
    return await response.json();
  } catch {
    return null;
  }
}

// ============================================================
// Global player registry (for timeline sync)
// ============================================================

const players = new Map<string, PreviewPlayer>();

export function registerPlayer(id: string, player: PreviewPlayer): void {
  players.set(id, player);
}

export function getPlayer(id: string): PreviewPlayer | undefined {
  return players.get(id);
}

export function unregisterPlayer(id: string): void {
  const player = players.get(id);
  if (player) {
    player.destroy();
    players.delete(id);
  }
}

export function getActivePlayer(): PreviewPlayer | undefined {
  for (const player of players.values()) {
    if (player.getState().status === 'playing' || player.getState().status === 'paused') {
      return player;
    }
  }
  return undefined;
}

export function syncAllPlayersToTime(time: number): void {
  for (const player of players.values()) {
    if (player.getState().status === 'playing') {
      player.seek(time);
    }
  }
}
