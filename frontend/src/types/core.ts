export type KeyframeEasing = 'linear' | 'easeIn' | 'easeOut' | 'easeInOut' | 'bezier' | 'hold';

export interface BezierTangent {
  /** Instantaneous rate of change in property units per second. */
  velocity: number;
  /** Temporal handle influence percentage clamped to [0.1, 100]. */
  influence: number;
}

export interface Keyframe<T> {
  id: string;
  frame: number;
  value: T;
  easing: KeyframeEasing;
  inTangent?: BezierTangent;
  outTangent?: BezierTangent;
}

export interface ClipTransform {
  anchorPoint?: [number, number, number];
  position: [number, number, number];
  rotation: [number, number, number];
  scale: [number, number, number];
  opacity: number;
}

export type ClipType = 'video' | 'audio' | 'image' | 'text' | 'solid' | 'shape' | 'null' | 'adjustment';

export type TrackMatteMode = 'none' | 'alpha' | 'alphaInverted' | 'luma' | 'lumaInverted';

export interface ClipMask {
  id: string;
  name: string;
  mode: 'add' | 'subtract' | 'intersect';
  /** Normalized vertices [0..1] in source/composition coordinate space. */
  points: Array<{ x: number; y: number }>;
  feather: number;
  opacity: number;
  expansion: number;
}

export interface ClipSwitches {
  /** Continuously Rasterize / Collapse Transformations (swaps MET <-> TME render order). */
  continuouslyRasterize: boolean;
  effectsEnabled: boolean;
  motionBlur: boolean;
  adjustmentLayer: boolean;
  is3D: boolean;
}

export interface TextAnimatorConfig {
  content: string;
  fontFamily: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  tracking: number;
  leading: number;
  extrude3D: boolean;
  rangeStartPct: number;
  rangeEndPct: number;
  rangeOffsetPct: number;
  offsetY: number;
}

export interface MediaSourceMetadata {
  width?: number;
  height?: number;
  fps?: number;
  durationSec?: number;
  durationFrames?: number;
}

export interface Clip {
  id: string;
  name: string;
  trackId: string;
  startFrame: number;
  durationFrames: number;
  /** Source trim in-point in frames. */
  inPoint?: number;
  sourceUrl?: string;
  type: ClipType;
  labelColor?: string;
  transform: ClipTransform;
  /** Parent Pick-Whip target clip ID (inherits spatial transforms, not opacity). */
  parentId?: string | null;
  trackMatteMode?: TrackMatteMode;
  trackMatteLayerId?: string | null;
  switches?: ClipSwitches;
  masks?: ClipMask[];
  textConfig?: TextAnimatorConfig;
  mediaMeta?: MediaSourceMetadata;
  keyframes?: Record<string, Keyframe<number>[]>;
  /** Per-property expression source code (e.g. 'position.x', 'rotation', 'opacity'). */
  expressions?: Record<string, string>;
  /** Blend mode for compositing this clip. */
  blendMode?: CanvasRenderingContext2D['globalCompositeOperation'];
  /** Linear gain (0-1) applied to audio clips. */
  gain?: number;
}

export interface TrackFlags {
  visible: boolean;
  muted: boolean;
  locked: boolean;
  solo?: boolean;
}

export interface Track {
  id: string;
  name: string;
  order: number;
  muted: boolean;
  locked: boolean;
  visible: boolean;
  solo?: boolean;
  type: 'video' | 'audio';
}

export interface Composition {
  id: string;
  name: string;
  width: number;
  height: number;
  fps: number;
  durationFrames: number;
}

export interface PlaybackState {
  isPlaying: boolean;
  currentFrame: number;
  fps: number;
  loop: boolean;
}
