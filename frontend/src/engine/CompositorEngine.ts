import { Clip, ClipMask, Keyframe, PaintStroke, PuppetPin } from '@/types/core';
import { StudioNodeParams, useStudioStore } from '@/store/useStudioStore';
import { DAGScheduler } from '@/engine/DAGScheduler';
import { TimeDatabaseEngine } from '@/engine/TimeDatabaseEngine';
import { renderShapeClip2D } from '@/engine/ShapeOperators';
import { renderAnimatedText2D } from '@/engine/TextShaperEngine';
import { Scene3DEngine } from '@/engine/Scene3DEngine';
import { WebGL2EffectPipeline } from '@/engine/WebGL2EffectPipeline';
import { resolveEffectSpec } from '@/engine/EffectDefinitions';
import { AiMatteCache } from '@/engine/AiMatteCache';
import { PhysicsSimulationEngine, type PhysicsOffset } from '@/engine/PhysicsSimulationEngine';

function buildStudioEffectNodes(p: StudioNodeParams): Array<Record<string, unknown>> {
  const nodes: Array<Record<string, unknown>> = [
    {
      op: 'exposureContrastSat',
      exposure: p.exposure,
      contrast: p.contrast,
      saturation: p.saturation,
      opacity: p.transform.opacity,
    },
  ];
  if ((p.glowIntensity ?? 0) > 0) {
    nodes.push({
      op: 'glowBloom',
      threshold: p.glowThreshold ?? 0.85,
      sigma: 8.0,
      intensity: p.glowIntensity,
    });
  }
  if (p.lut3d && p.lut3d.size >= 2) {
    nodes.push({
      op: 'lut3d',
      lutData: p.lut3d.data,
      lutSize: p.lut3d.size,
      intensity: p.lut3d.intensity,
      domainMin: p.lut3d.domainMin ?? [0, 0, 0],
      domainMax: p.lut3d.domainMax ?? [1, 1, 1],
    });
  }
  if (p.toneMapAces) {
    nodes.push({ op: 'toneMapACES', exposureScale: 1.0 });
  }
  if (p.vignette > 0 || p.grain > 0) {
    nodes.push({
      op: 'vignetteGrain',
      vignette: p.vignette,
      grain: p.grain,
      opacity: 1.0,
    });
  }
  return nodes;
}

export interface EvaluatedFrameResult {
  bitmap: ImageBitmap;
  width: number;
  height: number;
  frameNumber: number;
  latencyMs: number;
  backend: 'CUDA' | 'GPU' | 'CPU' | 'Fallback';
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
  lastFrameCanvas?: HTMLCanvasElement;
  status: 'loading' | 'ready' | 'failed';
  errorMessage?: string;
  durationSeconds: number;
  lastUsedTick: number;
  readyPromise: Promise<boolean>;
}

function getSourceDimensions(source: CanvasImageSource): { width: number; height: number } {
  if (typeof HTMLVideoElement !== 'undefined' && source instanceof HTMLVideoElement) {
    return { width: source.videoWidth, height: source.videoHeight };
  }
  if (typeof HTMLImageElement !== 'undefined' && source instanceof HTMLImageElement) {
    return { width: source.naturalWidth || source.width, height: source.naturalHeight || source.height };
  }
  if (typeof VideoFrame !== 'undefined' && source instanceof VideoFrame) {
    return { width: source.displayWidth || source.codedWidth, height: source.displayHeight || source.codedHeight };
  }
  const sized = source as { width?: number; height?: number };
  return { width: Number(sized.width ?? 0), height: Number(sized.height ?? 0) };
}

/**
 * Hardware-Accelerated WebCodecs MediaDecoderRing.
 * Maintains a bounded ring of offscreen <video> / <img> decoders for local file URLs
 * and extracts hardware-decoded frames at exact frame timestamps.
 */
export class MediaDecoderRing {
  private static readonly maxSlots = 8;
  private static readonly slots = new Map<string, DecoderSlot>();
  private static tick = 0;

  public static isSyntheticDemoPath(rawPath: string): boolean {
    const normalized = rawPath.replace(/\\/g, '/').toLowerCase();
    return (
      normalized.endsWith('backend/uploads/deep space suite.mp4') ||
      normalized.endsWith('backend/uploads/main titles.mov') ||
      normalized.endsWith('backend/uploads/nebula plate 4k.png') ||
      normalized.endsWith('backend/uploads/sub-bass drone stem.wav')
    );
  }

  public static getSlotStatus(sourceUrl?: string): { status: DecoderSlot['status'] | 'idle'; errorMessage?: string } {
    if (!sourceUrl) return { status: 'idle' };
    const slot = this.slots.get(sourceUrl);
    if (!slot) return { status: 'idle' };
    return { status: slot.status, errorMessage: slot.errorMessage };
  }

  public static clearSlot(sourceUrl?: string): void {
    if (!sourceUrl) return;
    const existing = this.slots.get(sourceUrl);
    this.slots.delete(sourceUrl);
    if (existing?.video) {
      try {
        existing.video.pause();
        existing.video.removeAttribute('src');
        existing.video.load();
      } catch (_) {
        // Ignore cleanup errors
      }
    }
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
      if (typeof window !== 'undefined' && window.location?.protocol?.startsWith('http')) {
        return `/api/bridge/media-file?path=${encodeURIComponent(trimmed)}`;
      }
      const forward = trimmed.replace(/\\/g, '/');
      const encoded = forward
        .split('/')
        .map((segment, idx) => (idx === 0 ? segment : encodeURIComponent(segment)))
        .join('/');
      return `file:///${encoded}`;
    }

