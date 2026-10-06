/**
 * Keyframe Animation Engine
 *
 * Ported from D:/AI learn/08 - Keyframe Animation Engine/keyframe-engine.js
 * Phase 8 — Keyframe Interpolation & Editing
 *
 * Handles keyframe interpolation, editing, and visualization
 * for property animation in the timeline.
 */

export type InterpolationType = 'linear' | 'bezier' | 'hold' | 'exponential';
export type EasingType = 'none' | 'linear' | 'ease-in' | 'ease-out' | 'ease-in-out';

export interface Keyframe {
  id: string;
  time: number;            // frame number
  value: number | number[];  // scalar or vector [x, y, z]
  interpolation: InterpolationType;
  easing: EasingType;
  velocityIn: number;       // bezier tangent influence (0-1)
  velocityOut: number;      // bezier tangent influence (0-1)
  selected: boolean;
}

export interface KeyframeTrack {
  propertyId: string;
  propertyName: string;
  propertyType: string;     // 'number' | 'point' | 'color' | 'string'
  color: string;            // hex color for UI
  keyframes: Keyframe[];
}

// ── Interpolation Functions ─────────────────────────────────────

export const lerp = (v0: number, v1: number, t: number): number =>
  v0 + (v1 - v0) * t;

export const cubicBezier = (p0: number, p1: number, p2: number, p3: number, t: number): number => {
  const t2 = t * t;
  const t3 = t2 * t;
  return (1 - t3) * p0 + 3 * (1 - t) * (1 - t) * t * p1 + 3 * (1 - t) * t2 * p2 + t3 * p3;
};

export const easeIn = (t: number): number => t * t;
export const easeOut = (t: number): number => 1 - (1 - t) * (1 - t);
export const easeInOut = (t: number): number =>
  t < 0.5 ? 2 * t * t : 1 - Math.pow(-2 * t + 2, 2) / 2;

export const exponential = (v0: number, v1: number, t: number): number => {
  if (v0 === 0) return v1 * t;
  const ratio = v1 / v0;
  return v0 * Math.pow(ratio, t);
};

export const hold = (v0: number, v1: number, t: number): number =>
  t < 0.5 ? v0 : v1;

// ── Easing Presets ──────────────────────────────────────────────

export const easingPresets: Record<EasingType, (t: number) => number> = {
  none: (t) => t,
  linear: (t) => t,
  'ease-in': easeIn,
  'ease-out': easeOut,
  'ease-in-out': easeInOut,
};

export const getEasingFunction = (name: EasingType): ((t: number) => number) =>
  easingPresets[name] || easingPresets.linear;

export const getEasingPresets = (): EasingType[] =>
  Object.keys(easingPresets) as EasingType[];

// ── Keyframe Interpolation Engine ───────────────────────────────

/**
 * Get interpolated value at a specific time from keyframes.
 * Supports scalar and vector values.
 */
export const getValueAtTime = (
  keyframes: Keyframe[],
  time: number
): number | number[] | undefined => {
  if (!keyframes || keyframes.length === 0) return undefined;
  if (keyframes.length === 1) return keyframes[0].value;

  const sorted = [...keyframes].sort((a, b) => a.time - b.time);

  let before: Keyframe = sorted[0];
  let after: Keyframe = sorted[sorted.length - 1];

  for (let i = 0; i < sorted.length - 1; i++) {
    if (time >= sorted[i].time && time <= sorted[i + 1].time) {
      before = sorted[i];
      after = sorted[i + 1];
      break;
    }
  }

  if (before.time === after.time) return before.value;

  const t = (time - before.time) / (after.time - before.time);
  const type: InterpolationType = after.interpolation || 'linear';
  const easing: EasingType = after.easing || 'none';

  let easedT = t;
  if (easing !== 'linear' && easing !== 'none') {
    const easingFn = getEasingFunction(easing);
    if (easingFn) easedT = easingFn(t);
  }

  // Handle vector values (e.g., Position [x, y])
  if (Array.isArray(before.value) && Array.isArray(after.value)) {
    const len = Math.min(before.value.length, after.value.length);
    const result: number[] = [];
    for (let i = 0; i < len; i++) {
      const v0 = before.value[i];
      const v1 = after.value[i];
      result.push(interpolateScalar(v0, v1, easedT, type, before, after));
    }
    return result;
  }

  // Scalar
  return interpolateScalar(
    before.value as number,
    after.value as number,
    easedT,
    type,
    before,
    after
  );
};

