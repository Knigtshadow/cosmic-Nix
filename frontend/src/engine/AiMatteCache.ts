/**
 * AiMatteCache — Zero-lag RTX 5050 Neural Rotoscope & Background Isolation Cache.
 *
 * Calls `/api/ai/roto-mask` (ZeroMQ AI Daemon `roto_mask` powered by `roto_seg.pt` on RTX 5050 CUDA
 * or GrabCut fallback) asynchronously, caches resulting ImageBitmap alpha masks in LRU memory, and
 * emits `cx:invalidate-preview` when ready so playback and scrubbing never stall.
 */

const MAX_MASK_ENTRIES = 64;
const cache = new Map<string, ImageBitmap>();
const inflight = new Set<string>();
let downscaleCanvas: HTMLCanvasElement | null = null;
let downscaleCtx: CanvasRenderingContext2D | null = null;
let workMaskCanvas: HTMLCanvasElement | null = null;
let workMaskCtx: CanvasRenderingContext2D | null = null;

function makeKey(clipId: string, frameBucket: number, softness: number, invert: number): string {
  return `${clipId}|${frameBucket}|${softness.toFixed(1)}|${invert >= 0.5 ? 1 : 0}`;
}

function evictIfNeeded(): void {
  while (cache.size > MAX_MASK_ENTRIES) {
    const oldestKey = cache.keys().next().value;
    if (!oldestKey) break;
    const bmp = cache.get(oldestKey);
    cache.delete(oldestKey);
    try {
      bmp?.close();
    } catch {
      /* ignore */
    }
  }
}

function getCachedMask(key: string): ImageBitmap | null {
  const hit = cache.get(key);
  if (!hit) return null;
  cache.delete(key);
  cache.set(key, hit);
  return hit;
}

async function fetchRotoMaskAsync(
  key: string,
  layerCanvas: HTMLCanvasElement,
  softness: number,
  invert: boolean
): Promise<void> {
  if (inflight.has(key) || typeof document === 'undefined') return;
  inflight.add(key);

  try {
    // Downscale to <= 480x270 for ultra-fast RTX 5050 neural segmentation (~20-45ms)
    const maxW = 480;
    const scale = Math.min(1, maxW / Math.max(1, layerCanvas.width));
    const sw = Math.max(64, Math.round(layerCanvas.width * scale));
    const sh = Math.max(36, Math.round(layerCanvas.height * scale));

    if (!downscaleCanvas) {
      downscaleCanvas = document.createElement('canvas');
      downscaleCtx = downscaleCanvas.getContext('2d');
    }
    if (downscaleCanvas.width !== sw || downscaleCanvas.height !== sh) {
      downscaleCanvas.width = sw;
      downscaleCanvas.height = sh;
    }
    if (!downscaleCtx) return;

    downscaleCtx.clearRect(0, 0, sw, sh);
    downscaleCtx.drawImage(layerCanvas, 0, 0, sw, sh);
    const frameDataUrl = downscaleCanvas.toDataURL('image/png');

    const res = await fetch('/api/ai/roto-mask', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        imageBase64: frameDataUrl,
        width: sw,
        height: sh,
        softness,
        invert,
      }),
    });
    if (!res.ok) return;
    const json = await res.json();
    if (json?.status !== 'success' || !json?.maskBase64) return;

    const img = new Image();
    await new Promise<void>((resolve, reject) => {
      img.onload = () => resolve();
      img.onerror = () => reject(new Error('Mask decode failed'));
      img.src = json.maskBase64;
    });
    const bmp = await createImageBitmap(img);
    cache.set(key, bmp);
    evictIfNeeded();

    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('cx:invalidate-preview', { detail: { key } }));
    }
  } catch {
    /* Non-blocking: instant local matte fallback stays active */
  } finally {
    inflight.delete(key);
  }
}

/**
 * Fast fallback foreground saliency matte applied immediately while the RTX 5050 neural mask computes.
 * Preserves high-contrast/center subject and softens uniform peripheral background cleanly.
 */
