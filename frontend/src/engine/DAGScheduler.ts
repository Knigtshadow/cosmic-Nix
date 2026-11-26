import { Clip } from '@/types/core';
import { StudioNodeParams, useStudioStore } from '@/store/useStudioStore';

export type DAGNodeId =
  | 'source_decode'
  | 'transform'
  | 'blur'
  | 'ai_enhance'
  | 'color'
  | 'composite_out';

export interface DAGNodeDescriptor {
  id: DAGNodeId;
  label: string;
  upstream: DAGNodeId[];
  hash: string;
  dirty: boolean;
}

export interface DAGGraphSnapshot {
  compositeHash: string;
  sourceHash: string;
  transformHash: string;
  blurHash: string;
  aiHash: string;
  colorHash: string;
  nodes: Record<DAGNodeId, DAGNodeDescriptor>;
  dirtyNodeIds: DAGNodeId[];
}

export interface CachedFrameEntry {
  hash: string;
  bitmap: ImageBitmap;
  width: number;
  height: number;
  frameNumber: number;
  backend: 'CUDA' | 'GPU' | 'CPU' | 'Fallback';
  rawBackend: string;
  sharedMemoryActive: boolean;
  timestamp: number;
  aiActive?: boolean;
  aiMode?: string;
  aiLatencyMs?: number;
  aiOffline?: boolean;
}

export interface DAGCacheStats {
  size: number;
  maxSize: number;
  hits: number;
  misses: number;
  evictions: number;
  partialColorOnlyExecutions: number;
}

function fnv1aHash(input: string): string {
  let hash = 0x811c9dc5;
  for (let i = 0; i < input.length; i++) {
    hash ^= input.charCodeAt(i);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, '0');
}

function quantize(v: number, decimals = 3): string {
  if (!Number.isFinite(v)) return '0';
  return v.toFixed(decimals);
}

/**
 * Least Recently Used (LRU) Frame Cache with automatic VRAM ImageBitmap eviction.
 * Holds at most `maxSize` (default 60) composited ImageBitmaps.
 */
export class LRUFrameCache {
  private readonly maxSize: number;
  private readonly cache = new Map<string, CachedFrameEntry>();
  private readonly bitmapSet = new WeakSet<ImageBitmap>();
  private hits = 0;
  private misses = 0;
  private evictions = 0;

  constructor(maxSize = 60) {
    this.maxSize = Math.max(4, maxSize);
  }

  public get(hash: string): CachedFrameEntry | undefined {
    const entry = this.cache.get(hash);
    if (!entry) {
      this.misses++;
      return undefined;
    }
    // Promote to most-recently-used (end of Map iteration order)
    this.cache.delete(hash);
    entry.timestamp = performance.now();
    this.cache.set(hash, entry);
    this.hits++;
    return entry;
  }

  public set(hash: string, entry: CachedFrameEntry): void {
    if (this.cache.has(hash)) {
      const existing = this.cache.get(hash);
      if (existing && existing.bitmap !== entry.bitmap) {
        try {
          existing.bitmap.close();
        } catch (_) {
          // Ignore already-closed bitmap
        }
      }
      this.cache.delete(hash);
    }

    this.cache.set(hash, entry);
    this.bitmapSet.add(entry.bitmap);

    // Evict oldest (least recently used) entries when exceeding ceiling
    while (this.cache.size > this.maxSize) {
      const oldestKey = this.cache.keys().next().value;
      if (oldestKey === undefined) break;
      const evicted = this.cache.get(oldestKey);
      this.cache.delete(oldestKey);
      if (evicted) {
        this.evictions++;
        try {
          evicted.bitmap.close();
        } catch (_) {
          // Ignore already-closed bitmap
        }
      }
    }
  }

  public ownsBitmap(bitmap: ImageBitmap | null | undefined): boolean {
    if (!bitmap) return false;
    return this.bitmapSet.has(bitmap);
  }

  public clear(): void {
    for (const entry of this.cache.values()) {
      try {
        entry.bitmap.close();
      } catch (_) {
        // Ignore already-closed bitmap
      }
    }
    this.cache.clear();
  }

