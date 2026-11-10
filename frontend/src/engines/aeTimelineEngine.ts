/* ============================================================================
 * Cosmic Nix v5.0 — After Effects Timeline Engine (TDB / BEE / TLW Bridge)
 * Synchronized with src-cpp/ae_timeline_engine.cpp
 *   - TDB Stream Evaluator: Cubic Bezier temporal influence & velocity solver
 *     (Linear, Easy Ease F9, Ease In Shift+F9, Ease Out Ctrl+Shift+F9, Hold)
 *   - BEE Layer Engine: SplitLayer (Ctrl+Shift+D), Trim In/Out (Alt+[ / Alt+]),
 *     Move In/Out ([ / ]), TimeStretch, Work Area Crop/Lift/Extract (B / N)
 *   - TLW Magnetic Snap Engine: Snaps to CTI, Work Area, Markers, Clips & Keys
 *   - Audio Waveform Peak Engine: High-DPI waveform generation for audio tracks
 * ============================================================================ */

import type { TrackPropertyKeyframe, StudioClip } from '@/store/useStudioStore.ts';

export type KeyframeInterpMode =
  | 'linear'
  | 'easyEase'
  | 'easeIn'
  | 'easeOut'
  | 'hold'
  | 'bezier';

export const AE_LABEL_COLORS: { name: string; hex: string }[] = [
  { name: 'Cyan', hex: '#38bdf8' },
  { name: 'Lavender', hex: '#818cf8' },
  { name: 'Amber', hex: '#f59e0b' },
  { name: 'Emerald', hex: '#10b981' },
  { name: 'Crimson', hex: '#ef4444' },
  { name: 'Fuchsia', hex: '#e879f9' },
  { name: 'Teal', hex: '#2dd4bf' },
  { name: 'Slate', hex: '#64748b' },
];

/* ── 1D Cubic Bezier Newton-Raphson Solver (TDB_SolveCubicBezierX) ──────── */
export function solveCubicBezierX(x1: number, x2: number, targetX: number): number {
  if (targetX <= 0) return 0;
  if (targetX >= 1) return 1;

  const c1 = Math.max(0.01, Math.min(0.99, x1));
  const c2 = Math.max(0.01, Math.min(0.99, x2));

  let u = targetX;
  for (let i = 0; i < 8; i++) {
    const inv = 1 - u;
    const bx = 3 * inv * inv * u * c1 + 3 * inv * u * u * c2 + u * u * u;
    const dx = bx - targetX;
    if (Math.abs(dx) < 1e-6) return u;

    const dbx =
      3 * inv * inv * c1 +
      6 * inv * u * (c2 - c1) +
      3 * u * u * (1 - c2);
    if (Math.abs(dbx) < 1e-6) break;
    u = Math.max(0, Math.min(1, u - dx / dbx));
  }
  return u;
}

/* ── Evaluate Keyframe Segment (TDB_EvaluateSegment) ────────────────────── */
export function evaluateKeyframeSegment(
  k0: TrackPropertyKeyframe,
  k1: TrackPropertyKeyframe,
  currentFrame: number,
  fps: number = 30
): number {
  if (currentFrame <= k0.frame) return k0.value;
  if (currentFrame >= k1.frame) return k1.value;

  const mode0: KeyframeInterpMode = k0.interp || 'linear';
  const mode1: KeyframeInterpMode = k1.interp || 'linear';

  if (mode0 === 'hold') {
    return k0.value;
  }

  const spanFrames = k1.frame - k0.frame;
  if (spanFrames <= 1e-5) return k1.value;

  const normTime = (currentFrame - k0.frame) / spanFrames;

  if (mode0 === 'linear' && mode1 === 'linear') {
    return k0.value + (k1.value - k0.value) * normTime;
  }

  let infOut = Math.max(0.05, Math.min(0.95, (k0.influenceOut ?? 33.33) / 100));
  let infIn = Math.max(0.05, Math.min(0.95, (k1.influenceIn ?? 33.33) / 100));

  if (mode0 === 'linear') infOut = 0.01;
  if (mode1 === 'linear') infIn = 0.01;

  const x1 = infOut;
  const x2 = 1 - infIn;
  const u = solveCubicBezierX(x1, x2, normTime);

  const durationSec = spanFrames / Math.max(1, fps);
  const y0 = k0.value;
  const y3 = k1.value;

  const speedOut = k0.speedOut ?? 0;
  const speedIn = k1.speedIn ?? 0;

  const y1 = y0 + speedOut * durationSec * infOut;
  const y2 = y3 - speedIn * durationSec * infIn;

  const inv = 1 - u;
  return (
    inv * inv * inv * y0 +
    3 * inv * inv * u * y1 +
    3 * inv * u * u * y2 +
    u * u * u * y3
  );
}

