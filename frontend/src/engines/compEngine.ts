/**
 * Cosmic Nix — Composition Engine
 * Phase 7 — Composition Architecture
 *
 * AE capability: a Composition is the renderable timeline container — independent
 * frame rate (vs footage), frame aspect + pixel aspect, work area, resolution,
 * motion blur, and background. A comp has layers (Phase 9); here we model the
 * comp-level state + time math. Source: timeline-data-model.md Comp interface.
 */

export type RGB = [number, number, number];           // 0..1
export type AlphaMode = 'guess' | 'ignore' | 'straight' | 'premultiplied';

export interface Comp {
  id: string;
  name: string;
  label: number;                      // 1-16 color label (AE)
  width: number;
  height: number;
  pixelAspect: number;                // 1.0 square; 0.91 D1/DV NTSC; 1.21 NTSC WS …
  frameRate: number;
  duration: number;                   // seconds (comp duration)
  displayStartTime: number;           // global timeline offset (default 0)
  workAreaStart: number;              // seconds, relative to displayStartTime
  workAreaDuration: number;           // seconds
  bgColor: RGB;
  motionBlur: boolean;
  collapseLayers: boolean;
  resolutionFactor: number;           // 1.0 = full
  layerIds: string[];                 // ordered bottom->top (populated by Layer engine, Phase 9)
  comment: string;
  createdAt: number;
  modifiedAt: number;
}

const _id = (): string =>
  typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function'
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;

export class CompEngine {
  private comps = new Map<string, Comp>();

  /** Create a comp. AE defaults are a starting point; callers override as needed. */
  createComp(opts: {
    name: string; width?: number; height?: number; pixelAspect?: number;
    frameRate?: number; duration?: number; workAreaStart?: number;
    workAreaDuration?: number; bgColor?: RGB; motionBlur?: boolean;
    collapseLayers?: boolean; resolutionFactor?: number; layerIds?: string[]; comment?: string;
  }): Comp {
    const now = Date.now();
    const c: Comp = {
      id: _id(),
      name: opts.name,
      label: 1,
      width: opts.width ?? 1920,
      height: opts.height ?? 1080,
      pixelAspect: opts.pixelAspect ?? 1.0,
      frameRate: opts.frameRate ?? 24,
      duration: opts.duration ?? 10,
      displayStartTime: 0,
      workAreaStart: opts.workAreaStart ?? 0,
      workAreaDuration: opts.workAreaDuration ?? (opts.duration ?? 10),
      bgColor: opts.bgColor ?? [0, 0, 0],
      motionBlur: opts.motionBlur ?? false,
      collapseLayers: opts.collapseLayers ?? false,
      resolutionFactor: opts.resolutionFactor ?? 1.0,
      layerIds: opts.layerIds ? [...opts.layerIds] : [],
      comment: opts.comment ?? '',
      createdAt: now,
      modifiedAt: now,
    };
    this.comps.set(c.id, c);
    return c;
  }

  getComp(id: string): Comp | undefined { return this.comps.get(id); }
  listComps(): Comp[] { return Array.from(this.comps.values()); }

  duplicateComp(id: string, name?: string): Comp | undefined {
    const src = this.comps.get(id);
    if (!src) return undefined;
    const copy = this.createComp({ ...src, name: name ?? `${src.name} Duplicate` });
    return copy;
  }

  setDuration(id: string, seconds: number): Comp | undefined {
    const c = this.comps.get(id);
    if (!c) return undefined;
    c.duration = Math.max(0, seconds);
    c.modifiedAt = Date.now();
    return c;
  }

  /** Set work area (seconds); validates start>=0, duration within comp duration. */
  setWorkArea(id: string, start: number, duration: number): Comp | undefined {
    const c = this.comps.get(id);
    if (!c) return undefined;
    c.workAreaStart = Math.max(0, start);
    c.workAreaDuration = Math.min(Math.max(0, duration), c.duration - c.workAreaStart);
    c.modifiedAt = Date.now();
    return c;
  }

  /** AE: comp frame rate is independent of footage; frames = duration * frameRate. */
  framesToSeconds(frames: number, fps: number): number { return frames / fps; }
  secondsToFrames(seconds: number, fps: number): number { return Math.round(seconds * fps); }
  compFrameCount(c: Comp): number { return this.secondsToFrames(c.duration, c.frameRate); }
  workAreaFrameCount(c: Comp): number { return this.secondsToFrames(c.workAreaDuration, c.frameRate); }

  // -- Phase 8: nested compositions & precomposition graph --
  private nestings = new Map<string, Set<string>>();     // parentCompId -> childCompIds
  private reusable = new Set<string>();

  nest(parentId: string, childId: string): void {
    if (!this.comps.has(parentId) || !this.comps.has(childId)) return;
    const s = this.nestings.get(parentId) ?? new Set<string>();
    s.add(childId); this.nestings.set(parentId, s);
  }
  unnest(parentId: string, childId: string): void { this.nestings.get(parentId)?.delete(childId); }
  nestedOf(parentId: string): string[] { return Array.from(this.nestings.get(parentId) ?? []); }
  parentsOf(childId: string): string[] {
    const out: string[] = [];
    for (const [p, kids] of this.nestings) if (kids.has(childId)) out.push(p);
    return out;
  }
  markReusable(id: string, v = true): void { v ? this.reusable.add(id) : this.reusable.delete(id); }
  isReusable(id: string): boolean { return this.reusable.has(id); }

  /** DFS cycle detection over the nesting graph (AE forbids self-nesting cycles). */
  hasCycle(): boolean {
    const seen = new Set<string>(); const stack = new Set<string>();
    const visit = (n: string): boolean => {
      if (stack.has(n)) return true;
      if (seen.has(n)) return false;
      seen.add(n); stack.add(n);
      for (const c of (this.nestings.get(n) ?? [])) if (visit(c)) return true;
      stack.delete(n); return false;
    };
    return [...this.comps.keys()].some((k) => visit(k));
  }

  /** Max nesting depth from a comp (0 if it nests nothing). */
  depth(compId: string): number {
    const seen = new Set<string>();
    const rec = (n: string): number => {
      if (seen.has(n)) return 0;
      seen.add(n);
      const kids = this.nestings.get(n);
      if (!kids || kids.size === 0) return 0;
      let max = 0;
      for (const c of kids) max = Math.max(max, 1 + rec(c));
      return max;
    };
    return rec(compId);
  }
}

export const compEngine = new CompEngine();
export const getCompSnapshot = () => ({ total: compEngine.listComps().length });