  public has(hash: string): boolean {
    return this.cache.has(hash);
  }

  public getCachedFrameNumbers(): number[] {
    const out: number[] = [];
    for (const entry of this.cache.values()) {
      out.push(entry.frameNumber);
    }
    return out;
  }

  public getStats(): Omit<DAGCacheStats, 'partialColorOnlyExecutions'> {
    return {
      size: this.cache.size,
      maxSize: this.maxSize,
      hits: this.hits,
      misses: this.misses,
      evictions: this.evictions,
    };
  }
}

export interface DAGEvaluationCallbacks {
  /**
   * Zero-readback fast GPU path: rasterizes composition and executes shaders directly on GPU
   * returning an upright `ImageBitmap` without CPU pixel readback.
   */
  executeDirectGpuFrame?: () => Promise<{
    bitmap: ImageBitmap;
    backend: 'CUDA' | 'GPU' | 'CPU' | 'Fallback';
    rawBackend: string;
    sharedMemoryActive: boolean;
  } | null>;
  /**
   * Executes upstream nodes: SourceDecode -> Transform -> Blur
   * Returns the rasterized RGBA pixel buffer prior to AI enhance / Color node.
   */
  executeUpstreamRasterStage: () => Promise<Uint8ClampedArray>;
  /**
   * Executes the downstream Color node (C++/CUDA N-API or CPU fallback) on the RGBA buffer.
   */
  executeColorStage: (
    preColorPixels: Uint8ClampedArray,
    width: number,
    height: number
  ) => Promise<{
    gradedPixels: Uint8ClampedArray;
    backend: 'CUDA' | 'GPU' | 'CPU' | 'Fallback';
    rawBackend: string;
    sharedMemoryActive: boolean;
  }>;
}

export interface DAGEvaluationResult {
  bitmap: ImageBitmap;
  width: number;
  height: number;
  frameNumber: number;
  backend: 'CUDA' | 'GPU' | 'CPU' | 'Fallback';
  rawBackend: string;
  sharedMemoryActive: boolean;
  cacheHit: boolean;
  dirtyNodes: DAGNodeId[];
  compositeHash: string;
  cacheStats: DAGCacheStats;
  aiActive?: boolean;
  aiMode?: string;
  aiLatencyMs?: number;
  aiOffline?: boolean;
}

/**
 * Directed Acyclic Graph (DAG) Evaluator & LRU Frame Cache Coordinator.
 * Topologically evaluates:
 *   [source_decode] -> [transform] -> [blur] -> [ai_enhance] -> [color] -> [composite_out]
 */
export class DAGScheduler {
  private static lruCache = new LRUFrameCache(300);
  private static lastGraph: DAGGraphSnapshot | null = null;
  private static lastPreBlurHash: string | null = null;
  private static lastPreBlurPixels: Uint8ClampedArray | null = null;
  private static lastPreColorHash: string | null = null;
  private static lastPreColorPixels: Uint8ClampedArray | null = null;
  private static lastPreColorWidth = 0;
  private static lastPreColorHeight = 0;
  private static lastAIActive = false;
  private static lastAIMode?: string;
  private static lastAILatencyMs = 0;
  private static lastAIOffline = false;
  private static partialColorOnlyExecutions = 0;