function applyInstantFallbackMatte(
  layerCtx: CanvasRenderingContext2D,
  width: number,
  height: number,
  thresholdPct: number,
  softness: number,
  invert: boolean
): void {
  const img = layerCtx.getImageData(0, 0, width, height);
  const px = img.data;
  const cx = width * 0.5;
  const cy = height * 0.5;
  const invRx = 1.0 / Math.max(1, width * (0.44 - (thresholdPct - 50) * 0.002));
  const invRy = 1.0 / Math.max(1, height * (0.46 - (thresholdPct - 50) * 0.002));
  const edgeWidth = Math.max(0.15, Math.min(0.85, 0.25 + softness * 0.02));

  // Sample corner background luminance to adaptively isolate subject from uniform backdrops
  const cornerIdx = 0;
  const br = px[cornerIdx];
  const bg = px[cornerIdx + 1];
  const bb = px[cornerIdx + 2];

  for (let y = 0; y < height; y++) {
    const dy = (y - cy) * invRy;
    const dy2 = dy * dy;
    let i = y * width * 4;
    for (let x = 0; x < width; x++) {
      const dx = (x - cx) * invRx;
      const radial = Math.sqrt(dx * dx + dy2);
      const spatialScore = Math.max(0, Math.min(1, 1.0 - (radial - 0.65) / edgeWidth));
      const dr = (px[i] - br) / 255;
      const dg = (px[i + 1] - bg) / 255;
      const db = (px[i + 2] - bb) / 255;
      const colorDist = Math.sqrt(dr * dr + dg * dg + db * db);
      const diffScore = Math.max(0, Math.min(1, colorDist * 2.2));
      let m = Math.max(0, Math.min(1, spatialScore * 0.55 + diffScore * 0.65));
      if (invert) m = 1.0 - m;
      px[i + 3] = Math.round(px[i + 3] * m);
      i += 4;
    }
  }
  layerCtx.putImageData(img, 0, 0);
}

export const AiMatteCache = {
  clear(): void {
    for (const bmp of cache.values()) {
      try {
        bmp.close();
      } catch {
        /* ignore */
      }
    }
    cache.clear();
  },

  applyBackgroundIsolation(
    layerCanvas: HTMLCanvasElement,
    layerCtx: CanvasRenderingContext2D,
    clipId: string,
    frame: number,
    softness = 3,
    thresholdPct = 50,
    featherPx = 2,
    invert = false
  ): void {
    // Quantize temporal bucket (every 3 frames during scrubbing/playback) to keep neural throughput blazing fast
    const bucket = Math.floor(frame / 3) * 3;
    const key = makeKey(clipId, bucket, softness, invert ? 1 : 0);
    const cached = getCachedMask(key);

    if (cached) {
      if (!workMaskCanvas) {
        workMaskCanvas = document.createElement('canvas');
        workMaskCtx = workMaskCanvas.getContext('2d');
      }
      const w = layerCanvas.width;
      const h = layerCanvas.height;
      if (workMaskCanvas.width !== w || workMaskCanvas.height !== h) {
        workMaskCanvas.width = w;
        workMaskCanvas.height = h;
      }
      if (workMaskCtx) {
        workMaskCtx.save();
        workMaskCtx.clearRect(0, 0, w, h);
        workMaskCtx.filter = featherPx > 0.2 ? `blur(${featherPx.toFixed(1)}px)` : 'none';
        workMaskCtx.drawImage(cached, 0, 0, w, h);
        workMaskCtx.restore();

        layerCtx.save();
        layerCtx.globalCompositeOperation = 'destination-in';
        layerCtx.drawImage(workMaskCanvas, 0, 0, w, h);
        layerCtx.restore();
        return;
      }
    }

    // Kick off non-blocking RTX 5050 neural segmentation request & apply instant smooth fallback
    void fetchRotoMaskAsync(key, layerCanvas, softness, invert);
    applyInstantFallbackMatte(layerCtx, layerCanvas.width, layerCanvas.height, thresholdPct, softness, invert);
  },
};

export default AiMatteCache;
