import { create } from 'zustand';

/* ── Layer Property Store ───────────────────────────────────────────────
   Shared layer properties used across Cosmic + Crimson workspaces.
   This is the single source of truth for all layer property values.
   Matches the design file's layerProperties state exactly.
   ────────────────────────────────────────────────────────────────── */

export interface CameraProps {
  focalLength: number;
  zoom: number;
  aperture: number;
  blurLevel: number;
  focusDistance: number;
  pointOfInterestX: number;
  pointOfInterestY: number;
  pointOfInterestZ: number;
  irisShape: string;
  enableDepthOfField: boolean;
}

export interface LightProps {
  lightType: string;
  intensity: number;
  color: string;
  coneAngle: number;
  falloff: string;
}

export interface TextProps {
  textContent: string;
  fontFamily: string;
  fontSize: number;
  tracking: number;
  leading: number;
  baselineShift: number;
  strokeWidth: number;
  extrudeDepth: number;
  fillColor: string;
  strokeColor: string;
  opacity: number;
  positionX: number;
  positionY: number;
  scale: number;
  rotation: number;
  skew: number;
  blendMode: string;
  dropShadow: boolean;
  textAnimator: string;
  animator3D: string;
}

export interface ShapeProps {
  shapeType: string;
  width: number;
  height: number;
  size: number;
  points: number;
  innerRadius: number;
  roundness: number;
  fillColor: string;
  strokeColor: string;
  strokeWidth: number;
  opacity: number;
  positionX: number;
  positionY: number;
  rotation: number;
  scale: number;
  dropShadow: boolean;
}

export interface AdjustmentProps {
  exposure: number;
  contrast: number;
  saturation: number;
  tintColor: string;
  blur: number;
}

export interface VideoProps {
  speed: number;
  timeScale: number;
  colorGrade: string;
  brightness: number;
  contrast: number;
}

export interface AudioProps {
  gain: number;
  eqLow: number;
  eqMid: number;
  eqHigh: number;
  pan: number;
}

export interface NullObjProps {
  positionX: number;
  positionY: number;
  positionZ: number;
  scale: number;
}

export interface LayerProperties {
  camera: CameraProps;
  light: LightProps;
  text: TextProps;
  shape: ShapeProps;
  adjustment: AdjustmentProps;
  video: VideoProps;
  audio: AudioProps;
  nullObj: NullObjProps;
}

export interface LayerPropertyState {
  layerProperties: LayerProperties;
  updateProp: (layerType: string, key: string, value: unknown) => void;
  setLayerProperties: (props: LayerProperties) => void;
}

const initialLayerProperties: LayerProperties = {
  camera: {
    focalLength: 50,
    zoom: 1200,
    aperture: 2.8,
    blurLevel: 100,
    focusDistance: 1250,
    pointOfInterestX: 960,
    pointOfInterestY: 540,
    pointOfInterestZ: 0,
    irisShape: 'Circular',
    enableDepthOfField: true,
  },
  light: {
    lightType: 'Point',
    intensity: 100,
    color: '#ffffff',
    coneAngle: 45,
    falloff: 'Smooth',
  },
  text: {
    textContent: 'DEEP SPACE SUITE',
    fontFamily: 'Inter',
    fontSize: 72,
    tracking: 150,
    leading: 84,
    baselineShift: 0,
    strokeWidth: 2,
    extrudeDepth: 45,
    fillColor: '#ffffff',
    strokeColor: '#38bdf8',
    opacity: 100,
    positionX: 0,
    positionY: 0,
    scale: 100,
    rotation: 0,
    skew: 0,
    blendMode: 'Normal',
    dropShadow: true,
    textAnimator: 'None',
    animator3D: 'None',
  },
  shape: {
    shapeType: 'Star',
    width: 200,
    height: 200,
    size: 150,
    points: 5,
    innerRadius: 60,
    roundness: 0,
    fillColor: '#6366f1',
    strokeColor: '#38bdf8',
    strokeWidth: 4,
    opacity: 100,
    positionX: 0,
    positionY: 0,
    rotation: 0,
    scale: 100,
    dropShadow: true,
  },
  adjustment: {
    exposure: 0.2,
    contrast: 15,
    saturation: 110,
    tintColor: '#38bdf8',
    blur: 0,
  },
  video: {
    speed: 1.0,
    timeScale: 100,
    colorGrade: 'Cinematic',
    brightness: 0,
    contrast: 10,
  },
  audio: {
    gain: 85,
    eqLow: 3.5,
    eqMid: 0.0,
    eqHigh: -1.2,
    pan: 0,
  },
  nullObj: {
    positionX: 0,
    positionY: 0,
    positionZ: 0,
    scale: 100,
  },
};

export const useLayerPropertyStore = create<LayerPropertyState>((set) => ({
  layerProperties: initialLayerProperties,
  updateProp: (layerType, key, value) =>
    set((s) => ({
      layerProperties: {
        ...s.layerProperties,
        [layerType]: {
          ...s.layerProperties[layerType as keyof LayerProperties],
          [key]: value,
        } as Record<string, unknown>,
      },
    })),
  setLayerProperties: (props) => set({ layerProperties: props }),
}));