  public static computeClipStackSignature(currentFrame: number, clips: Clip[]): string {
    const trackFlags = useStudioStore.getState().tracks;
    const active = clips.filter(
      (c) => currentFrame >= c.startFrame && currentFrame < c.startFrame + c.durationFrames
    );
    const anySolo = Object.values(trackFlags).some((t) => t.solo);
    const parts: string[] = [`f:${currentFrame}`, `n:${active.length}`, `solo:${anySolo ? 1 : 0}`];
    for (const c of active) {
      const [px, py, pz] = c.transform.position;
      const [rx, ry, rz] = c.transform.rotation;
      const [sx, sy, sz] = c.transform.scale;
      const tf = trackFlags[c.trackId];
      const trackVisible = tf?.visible === false || (anySolo && !tf?.solo) ? 0 : 1;
      const sw = c.switches
        ? `${c.switches.continuouslyRasterize ? 1 : 0}${c.switches.effectsEnabled ? 1 : 0}${c.switches.adjustmentLayer ? 1 : 0}${c.switches.is3D ? 1 : 0}`
        : '0100';
      const kfSig = c.keyframes ? JSON.stringify(c.keyframes) : '';
      const exprSig = c.expressions ? JSON.stringify(c.expressions) : '';
      const fxSig = c.effects ? JSON.stringify(c.effects) : '';
      const textSig = c.textConfig ? JSON.stringify(c.textConfig) : '';
      const shapeSig = c.shapeConfig ? JSON.stringify(c.shapeConfig) : '';
      const maskSig = c.masks ? JSON.stringify(c.masks) : '';
      parts.push(
        `${c.id}|${c.trackId}|${c.type}|${c.startFrame}|${c.durationFrames}|${c.inPoint ?? 0}|ts:${c.timeStretch ?? 100}|${c.sourceUrl || ''}|` +
          `${quantize(px, 1)},${quantize(py, 1)},${quantize(pz, 1)}|` +
          `${quantize(rx, 1)},${quantize(ry, 1)},${quantize(rz, 1)}|` +
          `${quantize(sx, 2)},${quantize(sy, 2)},${quantize(sz, 2)}|` +
          `${quantize(c.transform.opacity, 2)}|` +
          `${c.blendMode || 'source-over'}|v${trackVisible}|p:${c.parentId || ''}|tm:${c.trackMatteMode || 'none'}:${c.trackMatteLayerId || ''}|sw:${sw}|kf:${kfSig}|ex:${exprSig}|fx:${fxSig}|tx:${textSig}|sh:${shapeSig}|mk:${maskSig}`
      );
    }
    return fnv1aHash(parts.join('~'));
  }

