import type { Clip, ClipTransform, Keyframe } from '@/types/core';

export const AE_LABEL_COLORS: ReadonlyArray<{ name: string; hex: string }> = [
  { name: 'Red', hex: '#ef4444' },
  { name: 'Yellow', hex: '#eab308' },
  { name: 'Aqua', hex: '#22d3ee' },
  { name: 'Pink', hex: '#f472b6' },
  { name: 'Lavender', hex: '#c084fc' },
  { name: 'Peach', hex: '#fb923c' },
  { name: 'Sea Foam', hex: '#2dd4bf' },
  { name: 'Blue', hex: '#3b82f6' },
  { name: 'Green', hex: '#22c55e' },
  { name: 'Purple', hex: '#a855f7' },
  { name: 'Orange', hex: '#f97316' },
  { name: 'Brown', hex: '#b45309' },
  { name: 'Fuchsia', hex: '#e879f9' },
  { name: 'Cyan', hex: '#06b6d4' },
  { name: 'Sandstone', hex: '#d6b68a' },
  { name: 'Dark Green', hex: '#15803d' },
];

export const LABEL_COLORS = AE_LABEL_COLORS.map((c) => c.hex);

export const BLEND_MODES: Array<{
  value: NonNullable<Clip['blendMode']>;
  label: string;
}> = [
  { value: 'source-over', label: 'Normal' },
  { value: 'multiply', label: 'Multiply' },
  { value: 'screen', label: 'Screen' },
  { value: 'overlay', label: 'Overlay' },
  { value: 'lighter', label: 'Add' },
  { value: 'darken', label: 'Darken' },
  { value: 'lighten', label: 'Lighten' },
  { value: 'color-dodge', label: 'Color Dodge' },
  { value: 'color-burn', label: 'Color Burn' },
];

export const MATTE_MODES = [
  { value: 'none', label: 'No Matte' },
  { value: 'alpha', label: 'Alpha Matte' },
  { value: 'alphaInverted', label: 'Alpha Inv' },
  { value: 'luma', label: 'Luma Matte' },
  { value: 'lumaInverted', label: 'Luma Inv' },
] as const;

export interface ColumnPanes {
  switches: boolean;
  modes: boolean;
  parent: boolean;
  timing: boolean;
}

export type TimelineAuxDeck = 'switches' | 'modes' | 'parent' | 'timing' | 'clean';

export const TIMELINE_AUX_DECKS: ReadonlyArray<{ value: TimelineAuxDeck; label: string }> = [
  { value: 'switches', label: 'Switches' },
  { value: 'modes', label: 'Modes' },
  { value: 'parent', label: 'Parent' },
  { value: 'timing', label: 'In/Out' },
  { value: 'clean', label: 'Clean' },
];

export interface LayerExpandState {
  open: boolean;
  transform: boolean;
  effects: boolean;
  masks: boolean;
  audio: boolean;
  text: boolean;
  onlyKeys?: string[] | null;
}

export type GraphMode = 'value' | 'speed' | 'both';

export interface SelectedKeyframeRef {
  clipId: string;
  propKey: string;
  keyframeId: string;
}

export interface TransformPropSpec {
  key: string;
  label: string;
  color: string;
  min: number;
  max: number;
  step: number;
  sensitivity: number;
  getValue: (t: ClipTransform) => number;
  formatText: (t: ClipTransform, evaluated?: number) => string;
  applyScrub: (t: ClipTransform, nextVal: number) => Partial<ClipTransform>;
}

