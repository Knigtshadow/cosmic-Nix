import { Clip, Keyframe, KeyframeEasing } from '@/types/core';

/** Rational 64-bit timebase: 705,600,000 ticks/sec (exact divisor of 24/25/30/48/50/60/120fps & 44.1/48/96kHz). */
export const FLICKS_PER_SECOND = 705_600_000n;

export interface SpatialPoint {
  x: number;
  y: number;
  z?: number;
}

export interface ArcLengthLut {
  p0: SpatialPoint;
  cp1: SpatialPoint;
  cp2: SpatialPoint;
  p1: SpatialPoint;
  samples: Float64Array;
  totalLength: number;
}

export interface ExpressionContext {
  frame: number;
  fps: number;
  value: number;
  index: number;
  durationFrames: number;
  keyframes?: Keyframe<number>[];
  allClips?: Clip[];
  propertyKey?: string;
}

function clamp(v: number, lo: number, hi: number): number {
  return v < lo ? lo : v > hi ? hi : v;
}

function hash1D(n: number): number {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453123;
  return s - Math.floor(s);
}

function smoothNoise1D(x: number): number {
  const i = Math.floor(x);
  const f = x - i;
  const u = f * f * (3 - 2 * f);
  const a = hash1D(i) * 2 - 1;
  const b = hash1D(i + 1) * 2 - 1;
  return a + (b - a) * u;
}

/**
 * Computes the 1D cubic Bezier control coordinates and evaluates B(u) / B'(u).
 */
function cubicBezierValue(p0: number, p1: number, p2: number, p3: number, u: number): number {
  const m = 1 - u;
  return (
    m * m * m * p0 +
    3 * m * m * u * p1 +
    3 * m * u * u * p2 +
    u * u * u * p3
  );
}

function cubicBezierDerivative(p0: number, p1: number, p2: number, p3: number, u: number): number {
  const m = 1 - u;
  return (
    3 * m * m * (p1 - p0) +
    6 * m * u * (p2 - p1) +
    3 * u * u * (p3 - p2)
  );
}

function resolveSegmentControlPoints(
  k0: Keyframe<number>,
  k1: Keyframe<number>,
  fps: number
): { x0: number; x1: number; x2: number; x3: number; y0: number; y1: number; y2: number; y3: number } {
  const t0 = k0.frame / Math.max(1, fps);
  const t1 = k1.frame / Math.max(1, fps);
  const dt = Math.max(1e-6, t1 - t0);
  const v0 = k0.value;
  const v1 = k1.value;
  const dv = v1 - v0;

  let outInf = clamp(k0.outTangent?.influence ?? 33.33, 0.1, 100) / 100;
  let inInf = clamp(k1.inTangent?.influence ?? 33.33, 0.1, 100) / 100;
  let outVel = k0.outTangent?.velocity;
  let inVel = k1.inTangent?.velocity;

  if (outVel === undefined) {
    if (k0.easing === 'easeOut' || k0.easing === 'easeInOut' || k0.easing === 'bezier') {
      outVel = 0;
    } else if (k0.easing === 'easeIn') {
      outVel = (dv / dt) * 1.4;
      outInf = 0.42;
    } else {
      outVel = dv / dt;
    }
  }

  if (inVel === undefined) {
    if (k0.easing === 'easeIn' || k0.easing === 'easeInOut' || k0.easing === 'bezier') {
      inVel = 0;
    } else if (k0.easing === 'easeOut') {
      inVel = (dv / dt) * 1.4;
      inInf = 0.42;
    } else {
      inVel = dv / dt;
    }
  }

  return {
    x0: t0,
    x1: t0 + dt * outInf,
    x2: t1 - dt * inInf,
    x3: t1,
    y0: v0,
    y1: v0 + outVel * dt * outInf,
    y2: v1 - inVel * dt * inInf,
    y3: v1,
  };
}