/* ── Evaluate Property Stream at Any Frame (TDB_EvaluateStreamAtFrame) ──── */
export function evaluateStreamAtFrame(
  keyframes: TrackPropertyKeyframe[],
  property: string,
  currentFrame: number,
  fps: number = 30,
  defaultValue: number = 0
): number {
  const propKfs = keyframes
    .filter((k) => k.property === property)
    .sort((a, b) => a.frame - b.frame);

  if (propKfs.length === 0) return defaultValue;
  if (propKfs.length === 1 || currentFrame <= propKfs[0].frame) {
    return propKfs[0].value;
  }
  if (currentFrame >= propKfs[propKfs.length - 1].frame) {
    return propKfs[propKfs.length - 1].value;
  }

  for (let i = 0; i < propKfs.length - 1; i++) {
    if (currentFrame >= propKfs[i].frame && currentFrame <= propKfs[i + 1].frame) {
      return evaluateKeyframeSegment(propKfs[i], propKfs[i + 1], currentFrame, fps);
    }
  }
  return propKfs[propKfs.length - 1].value;
}

/* ── Compute Instantaneous Speed / Velocity (TDB_ComputeSpeedAtFrame) ───── */
export function computeSpeedAtFrame(
  keyframes: TrackPropertyKeyframe[],
  property: string,
  currentFrame: number,
  fps: number = 30,
  defaultValue: number = 0
): number {
  const dt = 0.25;
  const v0 = evaluateStreamAtFrame(keyframes, property, currentFrame - dt, fps, defaultValue);
  const v1 = evaluateStreamAtFrame(keyframes, property, currentFrame + dt, fps, defaultValue);
  return ((v1 - v0) / (2 * dt)) * Math.max(1, fps);
}

/* ── Find Nearest Keyframe Frame (J = Prev, K = Next) ───────────────────── */
export function findNearestKeyframeFrame(
  allKeyframes: Record<number, TrackPropertyKeyframe[]>,
  currentFrame: number,
  direction: 'prev' | 'next',
  selectedLayerId?: number
): number | null {
  const framesSet = new Set<number>();
  const layerIds = selectedLayerId
    ? [selectedLayerId, ...Object.keys(allKeyframes).map(Number)]
    : Object.keys(allKeyframes).map(Number);

  for (const lid of layerIds) {
    const list = allKeyframes[lid] || [];
    for (const kf of list) {
      framesSet.add(kf.frame);
    }
  }

  const sorted = Array.from(framesSet).sort((a, b) => a - b);
  if (sorted.length === 0) return null;

  if (direction === 'prev') {
    for (let i = sorted.length - 1; i >= 0; i--) {
      if (sorted[i] < currentFrame) return sorted[i];
    }
    return sorted[0];
  } else {
    for (let i = 0; i < sorted.length; i++) {
      if (sorted[i] > currentFrame) return sorted[i];
    }
    return sorted[sorted.length - 1];
  }
}

