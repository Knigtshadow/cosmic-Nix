import { Clip, ClipMask, Keyframe } from '@/types/core';
import { StudioNodeParams, useStudioStore } from '@/store/useStudioStore';
import { DAGScheduler } from '@/engine/DAGScheduler';
import { TimeDatabaseEngine } from '@/engine/TimeDatabaseEngine';

export interface EvaluatedFrameResult {
  bitmap: ImageBitmap;
  width: number;
  height: number;
  frameNumber: number;
  latencyMs: number;
  backend: 'CUDA' | 'CPU' | 'Fallback';
  rawBackend: string;
  sharedMemoryActive: boolean;
  cacheHit: boolean;
  dirtyNodes: string[];
  aiActive?: boolean;
  aiMode?: string;
  aiLatencyMs?: number;
  aiOffline?: boolean;
}

interface DecoderSlot {
  key: string;
  resolvedUrl: string;
  kind: 'video' | 'image';
  video?: HTMLVideoElement;
  image?: HTMLImageElement;
  status: 'loading' | 'ready' | 'failed';
  durationSeconds: number;
  lastUsedTick: number;
  readyPromise: Promise<boolean>;
}

/**
 * Hardware-Accelerated WebCodecs MediaDecoderRing.
 * Maintains a bounded ring of offscreen <video> / <img> decoders for local file URLs
 * and extracts WebCodecs `VideoFrame` instances at exact frame timestamps.
 */
export class MediaDecoderRing {
  private static readonly maxSlots = 8;
  private static readonly slots = new Map<string, DecoderSlot>();
  private static tick = 0;

  private static isSyntheticDemoPath(rawPath: string): boolean {
    const normalized = rawPath.replace(/\\/g, '/').toLowerCase();
    return (
      normalized.endsWith('backend/uploads/deep space suite.mp4') ||
      normalized.endsWith('backend/uploads/main titles.mov') ||
      normalized.endsWith('backend/uploads/nebula plate 4k.png') ||
      normalized.endsWith('backend/uploads/sub-bass drone stem.wav')
    );
  }

  public static toMediaUrl(rawPath: string): string | null {
    const trimmed = rawPath.trim();
    if (!trimmed || this.isSyntheticDemoPath(trimmed)) {
      return null;
    }
    if (
      trimmed.startsWith('file://') ||
      trimmed.startsWith('http://') ||
      trimmed.startsWith('https://') ||
      trimmed.startsWith('blob:') ||
      trimmed.startsWith('data:')
    ) {
      return trimmed;
    }

    // Windows absolute path e.g. D:\AI projects\...\VID-20260913-WA0069.mp4
    if (/^[a-zA-Z]:[\\/]/.test(trimmed)) {
      const forward = trimmed.replace(/\\/g, '/');
      const encoded = forward
        .split('/')
        .map((segment, idx) => (idx === 0 ? segment : encodeURIComponent(segment)))
        .join('/');
      return `file:///${encoded}`;
    }

    return null;
  }

  private static evictOldestIfNeeded(): void {
    while (this.slots.size >= this.maxSlots) {
      let oldestKey: string | null = null;
      let oldestTick = Number.MAX_SAFE_INTEGER;
      for (const [k, slot] of this.slots.entries()) {
        if (slot.lastUsedTick < oldestTick) {
          oldestTick = slot.lastUsedTick;
          oldestKey = k;
        }
      }
      if (!oldestKey) break;
      const evicted = this.slots.get(oldestKey);
      this.slots.delete(oldestKey);
      if (evicted?.video) {
        try {
          evicted.video.pause();
          evicted.video.removeAttribute('src');
          evicted.video.load();
        } catch (_) {
          // Ignore cleanup errors
        }
      }
    }
  }