/**
 * Solves B_x(u) = targetT for u in [0, 1] using 5 iterations of Newton-Raphson
 * with bisection fallback when |B_x'(u)| < 1e-7.
 */
function solveBezierUForTime(
  x0: number,
  x1: number,
  x2: number,
  x3: number,
  targetT: number
): number {
  const span = Math.max(1e-9, x3 - x0);
  let u = clamp((targetT - x0) / span, 0, 1);
  let lo = 0;
  let hi = 1;

  for (let i = 0; i < 5; i++) {
    const xVal = cubicBezierValue(x0, x1, x2, x3, u);
    const err = xVal - targetT;
    if (Math.abs(err) < 1e-6) return u;
    if (err < 0) lo = Math.max(lo, u);
    else hi = Math.min(hi, u);

    const dx = cubicBezierDerivative(x0, x1, x2, x3, u);
    if (Math.abs(dx) < 1e-7) {
      u = 0.5 * (lo + hi);
    } else {
      const next = u - err / dx;
      u = next >= lo && next <= hi ? next : 0.5 * (lo + hi);
    }
  }

  // Refine slightly if still outside tight tolerance
  for (let i = 0; i < 4; i++) {
    const err = cubicBezierValue(x0, x1, x2, x3, u) - targetT;
    if (Math.abs(err) < 1e-5) break;
    if (err < 0) lo = u;
    else hi = u;
    u = 0.5 * (lo + hi);
  }
  return u;
}

function interpolateRange(
  t: number,
  tMin: number,
  tMax: number,
  v1: number,
  v2: number,
  mode: 'linear' | 'ease' | 'easeIn' | 'easeOut'
): number {
  if (tMax === tMin) return v1;
  const u = clamp((t - tMin) / (tMax - tMin), 0, 1);
  let shaped = u;
  if (mode === 'ease') shaped = u * u * (3 - 2 * u);
  else if (mode === 'easeIn') shaped = u * u * u;
  else if (mode === 'easeOut') shaped = 1 - (1 - u) * (1 - u) * (1 - u);
  return v1 + (v2 - v1) * shaped;
}

function evalSpatialCubic(
  p0: SpatialPoint,
  cp1: SpatialPoint,
  cp2: SpatialPoint,
  p1: SpatialPoint,
  t: number
): SpatialPoint {
  const m = 1 - t;
  const m2 = m * m;
  const t2 = t * t;
  const w0 = m2 * m;
  const w1 = 3 * m2 * t;
  const w2 = 3 * m * t2;
  const w3 = t2 * t;
  return {
    x: w0 * p0.x + w1 * cp1.x + w2 * cp2.x + w3 * p1.x,
    y: w0 * p0.y + w1 * cp1.y + w2 * cp2.y + w3 * p1.y,
    z: w0 * (p0.z ?? 0) + w1 * (cp1.z ?? 0) + w2 * (cp2.z ?? 0) + w3 * (p1.z ?? 0),
  };
}

export class TimeDatabaseEngine {
  /** Converts frame number at integer/fractional fps to exact integer flicks. */
  public static framesToFlicks(frame: number, fps = 30): bigint {
    const safeFps = Math.max(1e-3, fps);
    return BigInt(Math.round((frame / safeFps) * Number(FLICKS_PER_SECOND)));
  }

  public static secondsToFlicks(seconds: number): bigint {
    return BigInt(Math.round(seconds * Number(FLICKS_PER_SECOND)));
  }

  public static flicksToSeconds(flicks: bigint): number {
    return Number(flicks) / Number(FLICKS_PER_SECOND);
  }

  public static flicksToFrames(flicks: bigint, fps = 30): number {
    return this.flicksToSeconds(flicks) * Math.max(1e-3, fps);
  }