function interpolateScalar(
  v0: number,
  v1: number,
  t: number,
  type: InterpolationType,
  before: Keyframe,
  after: Keyframe
): number {
  switch (type) {
    case 'bezier':
      return cubicBezier(
        v0,
        v0 + (v1 - v0) * (before.velocityOut || 0.5),
        v1 - (v1 - v0) * (after.velocityIn || 0.5),
        v1,
        t
      );
    case 'hold':
      return hold(v0, v1, t);
    case 'exponential':
      return exponential(v0, v1, t);
    case 'linear':
    default:
      return lerp(v0, v1, t);
  }
}

/**
 * Get velocity (derivative) at a specific time from keyframes.
 */
export const getVelocityAtTime = (keyframes: Keyframe[], time: number): number => {
  if (!keyframes || keyframes.length < 2) return 0;

  const sorted = [...keyframes].sort((a, b) => a.time - b.time);

  let before = sorted[0];
  let after = sorted[1];

  for (let i = 0; i < sorted.length - 1; i++) {
    if (time >= sorted[i].time && time < sorted[i + 1].time) {
      before = sorted[i];
      after = sorted[i + 1];
      break;
    }
  }

  if (time >= sorted[sorted.length - 1].time) {
    if (sorted.length >= 2) {
      const k1 = sorted[sorted.length - 2];
      const k2 = sorted[sorted.length - 1];
      return ((k2.value as number) - (k1.value as number)) / (k2.time - k1.time);
    }
    return 0;
  }

  const dt = after.time - before.time;
  if (dt === 0) return 0;
  return ((after.value as number) - (before.value as number)) / dt;
};

// ── Keyframe Operations ───────────────────────────────────────────

let _keyframeIdCounter = 0;
const _nextId = () => `kf_${++_keyframeIdCounter}`;

export const findKeyframeIndex = (keyframes: Keyframe[], time: number): number => {
  if (!keyframes) return -1;
  for (let i = 0; i < keyframes.length; i++) {
    if (Math.abs(keyframes[i].time - time) < 0.001) return i;
  }
  return -1;
};

export const findClosestKeyframe = (
  keyframes: Keyframe[],
  time: number,
  threshold: number
): number | null => {
  if (!keyframes || keyframes.length === 0) return null;

  let closest: number | null = null;
  let closestDist = threshold;

  for (const kf of keyframes) {
    const dist = Math.abs(kf.time - time);
    if (dist < closestDist) {
      closestDist = dist;
      closest = kf.time;
    }
  }
  return closest;
};

export const addKeyframe = (
  track: KeyframeTrack,
  time: number,
  value: number | number[],
  interpolation: InterpolationType = 'linear',
  easing: EasingType = 'none'
): Keyframe => {
  if (!track.keyframes) track.keyframes = [];

  const existing = findKeyframeIndex(track.keyframes, time);
  if (existing >= 0) {
    track.keyframes[existing].value = value;
    if (interpolation) track.keyframes[existing].interpolation = interpolation;
    if (easing) track.keyframes[existing].easing = easing;
    return track.keyframes[existing];
  }

  const keyframe: Keyframe = {
    id: _nextId(),
    time,
    value,
    interpolation,
    easing,
    velocityIn: 0.5,
    velocityOut: 0.5,
    selected: false,
  };

  track.keyframes.push(keyframe);
  track.keyframes.sort((a, b) => a.time - b.time);
  return keyframe;
};

export const removeKeyframe = (track: KeyframeTrack, time: number): boolean => {
  if (!track.keyframes || track.keyframes.length === 0) return false;
  const index = findKeyframeIndex(track.keyframes, time);
  if (index < 0) return false;
  track.keyframes.splice(index, 1);
  return true;
};

