import { Clip, Keyframe, KeyframeEasing } from '@/types/core';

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

export class TimeDatabaseEngine {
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
    const time = ctx.frame / safeFps;

    const wiggle = (freq = 2, amp = 15, octaves = 1): number => {
      const f = Math.max(0.01, Number(freq) || 0);
      const a = Number(amp) || 0;
      const oct = Math.max(1, Math.min(4, Math.round(Number(octaves) || 1)));
      let sum = 0;
      let norm = 0;
      for (let o = 0; o < oct; o++) {
        const scale = Math.pow(2, o);
        const weight = 1 / scale;
        sum += smoothNoise1D(time * f * scale + o * 17.3 + ctx.index * 5.7) * weight;
        norm += weight;
      }
      return ctx.value + (sum / Math.max(1e-6, norm)) * a;
    };

    const linear = (t: number, tMin: number, tMax: number, v1: number, v2: number): number => {
      if (tMax === tMin) return v1;
      const u = clamp((t - tMin) / (tMax - tMin), 0, 1);
      return v1 + (v2 - v1) * u;
    };

    const ease = (t: number, tMin: number, tMax: number, v1: number, v2: number): number => {
      if (tMax === tMin) return v1;
      const u = clamp((t - tMin) / (tMax - tMin), 0, 1);
      const s = u * u * (3 - 2 * u);
      return v1 + (v2 - v1) * s;
    };

    const loopOut = (type: 'cycle' | 'pingpong' | 'offset' = 'cycle'): number => {
      const kfs = ctx.keyframes;
      if (!kfs || kfs.length < 2) return ctx.value;
      const sorted = [...kfs].sort((a, b) => a.frame - b.frame);
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      if (ctx.frame <= last.frame) return ctx.value;
      const span = Math.max(1, last.frame - first.frame);
      const over = ctx.frame - last.frame;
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

    const loopIn = (type: 'cycle' | 'pingpong' = 'cycle'): number => {
      const kfs = ctx.keyframes;
      if (!kfs || kfs.length < 2) return ctx.value;
      const sorted = [...kfs].sort((a, b) => a.frame - b.frame);
      const first = sorted[0];
      const last = sorted[sorted.length - 1];
      if (ctx.frame >= first.frame) return ctx.value;
      const span = Math.max(1, last.frame - first.frame);
      const before = first.frame - ctx.frame;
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

    try {
      const fn = new Function(
        'time',
        'value',
        'index',
        'wiggle',
        'linear',
        'ease',
        'loopOut',
        'loopIn',
        'clamp',
        'thisComp',
        'Math',
        `"use strict"; return (${expression});`
      ) as (...args: unknown[]) => unknown;
      const out = fn(
        time,
        ctx.value,
        ctx.index,
        wiggle,
        linear,
        ease,
        loopOut,
        loopIn,
        clamp,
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