export const TRANSFORM_PROPS: TransformPropSpec[] = [
  {
    key: 'anchorPoint.x',
    label: 'Anchor Point',
    color: '#f472b6',
    min: -4096,
    max: 4096,
    step: 1,
    sensitivity: 1,
    getValue: (t) => t.anchorPoint?.[0] ?? 0,
    formatText: (t, ev) =>
      `${(ev ?? t.anchorPoint?.[0] ?? 0).toFixed(1)}, ${(t.anchorPoint?.[1] ?? 0).toFixed(1)}`,
    applyScrub: (t, val) => ({
      anchorPoint: [val, t.anchorPoint?.[1] ?? 0, t.anchorPoint?.[2] ?? 0],
    }),
  },
  {
    key: 'position.x',
    label: 'Position X',
    color: '#22d3ee',
    min: -4096,
    max: 4096,
    step: 1,
    sensitivity: 1,
    getValue: (t) => t.position[0],
    formatText: (t, ev) => `${(ev ?? t.position[0]).toFixed(1)} px`,
    applyScrub: (t, val) => ({
      position: [val, t.position[1], t.position[2]],
    }),
  },
  {
    key: 'position.y',
    label: 'Position Y',
    color: '#38bdf8',
    min: -4096,
    max: 4096,
    step: 1,
    sensitivity: 1,
    getValue: (t) => t.position[1],
    formatText: (t, ev) => `${(ev ?? t.position[1]).toFixed(1)} px`,
    applyScrub: (t, val) => ({
      position: [t.position[0], val, t.position[2]],
    }),
  },
  {
    key: 'scale',
    label: 'Scale',
    color: '#a855f7',
    min: 0,
    max: 5,
    step: 0.01,
    sensitivity: 0.005,
    getValue: (t) => t.scale[0] ?? 1,
    formatText: (t, ev) => {
      const sx = (ev ?? t.scale[0] ?? 1) * 100;
      const sy = (t.scale[1] ?? 1) * 100;
      return `${sx.toFixed(1)}, ${sy.toFixed(1)}%`;
    },
    applyScrub: (t, val) => ({
      scale: [val, val, t.scale[2] ?? 1],
    }),
  },
  {
    key: 'rotation',
    label: 'Rotation',
    color: '#fbbf24',
    min: -3600,
    max: 3600,
    step: 0.5,
    sensitivity: 0.5,
    getValue: (t) => t.rotation[2] ?? 0,
    formatText: (t, ev) => {
      const deg = ev ?? t.rotation[2] ?? 0;
      const rev = Math.trunc(deg / 360);
      const rem = deg - rev * 360;
      const sign = rem >= 0 ? '+' : '';
      return `${rev}x${sign}${rem.toFixed(1)}°`;
    },
    applyScrub: (t, val) => ({
      rotation: [t.rotation[0] ?? 0, t.rotation[1] ?? 0, val],
    }),
  },
  {
    key: 'opacity',
    label: 'Opacity',
    color: '#34d399',
    min: 0,
    max: 1,
    step: 0.01,
    sensitivity: 0.004,
    getValue: (t) => t.opacity ?? 1,
    formatText: (t, ev) => `${Math.round((ev ?? t.opacity ?? 1) * 100)}%`,
    applyScrub: (_t, val) => ({
      opacity: Math.max(0, Math.min(1, val)),
    }),
  },
];

export function formatSmpte(frame: number, fps: number, showFrames = false): string {
  const n = Math.max(0, Math.round(frame));
  if (showFrames) return String(n).padStart(5, '0');
  const f = Math.max(1, Math.round(fps));
  const ff = n % f;
  const totalSec = Math.floor(n / f);
  const ss = totalSec % 60;
  const mm = Math.floor(totalSec / 60) % 60;
  const hh = Math.floor(totalSec / 3600);
  return `${String(hh).padStart(2, '0')};${String(mm).padStart(2, '0')};${String(ss).padStart(2, '0')};${String(ff).padStart(2, '0')}`;
}

export function getKeyframesSorted(
  clip: Clip,
  propKey: string
): Keyframe<number>[] {
  const raw = clip.keyframes?.[propKey];
  if (!raw || raw.length === 0) return [];
  return raw.length > 1 ? [...raw].sort((a, b) => a.frame - b.frame) : raw;
}