  public static buildGraphSnapshot(
    currentFrame: number,
    clips: Clip[],
    nodeParams: StudioNodeParams,
    width: number,
    height: number
  ): DAGGraphSnapshot {
    const prev = this.lastGraph;

    // 1. Source Decode Node Hash
    const clipSig = this.computeClipStackSignature(currentFrame, clips);
    const sourceRaw = `src|${width}x${height}|${currentFrame}|${clipSig}`;
    const sourceHash = fnv1aHash(sourceRaw);
    const sourceDirty = !prev || prev.sourceHash !== sourceHash;

    // 2. Transform Node Hash (depends on source_decode)
    const [tx, ty, tz] = nodeParams.transform.position;
    const [rx, ry, rz] = nodeParams.transform.rotation;
    const [sx, sy, sz] = nodeParams.transform.scale;
    const transformRaw =
      `xfm|${sourceHash}|` +
      `${quantize(tx, 1)},${quantize(ty, 1)},${quantize(tz, 1)}|` +
      `${quantize(rx, 1)},${quantize(ry, 1)},${quantize(rz, 1)}|` +
      `${quantize(sx, 3)},${quantize(sy, 3)},${quantize(sz, 3)}|` +
      `${quantize(nodeParams.transform.opacity, 3)}`;
    const transformHash = fnv1aHash(transformRaw);
    const transformDirty = sourceDirty || !prev || prev.transformHash !== transformHash;

    // 3. Blur Node Hash (depends on transform)
    const blurRaw = `blr|${transformHash}|${quantize(nodeParams.blur, 2)}`;
    const blurHash = fnv1aHash(blurRaw);
    const blurDirty = transformDirty || !prev || prev.blurHash !== blurHash;

    // 4. AI Enhance Node Hash (depends on blur)
    const srFlag = nodeParams.aiSuperResolution ? 1 : 0;
    const denFlag = nodeParams.aiDenoise ? 1 : 0;
    const aiRaw = `ai|${blurHash}|sr:${srFlag}|den:${denFlag}`;
    const aiHash = fnv1aHash(aiRaw);
    const aiDirty = blurDirty || !prev || prev.aiHash !== aiHash;

    // 5. Color Node Hash (depends on ai_enhance + active compute backend)
    const lutSig = nodeParams.lut3d
      ? `${nodeParams.lut3d.title}:${nodeParams.lut3d.size}:${quantize(nodeParams.lut3d.intensity, 2)}`
      : 'none';
    const backendMode = useStudioStore.getState().renderBackend ?? 'auto';
    const colorRaw =
      `clr|${aiHash}|bk:${backendMode}|` +
      `exp:${quantize(nodeParams.exposure, 3)}|` +
      `con:${quantize(nodeParams.contrast, 3)}|` +
      `sat:${quantize(nodeParams.saturation, 3)}|` +
      `vig:${quantize(nodeParams.vignette, 3)}|` +
      `grn:${quantize(nodeParams.grain, 3)}|` +
      `glw:${quantize(nodeParams.glowIntensity ?? 0, 2)}|` +
      `aces:${nodeParams.toneMapAces ? 1 : 0}|` +
      `lut:${lutSig}`;
    const colorHash = fnv1aHash(colorRaw);
    const colorDirty = aiDirty || !prev || prev.colorHash !== colorHash;

    // 6. Composite Out Node Hash (depends on color)
    const compositeHash = `dag_${currentFrame}_${sourceHash}_${transformHash}_${blurHash}_${aiHash}_${colorHash}`;
    const compositeDirty = colorDirty || !prev || prev.compositeHash !== compositeHash;

    const nodes: Record<DAGNodeId, DAGNodeDescriptor> = {
      source_decode: {
        id: 'source_decode',
        label: 'WebCodecs Decode & Layer Stack',
        upstream: [],
        hash: sourceHash,
        dirty: sourceDirty,
      },
      transform: {
        id: 'transform',
        label: '2D Affine Transform',
        upstream: ['source_decode'],
        hash: transformHash,
        dirty: transformDirty,
      },
      blur: {
        id: 'blur',
        label: 'Gaussian Blur Stage',
        upstream: ['transform'],
        hash: blurHash,
        dirty: blurDirty,
      },
      ai_enhance: {
        id: 'ai_enhance',
        label: 'ZeroMQ Python AI Daemon (SR / Denoise)',
        upstream: ['blur'],
        hash: aiHash,
        dirty: aiDirty,
      },
      color: {
        id: 'color',
        label: 'Native C++/CUDA Color Grade',
        upstream: ['ai_enhance'],
        hash: colorHash,
        dirty: colorDirty,
      },
      composite_out: {
        id: 'composite_out',
        label: 'VRAM ImageBitmap Output',
        upstream: ['color'],
        hash: compositeHash,
        dirty: compositeDirty,
      },
    };

    const dirtyNodeIds = (Object.keys(nodes) as DAGNodeId[]).filter((id) => nodes[id].dirty);

    return {
      compositeHash,
      sourceHash,
      transformHash,
      blurHash,
      aiHash,
      colorHash,
      nodes,
      dirtyNodeIds,
    };
  }