  private static acquireSlot(sourceUrl: string, kind: 'video' | 'image'): DecoderSlot | null {
    const resolvedUrl = this.toMediaUrl(sourceUrl);
    if (!resolvedUrl || typeof document === 'undefined') {
      return null;
    }

    this.tick++;
    const existing = this.slots.get(sourceUrl);
    if (existing) {
      existing.lastUsedTick = this.tick;
      return existing;
    }

    this.evictOldestIfNeeded();

    if (kind === 'image') {
      const img = new Image();
      img.crossOrigin = 'anonymous';
      const slot: DecoderSlot = {
        key: sourceUrl,
        resolvedUrl,
        kind: 'image',
        image: img,
        status: 'loading',
        durationSeconds: 30,
        lastUsedTick: this.tick,
        readyPromise: Promise.resolve(false),
      };

      slot.readyPromise = new Promise<boolean>((resolve) => {
        const timer = setTimeout(() => {
          if (slot.status === 'loading') {
            slot.status = 'failed';
            resolve(false);
          }
        }, 2000);

        img.onload = () => {
          clearTimeout(timer);
          slot.status = 'ready';
          resolve(true);
        };
        img.onerror = () => {
          clearTimeout(timer);
          slot.status = 'failed';
          resolve(false);
        };
      });

      img.src = resolvedUrl;
      this.slots.set(sourceUrl, slot);
      return slot;
    }

    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true;
    video.playsInline = true;
    video.crossOrigin = 'anonymous';

    const slot: DecoderSlot = {
      key: sourceUrl,
      resolvedUrl,
      kind: 'video',
      video,
      status: 'loading',
      durationSeconds: 30,
      lastUsedTick: this.tick,
      readyPromise: Promise.resolve(false),
    };

    slot.readyPromise = new Promise<boolean>((resolve) => {
      const timer = setTimeout(() => {
        if (slot.status === 'loading') {
          resolve(false);
        }
      }, 120);

      const onLoaded = () => {
        clearTimeout(timer);
        slot.status = 'ready';
        if (Number.isFinite(video.duration) && video.duration > 0) {
          slot.durationSeconds = video.duration;
        }
        resolve(true);
      };

      const onError = () => {
        clearTimeout(timer);
        slot.status = 'failed';
        resolve(false);
      };

      video.addEventListener('loadeddata', onLoaded, { once: true });
      video.addEventListener('error', onError, { once: true });
    });

    video.src = resolvedUrl;
    video.load();
    this.slots.set(sourceUrl, slot);
    return slot;
  }

  /**
   * Seeks the offscreen media element to `clipLocalFrame` and extracts a hardware-decoded
   * WebCodecs `VideoFrame` (or null if the source is synthetic/unavailable).
   */
  public static async extractVideoFrame(
    sourceUrl: string | undefined,
    clipType: Clip['type'],
    clipLocalFrame: number,
    fps = 30
  ): Promise<VideoFrame | HTMLVideoElement | HTMLImageElement | null> {
    if (!sourceUrl || typeof window === 'undefined') {
      return null;
    }

    const kind: 'video' | 'image' = clipType === 'image' ? 'image' : 'video';
    const slot = this.acquireSlot(sourceUrl, kind);
    if (!slot || slot.status === 'failed') {
      return null;
    }

    if (slot.status === 'loading') {
      const ready = await slot.readyPromise;
      if (!ready) {
        return null;
      }
    }

    const safeFps = Math.max(1, fps);
    const targetSeconds = Math.max(0, clipLocalFrame / safeFps);
    const timestampUs = Math.round(targetSeconds * 1_000_000);

    if (slot.kind === 'image' && slot.image) {
      if (typeof VideoFrame !== 'undefined') {
        try {
          return new VideoFrame(slot.image, { timestamp: timestampUs });
        } catch (_) {
          return slot.image;
        }
      }
      return slot.image;
    }

    const video = slot.video;
    if (!video || video.readyState < 2) {
      return null;
    }

    const duration = Math.max(0.1, slot.durationSeconds || video.duration || 30);
    const wrappedTime = targetSeconds % duration;
    const frameTolerance = 0.5 / safeFps;

    if (Math.abs(video.currentTime - wrappedTime) > frameTolerance) {
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          video.removeEventListener('seeked', finish);
          resolve();
        };
        const timer = setTimeout(finish, 40);
        video.addEventListener('seeked', finish, { once: true });
        try {
          video.currentTime = wrappedTime;
        } catch (_) {
          finish();
        }
      });
    }

    if (typeof VideoFrame !== 'undefined' && video.videoWidth > 0 && video.videoHeight > 0) {
      try {
        return new VideoFrame(video, { timestamp: timestampUs });
      } catch (_) {
        return video;
      }
    }

    return video.videoWidth > 0 ? video : null;
  }
}

function clamp01(v: number): number {
  return v < 0 ? 0 : v > 1 ? 1 : v;
}

function applyEasing(t: number, easing: Keyframe<number>['easing']): number {
  const c = clamp01(t);
  switch (easing) {
    case 'easeIn':
      return c * c;
    case 'easeOut':
      return c * (2 - c);
    case 'easeInOut':
      return c < 0.5 ? 2 * c * c : -1 + (4 - 2 * c) * c;
    case 'linear':
    default:
      return c;
  }
}

function interpolateKeyframes(
  keyframes: Keyframe<number>[] | undefined,
  frame: number,
  fallback: number
): number {
  if (!keyframes || keyframes.length === 0) return fallback;
  if (keyframes.length === 1 || frame <= keyframes[0].frame) return keyframes[0].value;
  const last = keyframes[keyframes.length - 1];
  if (frame >= last.frame) return last.value;

  for (let i = 0; i < keyframes.length - 1; i++) {
    const a = keyframes[i];
    const b = keyframes[i + 1];
    if (frame >= a.frame && frame <= b.frame) {
      const span = Math.max(1, b.frame - a.frame);
      const ratio = applyEasing((frame - a.frame) / span, a.easing);
      return a.value + (b.value - a.value) * ratio;
    }
  }
  return fallback;
}