  /**
   * Precomputes cumulative chord arc-length LUT for Roving Spatial Bezier paths.
   */
  public static buildArcLengthLut(
    p0: SpatialPoint,
    cp1: SpatialPoint,
    cp2: SpatialPoint,
    p1: SpatialPoint,
    steps = 64
  ): ArcLengthLut {
    const n = Math.max(8, steps);
    const samples = new Float64Array(n + 1);
    let prev = p0;
    let totalLength = 0;
    for (let i = 1; i <= n; i++) {
      const cur = evalSpatialCubic(p0, cp1, cp2, p1, i / n);
      totalLength += Math.hypot(
        cur.x - prev.x,
        cur.y - prev.y,
        (cur.z ?? 0) - (prev.z ?? 0)
      );
      samples[i] = totalLength;
      prev = cur;
    }
    return { p0, cp1, cp2, p1, samples, totalLength };
  }

  /**
   * Samples a 2D/3D cubic Bezier curve by constant normalized arc length uNorm in [0, 1].
   */
  public static sampleSpatialCurveByArcLength(
    p0: SpatialPoint,
    cp1: SpatialPoint,
    cp2: SpatialPoint,
    p1: SpatialPoint,
    uNorm: number,
    existingLut?: ArcLengthLut
  ): SpatialPoint {
    const u = clamp(uNorm, 0, 1);
    const lut = existingLut ?? this.buildArcLengthLut(p0, cp1, cp2, p1);
    if (lut.totalLength <= 1e-6) return p0;

    const targetDist = u * lut.totalLength;
    const n = lut.samples.length - 1;
    let lo = 0;
    let hi = n;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (lut.samples[mid] <= targetDist) lo = mid;
      else hi = mid;
    }
    const span = Math.max(1e-9, lut.samples[hi] - lut.samples[lo]);
    const frac = (targetDist - lut.samples[lo]) / span;
    const t = (lo + frac) / n;
    return evalSpatialCubic(p0, cp1, cp2, p1, t);
  }
  /**
   * Evaluates sorted or unsorted temporal keyframes at a fractional/integer frame.
   */
  public static evaluateKeyframes(
    keyframes: Keyframe<number>[] | undefined,
    frame: number,
    fallback: number,
    fps = 30
  ): number {
    if (!keyframes || keyframes.length === 0) return fallback;
    const sorted =
      keyframes.length > 1 ? [...keyframes].sort((a, b) => a.frame - b.frame) : keyframes;

    if (sorted.length === 1 || frame <= sorted[0].frame) return sorted[0].value;
    const last = sorted[sorted.length - 1];
    if (frame >= last.frame) return last.value;

    for (let i = 0; i < sorted.length - 1; i++) {
      const k0 = sorted[i];
      const k1 = sorted[i + 1];
      if (frame >= k0.frame && frame <= k1.frame) {
        if (k0.easing === 'hold') return k0.value;
        const span = Math.max(1e-6, k1.frame - k0.frame);
        const linearT = clamp((frame - k0.frame) / span, 0, 1);

        if (k0.easing === 'linear' && !k0.outTangent && !k1.inTangent) {
          return k0.value + (k1.value - k0.value) * linearT;
        }

        const ctrl = resolveSegmentControlPoints(k0, k1, fps);
        const targetTime = frame / Math.max(1, fps);
        const u = solveBezierUForTime(ctrl.x0, ctrl.x1, ctrl.x2, ctrl.x3, targetTime);
        return cubicBezierValue(ctrl.y0, ctrl.y1, ctrl.y2, ctrl.y3, u);
      }
    }
    return fallback;
  }

  /**
   * Computes instantaneous Speed Graph ordinate |dV/dt| (units per second).
   */
  public static evaluatePropertySpeed(
    keyframes: Keyframe<number>[] | undefined,
    frame: number,
    fps = 30
  ): number {
    if (!keyframes || keyframes.length < 2) return 0;
    const sorted = [...keyframes].sort((a, b) => a.frame - b.frame);
    if (frame < sorted[0].frame || frame > sorted[sorted.length - 1].frame) return 0;

    for (let i = 0; i < sorted.length - 1; i++) {
      const k0 = sorted[i];
      const k1 = sorted[i + 1];
      if (frame >= k0.frame && frame <= k1.frame) {
        if (k0.easing === 'hold') return 0;
        const ctrl = resolveSegmentControlPoints(k0, k1, fps);
        const targetTime = frame / Math.max(1, fps);
        const u = solveBezierUForTime(ctrl.x0, ctrl.x1, ctrl.x2, ctrl.x3, targetTime);
        const dx = cubicBezierDerivative(ctrl.x0, ctrl.x1, ctrl.x2, ctrl.x3, u);
        const dy = cubicBezierDerivative(ctrl.y0, ctrl.y1, ctrl.y2, ctrl.y3, u);
        if (Math.abs(dx) < 1e-6) return 0;
        return Math.abs(dy / dx);
      }
    }
    return 0;
  }

  /**
   * Samples Bezier curve points for the Graph Editor SVG canvas.
   */
  public static sampleSegmentCurve(
    k0: Keyframe<number>,
    k1: Keyframe<number>,
    fps = 30,
    steps = 24
  ): Array<{ frame: number; value: number; speed: number }> {
    const out: Array<{ frame: number; value: number; speed: number }> = [];
    for (let s = 0; s <= steps; s++) {
      const ratio = s / steps;
      const frame = k0.frame + (k1.frame - k0.frame) * ratio;
      out.push({
        frame,
        value: this.evaluateKeyframes([k0, k1], frame, k0.value, fps),
        speed: this.evaluatePropertySpeed([k0, k1], frame, fps),
      });
    }
    return out;
  }

  /**
   * Applies Easy Ease / Easy Ease In / Easy Ease Out / Linear / Hold preset tangents.
   */
  public static applyEasingPreset(
    keyframes: Keyframe<number>[],
    targetId: string | null,
    easing: KeyframeEasing
  ): Keyframe<number>[] {
    return keyframes.map((kf) => {
      if (targetId !== null && kf.id !== targetId) return kf;
      if (easing === 'linear' || easing === 'hold') {
        return { ...kf, easing, inTangent: undefined, outTangent: undefined };
      }
      if (easing === 'easeIn') {
        return {
          ...kf,
          easing: 'bezier',
          inTangent: { velocity: 0, influence: 33.33 },
          outTangent: kf.outTangent,
        };
      }
      if (easing === 'easeOut') {
        return {
          ...kf,
          easing: 'bezier',
          inTangent: kf.inTangent,
          outTangent: { velocity: 0, influence: 33.33 },
        };
      }
      return {
        ...kf,
        easing: 'bezier',
        inTangent: { velocity: 0, influence: 33.33 },
        outTangent: { velocity: 0, influence: 33.33 },
      };
    });
  }

  /**
   * Evaluates an AE-compatible expression string inside a restricted Function scope.
   * Supports time, value, index, wiggle(), linear(), ease(), loopOut(), loopIn(), clamp(),
   * and thisComp.layer(nameOrIndex).transform.{position, scale, rotation, opacity}.
   */
  public static evaluateExpression(
    expression: string | undefined,
    ctx: ExpressionContext
  ): number {
    if (!expression || !expression.trim()) return ctx.value;
    const safeFps = Math.max(1, ctx.fps);
    let activeTime = ctx.frame / safeFps;

    // Optional posterizeTime(targetFps) pre-quantizer before evaluating main body
    const posterizeMatch = expression.match(/posterizeTime\(\s*([0-9.]+)\s*\)\s*;?/);
    if (posterizeMatch) {
      const pFps = Math.max(0.1, Number(posterizeMatch[1]) || safeFps);
      activeTime = Math.floor(activeTime * pFps) / pFps;
    }
    const effectiveFrame = activeTime * safeFps;

    let rngState = (ctx.index + 1) * 1664525 + Math.round(effectiveFrame * 1013904223);
    const seedRandom = (seed: number, timeless = false): void => {
      const s = Math.round(Number(seed) || 0);
      rngState = timeless ? s * 1664525 + 1013904223 : s * 1664525 + Math.round(ctx.frame * 2654435761);
    };
    const random = (minOrMax = 1, maxOpt?: number): number => {
      const r = hash1D(rngState++);
      if (maxOpt !== undefined) return minOrMax + (maxOpt - minOrMax) * r;
      return r * minOrMax;
    };

    const valueAtTime = (tSec: number): number => {
      const kfs = ctx.keyframes;
      if (!kfs || kfs.length === 0) return ctx.value;
      return this.evaluateKeyframes(kfs, tSec * safeFps, ctx.value, safeFps);
    };

    const velocityAtTime = (tSec: number): number => {
      const kfs = ctx.keyframes;
      if (!kfs || kfs.length < 2) return 0;
      const dt = 0.005;
      return (valueAtTime(tSec + dt) - valueAtTime(tSec - dt)) / (2 * dt);
    };

    const smooth = (widthSec = 0.2, samples = 5): number => {
      const n = Math.max(3, Math.min(15, Math.round(samples) | 1));
      const half = Math.max(0.01, widthSec) * 0.5;
      let acc = 0;
      for (let i = 0; i < n; i++) {
        const offset = ((i / (n - 1)) * 2 - 1) * half;
        acc += valueAtTime(activeTime + offset);
      }
      return acc / n;
    };

    const wiggle = (freq = 2, amp = 15, octaves = 1): number => {
      const f = Math.max(0.01, Number(freq) || 0);
      const a = Number(amp) || 0;
      const oct = Math.max(1, Math.min(4, Math.round(Number(octaves) || 1)));
      let sum = 0;
      let norm = 0;
      for (let o = 0; o < oct; o++) {
        const scale = Math.pow(2, o);
        const weight = 1 / scale;
        sum += smoothNoise1D(activeTime * f * scale + o * 17.3 + ctx.index * 5.7) * weight;
        norm += weight;
      }
      return ctx.value + (sum / Math.max(1e-6, norm)) * a;
    };

    const linear = (t: number, tMin: number, tMax: number, v1: number, v2: number): number =>
      interpolateRange(t, tMin, tMax, v1, v2, 'linear');
    const ease = (t: number, tMin: number, tMax: number, v1: number, v2: number): number =>
      interpolateRange(t, tMin, tMax, v1, v2, 'ease');
    const easeIn = (t: number, tMin: number, tMax: number, v1: number, v2: number): number =>
      interpolateRange(t, tMin, tMax, v1, v2, 'easeIn');
    const easeOut = (t: number, tMin: number, tMax: number, v1: number, v2: number): number =>
      interpolateRange(t, tMin, tMax, v1, v2, 'easeOut');

    const loopOut = (type: 'cycle' | 'pingpong' | 'offset' | 'continue' = 'cycle'): number => {
      const kfs = ctx.keyframes;
      if (!kfs || kfs.length < 2) return ctx.value;
      const sorted = [...kfs].sort((a, b) => a.frame - b.frame);
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      if (effectiveFrame <= last.frame) return ctx.value;
      if (type === 'continue') {
        const prev = sorted[sorted.length - 2];
        const slopePerFrame = (last.value - prev.value) / Math.max(1, last.frame - prev.frame);
        return last.value + slopePerFrame * (effectiveFrame - last.frame);
      }
      const span = Math.max(1, last.frame - first.frame);
      const over = effectiveFrame - last.frame;
      const cycles = Math.floor(over / span);
      const mod = over % span;
      if (type === 'pingpong') {
        const sampleFrame = cycles % 2 === 0 ? last.frame - mod : first.frame + mod;
        return this.evaluateKeyframes(sorted, sampleFrame, ctx.value, safeFps);
      }
      if (type === 'offset') {
        const delta = last.value - first.value;
        const base = this.evaluateKeyframes(sorted, first.frame + mod, ctx.value, safeFps);
        return base + delta * (cycles + 1);
      }
      return this.evaluateKeyframes(sorted, first.frame + mod, ctx.value, safeFps);
    };

    const loopIn = (type: 'cycle' | 'pingpong' | 'continue' = 'cycle'): number => {
      const kfs = ctx.keyframes;
      if (!kfs || kfs.length < 2) return ctx.value;
      const sorted = [...kfs].sort((a, b) => a.frame - b.frame);
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      if (effectiveFrame >= first.frame) return ctx.value;
      if (type === 'continue') {
        const next = sorted[1];
        const slopePerFrame = (next.value - first.value) / Math.max(1, next.frame - first.frame);
        return first.value - slopePerFrame * (first.frame - effectiveFrame);
      }
      const span = Math.max(1, last.frame - first.frame);
      const before = first.frame - effectiveFrame;
      const cycles = Math.floor(before / span);
      const mod = before % span;
      if (type === 'pingpong') {
        const sampleFrame = cycles % 2 === 0 ? first.frame + mod : last.frame - mod;
        return this.evaluateKeyframes(sorted, sampleFrame, ctx.value, safeFps);
      }
      return this.evaluateKeyframes(sorted, last.frame - mod, ctx.value, safeFps);
    };

    const thisComp = {
      duration: ctx.durationFrames / safeFps,
      frameDuration: 1 / safeFps,
      layer: (nameOrIndex: string | number) => {
        const clips = ctx.allClips ?? [];
        const match =
          typeof nameOrIndex === 'number'
            ? clips[nameOrIndex]
            : clips.find((c) => c.name === nameOrIndex || c.id === nameOrIndex);
        const t = match?.transform;
        return {
          transform: {
            position: t ? [t.position[0], t.position[1], t.position[2]] : [0, 0, 0],
            scale: t ? [t.scale[0] * 100, t.scale[1] * 100, t.scale[2] * 100] : [100, 100, 100],
            rotation: t ? t.rotation[2] : 0,
            opacity: t ? t.opacity * 100 : 100,
          },
        };
      },
    };

    const posterizeTime = (_targetFps: number) => {};
    const timeToFrames = (t = activeTime, fps = safeFps) => Math.round(t * fps);
    const framesToTime = (f = effectiveFrame, fps = safeFps) => f / Math.max(1, fps);

    try {
      const trimmed = expression.trim();
      const isBlock = trimmed.includes(';') || /\b(const|let|var|return)\b/.test(trimmed);
      const body = isBlock
        ? /\breturn\b/.test(trimmed)
          ? `"use strict"; ${trimmed}`
          : `"use strict"; const __lines = undefined; ${trimmed}`
        : `"use strict"; return (${trimmed});`;

      const fn = new Function(
        'time',
        'value',
        'index',
        'wiggle',
        'linear',
        'ease',
        'easeIn',
        'easeOut',
        'loopOut',
        'loopIn',
        'clamp',
        'valueAtTime',
        'velocityAtTime',
        'smooth',
        'seedRandom',
        'random',
        'posterizeTime',
        'timeToFrames',
        'framesToTime',
        'thisComp',
        'Math',
        body
      ) as (...args: unknown[]) => unknown;
      const out = fn(
        activeTime,
        ctx.value,
        ctx.index,
        wiggle,
        linear,
        ease,
        easeIn,
        easeOut,
        loopOut,
        loopIn,
        clamp,
        valueAtTime,
        velocityAtTime,
        smooth,
        seedRandom,
        random,
        posterizeTime,
        timeToFrames,
        framesToTime,
        thisComp,
        Math
      );
      if (typeof out === 'number' && Number.isFinite(out)) {
        return out;
      }
      if (Array.isArray(out) && typeof out[0] === 'number' && Number.isFinite(out[0])) {
        return out[0];
      }
      return ctx.value;
    } catch (_) {
      return ctx.value;
    }
  }
}