  public static async evaluate(
    currentFrame: number,
    clips: Clip[],
    nodeParams: StudioNodeParams,
    targetWidth: number,
    targetHeight: number,
    surfaceWidth: number,
    surfaceHeight: number,
    callbacks: DAGEvaluationCallbacks
  ): Promise<DAGEvaluationResult> {
    const snapshot = this.buildGraphSnapshot(
      currentFrame,
      clips,
      nodeParams,
      surfaceWidth,
      surfaceHeight
    );

    // 1. Check Tier-1 RAM LRU Frame Cache for an exact compositeHash hit
    const cached = this.lruCache.get(snapshot.compositeHash);
    if (cached) {
      this.lastGraph = snapshot;
      return {
        bitmap: cached.bitmap,
        width: targetWidth,
        height: targetHeight,
        frameNumber: currentFrame,
        backend: cached.backend,
        rawBackend: cached.rawBackend,
        sharedMemoryActive: cached.sharedMemoryActive,
        cacheHit: true,
        dirtyNodes: [],
        compositeHash: snapshot.compositeHash,
        cacheStats: this.getStats(),
        aiActive: cached.aiActive,
        aiMode: cached.aiMode,
        aiLatencyMs: cached.aiLatencyMs,
        aiOffline: cached.aiOffline,
      };
    }

    const aiActiveFastCheck = Boolean(nodeParams.aiSuperResolution || nodeParams.aiDenoise);
    if (!aiActiveFastCheck && callbacks.executeDirectGpuFrame) {
      const directGpu = await callbacks.executeDirectGpuFrame();
      if (directGpu) {
        const entry: CachedFrameEntry = {
          hash: snapshot.compositeHash,
          bitmap: directGpu.bitmap,
          width: targetWidth,
          height: targetHeight,
          frameNumber: currentFrame,
          backend: directGpu.backend,
          rawBackend: directGpu.rawBackend,
          sharedMemoryActive: directGpu.sharedMemoryActive,
          timestamp: performance.now(),
          aiActive: false,
          aiLatencyMs: 0,
          aiOffline: false,
        };
        this.lruCache.set(snapshot.compositeHash, entry);
        this.lastGraph = snapshot;
        return {
          bitmap: directGpu.bitmap,
          width: targetWidth,
          height: targetHeight,
          frameNumber: currentFrame,
          backend: directGpu.backend,
          rawBackend: directGpu.rawBackend,
          sharedMemoryActive: directGpu.sharedMemoryActive,
          cacheHit: false,
          dirtyNodes: snapshot.dirtyNodeIds,
          compositeHash: snapshot.compositeHash,
          cacheStats: this.getStats(),
          aiActive: false,
          aiLatencyMs: 0,
          aiOffline: false,
        };
      }
    }

    // 1B. Check Tier-2 Compressed NVMe Disk Cache on RAM miss
    const cacheApi = typeof window !== 'undefined' ? window.electronAPI : undefined;
    if (cacheApi?.getDiskCacheFrame) {
      try {
        const diskHit = await cacheApi.getDiskCacheFrame(snapshot.compositeHash);
        if (diskHit.hit && diskHit.buffer && diskHit.width && diskHit.height) {
          const restored = new Uint8ClampedArray(diskHit.buffer.byteLength);
          restored.set(diskHit.buffer);
          const diskImg = new ImageData(restored, diskHit.width, diskHit.height);
          const diskBitmap = await createImageBitmap(diskImg);
          const promoted: CachedFrameEntry = {
            hash: snapshot.compositeHash,
            bitmap: diskBitmap,
            width: targetWidth,
            height: targetHeight,
            frameNumber: currentFrame,
            backend: 'CPU',
            rawBackend: 'nvme-disk-cache',
            sharedMemoryActive: false,
            timestamp: performance.now(),
          };
          this.lruCache.set(snapshot.compositeHash, promoted);
          this.lastGraph = snapshot;
          return {
            bitmap: diskBitmap,
            width: targetWidth,
            height: targetHeight,
            frameNumber: currentFrame,
            backend: 'CPU',
            rawBackend: 'nvme-disk-cache',
            sharedMemoryActive: false,
            cacheHit: true,
            dirtyNodes: [],
            compositeHash: snapshot.compositeHash,
            cacheStats: this.getStats(),
          };
        }
      } catch (_) {
        // Ignore disk cache read errors
      }
    }

    // 2. Partial DAG Execution:
    // If upstream nodes including AI (source_decode -> transform -> blur -> ai_enhance) match
    // the cached pre-color buffer, skip re-decoding and re-evaluating AI, only executing Color node.
    let workingPreColor: Uint8ClampedArray;
    let currentWidth = surfaceWidth;
    let currentHeight = surfaceHeight;
    let executedDirtyNodes: DAGNodeId[];

    let aiActive = Boolean(nodeParams.aiSuperResolution || nodeParams.aiDenoise);
    let aiMode: string | undefined = undefined;
    if (aiActive) {
      if (nodeParams.aiSuperResolution && nodeParams.aiDenoise) {
        aiMode = '2X-SR + DENOISE';
      } else if (nodeParams.aiSuperResolution) {
        aiMode = '2X-SR';
      } else {
        aiMode = 'DENOISE';
      }
    }
    let aiLatencyMs = 0;
    let aiOffline = false;

    if (
      this.lastPreColorHash === snapshot.aiHash &&
      this.lastPreColorPixels &&
      this.lastPreColorWidth > 0 &&
      this.lastPreColorHeight > 0
    ) {
      workingPreColor = new Uint8ClampedArray(this.lastPreColorPixels);
      currentWidth = this.lastPreColorWidth;
      currentHeight = this.lastPreColorHeight;
      aiActive = this.lastAIActive;
      aiMode = this.lastAIMode;
      aiLatencyMs = this.lastAILatencyMs;
      aiOffline = this.lastAIOffline;
      executedDirtyNodes = ['color', 'composite_out'];
      this.partialColorOnlyExecutions++;
    } else {
      // Upstream raster stage: Source Decode -> Transform -> Blur
      let preBlurPixels: Uint8ClampedArray;
      if (this.lastPreBlurHash === snapshot.blurHash && this.lastPreBlurPixels) {
        preBlurPixels = new Uint8ClampedArray(this.lastPreBlurPixels);
      } else {
        const freshRaster = await callbacks.executeUpstreamRasterStage();
        this.lastPreBlurHash = snapshot.blurHash;
        this.lastPreBlurPixels = new Uint8ClampedArray(freshRaster);
        preBlurPixels = freshRaster;
      }

      // AI Enhancement Stage (via Electron IPC -> Python ZeroMQ daemon)
      let activeBuffer: Uint8ClampedArray = preBlurPixels;
      let activeW = surfaceWidth;
      let activeH = surfaceHeight;

      if (aiActive) {
        const api = typeof window !== 'undefined' ? window.electronAPI : undefined;
        if (!api?.runAIDaemonTask) {
          aiOffline = true;
        } else {
          try {
            // Step A: Neural Denoise (if enabled)
            if (nodeParams.aiDenoise) {
              const denPayload = new Uint8Array(
                activeBuffer.buffer,
                activeBuffer.byteOffset,
                activeBuffer.byteLength
              );
              const denRes = await api.runAIDaemonTask({
                task: 'denoise',
                width: activeW,
                height: activeH,
                channels: 4,
                strength: 5,
                frameBuffer: denPayload,
              });

              if (denRes.status === 'success' && denRes.buffer) {
                activeBuffer = new Uint8ClampedArray(
                  denRes.buffer.buffer,
                  denRes.buffer.byteOffset,
                  denRes.buffer.byteLength
                );
                aiLatencyMs += denRes.elapsedMs ?? 0;
              } else if (denRes.status === 'error' || denRes.mode?.includes('Offline')) {
                aiOffline = true;
              }
            }

            // Step B: Neural Super-Resolution 2x (if enabled)
            if (nodeParams.aiSuperResolution) {
              const srPayload = new Uint8Array(
                activeBuffer.buffer,
                activeBuffer.byteOffset,
                activeBuffer.byteLength
              );
              const srRes = await api.runAIDaemonTask({
                task: 'super_resolution',
                width: activeW,
                height: activeH,
                channels: 4,
                scale: 2,
                frameBuffer: srPayload,
              });

              if (srRes.status === 'success' && srRes.buffer) {
                activeBuffer = new Uint8ClampedArray(
                  srRes.buffer.buffer,
                  srRes.buffer.byteOffset,
                  srRes.buffer.byteLength
                );
                activeW = srRes.width || activeW * 2;
                activeH = srRes.height || activeH * 2;
                aiLatencyMs += srRes.elapsedMs ?? 0;
              } else if (srRes.status === 'error' || srRes.mode?.includes('Offline')) {
                aiOffline = true;
              }
            }
          } catch (_) {
            aiOffline = true;
          }
        }
      }

      currentWidth = activeW;
      currentHeight = activeH;
      workingPreColor = activeBuffer;

      this.lastPreColorHash = snapshot.aiHash;
      this.lastPreColorPixels = new Uint8ClampedArray(workingPreColor);
      this.lastPreColorWidth = currentWidth;
      this.lastPreColorHeight = currentHeight;
      this.lastAIActive = aiActive;
      this.lastAIMode = aiMode;
      this.lastAILatencyMs = aiLatencyMs;
      this.lastAIOffline = aiOffline;

      executedDirtyNodes =
        snapshot.dirtyNodeIds.length > 0
          ? snapshot.dirtyNodeIds
          : ['source_decode', 'transform', 'blur', 'ai_enhance', 'color', 'composite_out'];
    }

    // 3. Execute Color node + create ImageBitmap for composite_out
    const colorStage = await callbacks.executeColorStage(
      workingPreColor,
      currentWidth,
      currentHeight
    );
    const clampedData = new Uint8ClampedArray(colorStage.gradedPixels.length);
    clampedData.set(colorStage.gradedPixels);
    const imageData = new ImageData(clampedData, currentWidth, currentHeight);
    const bitmap = await createImageBitmap(imageData);

    const entry: CachedFrameEntry = {
      hash: snapshot.compositeHash,
      bitmap,
      width: targetWidth,
      height: targetHeight,
      frameNumber: currentFrame,
      backend: colorStage.backend,
      rawBackend: colorStage.rawBackend,
      sharedMemoryActive: colorStage.sharedMemoryActive,
      timestamp: performance.now(),
      aiActive,
      aiMode,
      aiLatencyMs,
      aiOffline,
    };

    this.lruCache.set(snapshot.compositeHash, entry);
    this.lastGraph = snapshot;

    // Persist asynchronously to Tier-2 compressed NVMe disk cache
    cacheApi?.putDiskCacheFrame?.(snapshot.compositeHash, currentWidth, currentHeight, clampedData).catch(() => {});

    return {
      bitmap,
      width: targetWidth,
      height: targetHeight,
      frameNumber: currentFrame,
      backend: colorStage.backend,
      rawBackend: colorStage.rawBackend,
      sharedMemoryActive: colorStage.sharedMemoryActive,
      cacheHit: false,
      dirtyNodes: executedDirtyNodes,
      compositeHash: snapshot.compositeHash,
      cacheStats: this.getStats(),
      aiActive,
      aiMode,
      aiLatencyMs,
      aiOffline,
    };
  }

