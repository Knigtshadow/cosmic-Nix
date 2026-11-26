import { Clip, TrackFlags } from '@/types/core';
import { TimeDatabaseEngine } from '@/engine/TimeDatabaseEngine';
import { buildPrimitivePolyline, Vec2 } from '@/engine/ShapeOperators';

export interface Spatial2D {
  x: number;
  y: number;
  rotDeg: number;
  sx: number;
  sy: number;
}

const TRACK_ORDER: Record<string, number> = {
  'track-v1': 0,
  'track-v2': 1,
  'track-v3': 2,
};

function trackBottomUpOrder(trackId: string): number {
  if (trackId in TRACK_ORDER) return TRACK_ORDER[trackId];
  const m = trackId.match(/(\d+)$/);
  return m ? parseInt(m[1], 10) : 5;
}

function evalChannel(
  clip: Clip,
  key: string,
  fallback: number,
  frame: number,
  fps: number
): number {
  return TimeDatabaseEngine.evaluateKeyframes(clip.keyframes?.[key], frame, fallback, fps);
}

/**
 * Resolves a clip's 2D world spatial transform including parent pick-whip chain,
 * matching CompositorEngine.resolveWorldSpatialTransform.
 */
export function resolveClipSpatial2D(
  clip: Clip,
  allClips: Clip[],
  frame: number,
  fps: number,
  visited = new Set<string>()
): Spatial2D {
  const lx = evalChannel(clip, 'position.x', clip.transform.position[0] ?? 0, frame, fps);
  const ly = evalChannel(clip, 'position.y', clip.transform.position[1] ?? 0, frame, fps);
  const lrot = evalChannel(clip, 'rotation', clip.transform.rotation[2] ?? 0, frame, fps);
  const baseSx = clip.transform.scale[0] ?? 1;
  const lsx = evalChannel(clip, 'scale', baseSx, frame, fps);
  const lsy = (clip.transform.scale[1] ?? 1) * (lsx / Math.max(1e-4, Math.abs(baseSx) < 1e-4 ? 1 : baseSx));

  if (!clip.parentId || visited.has(clip.parentId)) {
    return { x: lx, y: ly, rotDeg: lrot, sx: lsx, sy: lsy };
  }
  const parent = allClips.find((c) => c.id === clip.parentId);
  if (!parent) {
    return { x: lx, y: ly, rotDeg: lrot, sx: lsx, sy: lsy };
  }
  visited.add(clip.id);
  const pw = resolveClipSpatial2D(parent, allClips, frame, fps, visited);
  const rad = (pw.rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  return {
    x: pw.x + (lx * pw.sx * cos - ly * pw.sy * sin),
    y: pw.y + (lx * pw.sx * sin + ly * pw.sy * cos),
    rotDeg: pw.rotDeg + lrot,
    sx: pw.sx * lsx,
    sy: pw.sy * lsy,
  };
}

/**
 * Inverse-maps a composition pixel `(compX, compY)` into the layer's center-relative local space.
 * Exact inverse of `translate(W/2 + x, H/2 + y) -> rotate(rot) -> scale(sx, sy) -> translate(-W/2 - ax, -H/2 - ay)`,
 * returning coordinates relative to `(W/2, H/2)` where `renderShapeClip2D` and `renderLayerContent` draw.
 */
export function compPointToLayerLocal(
  compX: number,
  compY: number,
  compW: number,
  compH: number,
  clip: Clip,
  allClips: Clip[],
  frame = 0,
  fps = 30
): Vec2 {
  const spatial = resolveClipSpatial2D(clip, allClips, frame, fps);
  const ax = clip.transform.anchorPoint?.[0] ?? 0;
  const ay = clip.transform.anchorPoint?.[1] ?? 0;

  const dx = compX - (compW * 0.5 + spatial.x);
  const dy = compY - (compH * 0.5 + spatial.y);

  const rad = (-spatial.rotDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const rx = dx * cos - dy * sin;
  const ry = dx * sin + dy * cos;

  const sx = Math.abs(spatial.sx) < 1e-4 ? (spatial.sx < 0 ? -1e-4 : 1e-4) : spatial.sx;
  const sy = Math.abs(spatial.sy) < 1e-4 ? (spatial.sy < 0 ? -1e-4 : 1e-4) : spatial.sy;

  return {
    x: rx / sx + ax,
    y: ry / sy + ay,
  };
}

function pointInPolygon(pt: Vec2, poly: Vec2[]): boolean {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const xi = poly[i].x;
    const yi = poly[i].y;
    const xj = poly[j].x;
    const yj = poly[j].y;
    const intersects = yi > pt.y !== yj > pt.y && pt.x < ((xj - xi) * (pt.y - yi)) / (yj - yi + 1e-12) + xi;
    if (intersects) inside = !inside;
  }
  return inside;
}

function distToSegment(p: Vec2, a: Vec2, b: Vec2): number {
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const lenSq = abx * abx + aby * aby;
  if (lenSq < 1e-9) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * abx + (p.y - a.y) * aby) / lenSq));
  return Math.hypot(p.x - (a.x + t * abx), p.y - (a.y + t * aby));
}

