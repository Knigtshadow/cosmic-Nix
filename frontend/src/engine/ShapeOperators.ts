import { ShapeConfig } from '@/types/core';

export interface Vec2 {
  x: number;
  y: number;
}

function hashNoise(seed: number): number {
  const s = Math.sin(seed * 127.1 + 311.7) * 43758.5453123;
  return (s - Math.floor(s)) * 2 - 1;
}

/**
 * Generates clean-room base polyline points for standard vector primitives.
 */
export function buildPrimitivePolyline(
  config: ShapeConfig,
  canvasScale: number
): { points: Vec2[]; closed: boolean } {
  const w = Math.max(4, (config.size[0] || 240) * canvasScale);
  const h = Math.max(4, (config.size[1] || 240) * canvasScale);
  const hw = w * 0.5;
  const hh = h * 0.5;

  if (config.primitive === 'rect') {
    const r = Math.min(hw, hh, Math.max(0, (config.cornerRadius || 0) * canvasScale));
    if (r < 1) {
      return {
        points: [
          { x: -hw, y: -hh },
          { x: hw, y: -hh },
          { x: hw, y: hh },
          { x: -hw, y: hh },
        ],
        closed: true,
      };
    }
    const pts: Vec2[] = [];
    const arcSteps = 5;
    const corners = [
      { cx: hw - r, cy: -hh + r, a0: -Math.PI * 0.5 },
      { cx: hw - r, cy: hh - r, a0: 0 },
      { cx: -hw + r, cy: hh - r, a0: Math.PI * 0.5 },
      { cx: -hw + r, cy: -hh + r, a0: Math.PI },
    ];
    for (const c of corners) {
      for (let i = 0; i <= arcSteps; i++) {
        const a = c.a0 + (i / arcSteps) * (Math.PI * 0.5);
        pts.push({ x: c.cx + Math.cos(a) * r, y: c.cy + Math.sin(a) * r });
      }
    }
    return { points: pts, closed: true };
  }

  if (config.primitive === 'ellipse') {
    const segs = 48;
    const pts: Vec2[] = [];
    for (let i = 0; i < segs; i++) {
      const a = (i / segs) * Math.PI * 2 - Math.PI * 0.5;
      pts.push({ x: Math.cos(a) * hw, y: Math.sin(a) * hh });
    }
    return { points: pts, closed: true };
  }

  if (config.primitive === 'star') {
    const n = Math.max(3, Math.min(32, Math.round(config.points || 5)));
    const inner = Math.max(0.05, Math.min(0.95, (config.innerRadiusPct || 45) / 100));
    const pts: Vec2[] = [];
    for (let i = 0; i < n * 2; i++) {
      const a = (i / (n * 2)) * Math.PI * 2 - Math.PI * 0.5;
      const radScale = i % 2 === 0 ? 1 : inner;
      pts.push({ x: Math.cos(a) * hw * radScale, y: Math.sin(a) * hh * radScale });
    }
    return { points: pts, closed: true };
  }

  if (config.primitive === 'customPath') {
    const rawPts = config.customPoints ?? [];
    if (rawPts.length >= 2) {
      return {
        points: rawPts.map((p) => ({ x: p.x * canvasScale, y: p.y * canvasScale })),
        closed: config.closed ?? true,
      };
    }
    // Safe fallback if customPoints has fewer than 2 vertices
    return {
      points: [
        { x: -hw, y: hh * 0.6 },
        { x: 0, y: -hh },
        { x: hw, y: hh * 0.6 },
      ],
      closed: true,
    };
  }

  // Polygon default
  const sides = Math.max(3, Math.min(32, Math.round(config.points || 6)));
  const pts: Vec2[] = [];
  for (let i = 0; i < sides; i++) {
    const a = (i / sides) * Math.PI * 2 - Math.PI * 0.5;
    pts.push({ x: Math.cos(a) * hw, y: Math.sin(a) * hh });
  }
  return { points: pts, closed: true };
}

