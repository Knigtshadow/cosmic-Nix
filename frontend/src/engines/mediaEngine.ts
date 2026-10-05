/**
 * Cosmic Nix — Media Asset (Footage) Engine
 * Phase 5 — Footage & Media Asset System
 *
 * AE capability: footage items carry interpreted media metadata (frame rate,
 * pixel aspect, alpha, color space), support missing media detection + relink,
 * and proxy workflows. See `timeline-data-model.md` Footage interface.
 *
 * Cosmic Nix implementation: an engine/UI-agnostic Footage registry that holds
 * asset entities + their resolution/interp/proxy metadata and supports
 * missing-media detection + relink. Does NOT touch the filesystem (browser has
 * none); status is driven by the import/probe flow (backend `/api/media/probe`).
 */
import type { MediaType } from './folderEngine.ts';

export type FootageStatus = 'present' | 'missing' | 'offline';

export interface Footage {
  id: string;
  name: string;                  // filename without extension
  filePath: string;              // absolute or relative path
  mediaType: MediaType;
  sourceDuration: number;        // seconds (video/audio)
  sourceFrameRate: number;       // native fps
  sourceWidth: number;
  sourceHeight: number;
  sourcePixelAspect: number;
  interpretFrameRate: number | null;   // overridden by user interpretation
  interpretWidth: number | null;
  interpretHeight: number | null;
  interpretPixelAspect: number | null;
  hasAlpha: boolean;
  colorSpace: string;
  frameRateMode: 'source' | 'custom';
  /** Phase 6 — interpretation overrides (AE: "Interpret Footage") */
  alphaMode?: 'guess' | 'ignore' | 'straight' | 'premultiplied';
  removePulldown?: boolean;                       // AE: 3:2 pulldown removal → 24 fps NTSC
  proxyStatus?: 'none' | 'created' | 'attached';
  proxyFilePath: string | null;
  thumbnailPath: string | null;
  status: FootageStatus;         // present | missing | offline
  createdAt: number;
  modifiedAt: number;
}

export interface MediaStats {
  total: number;
  byType: Record<MediaType, number>;
  missing: number;
  proxied: number;
}