  public static ownsBitmap(bitmap: ImageBitmap | null | undefined): boolean {
    return this.lruCache.ownsBitmap(bitmap);
  }

  public static hasCachedFrame(
    frame: number,
    clips: Clip[],
    nodeParams: StudioNodeParams,
    surfaceWidth: number,
    surfaceHeight: number
  ): boolean {
    const snap = this.buildGraphSnapshot(frame, clips, nodeParams, surfaceWidth, surfaceHeight);
    return this.lruCache.has(snap.compositeHash);
  }

  public static getCachedFrameRanges(durationFrames: number): Array<[number, number]> {
    const nums = [...new Set(this.lruCache.getCachedFrameNumbers())]
      .filter((f) => f >= 0 && f <= durationFrames)
      .sort((a, b) => a - b);
    if (nums.length === 0) return [];
    const ranges: Array<[number, number]> = [];
    let start = nums[0];
    let end = nums[0];
    for (let i = 1; i < nums.length; i++) {
      if (nums[i] <= end + 1) {
        end = nums[i];
      } else {
        ranges.push([start, end]);
        start = nums[i];
        end = nums[i];
      }
    }
    ranges.push([start, end]);
    return ranges;
  }

  public static getStats(): DAGCacheStats {
    const base = this.lruCache.getStats();
    return {
      ...base,
      partialColorOnlyExecutions: this.partialColorOnlyExecutions,
    };
  }

  public static clearCache(): void {
    this.lruCache.clear();
    this.lastGraph = null;
    this.lastPreBlurHash = null;
    this.lastPreBlurPixels = null;
    this.lastPreColorHash = null;
    this.lastPreColorPixels = null;
    this.lastPreColorWidth = 0;
    this.lastPreColorHeight = 0;
  }
}

export default DAGScheduler;