function classifyBackend(raw: string | undefined): 'CUDA' | 'CPU' | 'Fallback' {
  const lower = (raw || '').toLowerCase();
  if (lower === 'cuda') return 'CUDA';
  if (lower === 'cpu') return 'CPU';
  return 'Fallback';
}

function trackBottomUpOrder(trackId: string): number {
  switch (trackId) {
    case 'track-a1':
      return 0;
    case 'track-v1':
      return 10;
    case 'track-v2':
      return 20;
    case 'track-v3':
      return 30;
    default:
      return 15;
  }
}

function applyBrowserColorFallback(
  pixels: Uint8ClampedArray | Uint8Array,
  width: number,
  height: number,
  frameNumber: number,
  params: StudioNodeParams
): void {
  const { exposure, contrast, saturation, vignette, grain, transform } = params;
  const opacity = clamp01(transform.opacity);
  const isIdentity =
    exposure === 0 &&
    contrast === 1 &&
    saturation === 1 &&
    vignette === 0 &&
    grain === 0 &&
    opacity === 1;
  if (isIdentity) return;

  const expGain = Math.pow(2, exposure);
  const seed = ((frameNumber * 1103515245 + 12345) >>> 0);
  const invW = 2 / Math.max(1, width);
  const invH = 2 / Math.max(1, height);

  let idx = 0;
  for (let y = 0; y < height; y++) {
    const ny = (y + 0.5) * invH - 1;
    const ny2 = ny * ny;
    for (let x = 0; x < width; x++) {
      let r = (pixels[idx] / 255) * expGain;
      let g = (pixels[idx + 1] / 255) * expGain;
      let b = (pixels[idx + 2] / 255) * expGain;

      r = (r - 0.5) * contrast + 0.5;
      g = (g - 0.5) * contrast + 0.5;
      b = (b - 0.5) * contrast + 0.5;

      const luma = 0.2126 * r + 0.7152 * g + 0.0722 * b;
      r = clamp01(luma + (r - luma) * saturation);
      g = clamp01(luma + (g - luma) * saturation);
      b = clamp01(luma + (b - luma) * saturation);

      if (vignette > 0) {
        const nx = (x + 0.5) * invW - 1;
        const dist = Math.sqrt((nx * nx + ny2) * 0.5);
        const t = clamp01((dist - 0.3) / 0.7);
        const vig = 1 - vignette * (t * t * (3 - 2 * t));
        r *= vig;
        g *= vig;
        b *= vig;
      }

      if (grain > 0) {
        const n = ((((idx ^ seed) * 2654435761) >>> 24) / 127.5 - 1) * grain * 0.08;
        r = clamp01(r + n);
        g = clamp01(g + n);
        b = clamp01(b + n);
      }

      pixels[idx] = (r * 255 + 0.5) | 0;
      pixels[idx + 1] = (g * 255 + 0.5) | 0;
      pixels[idx + 2] = (b * 255 + 0.5) | 0;
      if (opacity !== 1) {
        pixels[idx + 3] = (clamp01((pixels[idx + 3] / 255) * opacity) * 255 + 0.5) | 0;
      }
      idx += 4;
    }
  }
}

function evalClipChannel(
  clip: Clip,
  propKey: string,
  fallback: number,
  frame: number,
  fps: number,
  index: number,
  durationFrames: number,
  allClips: Clip[]
): number {
  const kfs = clip.keyframes?.[propKey];
  const keyed = TimeDatabaseEngine.evaluateKeyframes(kfs, frame, fallback, fps);
  const expr = clip.expressions?.[propKey];
  if (!expr) return keyed;
  return TimeDatabaseEngine.evaluateExpression(expr, {
    frame,
    fps,
    value: keyed,
    index,
    durationFrames,
    keyframes: kfs,
    allClips,
    propertyKey: propKey,
  });
}

interface WorldSpatialTransform {
  x: number;
  y: number;
  rotDeg: number;
  sx: number;
  sy: number;
}

/**
 * Recursive Parent Pick-Whip (@) spatial transform chain (BEE parity):
 * Spatial transforms (anchor, position, scale, rotation) multiply down the parent chain;
 * Opacity is intentionally NOT inherited.
 */