export const moveKeyframe = (
  track: KeyframeTrack,
  oldTime: number,
  newTime: number
): boolean => {
  if (!track.keyframes) return false;
  const index = findKeyframeIndex(track.keyframes, oldTime);
  if (index < 0) return false;

  // Check for collision
  for (let i = 0; i < track.keyframes.length; i++) {
    if (i !== index && Math.abs(track.keyframes[i].time - newTime) < 0.001) {
      return false;
    }
  }

  track.keyframes[index].time = newTime;
  track.keyframes.sort((a, b) => a.time - b.time);
  return true;
};

export const setKeyframeValue = (
  track: KeyframeTrack,
  time: number,
  value: number | number[]
): boolean => {
  if (!track.keyframes) return false;
  const index = findKeyframeIndex(track.keyframes, time);
  if (index < 0) return false;
  track.keyframes[index].value = value;
  return true;
};

export const selectKeyframe = (
  track: KeyframeTrack,
  time: number,
  selected: boolean
): void => {
  if (!track.keyframes) return;
  const index = findKeyframeIndex(track.keyframes, time);
  if (index >= 0) track.keyframes[index].selected = selected;
};

export const clearKeyframes = (track: KeyframeTrack): void => {
  if (track.keyframes) track.keyframes = [];
};

export const duplicateKeyframes = (
  sourceTrack: KeyframeTrack,
  targetTrack: KeyframeTrack,
  timeOffset: number = 0
): void => {
  if (!sourceTrack.keyframes || sourceTrack.keyframes.length === 0) return;
  if (!targetTrack.keyframes) targetTrack.keyframes = [];

  for (const kf of sourceTrack.keyframes) {
    targetTrack.keyframes.push({
      id: _nextId(),
      time: kf.time + timeOffset,
      value: kf.value,
      interpolation: kf.interpolation,
      easing: kf.easing,
      velocityIn: kf.velocityIn,
      velocityOut: kf.velocityOut,
      selected: false,
    });
  }
  targetTrack.keyframes.sort((a, b) => a.time - b.time);
};

// ── Bezier Curve Operations ───────────────────────────────────────

export interface Vec2 { x: number; y: number; }

export const getBezierPoint = (p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 => {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: mt2 * mt * p0.x + 3 * mt2 * t * p1.x + 3 * mt * t2 * p2.x + t2 * t * p3.x,
    y: mt2 * mt * p0.y + 3 * mt2 * t * p1.y + 3 * mt * t2 * p2.y + t2 * t * p3.y,
  };
};

export const getBezierTangent = (p0: Vec2, p1: Vec2, p2: Vec2, p3: Vec2, t: number): Vec2 => {
  const mt = 1 - t;
  const mt2 = mt * mt;
  const t2 = t * t;
  return {
    x: -3 * mt2 * p0.x + 3 * mt2 * p1.x + 6 * mt * t * (p2.x - p1.x) + 3 * t2 * (p3.x - p2.x),
    y: -3 * mt2 * p0.y + 3 * mt2 * p1.y + 6 * mt * t * (p2.y - p1.y) + 3 * t2 * (p3.y - p2.y),
  };
};

// ── Serialization ─────────────────────────────────────────────────

export const serializeTrack = (track: KeyframeTrack): object | null => {
  if (!track.keyframes) return null;
  return {
    propertyId: track.propertyId,
    propertyName: track.propertyName,
    propertyType: track.propertyType,
    color: track.color,
    keyframes: track.keyframes.map((kf) => ({
      time: kf.time,
      value: kf.value,
      interpolation: kf.interpolation,
      easing: kf.easing,
      velocityIn: kf.velocityIn,
      velocityOut: kf.velocityOut,
    })),
  };
};

export const deserializeTrack = (data: any, track: KeyframeTrack): void => {
  if (!data || !data.keyframes) return;
  track.propertyId = data.propertyId;
  track.propertyName = data.propertyName;
  track.propertyType = data.propertyType;
  track.color = data.color;
  track.keyframes = data.keyframes.map((kf: any) => ({
    id: _nextId(),
    time: kf.time,
    value: kf.value,
    interpolation: kf.interpolation,
    easing: kf.easing,
    velocityIn: kf.velocityIn,
    velocityOut: kf.velocityOut,
    selected: false,
  }));
  track.keyframes.sort((a, b) => a.time - b.time);
};