function isNearPolylineStroke(pt: Vec2, poly: Vec2[], closed: boolean, tolerance: number): boolean {
  if (poly.length === 0) return false;
  if (poly.length === 1) return Math.hypot(pt.x - poly[0].x, pt.y - poly[0].y) <= tolerance;
  const limit = closed ? poly.length : poly.length - 1;
  for (let i = 0; i < limit; i++) {
    const a = poly[i];
    const b = poly[(i + 1) % poly.length];
    if (distToSegment(pt, a, b) <= tolerance) return true;
  }
  return false;
}

function hitTestShapeLocal(localPt: Vec2, clip: Clip, compW: number): boolean {
  const canvasScale = compW / 1280;
  const cfg = clip.shapeConfig ?? {
    primitive: 'polygon' as const,
    size: [260, 260] as [number, number],
    cornerRadius: 16,
    points: 6,
    innerRadiusPct: 45,
    fillColor: 'rgba(0, 240, 255, 0.16)',
    strokeColor: '#00f0ff',
    strokeWidth: 3,
  };

  const hitTol = Math.max(8, (cfg.strokeWidth ?? 0) * canvasScale * 0.5 + 6);

  if (cfg.primitive === 'ellipse') {
    const rx = Math.max(4, (cfg.size[0] || 240) * canvasScale * 0.5) + hitTol;
    const ry = Math.max(4, (cfg.size[1] || 240) * canvasScale * 0.5) + hitTol;
    const norm = (localPt.x * localPt.x) / (rx * rx) + (localPt.y * localPt.y) / (ry * ry);
    return norm <= 1;
  }

  if (cfg.primitive === 'rect' && (cfg.cornerRadius ?? 0) <= 1) {
    const hw = Math.max(4, (cfg.size[0] || 240) * canvasScale * 0.5) + hitTol;
    const hh = Math.max(4, (cfg.size[1] || 240) * canvasScale * 0.5) + hitTol;
    return Math.abs(localPt.x) <= hw && Math.abs(localPt.y) <= hh;
  }

  const { points, closed } = buildPrimitivePolyline(cfg, canvasScale);
  if (points.length < 2) return false;
  if (isNearPolylineStroke(localPt, points, closed, hitTol)) return true;
  if (closed && cfg.fillColor && cfg.fillColor !== 'transparent') {
    return pointInPolygon(localPt, points);
  }
  return false;
}

/**
 * Hit-tests a single clip at composition coordinates `(compX, compY)`.
 */
export function hitTestClipAtPoint(
  compX: number,
  compY: number,
  compW: number,
  compH: number,
  clip: Clip,
  allClips: Clip[],
  frame = 0,
  fps = 30
): boolean {
  if (clip.type === 'audio') return false;
  const local = compPointToLayerLocal(compX, compY, compW, compH, clip, allClips, frame, fps);

  if (clip.type === 'shape') {
    return hitTestShapeLocal(local, clip, compW);
  }

  if (clip.type === 'text') {
    const tc = clip.textConfig;
    const text = tc?.content || clip.name || 'TEXT';
    const fontSize = (tc?.fontSize ?? 54) * (compW / 1280);
    const lines = text.split(/\r?\n/);
    const maxChars = Math.max(4, ...lines.map((l) => l.length));
    const hw = Math.max(60, maxChars * fontSize * 0.34 + 28);
    const hh = Math.max(36, lines.length * fontSize * (tc?.leading ?? 1.15) * 0.65 + 24);
    const offsetY = (tc?.offsetY ?? 0) * (compH / 720);
    return Math.abs(local.x) <= hw && Math.abs(local.y - offsetY) <= hh;
  }

  if (clip.type === 'null' || clip.type === 'camera' || clip.type === 'light') {
    return Math.abs(local.x) <= 44 && Math.abs(local.y) <= 44;
  }

  if (clip.type === 'adjustment') {
    return Math.abs(local.x) <= compW * 0.5 && Math.abs(local.y) <= compH * 0.5;
  }

  // video, image, solid: full composition raster surface centered at (0,0)
  return Math.abs(local.x) <= compW * 0.5 && Math.abs(local.y) <= compH * 0.5;
}

/**
 * Picks the topmost visible, unlocked clip at `(compX, compY)` in `CompositorEngine` z-order.
 */
export function pickTopClipAtPoint(
  compX: number,
  compY: number,
  compW: number,
  compH: number,
  clips: Clip[],
  tracks: Record<string, TrackFlags>,
  frame: number,
  fps = 30
): Clip | null {
  const anySolo = Object.values(tracks).some((t) => t.solo);
  const activeVisual = clips
    .filter((c) => {
      if (c.type === 'audio') return false;
      const track = tracks[c.trackId];
      if (track && (track.visible === false || track.locked)) return false;
      if (anySolo && !track?.solo) return false;
      return frame >= c.startFrame && frame < c.startFrame + c.durationFrames;
    });

  // Iterate topmost-first (Layer #1 at index 0 is topmost in After Effects timeline stacking order).
  for (let i = 0; i < activeVisual.length; i++) {
    const candidate = activeVisual[i];
    if (hitTestClipAtPoint(compX, compY, compW, compH, candidate, clips, frame, fps)) {
      return candidate;
    }
  }
  return null;
}