/**
 * Perturbs polyline segments cleanly using spatial detail subdivision and temporal wiggle.
 */
export function applyWigglePaths(
  points: Vec2[],
  closed: boolean,
  timeSec: number,
  sizePx: number,
  detailPerSeg: number,
  wigglesPerSec: number
): Vec2[] {
  if (points.length < 2 || sizePx <= 0.01) return points;
  const sub = Math.max(1, Math.min(8, Math.round(detailPerSeg || 2)));
  const expanded: Vec2[] = [];
  const edgeCount = closed ? points.length : points.length - 1;

  for (let i = 0; i < edgeCount; i++) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    for (let s = 0; s < sub; s++) {
      const u = s / sub;
      expanded.push({ x: a.x + (b.x - a.x) * u, y: a.y + (b.y - a.y) * u });
    }
  }
  if (!closed) expanded.push(points[points.length - 1]);

  const phase = timeSec * Math.max(0.1, wigglesPerSec);
  const f0 = Math.floor(phase);
  const frac = phase - f0;
  const smoothFrac = frac * frac * (3 - 2 * frac);

  return expanded.map((pt, idx) => {
    const n0x = hashNoise(idx * 3.1 + f0 * 19.7);
    const n1x = hashNoise(idx * 3.1 + (f0 + 1) * 19.7);
    const n0y = hashNoise(idx * 5.3 + f0 * 23.9 + 100);
    const n1y = hashNoise(idx * 5.3 + (f0 + 1) * 23.9 + 100);
    return {
      x: pt.x + (n0x + (n1x - n0x) * smoothFrac) * sizePx,
      y: pt.y + (n0y + (n1y - n0y) * smoothFrac) * sizePx,
    };
  });
}

/**
 * Slices a vector polyline along arc length [startPct..endPct] with cyclic offsetDeg.
 */
export function applyTrimPaths(
  points: Vec2[],
  closed: boolean,
  startPct: number,
  endPct: number,
  offsetDeg: number
): { points: Vec2[]; closed: boolean } {
  if (points.length < 2) return { points, closed };
  const s = Math.max(0, Math.min(1, startPct / 100));
  const e = Math.max(0, Math.min(1, endPct / 100));
  const lo = Math.min(s, e);
  const hi = Math.max(s, e);
  if (hi - lo <= 1e-4) return { points: [], closed: false };
  if (lo <= 1e-4 && hi >= 0.9999) return { points, closed };

  const loopPts = closed ? [...points, points[0]] : points;
  const cumLen = new Float64Array(loopPts.length);
  for (let i = 1; i < loopPts.length; i++) {
    const dx = loopPts[i].x - loopPts[i - 1].x;
    const dy = loopPts[i].y - loopPts[i - 1].y;
    cumLen[i] = cumLen[i - 1] + Math.hypot(dx, dy);
  }
  const total = cumLen[cumLen.length - 1];
  if (total <= 1e-5) return { points: [], closed: false };

  const offsetNorm = (((offsetDeg / 360) % 1) + 1) % 1;
  const sliceRange = (uStart: number, uEnd: number): Vec2[] => {
    const d0 = uStart * total;
    const d1 = uEnd * total;
    const out: Vec2[] = [];
    const sampleAt = (dist: number): Vec2 => {
      for (let i = 1; i < loopPts.length; i++) {
        if (dist <= cumLen[i] || i === loopPts.length - 1) {
          const span = Math.max(1e-6, cumLen[i] - cumLen[i - 1]);
          const u = Math.max(0, Math.min(1, (dist - cumLen[i - 1]) / span));
          return {
            x: loopPts[i - 1].x + (loopPts[i].x - loopPts[i - 1].x) * u,
            y: loopPts[i - 1].y + (loopPts[i].y - loopPts[i - 1].y) * u,
          };
        }
      }
      return loopPts[loopPts.length - 1];
    };
    out.push(sampleAt(d0));
    for (let i = 1; i < loopPts.length - 1; i++) {
      if (cumLen[i] > d0 && cumLen[i] < d1) out.push(loopPts[i]);
    }
    out.push(sampleAt(d1));
    return out;
  };

  const a = (lo + offsetNorm) % 1;
  const b = (hi + offsetNorm) % 1;
  if (a < b) {
    return { points: sliceRange(a, b), closed: false };
  }
  const firstHalf = sliceRange(a, 1);
  const secondHalf = sliceRange(0, b);
  return { points: [...firstHalf, ...secondHalf.slice(1)], closed: false };
}