    return null;
  }

  private static notifyInvalidate(): void {
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cx:invalidate-preview'));
    }
  }

  private static captureLastFrame(slot: DecoderSlot, video: HTMLVideoElement): void {
    if (typeof document === 'undefined' || video.videoWidth <= 0 || video.videoHeight <= 0 || video.seeking) {
      return;
    }
    const maxDim = 1920;
    const scale = Math.min(1, maxDim / Math.max(video.videoWidth, video.videoHeight));
    const cw = Math.max(2, Math.round(video.videoWidth * scale));
    const ch = Math.max(2, Math.round(video.videoHeight * scale));
    if (!slot.lastFrameCanvas) {
      slot.lastFrameCanvas = document.createElement('canvas');
    }
    if (slot.lastFrameCanvas.width !== cw || slot.lastFrameCanvas.height !== ch) {
      slot.lastFrameCanvas.width = cw;
      slot.lastFrameCanvas.height = ch;
    }
    const fctx = slot.lastFrameCanvas.getContext('2d');
    if (fctx) {
      fctx.clearRect(0, 0, cw, ch);
      fctx.drawImage(video, 0, 0, cw, ch);
    }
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

  public static pauseAllVideos(): void {
    for (const slot of this.slots.values()) {
      if (slot.video && !slot.video.paused) {
        try {
          slot.video.pause();
        } catch (_) {
          // Ignore pause errors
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
      if (resolvedUrl.startsWith('http://') || resolvedUrl.startsWith('https://') || resolvedUrl.startsWith('/')) {
        img.crossOrigin = 'anonymous';
      }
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
            slot.errorMessage = 'Image load timed out';
            this.notifyInvalidate();
            resolve(false);
          }
        }, 6000);

        img.onload = () => {
          clearTimeout(timer);
          slot.status = 'ready';
          slot.errorMessage = undefined;
          this.notifyInvalidate();
          resolve(true);
        };
        img.onerror = () => {
          clearTimeout(timer);
          slot.status = 'failed';
          slot.errorMessage = 'Failed to decode image';
          this.notifyInvalidate();
          resolve(false);
        };
      });

      img.src = resolvedUrl;
      this.slots.set(sourceUrl, slot);
      return slot;
    }

    const video = document.createElement('video');
    video.preload = 'auto';
    video.muted = true; // Web Audio AudioEngine handles synchronized audio + meters + scrubbing
    video.playsInline = true;
    if (resolvedUrl.startsWith('http://') || resolvedUrl.startsWith('https://') || resolvedUrl.startsWith('/')) {
      video.crossOrigin = 'anonymous';
    }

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
      let settled = false;
      const cleanupListeners = () => {
        video.removeEventListener('loadedmetadata', onMetadata);
        video.removeEventListener('loadeddata', onLoaded);
        video.removeEventListener('canplay', onLoaded);
        video.removeEventListener('error', onError);
      };

      const onMetadata = () => {
        if (Number.isFinite(video.duration) && video.duration > 0) {
          slot.durationSeconds = video.duration;
        }
      };

      const timer = setTimeout(() => {
        if (slot.status === 'loading' && !settled) {
          settled = true;
          cleanupListeners();
          slot.status = 'failed';
          slot.errorMessage = 'Video stream timed out';
          this.notifyInvalidate();
          resolve(false);
        }
      }, 6000);

      const onLoaded = () => {
        if (Number.isFinite(video.duration) && video.duration > 0) {
          slot.durationSeconds = video.duration;
        }
        if (video.readyState < 2 && video.videoWidth <= 0) {
          return;
        }
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          cleanupListeners();
        }
        slot.status = 'ready';
        slot.errorMessage = undefined;
        this.captureLastFrame(slot, video);
        this.notifyInvalidate();
        resolve(true);
      };

      const onError = () => {
        clearTimeout(timer);
        if (!settled) {
          settled = true;
          cleanupListeners();
        }
        slot.status = 'failed';
        const code = video.error?.code;
        slot.errorMessage = code ? `Decode error (${code})` : 'Failed to load video stream';
        this.notifyInvalidate();
        resolve(false);
      };

      video.addEventListener('loadedmetadata', onMetadata);
      video.addEventListener('loadeddata', onLoaded);
      video.addEventListener('canplay', onLoaded);
      video.addEventListener('error', onError);
    });

    video.src = resolvedUrl;
    video.load();
    this.slots.set(sourceUrl, slot);
    return slot;
  }

  /**
   * Seeks the offscreen media element to `clipLocalFrame` and extracts a decoded
   * video/image/cached-frame surface (or null if synthetic/unavailable).
   */
  public static async extractVideoFrame(
    sourceUrl: string | undefined,
    clipType: Clip['type'],
    clipLocalFrame: number,
    fps = 30,
    isPlaying = false
  ): Promise<CanvasImageSource | null> {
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
      if (!ready && (slot.status as string) !== 'ready') {
        return null;
      }
    }

    const safeFps = Math.max(1, fps);
    const targetSeconds = Math.max(0, clipLocalFrame / safeFps);

    if (slot.kind === 'image' && slot.image) {
      return slot.image.complete && slot.image.naturalWidth > 0 ? slot.image : null;
    }

    const video = slot.video;
    if (!video || video.readyState < 2) {
      return slot.lastFrameCanvas ?? null;
    }

    const duration = Math.max(0.1, slot.durationSeconds || video.duration || 30);
    const wrappedTime = targetSeconds % duration;

    if (isPlaying) {
      const drift = Math.abs(video.currentTime - wrappedTime);
      if (drift > 0.35 && !video.seeking) {
        try {
          video.currentTime = wrappedTime;
        } catch (_) {
          // Ignore seek errors
        }
      }
      if (video.paused) {
        video.play().catch(() => {});
      }
      if (video.videoWidth > 0 && !video.seeking) {
        this.captureLastFrame(slot, video);
        return video;
      }
      return slot.lastFrameCanvas ?? (video.videoWidth > 0 ? video : null);
    }

    if (!video.paused) {
      try {
        video.pause();
      } catch (_) {
        // Ignore pause errors
      }
    }

    const frameTolerance = 0.5 / safeFps;
    if (Math.abs(video.currentTime - wrappedTime) > frameTolerance && !video.seeking) {
      const seekBudgetMs = 220;
      await new Promise<void>((resolve) => {
        let settled = false;
        const finish = () => {
          if (settled) return;
          settled = true;
          clearTimeout(timer);
          video.removeEventListener('seeked', finish);
          resolve();
        };
        const timer = setTimeout(finish, seekBudgetMs);
        video.addEventListener('seeked', finish, { once: true });
        try {
          video.currentTime = wrappedTime;
        } catch (_) {
          finish();
        }
      });
    }

    if (video.videoWidth > 0 && !video.seeking) {
      this.captureLastFrame(slot, video);
      return video;
    }
    return slot.lastFrameCanvas ?? (video.videoWidth > 0 ? video : null);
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