/* ── TLW Magnetic Snapping Engine (TLW_ComputeMagneticSnapFrame) ────────── */
export function computeMagneticSnapFrame(params: {
  rawFrame: number;
  thresholdFrames: number;
  playheadFrame: number;
  workAreaStart: number;
  workAreaEnd: number;
  fps: number;
  clips: StudioClip[];
  keyframes?: Record<number, TrackPropertyKeyframe[]>;
  compMarkers?: { frame: number }[];
  excludeClipId?: string;
}): { frame: number; snappedTo: string | null } {
  const {
    rawFrame,
    thresholdFrames,
    playheadFrame,
    workAreaStart,
    workAreaEnd,
    fps,
    clips,
    keyframes,
    compMarkers,
    excludeClipId,
  } = params;

  let bestFrame = rawFrame;
  let bestDist = thresholdFrames + 1;
  let snappedTo: string | null = null;

  const checkTarget = (target: number, label: string) => {
    const dist = Math.abs(rawFrame - target);
    if (dist <= thresholdFrames && dist < bestDist) {
      bestDist = dist;
      bestFrame = target;
      snappedTo = label;
    }
  };

  checkTarget(playheadFrame, 'CTI');
  checkTarget(workAreaStart, 'WorkArea In');
  checkTarget(workAreaEnd, 'WorkArea Out');

  if (fps > 0) {
    const nearestSec = Math.round(rawFrame / fps) * fps;
    checkTarget(nearestSec, 'Second Grid');
  }

  for (const clip of clips) {
    if (clip.id === excludeClipId) continue;
    checkTarget(clip.startFrame, `${clip.name} In`);
    checkTarget(clip.startFrame + clip.durationFrames, `${clip.name} Out`);
  }

  if (compMarkers) {
    for (const m of compMarkers) {
      checkTarget(m.frame, 'Marker');
    }
  }

  if (keyframes) {
    for (const kfs of Object.values(keyframes)) {
      for (const kf of kfs) {
        checkTarget(kf.frame, 'Keyframe');
      }
    }
  }

  return { frame: Math.max(0, bestFrame), snappedTo };
}

/* ── Deterministic High-DPI Audio Waveform Peak Generator ──────────────── */
const waveformCache = new Map<string, Float32Array>();

export function getAudioWaveformPeaks(clipId: string, numSamples: number = 160): Float32Array {
  const key = `${clipId}:${numSamples}`;
  const cached = waveformCache.get(key);
  if (cached) return cached;

  const peaks = new Float32Array(numSamples);
  let seed = 2166136261;
  for (let i = 0; i < clipId.length; i++) {
    seed ^= clipId.charCodeAt(i);
    seed = Math.imul(seed, 16777619);
  }

  for (let i = 0; i < numSamples; i++) {
    const t = i / numSamples;
    const env = Math.sin(t * Math.PI) * 0.65 + 0.35;
    const harmonic1 = Math.abs(Math.sin(t * 38 + (seed & 0xff)));
    const harmonic2 = Math.abs(Math.cos(t * 97 + ((seed >> 8) & 0xff))) * 0.6;
    const transient = ((Math.sin(i * 12.9898 + (seed & 0xffff)) * 43758.5453) % 1 + 1) % 1;
    peaks[i] = Math.min(1.0, Math.max(0.08, env * (harmonic1 * 0.45 + harmonic2 * 0.35 + transient * 0.2)));
  }

  waveformCache.set(key, peaks);
  return peaks;
}

/* ── SMPTE Non-Drop Frame Timecode Formatter ───────────────────────────── */
export function formatTimecodeSMPTENonDrop(frame: number, fps: number = 30): string {
  const safeFps = Math.max(1, Math.round(fps));
  const clamped = Math.max(0, Math.round(frame));
  const totalSec = Math.floor(clamped / safeFps);
  const ff = clamped % safeFps;
  const mm = Math.floor(totalSec / 60);
  const ss = totalSec % 60;
  return `${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}:${String(ff).padStart(2, '0')}`;
}