/**
 * Renders a Shape Layer with Wiggle Paths, Trim Paths, and Repeater operators onto Canvas2D.
 */
export function renderShapeClip2D(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  timeSec: number,
  config?: ShapeConfig
): void {
  const cfg: ShapeConfig = config ?? {
    primitive: 'polygon',
    size: [260, 260],
    cornerRadius: 16,
    points: 6,
    innerRadiusPct: 45,
    fillColor: 'rgba(0, 240, 255, 0.16)',
    strokeColor: '#00f0ff',
    strokeWidth: 3,
  };

  const canvasScale = width / 1280;
  let { points, closed } = buildPrimitivePolyline(cfg, canvasScale);

  if (cfg.wigglePaths?.enabled) {
    points = applyWigglePaths(
      points,
      closed,
      timeSec,
      cfg.wigglePaths.size * canvasScale,
      cfg.wigglePaths.detail,
      cfg.wigglePaths.wigglesPerSec
    );
  }

  if (cfg.trimPaths?.enabled) {
    const trimmed = applyTrimPaths(
      points,
      closed,
      cfg.trimPaths.startPct,
      cfg.trimPaths.endPct,
      cfg.trimPaths.offsetDeg
    );
    points = trimmed.points;
    closed = trimmed.closed;
  }

  if (points.length < 2) return;

  const rep = cfg.repeater;
  const copies = rep?.enabled ? Math.max(1, Math.min(32, Math.round(rep.copies))) : 1;
  const cx = width * 0.5;
  const cy = height * 0.5;

  const drawPoly = () => {
    ctx.beginPath();
    ctx.moveTo(points[0].x, points[0].y);
    for (let i = 1; i < points.length; i++) {
      ctx.lineTo(points[i].x, points[i].y);
    }
    if (closed) ctx.closePath();
    if (cfg.fillColor && cfg.fillColor !== 'transparent') {
      ctx.fillStyle = cfg.fillColor;
      ctx.fill();
    }
    if ((cfg.strokeWidth ?? 0) > 0 && cfg.strokeColor) {
      ctx.strokeStyle = cfg.strokeColor;
      ctx.lineWidth = Math.max(0.5, cfg.strokeWidth * canvasScale);
      ctx.lineJoin = 'round';
      ctx.lineCap = 'round';
      ctx.stroke();
    }
  };

  ctx.save();
  ctx.translate(cx, cy);
  const baseAlpha = ctx.globalAlpha;

  for (let i = 0; i < copies; i++) {
    const idx = i + (rep?.offset ?? 0);
    const tNorm = copies <= 1 ? 0 : i / (copies - 1);
    const copyOpacity = rep?.enabled
      ? (rep.startOpacityPct + (rep.endOpacityPct - rep.startOpacityPct) * tNorm) / 100
      : 1;

    ctx.save();
    ctx.globalAlpha = Math.max(0, Math.min(1, baseAlpha * copyOpacity));
    if (rep?.enabled) {
      ctx.translate(
        rep.position[0] * canvasScale * idx,
        rep.position[1] * canvasScale * idx
      );
      ctx.rotate(((rep.rotationDeg * Math.PI) / 180) * idx);
      const sx = Math.pow((rep.scalePct[0] || 100) / 100, idx);
      const sy = Math.pow((rep.scalePct[1] || 100) / 100, idx);
      ctx.scale(sx, sy);
    } else if (!config) {
      ctx.rotate(timeSec * 0.3);
    }
    drawPoly();
    ctx.restore();
  }

  ctx.restore();
}