function resolveWorldSpatialTransform(
  clip: Clip,
  allClips: Clip[],
  frame: number,
  fps: number,
  durationFrames: number,
  visited = new Set<string>()
): WorldSpatialTransform {
  const index = Math.max(0, allClips.findIndex((c) => c.id === clip.id));
  const lx = evalClipChannel(clip, 'position.x', clip.transform.position[0], frame, fps, index, durationFrames, allClips);
  const ly = evalClipChannel(clip, 'position.y', clip.transform.position[1], frame, fps, index, durationFrames, allClips);
  const lrot = evalClipChannel(clip, 'rotation', clip.transform.rotation[2], frame, fps, index, durationFrames, allClips);
  const lsx = evalClipChannel(clip, 'scale', clip.transform.scale[0], frame, fps, index, durationFrames, allClips);
  const lsy = clip.transform.scale[1] * (lsx / Math.max(1e-4, clip.transform.scale[0]));

  if (!clip.parentId || visited.has(clip.parentId)) {
    return { x: lx, y: ly, rotDeg: lrot, sx: lsx, sy: lsy };
  }

  const parent = allClips.find((c) => c.id === clip.parentId);
  if (!parent) {
    return { x: lx, y: ly, rotDeg: lrot, sx: lsx, sy: lsy };
  }

  visited.add(clip.id);
  const pw = resolveWorldSpatialTransform(parent, allClips, frame, fps, durationFrames, visited);
  const rad = (pw.rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rx = lx * pw.sx * cos - ly * pw.sy * sin;
  const ry = lx * pw.sx * sin + ly * pw.sy * cos;

  return {
    x: pw.x + rx,
    y: pw.y + ry,
    rotDeg: pw.rotDeg + lrot,
    sx: pw.sx * lsx,
    sy: pw.sy * lsy,
  };
}

function applyVectorMasks(
  ctx: CanvasRenderingContext2D,
  masks: ClipMask[] | undefined,
  width: number,
  height: number
): void {
  if (!masks || masks.length === 0) return;
  const addMask = masks.find((m) => m.mode !== 'subtract') ?? masks[0];
  if (!addMask || addMask.points.length < 3) return;

  ctx.beginPath();
  addMask.points.forEach((pt, idx) => {
    const px = pt.x * width;
    const py = pt.y * height;
    if (idx === 0) ctx.moveTo(px, py);
    else ctx.lineTo(px, py);
  });
  ctx.closePath();
  ctx.clip();
}

function applyCanvasSpatialTransform(
  ctx: CanvasRenderingContext2D,
  spatial: WorldSpatialTransform,
  anchor: [number, number, number] | undefined,
  width: number,
  height: number
): void {
  const ax = anchor?.[0] ?? 0;
  const ay = anchor?.[1] ?? 0;
  if (
    spatial.x === 0 &&
    spatial.y === 0 &&
    spatial.rotDeg === 0 &&
    spatial.sx === 1 &&
    spatial.sy === 1 &&
    ax === 0 &&
    ay === 0
  ) {
    return;
  }
  ctx.translate(width * 0.5 + spatial.x, height * 0.5 + spatial.y);
  if (spatial.rotDeg !== 0) ctx.rotate((spatial.rotDeg * Math.PI) / 180);
  if (spatial.sx !== 1 || spatial.sy !== 1) ctx.scale(spatial.sx, spatial.sy);
  ctx.translate(-width * 0.5 - ax, -height * 0.5 - ay);
}


export class CompositorEngine {
  private static canvas: HTMLCanvasElement | null = null;
  private static ctx: CanvasRenderingContext2D | null = null;
  private static sharedBuffer: SharedArrayBuffer | ArrayBuffer | null = null;
  private static sharedView: Uint8Array | null = null;
  private static sharedActive = false;
  private static defaultWidth = 1280;
  private static defaultHeight = 720;

  private static ensureSurface(width: number, height: number): CanvasRenderingContext2D {
    if (!this.canvas) {
      this.canvas = document.createElement('canvas');
      this.ctx = this.canvas.getContext('2d', { willReadFrequently: true });
    }
    if (this.canvas.width !== width || this.canvas.height !== height) {
      this.canvas.width = width;
      this.canvas.height = height;
    }
    if (!this.ctx) {
      throw new Error('CompositorEngine: unable to acquire 2D rendering context');
    }
    return this.ctx;
  }

  private static ensureFrameMemoryPool(byteLength: number): Uint8Array {
    if (this.sharedView && this.sharedView.byteLength === byteLength) {
      return this.sharedView;
    }

    if (typeof SharedArrayBuffer !== 'undefined') {
      try {
        this.sharedBuffer = new SharedArrayBuffer(byteLength);
        this.sharedView = new Uint8Array(this.sharedBuffer);
        this.sharedActive = true;
        return this.sharedView;
      } catch (_) {
        // Fallback to standard ArrayBuffer if COOP/COEP headers are not active in external browser
      }
    }

    this.sharedBuffer = new ArrayBuffer(byteLength);
    this.sharedView = new Uint8Array(this.sharedBuffer);
    this.sharedActive = false;
    return this.sharedView;
  }

  public static isSharedMemoryEnabled(): boolean {
    return this.sharedActive || (typeof window !== 'undefined' && Boolean(window.crossOriginIsolated));
  }

  private static async renderLayerContent(
    ctx: CanvasRenderingContext2D,
    clip: Clip,
    activeClips: Clip[],
    width: number,
    height: number,
    currentFrame: number,
    fps: number,
    nodeParams: StudioNodeParams
  ): Promise<void> {
    const t = currentFrame / Math.max(1, fps);

    if (clip.type === 'null') {
      return;
    }

    if (clip.type === 'adjustment' || clip.switches?.adjustmentLayer) {
      ctx.fillStyle = 'rgba(56, 189, 248, 0.08)';
      ctx.fillRect(0, 0, width, height);
      return;
    }

    if (clip.type === 'video' || clip.type === 'image') {
      const clipLocalFrame = Math.max(0, currentFrame - clip.startFrame + (clip.inPoint ?? 0));
      const decodedFrame = await MediaDecoderRing.extractVideoFrame(
        clip.sourceUrl,
        clip.type,
        clipLocalFrame,
        fps
      );

      if (decodedFrame) {
        try {
          ctx.drawImage(decodedFrame as CanvasImageSource, 0, 0, width, height);
        } finally {
          if (typeof VideoFrame !== 'undefined' && decodedFrame instanceof VideoFrame) {
            decodedFrame.close();
          }
        }
      } else {
        const bgGrad = ctx.createRadialGradient(
          width * (0.5 + Math.sin(t * 0.35) * 0.12),
          height * (0.45 + Math.cos(t * 0.25) * 0.08),
          width * 0.04,
          width * 0.5,
          height * 0.5,
          width * 0.75
        );
        bgGrad.addColorStop(0.0, '#3b1d6e');
        bgGrad.addColorStop(0.35, '#0f2854');
        bgGrad.addColorStop(0.7, '#091326');
        bgGrad.addColorStop(1.0, '#04060b');
        ctx.fillStyle = bgGrad;
        ctx.fillRect(0, 0, width, height);

        const plumeGrad = ctx.createRadialGradient(
          width * (0.35 + Math.cos(t * 0.4) * 0.15),
          height * (0.58 + Math.sin(t * 0.3) * 0.1),
          10,
          width * 0.4,
          height * 0.55,
          width * 0.45
        );
        plumeGrad.addColorStop(0.0, 'rgba(56, 189, 248, 0.38)');
        plumeGrad.addColorStop(0.5, 'rgba(168, 85, 247, 0.18)');
        plumeGrad.addColorStop(1.0, 'rgba(0, 0, 0, 0)');
        ctx.fillStyle = plumeGrad;
        ctx.fillRect(0, 0, width, height);

        for (let i = 0; i < 90; i++) {
          const seedX = ((i * 73856093) % 1000) / 1000;
          const seedY = ((i * 19349663) % 1000) / 1000;
          const speed = 0.02 + (i % 5) * 0.012;
          const sxPos = ((seedX + t * speed) % 1) * width;
          const syPos = seedY * height;
          const radius = (i % 3) + 0.8;
          ctx.fillStyle = i % 7 === 0 ? '#93c5fd' : i % 11 === 0 ? '#f0abfc' : '#ffffff';
          ctx.beginPath();
          ctx.arc(sxPos, syPos, radius, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    if (clip.type === 'shape') {
      const cx = width * 0.5;
      const cy = height * 0.5;
      const r = Math.min(width, height) * 0.2;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.strokeStyle = '#00f0ff';
      ctx.fillStyle = 'rgba(0, 240, 255, 0.16)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      for (let i = 0; i < 6; i++) {
        const ang = (i * Math.PI) / 3 + t * 0.3;
        const px = Math.cos(ang) * r;
        const py = Math.sin(ang) * r;
        if (i === 0) ctx.moveTo(px, py);
        else ctx.lineTo(px, py);
      }
      ctx.closePath();
      ctx.fill();
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (clip.type === 'solid') {
      const horizonY = height * 0.68;
      ctx.strokeStyle = 'rgba(56, 189, 248, 0.22)';
      ctx.lineWidth = 1.2;

      for (let i = -10; i <= 10; i++) {
        ctx.beginPath();
        ctx.moveTo(width * 0.5 + i * (width * 0.025), horizonY);
        ctx.lineTo(width * 0.5 + i * (width * 0.12), height);
        ctx.stroke();
      }

      const phase = (t * 1.5) % 1;
      for (let row = 0; row < 7; row++) {
        const p = (row + phase) / 7;
        const y = horizonY + p * p * (height - horizonY);
        ctx.beginPath();
        ctx.moveTo(0, y);
        ctx.lineTo(width, y);
        ctx.stroke();
      }

      const cx = width * 0.5;
      const cy = height * 0.46;
      const baseR = Math.min(width, height) * 0.22;

      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(t * 0.65);
      ctx.strokeStyle = 'rgba(96, 165, 250, 0.55)';
      ctx.lineWidth = 2;
      ctx.setLineDash([14, 8]);
      ctx.beginPath();
      ctx.arc(0, 0, baseR, 0, Math.PI * 2);
      ctx.stroke();

      ctx.rotate(-t * 1.3);
      ctx.strokeStyle = 'rgba(192, 132, 252, 0.5)';
      ctx.setLineDash([6, 10]);
      ctx.beginPath();
      ctx.arc(0, 0, baseR * 0.74, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
      return;
    }

    if (clip.type === 'text') {
      const cfg = clip.textConfig;
      const cx = width * 0.5;
      const cy = height * 0.46;
      const primaryVideoClip = activeClips.find((c) => c.trackId === 'track-v1') || clip;
      const headline = cfg?.content?.trim() || primaryVideoClip.name.replace(/\.[^.]+$/, '').toUpperCase();
      const fontSize = Math.max(14, Math.round((cfg?.fontSize ?? 52) * (width / 1280)));
      const trackingPx = (cfg?.tracking ?? 2) * (width / 1280);
      const fontSpec = `${cfg?.fontWeight ?? 700} ${fontSize}px ${cfg?.fontFamily ?? 'Inter, system-ui, sans-serif'}`;

      ctx.save();
      ctx.font = fontSpec;
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';

      const chars = Array.from(headline);
      const widths = chars.map((ch) => ctx.measureText(ch).width + trackingPx);
      const totalWidth = widths.reduce((acc, w) => acc + w, 0);
      let cursorX = cx - totalWidth * 0.5;

      const rStart = ((cfg?.rangeStartPct ?? 0) + (cfg?.rangeOffsetPct ?? 0)) / 100;
      const rEnd = ((cfg?.rangeEndPct ?? 100) + (cfg?.rangeOffsetPct ?? 0)) / 100;
      const lo = Math.min(rStart, rEnd);
      const hi = Math.max(rStart, rEnd);

      // 3D Extruded Bevel Stack (when 3D Layer / extrude3D is active)
      const extrudeLayers = cfg?.extrude3D || clip.switches?.is3D ? 6 : 0;

      chars.forEach((ch, idx) => {
        const charNorm = chars.length <= 1 ? 0.5 : idx / (chars.length - 1);
        const inRange = charNorm >= lo && charNorm <= hi ? 1 : 0;
        const charYOffset = inRange * (cfg?.offsetY ?? 0) * (height / 720);
        const charCenterX = cursorX + widths[idx] * 0.5;
        const charCenterY = cy - 8 + charYOffset;

        for (let d = extrudeLayers; d >= 1; d--) {
          ctx.fillStyle = d === extrudeLayers ? 'rgba(14, 165, 233, 0.35)' : 'rgba(30, 58, 138, 0.65)';
          ctx.fillText(ch, charCenterX + d * 1.4, charCenterY + d * 1.4);
        }

        ctx.shadowColor = 'rgba(59, 130, 246, 0.75)';
        ctx.shadowBlur = 18;
        ctx.fillStyle = cfg?.color || '#ffffff';
        ctx.fillText(ch, charCenterX, charCenterY);
        cursorX += widths[idx];
      });

      ctx.shadowBlur = 0;
      ctx.fillStyle = '#93c5fd';
      ctx.font = `500 ${Math.round(width * 0.013)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `FRAME ${String(currentFrame).padStart(4, '0')}  •  LAYERS ${activeClips.length}  •  EXP ${nodeParams.exposure >= 0 ? '+' : ''}${nodeParams.exposure.toFixed(2)} EV  •  CON ${(nodeParams.contrast * 100).toFixed(0)}%`,
        cx,
        cy + Math.round(height * 0.07)
      );
      ctx.restore();
    }
  }

  private static async renderSceneToSurface(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    currentFrame: number,
    clips: Clip[],
    nodeParams: StudioNodeParams
  ): Promise<void> {
    const storeState = useStudioStore.getState();
    const fps = Math.max(1, storeState.composition.fps || 30);
    const durationFrames = Math.max(1, storeState.composition.durationFrames || 900);
    const trackFlags = storeState.tracks;
    const anySolo = Object.values(trackFlags).some((t) => t.solo);

    ctx.save();
    if (nodeParams.blur > 0.05) {
      ctx.filter = `blur(${nodeParams.blur.toFixed(1)}px)`;
    } else {
      ctx.filter = 'none';
    }

    // Clear base frame
    ctx.fillStyle = '#05070d';
    ctx.fillRect(0, 0, width, height);

    // Global node transform
    const [tx, ty] = nodeParams.transform.position;
    const [, , rz] = nodeParams.transform.rotation;
    const [sx, sy] = nodeParams.transform.scale;
    ctx.translate(width * 0.5 + tx, height * 0.5 + ty);
    if (rz !== 0) ctx.rotate((rz * Math.PI) / 180);
    if (sx !== 1 || sy !== 1) ctx.scale(sx, sy);
    ctx.translate(-width * 0.5, -height * 0.5);

    // Filter active visual clips and sort in bottom-up z-index order (track-v1 -> track-v2 -> track-v3)
    const activeClips = clips
      .filter((c) => {
        if (c.type === 'audio') return false;
        const track = trackFlags[c.trackId];
        if (track && track.visible === false) return false;
        if (anySolo && !track?.solo) return false;
        return currentFrame >= c.startFrame && currentFrame < c.startFrame + c.durationFrames;
      })
      .sort((a, b) => trackBottomUpOrder(a.trackId) - trackBottomUpOrder(b.trackId));

    const matteUsedIds = new Set(
      activeClips
        .filter((c) => c.trackMatteMode && c.trackMatteMode !== 'none' && c.trackMatteLayerId)
        .map((c) => c.trackMatteLayerId as string)
    );

    for (const clip of activeClips) {
      if (matteUsedIds.has(clip.id)) {
        // Track matte source layers are hidden from direct visual output per AE convention.
        continue;
      }

      const clipIndex = Math.max(0, clips.findIndex((c) => c.id === clip.id));
      const clipOpacity = evalClipChannel(
        clip,
        'opacity',
        clip.transform.opacity,
        currentFrame,
        fps,
        clipIndex,
        durationFrames,
        clips
      );
      const spatial = resolveWorldSpatialTransform(clip, clips, currentFrame, fps, durationFrames);
      const isTME = Boolean(clip.switches?.continuouslyRasterize);

      const hasTrackMatte = Boolean(
        clip.trackMatteMode && clip.trackMatteMode !== 'none' && clip.trackMatteLayerId
      );
      const matteClip = hasTrackMatte
        ? clips.find((c) => c.id === clip.trackMatteLayerId)
        : undefined;

      // Render into a temporary layer canvas when track mattes or raster MET ordering require isolation.
      if (matteClip && typeof document !== 'undefined') {
        const layerCanvas = document.createElement('canvas');
        layerCanvas.width = width;
        layerCanvas.height = height;
        const lctx = layerCanvas.getContext('2d');
        if (lctx) {
          lctx.save();
          if (isTME) {
            applyCanvasSpatialTransform(lctx, spatial, clip.transform.anchorPoint, width, height);
            applyVectorMasks(lctx, clip.masks, width, height);
          } else {
            applyVectorMasks(lctx, clip.masks, width, height);
            applyCanvasSpatialTransform(lctx, spatial, clip.transform.anchorPoint, width, height);
          }
          await this.renderLayerContent(
            lctx,
            clip,
            activeClips,
            width,
            height,
            currentFrame,
            fps,
            nodeParams
          );
          lctx.restore();

          const matteCanvas = document.createElement('canvas');
          matteCanvas.width = width;
          matteCanvas.height = height;
          const mctx = matteCanvas.getContext('2d');
          if (mctx) {
            const matteSpatial = resolveWorldSpatialTransform(
              matteClip,
              clips,
              currentFrame,
              fps,
              durationFrames
            );
            mctx.save();
            applyCanvasSpatialTransform(mctx, matteSpatial, matteClip.transform.anchorPoint, width, height);
            await this.renderLayerContent(
              mctx,
              matteClip,
              activeClips,
              width,
              height,
              currentFrame,
              fps,
              nodeParams
            );
            mctx.restore();

            if (clip.trackMatteMode === 'luma' || clip.trackMatteMode === 'lumaInverted') {
              const img = mctx.getImageData(0, 0, width, height);
              const px = img.data;
              const inv = clip.trackMatteMode === 'lumaInverted';
              for (let i = 0; i < px.length; i += 4) {
                const lum = Math.round(0.2126 * px[i] + 0.7152 * px[i + 1] + 0.0722 * px[i + 2]);
                px[i + 3] = inv ? 255 - lum : lum;
              }
              mctx.putImageData(img, 0, 0);
            }

            lctx.save();
            lctx.globalCompositeOperation =
              clip.trackMatteMode === 'alphaInverted' || clip.trackMatteMode === 'lumaInverted'
                ? 'destination-out'
                : 'destination-in';
            lctx.drawImage(matteCanvas, 0, 0);
            lctx.restore();
          }

          ctx.save();
          ctx.globalAlpha = clamp01(clipOpacity * nodeParams.transform.opacity);
          ctx.globalCompositeOperation = clip.blendMode || 'source-over';
          ctx.drawImage(layerCanvas, 0, 0);
          ctx.globalCompositeOperation = 'source-over';
          ctx.restore();
          continue;
        }
      }

      ctx.save();
      ctx.globalAlpha = clamp01(clipOpacity * nodeParams.transform.opacity);
      ctx.globalCompositeOperation = clip.blendMode || 'source-over';

      if (isTME) {
        // TME: Transform -> Masks -> Source/Effects
        applyCanvasSpatialTransform(ctx, spatial, clip.transform.anchorPoint, width, height);
        applyVectorMasks(ctx, clip.masks, width, height);
      } else {
        // MET: Masks -> Transform
        applyVectorMasks(ctx, clip.masks, width, height);
        applyCanvasSpatialTransform(ctx, spatial, clip.transform.anchorPoint, width, height);
      }

      await this.renderLayerContent(
        ctx,
        clip,
        activeClips,
        width,
        height,
        currentFrame,
        fps,
        nodeParams
      );

      ctx.globalCompositeOperation = 'source-over';
      ctx.restore();
    }

    ctx.restore();
  }

  public static async evaluateFrame(
    currentFrame: number,
    clips?: Clip[],
    nodeParams?: StudioNodeParams,
    targetWidth = this.defaultWidth,
    targetHeight = this.defaultHeight
  ): Promise<EvaluatedFrameResult> {
    const started = performance.now();
    const storeState = useStudioStore.getState();
    const activeClips = clips ?? storeState.clips;
    const activeParams = nodeParams ?? storeState.nodeParams;

    const surfaceWidth = Math.max(64, Math.min(1920, Math.round(targetWidth * 0.5)));
    const surfaceHeight = Math.max(36, Math.min(1080, Math.round(targetHeight * 0.5)));

    const dagResult = await DAGScheduler.evaluate(
      currentFrame,
      activeClips,
      activeParams,
      targetWidth,
      targetHeight,
      surfaceWidth,
      surfaceHeight,
      {
        executeUpstreamRasterStage: async () => {
          const ctx = this.ensureSurface(surfaceWidth, surfaceHeight);
          await this.renderSceneToSurface(
            ctx,
            surfaceWidth,
            surfaceHeight,
            currentFrame,
            activeClips,
            activeParams
          );
          const imageData = ctx.getImageData(0, 0, surfaceWidth, surfaceHeight);
          return imageData.data;
        },
        executeColorStage: async (
          preColorPixels: Uint8ClampedArray,
          activeWidth: number,
          activeHeight: number
        ) => {
          const pooledView = this.ensureFrameMemoryPool(preColorPixels.byteLength);
          pooledView.set(preColorPixels);

          let rawBackend = 'browser-fallback';
          const api = typeof window !== 'undefined' ? window.electronAPI : undefined;

          if (api?.renderFrameNative) {
            try {
              const ipcPayload =
                typeof SharedArrayBuffer !== 'undefined' &&
                this.sharedBuffer instanceof SharedArrayBuffer
                  ? new Uint8Array(pooledView)
                  : pooledView;

              const res = await api.renderFrameNative(ipcPayload, currentFrame, {
                width: activeWidth,
                height: activeHeight,
                exposure: activeParams.exposure,
                contrast: activeParams.contrast,
                saturation: activeParams.saturation,
                vignette: activeParams.vignette,
                grain: activeParams.grain,
                opacity: activeParams.transform.opacity,
                blur: 0,
              });
              if (res && res.status === 'success') {
                rawBackend = res.backend || (res.nativeLoaded ? 'cpu' : 'js-fallback');
                if (res.buffer && res.buffer.byteLength === preColorPixels.byteLength) {
                  pooledView.set(res.buffer);
                }
              } else {
                applyBrowserColorFallback(
                  pooledView,
                  activeWidth,
                  activeHeight,
                  currentFrame,
                  activeParams
                );
              }
            } catch (_) {
              applyBrowserColorFallback(
                pooledView,
                activeWidth,
                activeHeight,
                currentFrame,
                activeParams
              );
            }
          } else {
            applyBrowserColorFallback(
              pooledView,
              activeWidth,
              activeHeight,
              currentFrame,
              activeParams
            );
          }

          const gradedPixels = new Uint8ClampedArray(pooledView.byteLength);
          gradedPixels.set(pooledView);

          return {
            gradedPixels,
            backend: classifyBackend(rawBackend),
            rawBackend,
            sharedMemoryActive: this.isSharedMemoryEnabled(),
          };
        },
      }
    );

    const latencyMs = Number((performance.now() - started).toFixed(2));

    useStudioStore.getState().setTelemetry({
      latencyMs,
      backend: dagResult.backend,
      rawBackend: dagResult.rawBackend,
      frame: currentFrame,
      width: targetWidth,
      height: targetHeight,
      sharedMemoryActive: dagResult.sharedMemoryActive,
      cacheHit: dagResult.cacheHit,
      cacheSize: dagResult.cacheStats.size,
      cacheHits: dagResult.cacheStats.hits,
      dirtyNodes: dagResult.dirtyNodes,
      aiActive: dagResult.aiActive,
      aiMode: dagResult.aiMode,
      aiLatencyMs: dagResult.aiLatencyMs,
      aiOffline: dagResult.aiOffline,
    });

    return {
      bitmap: dagResult.bitmap,
      width: targetWidth,
      height: targetHeight,
      frameNumber: currentFrame,
      latencyMs,
      backend: dagResult.backend,
      rawBackend: dagResult.rawBackend,
      sharedMemoryActive: dagResult.sharedMemoryActive,
      cacheHit: dagResult.cacheHit,
      dirtyNodes: dagResult.dirtyNodes,
      aiActive: dagResult.aiActive,
      aiMode: dagResult.aiMode,
      aiLatencyMs: dagResult.aiLatencyMs,
      aiOffline: dagResult.aiOffline,
    };
  }
}

export default CompositorEngine;
