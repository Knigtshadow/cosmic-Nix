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

export type ClipType = 'video' | 'audio' | 'image' | 'text' | 'solid' | 'shape' | 'null' | 'adjustment' | 'camera' | 'light';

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
  shy?: boolean;
  qualityBest?: boolean;
  frameBlending?: boolean;
  preserveTransparency?: boolean;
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
  direction?: 'auto' | 'ltr' | 'rtl';
  align?: 'left' | 'center' | 'right' | 'full';
  textAlign?: 'left' | 'center' | 'right' | 'full';
  indentLeft?: number;
  spaceBefore?: number;
  rangeStartPct: number;
  rangeEndPct: number;
  rangeOffsetPct: number;
  offsetY: number;
  scalePct?: number;
  rotationDeg?: number;
  opacityPct?: number;
}

export interface PaintStroke {
  id: string;
  points: Array<{ x: number; y: number }>;
  color: string;
  diameter: number;
  hardness: number;
  opacity: number;
  flow: number;
  channels: 'RGBA' | 'RGB' | 'Alpha';
  duration: 'Constant' | 'Single Frame' | 'Write On' | 'Custom';
  startFrame: number;
  endFrame: number;
}

export interface PuppetPin {
  id: string;
  name: string;
  /** Normalized layer/composition UV coordinates [0..1] */
  x: number;
  y: number;
  /** Displacement in composition pixels */
  dx: number;
  dy: number;
  stiffness: number;
}

export interface LayerPhysicsConfig {
  enabled: boolean;
  bodyType: 'dynamic' | 'static' | 'kinematic';
  mass: number;
  gravityX: number;
  gravityY: number;
  bounce: number;
  friction: number;
  airDrag: number;
  initialVx: number;
  initialVy: number;
  angularVelocity: number;
  collideFloor: boolean;
  collideLayers: boolean;
  floorY: number;
}

export interface ShapeTrimPaths {
  enabled: boolean;
  startPct: number;
  endPct: number;
  offsetDeg: number;
}

export interface ShapeRepeater {
  enabled: boolean;
  copies: number;
  offset: number;
  position: [number, number];
  scalePct: [number, number];
  rotationDeg: number;
  startOpacityPct: number;
  endOpacityPct: number;
}

export interface ShapeWigglePaths {
  enabled: boolean;
  size: number;
  detail: number;
  wigglesPerSec: number;
}

export interface ShapeConfig {
  primitive: 'rect' | 'ellipse' | 'polygon' | 'star' | 'customPath';
  size: [number, number];
  cornerRadius: number;
  points: number;
  innerRadiusPct: number;
  fillColor: string;
  strokeColor: string;
  strokeWidth: number;
  /** Center-relative vertices in 1280px reference comp units for `customPath` shapes. */
  customPoints?: Array<{ x: number; y: number }>;
  closed?: boolean;
  trimPaths?: ShapeTrimPaths;
  repeater?: ShapeRepeater;
  wigglePaths?: ShapeWigglePaths;
}

export interface MediaSourceMetadata {
  width?: number;
  height?: number;
  fps?: number;
  durationSec?: number;
  durationFrames?: number;
}

export interface ClipEffect {
  id: string;
  name: string;
  category: string;
  enabled: boolean;
  params: Record<string, number>;
  colorParams?: Record<string, string>;
  engine?: 'webgl2' | 'ai-neural' | 'ae-mfr';
  matchName?: string;
  sourcePlugin?: string;
}

export interface Clip {
  id: string;
  name: string;
  trackId: string;
  startFrame: number;
  durationFrames: number;
  /** Source trim in-point in frames. */
  inPoint?: number;
  /** Playback time-stretch percentage (100 = normal, 50 = 2x speed, -100 = reverse). */
  timeStretch?: number;
  sourceUrl?: string;
  type: ClipType;
  labelColor?: string;
  transform: ClipTransform;
  /** Applied Effect Controls stack for this layer. */
  effects?: ClipEffect[];
  /** Parent Pick-Whip target clip ID (inherits spatial transforms, not opacity). */
  parentId?: string | null;
  trackMatteMode?: TrackMatteMode;
  trackMatteLayerId?: string | null;
  switches?: ClipSwitches;
  masks?: ClipMask[];
  paintStrokes?: PaintStroke[];
  puppetPins?: PuppetPin[];
  physics?: LayerPhysicsConfig;
  textConfig?: TextAnimatorConfig;
  shapeConfig?: ShapeConfig;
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
  creator?: string;
  keywords?: string;
}

export interface TimelineMarker {
  id: string;
  frame: number;
  label: string;
  color?: string;
}

export interface PlaybackState {
  isPlaying: boolean;
  currentFrame: number;
  fps: number;
  loop: boolean;
}