function classifyBackend(raw: string | undefined): 'CUDA' | 'GPU' | 'CPU' | 'Fallback' {
  const lower = (raw || '').toLowerCase();
  if (lower === 'cuda') return 'CUDA';
  if (lower === 'webgl2-gpu' || lower === 'gpu' || lower === 'opencl' || lower === 'nvenc-opencl-gpu') return 'GPU';
  if (lower === 'cpu' || lower === 'cpu-js' || lower === 'nvme-disk-cache') return 'CPU';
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
  visited = new Set<string>(),
  physicsMap?: Map<string, PhysicsOffset>
): WorldSpatialTransform {
  const index = Math.max(0, allClips.findIndex((c) => c.id === clip.id));
  const phys = physicsMap?.get(clip.id);
  const lx = evalClipChannel(clip, 'position.x', clip.transform.position[0], frame, fps, index, durationFrames, allClips) + (phys?.dx ?? 0);
  const ly = evalClipChannel(clip, 'position.y', clip.transform.position[1], frame, fps, index, durationFrames, allClips) + (phys?.dy ?? 0);
  const lrot = evalClipChannel(clip, 'rotation', clip.transform.rotation[2], frame, fps, index, durationFrames, allClips) + (phys?.dRotZ ?? 0);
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
  const pw = resolveWorldSpatialTransform(parent, allClips, frame, fps, durationFrames, visited, physicsMap);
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

function renderPaintStrokes2D(
  ctx: CanvasRenderingContext2D,
  strokes: PaintStroke[] | undefined,
  currentFrame: number,
  width: number,
  height: number
): void {
  if (!strokes || strokes.length === 0) return;
  const scaleFactor = Math.min(width, height) / 720;
  for (const st of strokes) {
    if (st.points.length === 0) continue;
    if (st.duration === 'Single Frame' && Math.round(currentFrame) !== Math.round(st.startFrame)) {
      continue;
    }
    if (st.duration === 'Custom' && (currentFrame < st.startFrame || currentFrame > st.endFrame)) {
      continue;
    }
    let count = st.points.length;
    if (st.duration === 'Write On') {
      const span = Math.max(1, st.endFrame - st.startFrame);
      const t = Math.max(0, Math.min(1, (currentFrame - st.startFrame) / span));
      count = Math.max(1, Math.round(t * st.points.length));
    }
    ctx.save();
    ctx.strokeStyle = st.color || '#c084fc';
    ctx.fillStyle = st.color || '#c084fc';
    ctx.lineWidth = Math.max(1, st.diameter * scaleFactor);
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    ctx.globalAlpha *= Math.max(0.02, Math.min(1, (st.opacity / 100) * (st.flow / 100)));
    ctx.shadowColor = st.color || '#c084fc';
    ctx.shadowBlur = Math.max(0, (100 - st.hardness) * 0.28 * scaleFactor);
    if (count === 1) {
      ctx.beginPath();
      ctx.arc(st.points[0].x * width, st.points[0].y * height, ctx.lineWidth * 0.5, 0, Math.PI * 2);
      ctx.fill();
    } else {
      ctx.beginPath();
      ctx.moveTo(st.points[0].x * width, st.points[0].y * height);
      for (let i = 1; i < count; i++) {
        ctx.lineTo(st.points[i].x * width, st.points[i].y * height);
      }
      ctx.stroke();
    }
    ctx.restore();
  }
}

let puppetSrcCanvas: HTMLCanvasElement | null = null;
function applyPuppetPins2D(
  targetCanvas: HTMLCanvasElement,
  targetCtx: CanvasRenderingContext2D,
  pins: PuppetPin[] | undefined,
  width: number,
  height: number
): void {
  if (!pins || pins.length === 0 || typeof document === 'undefined') return;
  const activePins = pins.filter((p) => Math.abs(p.dx) > 0.2 || Math.abs(p.dy) > 0.2);
  if (activePins.length === 0) return;

  if (!puppetSrcCanvas) puppetSrcCanvas = document.createElement('canvas');
  if (puppetSrcCanvas.width !== width || puppetSrcCanvas.height !== height) {
    puppetSrcCanvas.width = width;
    puppetSrcCanvas.height = height;
  }
  const sctx = puppetSrcCanvas.getContext('2d');
  if (!sctx) return;
  sctx.clearRect(0, 0, width, height);
  sctx.drawImage(targetCanvas, 0, 0);

  const cols = 14;
  const rows = 8;
  const srcPts: Array<{ sx: number; sy: number; dx: number; dy: number }> = [];
  for (let r = 0; r <= rows; r++) {
    for (let c = 0; c <= cols; c++) {
      const u = c / cols;
      const v = r / rows;
      const sx = u * width;
      const sy = v * height;
      let wSum = 0.001;
      let ox = 0;
      let oy = 0;
      for (const pin of pins) {
        const px = pin.x * width;
        const py = pin.y * height;
        const dist2 = (sx - px) * (sx - px) + (sy - py) * (sy - py);
        const radius2 = Math.pow(Math.max(40, (pin.stiffness ?? 60) * (width / 420)), 2);
        const w = Math.exp(-dist2 / (2 * radius2));
        wSum += w;
        ox += w * pin.dx * (width / 1280);
        oy += w * pin.dy * (height / 720);
      }
      const edgePinFactor = Math.min(1, Math.min(u, 1 - u, v, 1 - v) * 8);
      srcPts.push({
        sx,
        sy,
        dx: sx + (ox / Math.max(1, wSum)) * (0.25 + 0.75 * edgePinFactor),
        dy: sy + (oy / Math.max(1, wSum)) * (0.25 + 0.75 * edgePinFactor),
      });
    }
  }

  targetCtx.save();
  targetCtx.setTransform(1, 0, 0, 1, 0, 0);
  targetCtx.clearRect(0, 0, width, height);

  const drawTri = (
    p0: { sx: number; sy: number; dx: number; dy: number },
    p1: { sx: number; sy: number; dx: number; dy: number },
    p2: { sx: number; sy: number; dx: number; dy: number }
  ) => {
    const den = (p1.sx - p0.sx) * (p2.sy - p0.sy) - (p2.sx - p0.sx) * (p1.sy - p0.sy);
    if (Math.abs(den) < 1e-4) return;
    const a = ((p1.dx - p0.dx) * (p2.sy - p0.sy) - (p2.dx - p0.dx) * (p1.sy - p0.sy)) / den;
    const b = ((p1.dy - p0.dy) * (p2.sy - p0.sy) - (p2.dy - p0.dy) * (p1.sy - p0.sy)) / den;
    const c = ((p2.dx - p0.dx) * (p1.sx - p0.sx) - (p1.dx - p0.dx) * (p2.sx - p0.sx)) / den;
    const d = ((p2.dy - p0.dy) * (p1.sx - p0.sx) - (p1.dy - p0.dy) * (p2.sx - p0.sx)) / den;
    const e = p0.dx - a * p0.sx - c * p0.sy;
    const f = p0.dy - b * p0.sx - d * p0.sy;

    targetCtx.save();
    targetCtx.beginPath();
    targetCtx.moveTo(p0.dx, p0.dy);
    targetCtx.lineTo(p1.dx, p1.dy);
    targetCtx.lineTo(p2.dx, p2.dy);
    targetCtx.closePath();
    targetCtx.clip();
    targetCtx.transform(a, b, c, d, e, f);
    targetCtx.drawImage(puppetSrcCanvas!, 0, 0);
    targetCtx.restore();
  };

  for (let r = 0; r < rows; r++) {
    for (let c = 0; c < cols; c++) {
      const i00 = r * (cols + 1) + c;
      const i10 = i00 + 1;
      const i01 = i00 + (cols + 1);
      const i11 = i01 + 1;
      drawTri(srcPts[i00], srcPts[i10], srcPts[i11]);
      drawTri(srcPts[i00], srcPts[i11], srcPts[i01]);
    }
  }
  targetCtx.restore();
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
  private static layerCanvas: HTMLCanvasElement | null = null;
  private static layerCtx: CanvasRenderingContext2D | null = null;
  private static sharedBuffer: SharedArrayBuffer | ArrayBuffer | null = null;
  private static sharedView: Uint8Array | null = null;
  private static sharedActive = false;
  private static lastTelemetryCommitMs = 0;
  private static defaultWidth = 1280;
  private static defaultHeight = 720;

  private static ensureLayerSurface(width: number, height: number): CanvasRenderingContext2D | null {
    if (typeof document === 'undefined') return null;
    if (!this.layerCanvas) {
      this.layerCanvas = document.createElement('canvas');
      this.layerCtx = this.layerCanvas.getContext('2d', { willReadFrequently: true });
    }
    if (this.layerCanvas.width !== width || this.layerCanvas.height !== height) {
      this.layerCanvas.width = width;
      this.layerCanvas.height = height;
    }
    return this.layerCtx;
  }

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

  /**
   * Resolve a user-requested backend ('auto' → cuda when a CUDA device is
   * available, otherwise cpu). The JS color pipeline stays completely out of
   * the happy path; it is only reached when no native addon is loaded.
   */
  private static async resolveRenderBackend(
    requestedBackend: 'auto' | 'cuda' | 'cpu'
  ): Promise<'cuda' | 'cpu'> {
    if (requestedBackend !== 'auto') return requestedBackend;
    const stored = useStudioStore.getState().deviceInfo;
    if (stored?.cudaAvailable) return 'cuda';
    const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
    if (api?.getEngineDeviceInfo) {
      try {
        const dev = await api.getEngineDeviceInfo();
        if (dev?.cudaAvailable) return 'cuda';
      } catch (_) {
        // Probe failure must never block the UI.
      }
    }
    return 'cpu';
  }

  private static async renderLayerContent(
    ctx: CanvasRenderingContext2D,
    clip: Clip,
    activeClips: Clip[],
    width: number,
    height: number,
    currentFrame: number,
    fps: number,
    nodeParams: StudioNodeParams,
    isPlaying = false
  ): Promise<void> {
    const t = currentFrame / Math.max(1, fps);

    if (clip.type === 'null' || clip.type === 'camera' || clip.type === 'light') {
      return;
    }

    if (clip.type === 'adjustment' || clip.switches?.adjustmentLayer) {
      return;
    }

    if (clip.type === 'video' || clip.type === 'image') {
      const stretch = clip.timeStretch ?? 100;
      const speed = stretch === 0 ? 1 : 100 / Math.abs(stretch);
      const elapsedInClip = Math.max(0, currentFrame - clip.startFrame);
      const clipLocalFrame = stretch < 0
        ? Math.max(0, clip.durationFrames - 1 - Math.round(elapsedInClip * speed)) + (clip.inPoint ?? 0)
        : Math.max(0, Math.round(elapsedInClip * speed) + (clip.inPoint ?? 0));
      const decodedFrame = await MediaDecoderRing.extractVideoFrame(
        clip.sourceUrl,
        clip.type,
        clipLocalFrame,
        fps,
        isPlaying
      );

      if (decodedFrame) {
        Scene3DEngine.updateMediaPlaneTexture(clip.sourceUrl, decodedFrame);
        const { width: srcW, height: srcH } = getSourceDimensions(decodedFrame);
        if (srcW > 0 && srcH > 0) {
          const fitScale = Math.min(width / srcW, height / srcH);
          const drawW = srcW * fitScale;
          const drawH = srcH * fitScale;
          const drawX = (width - drawW) * 0.5;
          const drawY = (height - drawH) * 0.5;
          ctx.drawImage(decodedFrame, drawX, drawY, drawW, drawH);
        } else {
          ctx.drawImage(decodedFrame, 0, 0, width, height);
        }
      } else if (clip.sourceUrl && !MediaDecoderRing.isSyntheticDemoPath(clip.sourceUrl)) {
        const slotState = MediaDecoderRing.getSlotStatus(clip.sourceUrl);
        const isFailed = slotState.status === 'failed';
        ctx.fillStyle = isFailed ? '#160b10' : '#080e1a';
        ctx.fillRect(0, 0, width, height);
        ctx.strokeStyle = isFailed ? 'rgba(248, 113, 113, 0.55)' : 'rgba(56, 189, 248, 0.45)';
        ctx.lineWidth = Math.max(2, Math.round(Math.min(width, height) * 0.004));
        ctx.strokeRect(12, 12, Math.max(8, width - 24), Math.max(8, height - 24));
        const fontSize = Math.max(12, Math.round(Math.min(width, height) * 0.036));
        ctx.fillStyle = isFailed ? '#fca5a5' : '#7dd3fc';
        ctx.font = `600 ${fontSize}px "JetBrains Mono", monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        const title = isFailed ? 'MEDIA OFFLINE' : 'LOADING MEDIA...';
        ctx.fillText(title, width * 0.5, height * 0.46);
        const detail = isFailed && slotState.errorMessage ? `${clip.name} • ${slotState.errorMessage}` : clip.name;
        ctx.fillStyle = 'rgba(226, 232, 240, 0.78)';
        ctx.font = `500 ${Math.max(10, Math.round(fontSize * 0.72))}px "JetBrains Mono", monospace`;
        ctx.fillText(detail.slice(0, 64), width * 0.5, height * 0.55);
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
      renderShapeClip2D(ctx, width, height, t, clip.shapeConfig);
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
      const primaryVideoClip = activeClips.find((c) => c.trackId === 'track-v1') || clip;
      const headline = cfg?.content?.trim() || primaryVideoClip.name.replace(/\.[^.]+$/, '').toUpperCase();
      renderAnimatedText2D(ctx, width, height, headline, cfg, Boolean(clip.switches?.is3D));

      ctx.save();
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillStyle = '#93c5fd';
      ctx.font = `500 ${Math.round(width * 0.013)}px "JetBrains Mono", monospace`;
      ctx.fillText(
        `FRAME ${String(currentFrame).padStart(4, '0')}  •  LAYERS ${activeClips.length}  •  EXP ${nodeParams.exposure >= 0 ? '+' : ''}${nodeParams.exposure.toFixed(2)} EV  •  CON ${(nodeParams.contrast * 100).toFixed(0)}%`,
        width * 0.5,
        height * 0.46 + Math.round(height * 0.07)
      );
      ctx.restore();
    }

    renderPaintStrokes2D(ctx, clip.paintStrokes, currentFrame, width, height);
  }

  private static async renderSceneToSurface(
    ctx: CanvasRenderingContext2D,
    width: number,
    height: number,
    currentFrame: number,
    clips: Clip[],
    nodeParams: StudioNodeParams,
    options?: { isPlaying?: boolean; useCssBlur?: boolean }
  ): Promise<void> {
    const storeState = useStudioStore.getState();
    const fps = Math.max(1, storeState.composition.fps || 30);
    const durationFrames = Math.max(1, storeState.composition.durationFrames || 900);
    const trackFlags = storeState.tracks;
    const anySolo = Object.values(trackFlags).some((t) => t.solo);
    const isPlaying = Boolean(options?.isPlaying);
    const useCssBlur = options?.useCssBlur !== false;

    ctx.save();
    if (useCssBlur && nodeParams.blur > 0.05) {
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

    // Filter active visual clips and sort in bottom-up z-index order (AE Layer #N at bottom renders first, Layer #1 at top renders last on top)
    const activeClips = clips
      .filter((c) => {
        if (c.type === 'audio') return false;
        const track = trackFlags[c.trackId];
        if (track && track.visible === false) return false;
        if (anySolo && !track?.solo) return false;
        return currentFrame >= c.startFrame && currentFrame < c.startFrame + c.durationFrames;
      })
      .reverse();

    const matteUsedIds = new Set(
      activeClips
        .filter((c) => c.trackMatteMode && c.trackMatteMode !== 'none' && c.trackMatteLayerId)
        .map((c) => c.trackMatteLayerId as string)
    );

    const unified3DClips = activeClips.filter((c) => {
      if (matteUsedIds.has(c.id)) return false;
      const hasMatte = Boolean(c.trackMatteMode && c.trackMatteMode !== 'none' && c.trackMatteLayerId);
      return (
        !hasMatte &&
        Boolean(c.switches?.is3D) &&
        (c.type === 'text' || c.type === 'shape' || c.type === 'solid' || c.type === 'image' || c.type === 'video')
      );
    });
    const unified3DIds = new Set(unified3DClips.map((c) => c.id));
    let unified3DRendered = false;
    const physicsMap = PhysicsSimulationEngine.evaluateLayerPhysicsOffset(
      clips,
      storeState.composition,
      currentFrame
    );

    for (const clip of activeClips) {
      if (matteUsedIds.has(clip.id)) {
        // Track matte source layers are hidden from direct visual output per AE convention.
        continue;
      }

      if (unified3DIds.has(clip.id)) {
        if (!unified3DRendered) {
          unified3DRendered = true;
          const sceneCanvas = Scene3DEngine.renderUnified3DLayers(
            unified3DClips,
            clips,
            currentFrame,
            fps,
            durationFrames,
            width,
            height,
            nodeParams,
            storeState.camera3D,
            storeState.cameraViewMode
          );
          if (sceneCanvas) {
            ctx.save();
            ctx.globalAlpha = clamp01(nodeParams.transform.opacity);
            ctx.drawImage(sceneCanvas, 0, 0, width, height);
            ctx.restore();
          }
        }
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
      const isTME = Boolean(clip.switches?.continuouslyRasterize);
      const useMotionBlur =
        Boolean(storeState.compMotionBlur && clip.switches?.motionBlur && clip.type !== 'adjustment');
      const shutterSamples = useMotionBlur ? (isPlaying ? [-0.25, 0, 0.25] : [-0.4, -0.2, 0, 0.2, 0.4]) : [0];

      for (const sampleDelta of shutterSamples) {
        const sampleFrame = currentFrame + sampleDelta;
        const samplePhysMap =
          sampleDelta === 0
            ? physicsMap
            : PhysicsSimulationEngine.evaluateLayerPhysicsOffset(clips, storeState.composition, sampleFrame);
        const spatial = resolveWorldSpatialTransform(
          clip,
          clips,
          sampleFrame,
          fps,
          durationFrames,
          new Set<string>(),
          samplePhysMap
        );

        const hasTrackMatte = Boolean(
          clip.trackMatteMode && clip.trackMatteMode !== 'none' && clip.trackMatteLayerId
        );
        const matteClip = hasTrackMatte
          ? clips.find((c) => c.id === clip.trackMatteLayerId)
          : undefined;

        const enabledEffects =
          clip.switches?.effectsEnabled !== false
            ? (clip.effects ?? [])
                .filter((e) => e.enabled)
                .map((fx) => {
                  const resolvedParams: Record<string, number> = {};
                  for (const [k, baseVal] of Object.entries(fx.params || {})) {
                    resolvedParams[k] = evalClipChannel(
                      clip,
                      `fx:${fx.id}:${k}`,
                      baseVal,
                      sampleFrame,
                      fps,
                      clipIndex,
                      durationFrames,
                      clips
                    );
                  }
                  return { ...fx, params: resolvedParams };
                })
            : [];

        const applyEvaluatedEffects = (
          targetCanvas: HTMLCanvasElement,
          targetCtx: CanvasRenderingContext2D
        ) => {
          applyPuppetPins2D(targetCanvas, targetCtx, clip.puppetPins, width, height);
          if (enabledEffects.length === 0) return;
          for (const fx of enabledEffects) {
            const spec = resolveEffectSpec(fx.name);
            if (spec.kernel === 'ai-roto') {
              AiMatteCache.applyBackgroundIsolation(
                targetCanvas,
                targetCtx,
                clip.id,
                currentFrame,
                fx.params.softness ?? 3,
                fx.params.threshold ?? 50,
                fx.params.feather ?? 2,
                (fx.params.invertMatte ?? 0) >= 0.5
              );
            }
          }
          if (storeState.renderBackend !== 'cpu' && WebGL2EffectPipeline.isAvailable()) {
            WebGL2EffectPipeline.applyLayerEffectsToCanvas(
              targetCanvas,
              targetCtx,
              width,
              height,
              sampleFrame,
              enabledEffects
            );
          }
        };

        // Adjustment Layer applies its effect stack onto the composite buffer accumulated beneath it
        if ((clip.type === 'adjustment' || clip.switches?.adjustmentLayer) && !matteClip) {
          if (enabledEffects.length > 0 && ctx.canvas) {
            applyEvaluatedEffects(ctx.canvas, ctx);
          }
          continue;
        }

        const hasPuppetPins = Boolean(clip.puppetPins && clip.puppetPins.length > 0);
        const alphaWeight = clamp01(clipOpacity * nodeParams.transform.opacity) / shutterSamples.length;

        // Render into a temporary layer canvas when track mattes, puppet pins, OR per-layer effects require isolation.
        if ((matteClip || enabledEffects.length > 0 || hasPuppetPins) && typeof document !== 'undefined') {
          const lctx = !matteClip ? this.ensureLayerSurface(width, height) : null;
          const layerCanvas = matteClip ? document.createElement('canvas') : this.layerCanvas!;
          if (matteClip) {
            layerCanvas.width = width;
            layerCanvas.height = height;
          }
          const activeLayerCtx = matteClip ? layerCanvas.getContext('2d') : lctx;
          if (activeLayerCtx) {
            activeLayerCtx.save();
            activeLayerCtx.setTransform(1, 0, 0, 1, 0, 0);
            activeLayerCtx.clearRect(0, 0, width, height);
            if (isTME) {
              applyCanvasSpatialTransform(activeLayerCtx, spatial, clip.transform.anchorPoint, width, height);
              applyVectorMasks(activeLayerCtx, clip.masks, width, height);
            } else {
              applyVectorMasks(activeLayerCtx, clip.masks, width, height);
              applyCanvasSpatialTransform(activeLayerCtx, spatial, clip.transform.anchorPoint, width, height);
            }
            await this.renderLayerContent(
              activeLayerCtx,
              clip,
              activeClips,
              width,
              height,
              sampleFrame,
              fps,
              nodeParams,
              isPlaying
            );
            activeLayerCtx.restore();

            applyEvaluatedEffects(layerCanvas, activeLayerCtx);

            if (matteClip) {
              const matteCanvas = document.createElement('canvas');
              matteCanvas.width = width;
              matteCanvas.height = height;
              const mctx = matteCanvas.getContext('2d');
              if (mctx) {
                const matteSpatial = resolveWorldSpatialTransform(
                  matteClip,
                  clips,
                  sampleFrame,
                  fps,
                  durationFrames,
                  new Set<string>(),
                  samplePhysMap
                );
                mctx.save();
                applyCanvasSpatialTransform(mctx, matteSpatial, matteClip.transform.anchorPoint, width, height);
                await this.renderLayerContent(
                  mctx,
                  matteClip,
                  activeClips,
                  width,
                  height,
                  sampleFrame,
                  fps,
                  nodeParams,
                  isPlaying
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

                activeLayerCtx.save();
                activeLayerCtx.globalCompositeOperation =
                  clip.trackMatteMode === 'alphaInverted' || clip.trackMatteMode === 'lumaInverted'
                    ? 'destination-out'
                    : 'destination-in';
                activeLayerCtx.drawImage(matteCanvas, 0, 0);
                activeLayerCtx.restore();
              }
            }

            ctx.save();
            ctx.globalAlpha = alphaWeight;
            ctx.globalCompositeOperation = clip.blendMode || 'source-over';
            ctx.drawImage(layerCanvas, 0, 0);
            ctx.globalCompositeOperation = 'source-over';
            ctx.restore();
            continue;
          }
        }

        ctx.save();
        ctx.globalAlpha = alphaWeight;
        ctx.globalCompositeOperation = clip.blendMode || 'source-over';

        if (isTME) {
          applyCanvasSpatialTransform(ctx, spatial, clip.transform.anchorPoint, width, height);
          applyVectorMasks(ctx, clip.masks, width, height);
        } else {
          applyVectorMasks(ctx, clip.masks, width, height);
          applyCanvasSpatialTransform(ctx, spatial, clip.transform.anchorPoint, width, height);
        }

        await this.renderLayerContent(
          ctx,
          clip,
          activeClips,
          width,
          height,
          sampleFrame,
          fps,
          nodeParams,
          isPlaying
        );

        ctx.globalCompositeOperation = 'source-over';
        ctx.restore();
      }
    }

    ctx.restore();
  }

  public static async prebakeFrame(
    frame: number,
    scaleOverride?: number
  ): Promise<boolean> {
    const s = useStudioStore.getState();
    if (s.clips.length === 0) return false;
    await this.evaluateFrame(
      frame,
      s.clips,
      s.nodeParams,
      s.composition.width,
      s.composition.height,
      { scaleOverride, silent: true, isPlaying: true }
    );
    return true;
  }

  public static async evaluateFrame(
    currentFrame: number,
    clips?: Clip[],
    nodeParams?: StudioNodeParams,
    targetWidth = this.defaultWidth,
    targetHeight = this.defaultHeight,
    options?: { scaleOverride?: number; silent?: boolean; isPlaying?: boolean }
  ): Promise<EvaluatedFrameResult> {
    const started = performance.now();
    const storeState = useStudioStore.getState();
    const activeClips = clips ?? storeState.clips;
    const activeParams = nodeParams ?? storeState.nodeParams;

    const scale = options?.scaleOverride ?? (storeState.previewScale || 0.5);
    const surfaceWidth = Math.max(64, Math.min(1920, Math.round(targetWidth * scale)));
    const surfaceHeight = Math.max(36, Math.min(1080, Math.round(targetHeight * scale)));
    const isPlaying = Boolean(options?.isPlaying);
    const requestedBackend = storeState.renderBackend ?? 'auto';
    const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
    const isDesktopElectron = Boolean(api && api.platform !== 'browser');

    const dagResult = await DAGScheduler.evaluate(
      currentFrame,
      activeClips,
      activeParams,
      targetWidth,
      targetHeight,
      surfaceWidth,
      surfaceHeight,
      {
        executeDirectGpuFrame:
          requestedBackend !== 'cpu' &&
          (!isDesktopElectron || requestedBackend !== 'cuda') &&
          WebGL2EffectPipeline.isAvailable()
            ? async () => {
                const ctx = this.ensureSurface(surfaceWidth, surfaceHeight);
                await this.renderSceneToSurface(
                  ctx,
                  surfaceWidth,
                  surfaceHeight,
                  currentFrame,
                  activeClips,
                  activeParams,
                  { isPlaying, useCssBlur: false }
                );
                if (!this.canvas) return null;
                const res = await WebGL2EffectPipeline.renderCanvasToBitmap(
                  this.canvas,
                  surfaceWidth,
                  surfaceHeight,
                  currentFrame,
                  activeParams
                );
                if (!res) return null;
                return {
                  bitmap: res.bitmap,
                  backend: 'GPU',
                  rawBackend: 'webgl2-gpu',
                  sharedMemoryActive: this.isSharedMemoryEnabled(),
                };
              }
            : undefined,
        executeUpstreamRasterStage: async () => {
          const ctx = this.ensureSurface(surfaceWidth, surfaceHeight);
          await this.renderSceneToSurface(
            ctx,
            surfaceWidth,
            surfaceHeight,
            currentFrame,
            activeClips,
            activeParams,
            { isPlaying, useCssBlur: requestedBackend === 'cpu' || !WebGL2EffectPipeline.isAvailable() }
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
          const isDesktopElectron = Boolean(api && api.platform !== 'browser');

          // Resolve `auto` → cuda/gpu when GPU hardware is available, otherwise cpu.
          const requestedBackend = storeState.renderBackend ?? 'auto';
          const resolvedBackend = await this.resolveRenderBackend(requestedBackend as 'auto' | 'cuda' | 'cpu');

          let handled = false;
          if (
            isDesktopElectron &&
            requestedBackend !== 'cpu' &&
            api?.processEffectGraph &&
            (activeParams.lut3d || activeParams.toneMapAces || (activeParams.glowIntensity ?? 0) > 0)
          ) {
            try {
              const ipcPayload =
                typeof SharedArrayBuffer !== 'undefined' &&
                this.sharedBuffer instanceof SharedArrayBuffer
                  ? new Uint8Array(pooledView)
                  : pooledView;
              const effectNodes = buildStudioEffectNodes(activeParams);
              const res = await api.processEffectGraph(
                ipcPayload,
                activeWidth,
                activeHeight,
                currentFrame,
                effectNodes,
                { backend: resolvedBackend }
              );
              if (res && res.status === 'success' && res.buffer && res.buffer.byteLength === preColorPixels.byteLength) {
                rawBackend = res.backend || resolvedBackend;
                pooledView.set(res.buffer as Uint8Array);
                handled = true;
              }
            } catch (_) {
              handled = false;
            }
          } else if (isDesktopElectron && requestedBackend !== 'cpu' && api?.renderFrameNative) {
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
              if (res && res.status === 'success' && res.nativeLoaded && res.buffer && res.buffer.byteLength === preColorPixels.byteLength) {
                rawBackend = res.backend || 'cpu';
                pooledView.set(res.buffer);
                handled = true;
              }
            } catch (_) {
              handled = false;
            }
          }

          if (!handled && requestedBackend !== 'cpu' && WebGL2EffectPipeline.isAvailable()) {
            const glRes = WebGL2EffectPipeline.processRGBA(
              pooledView,
              activeWidth,
              activeHeight,
              currentFrame,
              activeParams
            );
            if (glRes.ok) {
              rawBackend = 'webgl2-gpu';
              handled = true;
            }
          }

          if (!handled) {
            rawBackend = requestedBackend === 'cpu' ? 'cpu-js' : 'browser-fallback';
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
    if (!options?.silent) {
      const now = performance.now();
      if (!isPlaying || now - this.lastTelemetryCommitMs >= 180) {
        this.lastTelemetryCommitMs = now;
        const storeActions = useStudioStore.getState();

        storeActions.setTelemetry({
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

        const statKind: 'cuda' | 'gpu' | 'cpu' | 'js-fallback' =
          dagResult.backend === 'CUDA'
            ? 'cuda'
            : dagResult.backend === 'GPU'
              ? 'gpu'
              : dagResult.backend === 'CPU'
                ? 'cpu'
                : 'js-fallback';
        storeActions.incrementRenderFrame(statKind, latencyMs);
      }
    }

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

  /**
   * Renders a full-resolution raw RGBA8 frame for offline FFmpeg/NVENC Render Queue export.
   */
  public static async renderRawFrameRGBA(
    frameNumber: number,
    width: number,
    height: number
  ): Promise<Uint8ClampedArray> {
    const storeState = useStudioStore.getState();
    const requestedBackend = storeState.renderBackend;
    const ctx = this.ensureSurface(width, height);
    await this.renderSceneToSurface(
      ctx,
      width,
      height,
      frameNumber,
      storeState.clips,
      storeState.nodeParams,
      { isPlaying: false, useCssBlur: requestedBackend === 'cpu' || !WebGL2EffectPipeline.isAvailable() }
    );

    const resolvedBackend = await this.resolveRenderBackend(requestedBackend);
    const pixels = ctx.getImageData(0, 0, width, height).data;
    const out = new Uint8ClampedArray(pixels.buffer.slice(0));
    const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
    const isDesktopElectron = Boolean(api && api.platform !== 'browser');
    const p = storeState.nodeParams;

    if (isDesktopElectron && requestedBackend !== 'cpu' && api?.processEffectGraph && (p.lut3d || p.toneMapAces || (p.glowIntensity ?? 0) > 0)) {
      const nodes = buildStudioEffectNodes(p);
      const res = await api.processEffectGraph(out, width, height, frameNumber, nodes, {
        backend: resolvedBackend,
      });
      if (res?.status === 'success' && res.buffer?.byteLength === out.byteLength) {
        out.set(res.buffer as Uint8Array);
        return out;
      }
    } else if (isDesktopElectron && requestedBackend !== 'cpu' && api?.renderFrameNative) {
      const res = await api.renderFrameNative(out, frameNumber, {
        width,
        height,
        exposure: p.exposure,
        contrast: p.contrast,
        saturation: p.saturation,
        vignette: p.vignette,
        grain: p.grain,
        opacity: p.transform.opacity,
        blur: p.blur,
      });
      if (res?.status === 'success' && res.nativeLoaded && res.buffer?.byteLength === out.byteLength) {
        out.set(res.buffer);
        return out;
      }
    }

    if (requestedBackend !== 'cpu' && WebGL2EffectPipeline.isAvailable()) {
      const glRes = WebGL2EffectPipeline.processRGBA(out, width, height, frameNumber, p);
      if (glRes.ok) {
        return out;
      }
    }

    applyBrowserColorFallback(out, width, height, frameNumber, p);
    return out;
  }

  public static async captureFrameRGBA(
    frameNumber: number,
    width = 320,
    height = 180
  ): Promise<Uint8Array> {
    const clamped = await this.renderRawFrameRGBA(frameNumber, width, height);
    return new Uint8Array(clamped.buffer.slice(0));
  }
}

export default CompositorEngine;