const _id = (): string => (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function')
  ? crypto.randomUUID()
  : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

/** Phase 6 — AE "Interpret Footage" overrides (conform = change reference, NOT the file). */
export interface Interpretation {
  frameRate: number | null;      // conform fps (any up to 999); null = use source
  width: number | null;
  height: number | null;
  pixelAspect: number | null;    // e.g. 0.91 NTSC / 1.21 NTSC-WS / 1.33 HDV
  alphaMode: 'guess' | 'ignore' | 'straight' | 'premultiplied' | null;
  removePulldown: boolean;
}

/** Phase 6 — proxy workflow model (actual encode is backend/AME; frontend tracks profile + status). */
export interface ProxyProfile {
  name: string;
  proxyPath: string | null;
  status: 'none' | 'created' | 'attached';
  codec: string;
  width: number;
  height: number;
}

export class MediaEngine {
  private assets: Map<string, Footage> = new Map();

  /** Import a footage item (status defaults to 'present'; caller may markMissing). */
  addFootage(input: Omit<Footage, 'id' | 'createdAt' | 'modifiedAt'> & { id?: string; status?: FootageStatus }): Footage {
    const now = Date.now();
    const f: Footage = {
      id: input.id ?? _id(),
      name: input.name,
      filePath: input.filePath,
      mediaType: input.mediaType,
      sourceDuration: input.sourceDuration ?? 0,
      sourceFrameRate: input.sourceFrameRate ?? 23.976,
      sourceWidth: input.sourceWidth ?? 1920,
      sourceHeight: input.sourceHeight ?? 1080,
      sourcePixelAspect: input.sourcePixelAspect ?? 1.0,
      interpretFrameRate: input.interpretFrameRate ?? null,
      interpretWidth: input.interpretWidth ?? null,
      interpretHeight: input.interpretHeight ?? null,
      interpretPixelAspect: input.interpretPixelAspect ?? null,
      hasAlpha: input.hasAlpha ?? false,
      colorSpace: input.colorSpace ?? 'Rec.709',
      frameRateMode: input.frameRateMode ?? 'source',
      proxyFilePath: input.proxyFilePath ?? null,
      thumbnailPath: input.thumbnailPath ?? null,
      status: input.status ?? 'present',
      createdAt: now,
      modifiedAt: now,
    };
    this.assets.set(f.id, f);
    return f;
  }

  getFootage(id: string): Footage | undefined {
    return this.assets.get(id);
  }

  list(): Footage[] {
    return Array.from(this.assets.values());
  }

  /** List footage whose source media is unavailable. */
  findMissingAssets(): Footage[] {
    return this.list().filter((a) => a.status === 'missing' || a.status === 'offline');
  }

  /** Relink a missing/offline asset to a new path and clear missing status. */
  relink(id: string, newPath: string): Footage | undefined {
    const a = this.assets.get(id);
    if (!a) return undefined;
    a.filePath = newPath;
    a.status = 'present';
    a.modifiedAt = Date.now();
    return a;
  }

  /** Assign or clear a proxy for an asset. */
  setProxy(id: string, proxyPath: string | null): Footage | undefined {
    const a = this.assets.get(id);
    if (!a) return undefined;
    a.proxyFilePath = proxyPath ?? null;
    a.modifiedAt = Date.now();
    return a;
  }

  setMissing(id: string, status: 'missing' | 'offline' = 'missing'): Footage | undefined {
    const a = this.assets.get(id);
    if (!a) return undefined;
    a.status = status;
    a.modifiedAt = Date.now();
    return a;
  }

  stats(): MediaStats {
    const byType: Record<MediaType, number> = { video: 0, audio: 0, image: 0, image_sequence: 0 };
    let missing = 0;
    let proxied = 0;
    for (const a of this.assets.values()) {
      byType[a.mediaType] = (byType[a.mediaType] ?? 0) + 1;
      if (a.status !== 'present') missing++;
      if (a.proxyFilePath) proxied++;
    }
    return { total: this.assets.size, byType, missing, proxied };
  }

  // -- Phase 6: interpretation, proxies, media management --

  /** AE "Interpret Footage": conform frame-rate/alpha/PAR WITHOUT altering the source file. */
  interpretFootage(id: string, r: Interpretation): Footage | undefined {
    const a = this.assets.get(id);
    if (!a) return undefined;
    if (r.frameRate != null) { a.interpretFrameRate = r.frameRate; a.frameRateMode = 'custom'; }
    if (r.width != null) a.interpretWidth = r.width;
    if (r.height != null) a.interpretHeight = r.height;
    if (r.pixelAspect != null) a.interpretPixelAspect = r.pixelAspect;
    if (r.alphaMode != null) a.alphaMode = r.alphaMode;
    if (r.removePulldown !== undefined) a.removePulldown = r.removePulldown;
    a.modifiedAt = Date.now();
    return a;
  }

  /** AE proxy workflow: attach a proxy profile (encode is backend/AME; frontend tracks state). */
  applyProxyProfile(id: string, p: ProxyProfile): Footage | undefined {
    const a = this.assets.get(id);
    if (!a) return undefined;
    a.proxyFilePath = p.proxyPath;
    a.proxyStatus = p.status;
    a.modifiedAt = Date.now();
    return a;
  }

  /** AE File > Dependencies > Collect: gather present assets into targetDir, relink in place. */
  collectFiles(targetDir: string): Array<{ id: string; from: string; to: string }> {
    const map: Array<{ id: string; from: string; to: string }> = [];
    for (const a of this.assets.values()) {
      if (a.status === 'present') {
        const to = `${targetDir}/${a.name}`;
        map.push({ id: a.id, from: a.filePath, to });
        a.filePath = to;
        a.modifiedAt = Date.now();
      }
    }
    return map;
  }

  /** AE File > Dependencies > archive: collect to a dedicated archive path; returns relink map. */
  archive(archivePath: string): { archived: number; map: Array<{ id: string; from: string; to: string }> } {
    const map = this.collectFiles(archivePath);
    return { archived: map.length, map };
  }
}

export const mediaEngine = new MediaEngine();

/** Live snapshot for AI agents / introspection (Phase 45). */
export const getMediaSnapshot = (): MediaStats => mediaEngine.stats();
