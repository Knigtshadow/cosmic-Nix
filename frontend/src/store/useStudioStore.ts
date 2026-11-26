import { create } from 'zustand';
import {
  Clip,
  ClipEffect,
  ClipSwitches,
  ClipTransform,
  Composition,
  Keyframe,
  KeyframeEasing,
  LayerPhysicsConfig,
  MediaSourceMetadata,
  PaintStroke,
  PuppetPin,
  ShapeConfig,
  TimelineMarker,
  TrackFlags,
  TrackMatteMode,
} from '@/types/core';
import { ImportedProjectPayload } from '@/engine/AepProjectImporter';
import { TimeDatabaseEngine } from '@/engine/TimeDatabaseEngine';
import { createInitialEffectData } from '@/engine/EffectDefinitions';
import { DEFAULT_PHYSICS_CONFIG } from '@/engine/PhysicsSimulationEngine';
import {
  Camera3DState,
  DEFAULT_CAMERA_3D,
  orbitCameraState,
  panCameraState,
  zoomCameraState,
} from '@/engine/camera3dOrbit';
import { usePlayheadStore } from '@/store/usePlayheadStore';

export interface StudioLut3D {
  title: string;
  size: number;
  data: number[];
  intensity: number;
  domainMin?: [number, number, number];
  domainMax?: [number, number, number];
}

export interface StudioNodeParams {
  exposure: number;    // -4.0 .. +4.0 EV stops (default 0)
  contrast: number;    // 0.2 .. 2.5 (default 1.0)
  saturation: number;  // 0.0 .. 2.5 (default 1.0)
  blur: number;        // 0.0 .. 12.0 px sigma (default 0.0)
  vignette: number;    // 0.0 .. 1.0 (default 0.2)
  grain: number;       // 0.0 .. 1.0 (default 0.05)
  glowIntensity: number; // 0.0 .. 3.0 (default 0.0)
  glowThreshold: number; // 0.1 .. 2.0 (default 0.85)
  toneMapAces: boolean;
  bitDepth: 8 | 16 | 32;
  lut3d: StudioLut3D | null;
  aiSuperResolution: boolean;
  aiDenoise: boolean;
  transform: ClipTransform;
}

export interface PaintSettings {
  color: string;
  opacity: number;
  flow: number;
  channels: 'RGBA' | 'RGB' | 'Alpha';
  duration: 'Constant' | 'Single Frame' | 'Write On' | 'Custom';
  diameter: number;
  hardness: number;
  spacing: number;
  roundness: number;
  angle: number;
}

export interface CompositorTelemetry {
  latencyMs: number;
  backend: 'CUDA' | 'GPU' | 'CPU' | 'Fallback';
  rawBackend: string;
  frame: number;
  width: number;
  height: number;
  sharedMemoryActive?: boolean;
  cacheHit?: boolean;
  cacheSize?: number;
  cacheHits?: number;
  dirtyNodes?: string[];
  aiActive?: boolean;
  aiMode?: string;
  aiLatencyMs?: number;
  aiOffline?: boolean;
}

export type WorkspaceMode = 'noir';
export type ShapePrimitiveTool = 'rect' | 'ellipse' | 'polygon';
export type ToolMode =
  | 'select'
  | 'hand'
  | 'zoom'
  | 'rotate'
  | 'anchor'
  | 'shape'
  | 'pen'
  | 'text'
  | 'razor'
  | 'paint'
  | 'puppet'
  | 'roto'
  | 'orbit-rotate'
  | 'orbit-pan'
  | 'orbit-zoom';

export interface CosmosPlanNode {
  id: string;
  kind: 'media' | 'transform' | 'effect' | 'mask' | 'comp' | 'brief' | 'render';
  title: string;
  subtitle: string;
  clipId?: string;
  x: number;
  y: number;
}

interface HistorySnapshot {
  clips: Clip[];
  nodeParams: StudioNodeParams;
  composition: Composition;
}

export interface RenderDeviceInfo {
  backend: string;
  cudaCompiled: boolean;
  cudaAvailable: boolean;
  deviceCount: number;
  deviceName: string;
  computeCapability: string;
  totalVramMB: number;
  freeVramMB: number;
  cpuThreads: number;
  openclAvailable?: boolean;
  openclDevice?: string | null;
  nvencAvailable?: boolean;
  hevcNvencAvailable?: boolean;
  av1NvencAvailable?: boolean;
  driverVersion?: string | null;
  usedVramMB?: number;
  gpuUtilizationPct?: number | null;
  gpuTemperatureC?: number | null;
  powerDrawW?: number | null;
  aeInstalled?: boolean;
  aeVersion?: string | null;
  aeMfrSupported?: boolean;
  webglRenderer?: string;
  aiDaemonOnline?: boolean;
  aiDevice?: string;
}

export interface RenderStats {
  totalFrames: number;
  cudaFrames: number;
  cpuFrames: number;
  jsFallbackFrames: number;
  fallbackCount: number;
  lastFrameMs: number;
  lastFrameFrame: number;
}

export interface StudioState {
  composition: Composition;
  clips: Clip[];
  selectedClipId: string | null;
  selectedMediaPath: string | null;
  selectedPropertyKey: string;
  nodeParams: StudioNodeParams;
  telemetry: CompositorTelemetry;
  renderBackend: 'auto' | 'cuda' | 'cpu';
  deviceInfo: RenderDeviceInfo | null;
  renderStats: RenderStats;
  audioMix: { voice: number; music: number; sfx: number; master: number };
  setAudioGain: (channel: 'voice' | 'music' | 'sfx' | 'master', db: number) => void;
  resetAudioMix: () => void;
  tracks: Record<string, TrackFlags>;
  workspaceMode: WorkspaceMode;
  activeTool: ToolMode;
  activeShapePrimitive: ShapePrimitiveTool;
  cameraViewMode: 'active' | 'front' | 'top' | 'left' | 'perspective';
  camera3D: Camera3DState;
  clipboardClip: Clip | null;
  showGraphEditor: boolean;
  showRenderQueue: boolean;
  showRenderMode: boolean;
  showAudioMixer: boolean;
  showScopes: boolean;
  previewScale: 1 | 0.5 | 0.25;
  cosmosOffsets: Record<string, { x: number; y: number }>;
  markers: TimelineMarker[];
  shyMaster: boolean;
  compMotionBlur: boolean;
  compFrameBlending: boolean;
  lastRenderMs: number;
  historyPast: HistorySnapshot[];
  historyFuture: HistorySnapshot[];

  setExposure: (exposure: number) => void;
  setContrast: (contrast: number) => void;
  setSaturation: (saturation: number) => void;
  setBlur: (blur: number) => void;
  setVignette: (vignette: number) => void;
  setGrain: (grain: number) => void;
  setAISuperResolution: (aiSuperResolution: boolean) => void;
  setAIDenoise: (aiDenoise: boolean) => void;
  setAIParams: (partial: Partial<{ aiSuperResolution: boolean; aiDenoise: boolean }>) => void;
  setNodeParams: (partial: Partial<Omit<StudioNodeParams, 'transform'>>) => void;
  setTransform: (partial: Partial<ClipTransform>) => void;
  resetNodeParams: () => void;

  setWorkspaceMode: (mode: WorkspaceMode) => void;
  setActiveTool: (tool: ToolMode) => void;
  setActiveShapePrimitive: (primitive: ShapePrimitiveTool) => void;
  setCameraViewMode: (mode: 'active' | 'front' | 'top' | 'left' | 'perspective') => void;
  setCamera3D: (partial: Partial<Camera3DState>) => void;
  orbitCamera3D: (deltaAzimuthRad: number, deltaElevationRad: number) => void;
  panCamera3D: (deltaScreenX: number, deltaScreenY: number, viewportHeight: number) => void;
  zoomCamera3D: (zoomFactor: number) => void;
  resetCamera3D: () => void;
  addPaintStroke: (clipId: string, stroke: PaintStroke) => void;
  clearPaintStrokes: (clipId: string) => void;
  addPuppetPin: (clipId: string, pin: PuppetPin) => void;
  movePuppetPin: (clipId: string, pinId: string, dx: number, dy: number) => void;
  removePuppetPin: (clipId: string, pinId: string) => void;
  updateClipPhysics: (clipId: string, partial: Partial<LayerPhysicsConfig>) => void;
  applyBakedPhysicsKeyframes: (
    clipId: string,
    samples: Array<{ frame: number; posX: number; posY: number; rotZ: number }>
  ) => void;
  reorderClipLayer: (clipId: string, direction: 'front' | 'back' | 'up' | 'down') => void;
  copySelectedClip: () => void;
  cutSelectedClip: () => void;
  pasteClipboardClip: (startFrame?: number) => void;
  toggleClipLock: (clipId: string) => void;
  setShowGraphEditor: (show: boolean) => void;
  toggleGraphEditor: () => void;
  setShowRenderQueue: (show: boolean) => void;
  setShowRenderMode: (show: boolean) => void;
  setShowAudioMixer: (show: boolean) => void;
  setRenderBackend: (backend: 'auto' | 'cuda' | 'cpu') => void;
  setDeviceInfo: (deviceInfo: RenderDeviceInfo | null) => void;
  incrementRenderFrame: (backend: 'cuda' | 'gpu' | 'cpu' | 'js-fallback', frameMs: number) => void;
  clearRenderStats: () => void;
  setShowScopes: (show: boolean) => void;
  toggleScopes: () => void;
  setPreviewScale: (scale: 1 | 0.5 | 0.25) => void;
  setSelectedPropertyKey: (key: string) => void;
  autoKeyframe: boolean;
  setAutoKeyframe: (on: boolean) => void;
  paint: PaintSettings;
  setPaint: (partial: Partial<PaintSettings>) => void;
  setCosmosNodePosition: (nodeId: string, x: number, y: number) => void;

  setComposition: (partial: Partial<Composition>) => void;
  setClips: (clips: Clip[]) => void;
  setSelectedClipId: (clipId: string | null) => void;
  setSelectedMediaPath: (path: string | null) => void;
  ingestMediaFile: (name: string, fullPath: string, ext: string, meta?: MediaSourceMetadata) => void;
  addClipToTrack: (
    media: { name: string; path: string; ext: string; meta?: MediaSourceMetadata },
    targetTrackId?: string,
    startFrame?: number
  ) => void;
  addGeneratedLayer: (
    kind: 'solid' | 'text' | 'shape' | 'null' | 'adjustment' | 'camera' | 'light',
    startFrame?: number
  ) => void;
  addShapeLayer: (opts: {
    primitive: ShapeConfig['primitive'];
    centerX?: number;
    centerY?: number;
    width?: number;
    height?: number;
    customPoints?: Array<{ x: number; y: number }>;
    closed?: boolean;
    startFrame?: number;
    name?: string;
    fillColor?: string;
    strokeColor?: string;
    strokeWidth?: number;
  }) => string | null;
  insertKeyframeAtFrame: (clipId: string, propertyKey?: string, frame?: number) => void;
  precomposeClip: (clipId: string) => void;
  removeClip: (clipId: string) => void;
  duplicateClip: (clipId: string) => void;
  splitClip: (clipId: string, splitFrame: number) => void;
  moveClipTiming: (clipId: string, startFrame: number, durationFrames: number, inPoint?: number) => void;
  updateClip: (clipId: string, partial: Partial<Clip>) => void;
  updateClipTransform: (clipId: string, partial: Partial<ClipTransform>) => void;
  setClipBlendMode: (clipId: string, blendMode: Clip['blendMode']) => void;
  setClipParent: (clipId: string, parentId: string | null) => void;
  setClipTrackMatte: (clipId: string, mode: TrackMatteMode, matteLayerId: string | null) => void;
  toggleClipSwitch: (clipId: string, key: keyof ClipSwitches) => void;
  setClipExpression: (clipId: string, propertyKey: string, expression: string) => void;
  addClipEffect: (
    clipId: string,
    name: string,
    category?: string,
    meta?: { matchName?: string; sourcePlugin?: string }
  ) => void;
  toggleClipEffect: (clipId: string, effectId: string) => void;
  updateClipEffectParam: (clipId: string, effectId: string, param: string, value: number) => void;
  updateClipEffectColorParam: (clipId: string, effectId: string, param: string, hex: string) => void;
  removeClipEffect: (clipId: string, effectId: string) => void;

  togglePropertyStopwatch: (clipId: string, propertyKey: string, frame: number, currentValue: number) => void;
  upsertKeyframe: (clipId: string, propertyKey: string, keyframe: Keyframe<number>) => void;
  updateKeyframe: (clipId: string, propertyKey: string, keyframeId: string, partial: Partial<Keyframe<number>>) => void;
  deleteKeyframe: (clipId: string, propertyKey: string, keyframeId: string) => void;
  applyKeyframeEasing: (clipId: string, propertyKey: string, keyframeId: string | null, easing: KeyframeEasing) => void;

  loadImportedProject: (payload: ImportedProjectPayload) => void;
  setTelemetry: (telemetry: CompositorTelemetry) => void;

  toggleTrackVisibility: (trackId: string) => void;
  toggleTrackMute: (trackId: string) => void;
  toggleTrackLock: (trackId: string) => void;
  toggleTrackSolo: (trackId: string) => void;
  setTrackState: (trackId: string, partial: Partial<TrackFlags>) => void;

  addMarker: (frame: number, label?: string, color?: string) => void;
  updateMarker: (id: string, partial: Partial<TimelineMarker>) => void;
  removeMarker: (id: string) => void;
  toggleShyMaster: () => void;
  toggleCompMotionBlur: () => void;
  toggleCompFrameBlending: () => void;
  setLastRenderMs: (ms: number) => void;

  undo: () => void;
  redo: () => void;
}

const DEFAULT_TRANSFORM: ClipTransform = {
  anchorPoint: [0, 0, 0],
  position: [0, 0, 0],
  rotation: [0, 0, 0],
  scale: [1, 1, 1],
  opacity: 1,
};

const DEFAULT_NODE_PARAMS: StudioNodeParams = {
  exposure: 0.0,
  contrast: 1.0,
  saturation: 1.0,
  blur: 0.0,
  vignette: 0.2,
  grain: 0.05,
  glowIntensity: 0.0,
  glowThreshold: 0.85,
  toneMapAces: false,
  bitDepth: 16,
  lut3d: null,
  aiSuperResolution: false,
  aiDenoise: false,
  transform: DEFAULT_TRANSFORM,
};

const DEFAULT_CLIPS: Clip[] = [
  {
    id: 'clip-nebula-bg',
    name: 'Deep Space Suite.mp4',
    trackId: 'track-v1',
    startFrame: 0,
    durationFrames: 900,
    type: 'video',
    labelColor: '#38bdf8',
    transform: {
      anchorPoint: [0, 0, 0],
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      opacity: 1,
    },
    switches: {
      continuouslyRasterize: false,
      effectsEnabled: true,
      motionBlur: false,
      adjustmentLayer: false,
      is3D: false,
    },
  },
  {
    id: 'clip-orbital-hud',
    name: 'Orbital Telemetry.solid',
    trackId: 'track-v2',
    startFrame: 60,
    durationFrames: 780,
    type: 'solid',
    labelColor: '#22d3ee',
    transform: {
      anchorPoint: [0, 0, 0],
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      opacity: 0.92,
    },
    switches: {
      continuouslyRasterize: true,
      effectsEnabled: true,
      motionBlur: false,
      adjustmentLayer: false,
      is3D: false,
    },
  },
  {
    id: 'clip-main-titles',
    name: 'Main Titles.txt',
    trackId: 'track-v3',
    startFrame: 0,
    durationFrames: 900,
    type: 'text',
    labelColor: '#c084fc',
    transform: {
      anchorPoint: [0, 0, 0],
      position: [0, 0, 0],
      rotation: [0, 0, 0],
      scale: [1, 1, 1],
      opacity: 1,
    },
    switches: {
      continuouslyRasterize: true,
      effectsEnabled: true,
      motionBlur: false,
      adjustmentLayer: false,
      is3D: true,
    },
    textConfig: {
      content: 'COSMIC NIX PHOENIX',
      fontFamily: 'Inter, system-ui, sans-serif',
      fontSize: 54,
      fontWeight: 700,
      color: '#ffffff',
      tracking: 4,
      leading: 1.15,
      extrude3D: true,
      rangeStartPct: 0,
      rangeEndPct: 100,
      rangeOffsetPct: 0,
      offsetY: 0,
    },
    keyframes: {
      opacity: [
        { id: 'kf-title-0', frame: 0, value: 0.35, easing: 'bezier', outTangent: { velocity: 1.2, influence: 40 } },
        { id: 'kf-title-30', frame: 30, value: 1.0, easing: 'bezier', inTangent: { velocity: 0, influence: 40 } },
      ],
    },
  },
];

const AUDIO_EXTS = new Set(['.wav', '.mp3', '.ogg', '.flac', '.aac', '.m4a']);
const IMAGE_EXTS = new Set(['.png', '.jpg', '.jpeg', '.webp', '.svg']);

function inferClipTypeFromExt(ext: string): Clip['type'] {
  const normalizedExt = ext.toLowerCase();
  if (AUDIO_EXTS.has(normalizedExt)) return 'audio';
  if (IMAGE_EXTS.has(normalizedExt)) return 'image';
  return 'video';
}

function pushUndo(state: StudioState): Pick<StudioState, 'historyPast' | 'historyFuture'> {
  const snap: HistorySnapshot = {
    clips: state.clips,
    nodeParams: state.nodeParams,
    composition: state.composition,
  };
  return {
    historyPast: [...state.historyPast.slice(-29), snap],
    historyFuture: [],
  };
}

export const useStudioStore = create<StudioState>((set, get) => ({
  composition: {
    id: 'comp-main',
    name: 'Untitled Comp 1',
    width: 1920,
    height: 1080,
    fps: 30,
    durationFrames: 900,
  },
  clips: [],
  selectedClipId: null,
  selectedMediaPath: null,
  selectedPropertyKey: 'opacity',
  autoKeyframe: false,
  paint: {
    color: '#a855f7', opacity: 100, flow: 100, channels: 'RGBA', duration: 'Constant',
    diameter: 24, hardness: 85, spacing: 12, roundness: 100, angle: 0,
  },
  nodeParams: DEFAULT_NODE_PARAMS,
  telemetry: {
    latencyMs: 0,
    backend: 'Fallback',
    rawBackend: 'init',
    frame: 0,
    width: 1280,
    height: 720,
    sharedMemoryActive: typeof SharedArrayBuffer !== 'undefined',
    cacheHit: false,
    cacheSize: 0,
    cacheHits: 0,
    dirtyNodes: [],
    aiActive: false,
    aiMode: undefined,
    aiLatencyMs: 0,
    aiOffline: false,
  },
  renderBackend: 'auto',
  deviceInfo: null,
  renderStats: {
    totalFrames: 0,
    cudaFrames: 0,
    cpuFrames: 0,
    jsFallbackFrames: 0,
    fallbackCount: 0,
    lastFrameMs: 0,
    lastFrameFrame: 0,
  },
  audioMix: { voice: -6, music: -18, sfx: -24, master: 0 },
  tracks: {
    'track-v1': { visible: true, muted: false, locked: false, solo: false },
    'track-v2': { visible: true, muted: false, locked: false, solo: false },
    'track-v3': { visible: true, muted: false, locked: false, solo: false },
    'track-a1': { visible: true, muted: false, locked: false, solo: false },
  },
  workspaceMode: 'noir',
  activeTool: 'select',
  activeShapePrimitive: 'rect',
  cameraViewMode: 'active',
  camera3D: { ...DEFAULT_CAMERA_3D },
  clipboardClip: null,
  showGraphEditor: false,
  showRenderQueue: false,
  showRenderMode: false,
  showAudioMixer: false,
  showScopes: false,
  previewScale: 0.5,
  cosmosOffsets: {},
  markers: [
    { id: 'm-start', frame: 0, label: 'Start', color: '#fbbf24' },
    { id: 'm-beat', frame: 300, label: 'Beat', color: '#22d3ee' },
  ],
  shyMaster: false,
  compMotionBlur: false,
  compFrameBlending: false,
  lastRenderMs: 0,
  historyPast: [],
  historyFuture: [],

  setExposure: (exposure) => set((s) => ({ nodeParams: { ...s.nodeParams, exposure } })),
  setContrast: (contrast) => set((s) => ({ nodeParams: { ...s.nodeParams, contrast } })),
  setSaturation: (saturation) => set((s) => ({ nodeParams: { ...s.nodeParams, saturation } })),
  setBlur: (blur) => set((s) => ({ nodeParams: { ...s.nodeParams, blur } })),
  setVignette: (vignette) => set((s) => ({ nodeParams: { ...s.nodeParams, vignette } })),
  setGrain: (grain) => set((s) => ({ nodeParams: { ...s.nodeParams, grain } })),
  setAISuperResolution: (aiSuperResolution) =>
    set((s) => ({ nodeParams: { ...s.nodeParams, aiSuperResolution } })),
  setAIDenoise: (aiDenoise) => set((s) => ({ nodeParams: { ...s.nodeParams, aiDenoise } })),
  setAIParams: (partial) => set((s) => ({ nodeParams: { ...s.nodeParams, ...partial } })),
  setNodeParams: (partial) => set((s) => ({ nodeParams: { ...s.nodeParams, ...partial } })),
  setTransform: (partial) =>
    set((s) => ({
      nodeParams: {
        ...s.nodeParams,
        transform: { ...s.nodeParams.transform, ...partial },
      },
    })),

  resetNodeParams: () =>
    set((s) => ({
      ...pushUndo(s),
      nodeParams: {
        ...DEFAULT_NODE_PARAMS,
        transform: { ...DEFAULT_TRANSFORM },
      },
    })),

  setWorkspaceMode: (workspaceMode) => set({ workspaceMode }),
  setActiveTool: (activeTool) => set({ activeTool }),
  setActiveShapePrimitive: (activeShapePrimitive) =>
    set({ activeShapePrimitive, activeTool: 'shape' }),
  setCameraViewMode: (cameraViewMode) => set({ cameraViewMode }),
  setCamera3D: (partial) => set((s) => ({ camera3D: { ...s.camera3D, ...partial } })),
  orbitCamera3D: (deltaAzimuthRad, deltaElevationRad) =>
    set((s) => {
      const hasCamClip = s.clips.some((c) => c.type === 'camera');
      const nextMode =
        s.cameraViewMode === 'front' ||
        s.cameraViewMode === 'top' ||
        s.cameraViewMode === 'left' ||
        (s.cameraViewMode === 'active' && hasCamClip)
          ? 'perspective'
          : s.cameraViewMode;
      return {
        cameraViewMode: nextMode,
        camera3D: orbitCameraState(s.camera3D, deltaAzimuthRad, deltaElevationRad),
      };
    }),
  panCamera3D: (deltaScreenX, deltaScreenY, viewportHeight) =>
    set((s) => {
      const hasCamClip = s.clips.some((c) => c.type === 'camera');
      const nextMode =
        s.cameraViewMode === 'front' ||
        s.cameraViewMode === 'top' ||
        s.cameraViewMode === 'left' ||
        (s.cameraViewMode === 'active' && hasCamClip)
          ? 'perspective'
          : s.cameraViewMode;
      return {
        cameraViewMode: nextMode,
        camera3D: panCameraState(s.camera3D, deltaScreenX, deltaScreenY, viewportHeight),
      };
    }),
  zoomCamera3D: (zoomFactor) =>
    set((s) => {
      const hasCamClip = s.clips.some((c) => c.type === 'camera');
      const nextMode =
        s.cameraViewMode === 'front' ||
        s.cameraViewMode === 'top' ||
        s.cameraViewMode === 'left' ||
        (s.cameraViewMode === 'active' && hasCamClip)
          ? 'perspective'
          : s.cameraViewMode;
      return {
        cameraViewMode: nextMode,
        camera3D: zoomCameraState(s.camera3D, zoomFactor),
      };
    }),
  resetCamera3D: () =>
    set({
      camera3D: { ...DEFAULT_CAMERA_3D },
      cameraViewMode: 'active',
    }),

  addPaintStroke: (clipId, stroke) =>
    set((s) => ({
      ...pushUndo(s),
      clips: s.clips.map((c) =>
        c.id === clipId ? { ...c, paintStrokes: [...(c.paintStrokes ?? []), stroke] } : c
      ),
    })),

  clearPaintStrokes: (clipId) =>
    set((s) => ({
      ...pushUndo(s),
      clips: s.clips.map((c) => (c.id === clipId ? { ...c, paintStrokes: [] } : c)),
    })),

  addPuppetPin: (clipId, pin) =>
    set((s) => ({
      ...pushUndo(s),
      clips: s.clips.map((c) =>
        c.id === clipId ? { ...c, puppetPins: [...(c.puppetPins ?? []), pin] } : c
      ),
    })),

  movePuppetPin: (clipId, pinId, dx, dy) =>
    set((s) => ({
      clips: s.clips.map((c) =>
        c.id === clipId
          ? {
              ...c,
              puppetPins: (c.puppetPins ?? []).map((p) =>
                p.id === pinId ? { ...p, dx, dy } : p
              ),
            }
          : c
      ),
    })),

  removePuppetPin: (clipId, pinId) =>
    set((s) => ({
      ...pushUndo(s),
      clips: s.clips.map((c) =>
        c.id === clipId
          ? { ...c, puppetPins: (c.puppetPins ?? []).filter((p) => p.id !== pinId) }
          : c
      ),
    })),

  updateClipPhysics: (clipId, partial) =>
    set((s) => ({
      ...pushUndo(s),
      clips: s.clips.map((c) =>
        c.id === clipId
          ? { ...c, physics: { ...DEFAULT_PHYSICS_CONFIG, ...(c.physics ?? {}), ...partial } }
          : c
      ),
    })),

  applyBakedPhysicsKeyframes: (clipId, samples) =>
    set((s) => {
      if (samples.length === 0) return s;
      return {
        ...pushUndo(s),
        clips: s.clips.map((c) => {
          if (c.id !== clipId) return c;
          const nextKf = { ...(c.keyframes ?? {}) };
          nextKf['position.x'] = samples.map((sm) => ({
            id: `phys-px-${clipId}-${sm.frame}`,
            frame: sm.frame,
            value: sm.posX,
            easing: 'linear',
          }));
          nextKf['position.y'] = samples.map((sm) => ({
            id: `phys-py-${clipId}-${sm.frame}`,
            frame: sm.frame,
            value: sm.posY,
            easing: 'linear',
          }));
          nextKf['rotation'] = samples.map((sm) => ({
            id: `phys-rot-${clipId}-${sm.frame}`,
            frame: sm.frame,
            value: sm.rotZ,
            easing: 'linear',
          }));
          return {
            ...c,
            keyframes: nextKf,
            physics: { ...DEFAULT_PHYSICS_CONFIG, ...(c.physics ?? {}), enabled: false },
          };
        }),
      };
    }),

  reorderClipLayer: (clipId, direction) =>
    set((s) => {
      const idx = s.clips.findIndex((c) => c.id === clipId);
      if (idx < 0) return s;
      const next = [...s.clips];
      const [item] = next.splice(idx, 1);
      if (direction === 'front') next.unshift(item);
      else if (direction === 'back') next.push(item);
      else if (direction === 'up') next.splice(Math.max(0, idx - 1), 0, item);
      else next.splice(Math.min(next.length, idx + 1), 0, item);
      return { ...pushUndo(s), clips: next };
    }),

  copySelectedClip: () =>
    set((s) => {
      const src = s.clips.find((c) => c.id === s.selectedClipId);
      return src ? { clipboardClip: structuredClone(src) } : s;
    }),

  cutSelectedClip: () =>
    set((s) => {
      const src = s.clips.find((c) => c.id === s.selectedClipId);
      if (!src || s.tracks[src.trackId]?.locked) return s;
      const nextClips = s.clips.filter((c) => c.id !== src.id);
      return {
        ...pushUndo(s),
        clipboardClip: structuredClone(src),
        clips: nextClips,
        selectedClipId: nextClips[0]?.id ?? null,
      };
    }),

  pasteClipboardClip: (startFrame) =>
    set((s) => {
      if (!s.clipboardClip) return s;
      const clone: Clip = structuredClone(s.clipboardClip);
      clone.id = `clip-paste-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`;
      clone.name = `${clone.name} (Paste)`;
      if (typeof startFrame === 'number') {
        clone.startFrame = Math.max(
          0,
          Math.min(s.composition.durationFrames - 10, Math.round(startFrame))
        );
      }
      return {
        ...pushUndo(s),
        clips: [...s.clips, clone],
        selectedClipId: clone.id,
      };
    }),

  toggleClipLock: (clipId) =>
    set((s) => {
      const target = s.clips.find((c) => c.id === clipId);
      if (!target) return s;
      const cur = s.tracks[target.trackId] ?? { visible: true, muted: false, locked: false, solo: false };
      return {
        tracks: {
          ...s.tracks,
          [target.trackId]: { ...cur, locked: !cur.locked },
        },
      };
    }),
  setShowGraphEditor: (showGraphEditor: boolean) => set({ showGraphEditor }),
  toggleGraphEditor: () => set((s) => ({ showGraphEditor: !s.showGraphEditor })),
  setShowRenderMode: (showRenderMode: boolean) => set({ showRenderMode }),
  setShowAudioMixer: (showAudioMixer: boolean) => set({ showAudioMixer }),
  setShowRenderQueue: (showRenderQueue: boolean) => set({ showRenderQueue }),
  setShowScopes: (showScopes: boolean) => set({ showScopes }),
  toggleScopes: () => set((s) => ({ showScopes: !s.showScopes })),
  setPreviewScale: (previewScale: 1 | 0.5 | 0.25) => set({ previewScale }),
  setSelectedPropertyKey: (selectedPropertyKey: string) => set({ selectedPropertyKey }),
  setAutoKeyframe: (autoKeyframe: boolean) => set({ autoKeyframe }),
  setPaint: (partial) => set((s) => ({ paint: { ...s.paint, ...partial } })),
  setCosmosNodePosition: (nodeId, x, y) =>
    set((s) => ({ cosmosOffsets: { ...s.cosmosOffsets, [nodeId]: { x, y } } })),

  setComposition: (partial) =>
    set((s) => ({
      ...pushUndo(s),
      composition: { ...s.composition, ...partial },
    })),

  setClips: (clips) => set((s) => ({ ...pushUndo(s), clips })),
  setSelectedClipId: (selectedClipId) => set({ selectedClipId }),
  setSelectedMediaPath: (selectedMediaPath) => set({ selectedMediaPath }),

  ingestMediaFile: (name, fullPath, ext, meta) =>
    set((state) => {
      const clipType = inferClipTypeFromExt(ext);
      const targetTrackId = clipType === 'audio' ? 'track-a1' : 'track-v1';
      if (state.tracks[targetTrackId]?.locked) return state;
      const durationFrames = Math.max(30, meta?.durationFrames ?? 900);
      const existingIndex = state.clips.findIndex((c) => c.trackId === targetTrackId);
      const updatedClip: Clip = {
        id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name,
        trackId: targetTrackId,
        startFrame: 0,
        durationFrames,
        sourceUrl: fullPath,
        type: clipType,
        mediaMeta: meta,
        transform: { ...DEFAULT_TRANSFORM },
        switches: {
          continuouslyRasterize: ext.toLowerCase() === '.svg',
          effectsEnabled: true,
          motionBlur: false,
          adjustmentLayer: false,
          is3D: false,
        },
      };

      const nextClips = [...state.clips];
      const nextComposition = { ...state.composition };
      if ((clipType === 'video' || clipType === 'image') && meta?.width && meta?.height) {
        const hasExistingVisuals = state.clips.some((c) => c.type === 'video' || c.type === 'image');
        if (!hasExistingVisuals || existingIndex >= 0) {
          nextComposition.width = Math.max(64, Math.min(7680, Math.round(meta.width)));
          nextComposition.height = Math.max(64, Math.min(4320, Math.round(meta.height)));
        }
      }
      if (existingIndex >= 0 && targetTrackId === 'track-v1') {
        nextClips[existingIndex] = {
          ...nextClips[existingIndex],
          name,
          sourceUrl: fullPath,
          type: clipType,
          durationFrames,
          mediaMeta: meta,
        };
        return {
          ...pushUndo(state),
          composition: nextComposition,
          clips: nextClips,
          selectedClipId: nextClips[existingIndex].id,
          selectedMediaPath: fullPath,
        };
      }
      nextClips.push(updatedClip);
      return {
        ...pushUndo(state),
        composition: nextComposition,
        clips: nextClips,
        selectedClipId: updatedClip.id,
        selectedMediaPath: fullPath,
      };
    }),

  addClipToTrack: (media, targetTrackId, startFrame = 0) =>
    set((state) => {
      const clipType = inferClipTypeFromExt(media.ext);
      const hasV1 = state.clips.some((c) => c.trackId === 'track-v1');
      const resolvedTrackId =
        targetTrackId ||
        (clipType === 'audio' ? 'track-a1' : !hasV1 ? 'track-v1' : 'track-v2');
      if (state.tracks[resolvedTrackId]?.locked) return state;
      const clampedStart = Math.max(
        0,
        Math.min(state.composition.durationFrames - 30, Math.round(startFrame))
      );
      const probedFrames = media.meta?.durationFrames;
      const defaultDuration = Math.min(
        state.composition.durationFrames - clampedStart,
        Math.max(30, probedFrames ?? state.composition.durationFrames)
      );

      const newClip: Clip = {
        id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        name: media.name,
        trackId: resolvedTrackId,
        startFrame: clampedStart,
        durationFrames: defaultDuration,
        sourceUrl: media.path,
        type: clipType,
        mediaMeta: media.meta,
        transform: { ...DEFAULT_TRANSFORM },
        switches: {
          continuouslyRasterize: media.ext.toLowerCase() === '.svg',
          effectsEnabled: true,
          motionBlur: false,
          adjustmentLayer: false,
          is3D: false,
        },
      };

      const nextComposition = { ...state.composition };
      if ((clipType === 'video' || clipType === 'image') && media.meta?.width && media.meta?.height) {
        const hasExistingVisuals = state.clips.some((c) => c.type === 'video' || c.type === 'image');
        if (!hasExistingVisuals) {
          nextComposition.width = Math.max(64, Math.min(7680, Math.round(media.meta.width)));
          nextComposition.height = Math.max(64, Math.min(4320, Math.round(media.meta.height)));
        }
      }

      return {
        ...pushUndo(state),
        composition: nextComposition,
        clips: [newClip, ...state.clips],
        selectedClipId: newClip.id,
        selectedMediaPath: media.path,
      };
    }),

  addGeneratedLayer: (kind, startFrame = 0) =>
    set((state) => {
      const targetTrackId = kind === 'text' ? 'track-v3' : 'track-v2';
      if (state.tracks[targetTrackId]?.locked) return state;
      const start = Math.max(0, Math.min(state.composition.durationFrames - 30, Math.round(startFrame)));
      const duration = Math.max(60, Math.min(300, state.composition.durationFrames - start));
      const labels: Record<typeof kind, string> = {
        solid: 'Solid Layer',
        text: 'Kinetic Text Layer',
        shape: 'Vector Shape Layer',
        null: 'Null Controller',
        adjustment: 'Adjustment Layer',
        camera: '3D Camera 50mm',
        light: 'Point Light',
      };
      const newClip: Clip = {
        id: `layer-${kind}-${Date.now()}`,
        name: `${labels[kind]} ${state.clips.length + 1}`,
        trackId: targetTrackId,
        startFrame: start,
        durationFrames: duration,
        type: kind,
        transform: { ...DEFAULT_TRANSFORM },
        switches: {
          continuouslyRasterize: kind === 'text' || kind === 'shape',
          effectsEnabled: true,
          motionBlur: false,
          adjustmentLayer: kind === 'adjustment',
          is3D: kind === 'text' || kind === 'camera' || kind === 'light',
        },
        shapeConfig:
          kind === 'shape'
            ? {
                primitive: state.activeShapePrimitive,
                size: [260, 260],
                cornerRadius: state.activeShapePrimitive === 'rect' ? 14 : 0,
                points: 6,
                innerRadiusPct: 45,
                fillColor: 'rgba(168, 85, 247, 0.24)',
                strokeColor: '#22d3ee',
                strokeWidth: 3,
              }
            : undefined,
        textConfig:
          kind === 'text'
            ? {
                content: 'COSMIC MOTION',
                fontFamily: 'Inter, system-ui, sans-serif',
                fontSize: 48,
                fontWeight: 700,
                color: '#00f0ff',
                tracking: 3,
                leading: 1.15,
                extrude3D: true,
                rangeStartPct: 0,
                rangeEndPct: 100,
                rangeOffsetPct: 0,
                offsetY: 0,
              }
            : undefined,
      };
      return {
        ...pushUndo(state),
        clips: [newClip, ...state.clips],
        selectedClipId: newClip.id,
      };
    }),

  addShapeLayer: (opts) => {
    const state = get();
    const targetTrackId = 'track-v3';
    const resolvedTrack = state.tracks[targetTrackId]?.locked
      ? (state.tracks['track-v2']?.locked ? null : 'track-v2')
      : targetTrackId;
    if (!resolvedTrack) return null;

    const start = Math.max(
      0,
      Math.min(state.composition.durationFrames - 30, Math.round(opts.startFrame ?? 0))
    );
    const duration = Math.max(60, Math.min(300, state.composition.durationFrames - start));
    const primLabels: Record<ShapeConfig['primitive'], string> = {
      rect: 'Rectangle',
      ellipse: 'Ellipse',
      polygon: 'Polygon',
      star: 'Star',
      customPath: 'Pen Path',
    };
    const w = Math.max(16, Math.round(opts.width ?? 220));
    const h = Math.max(16, Math.round(opts.height ?? 220));
    const newClip: Clip = {
      id: `layer-shape-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
      name: opts.name ?? `${primLabels[opts.primitive]} ${state.clips.length + 1}`,
      trackId: resolvedTrack,
      startFrame: start,
      durationFrames: duration,
      type: 'shape',
      labelColor: '#a855f7',
      transform: {
        ...DEFAULT_TRANSFORM,
        anchorPoint: [0, 0, 0],
        position: [Math.round(opts.centerX ?? 0), Math.round(opts.centerY ?? 0), 0],
        rotation: [0, 0, 0],
        scale: [1, 1, 1],
        opacity: 1,
      },
      switches: {
        continuouslyRasterize: true,
        effectsEnabled: true,
        motionBlur: false,
        adjustmentLayer: false,
        is3D: false,
      },
      shapeConfig: {
        primitive: opts.primitive,
        size: [w, h],
        cornerRadius: opts.primitive === 'rect' ? 12 : 0,
        points: opts.primitive === 'star' ? 5 : 6,
        innerRadiusPct: 45,
        fillColor: opts.fillColor ?? 'rgba(168, 85, 247, 0.24)',
        strokeColor: opts.strokeColor ?? '#22d3ee',
        strokeWidth: opts.strokeWidth ?? 3,
        customPoints: opts.customPoints,
        closed: opts.closed,
      },
    };
    set((s) => ({
      ...pushUndo(s),
      clips: [newClip, ...s.clips],
      selectedClipId: newClip.id,
    }));
    return newClip.id;
  },

  removeClip: (clipId) =>
    set((state) => {
      const target = state.clips.find((c) => c.id === clipId);
      if (target && state.tracks[target.trackId]?.locked) return state;
      const nextClips = state.clips.filter((c) => c.id !== clipId);
      return {
        ...pushUndo(state),
        clips: nextClips,
        selectedClipId:
          state.selectedClipId === clipId ? nextClips[0]?.id ?? null : state.selectedClipId,
      };
    }),

  duplicateClip: (clipId) =>
    set((state) => {
      const src = state.clips.find((c) => c.id === clipId);
      if (!src || state.tracks[src.trackId]?.locked) return state;
      const copy: Clip = {
        ...src,
        id: `clip-dup-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: `${src.name} (Copy)`,
        transform: {
          ...src.transform,
          position: [...src.transform.position] as [number, number, number],
          rotation: [...src.transform.rotation] as [number, number, number],
          scale: [...src.transform.scale] as [number, number, number],
        },
        keyframes: src.keyframes ? structuredClone(src.keyframes) : undefined,
        expressions: src.expressions ? { ...src.expressions } : undefined,
        switches: src.switches ? { ...src.switches } : undefined,
      };
      return {
        ...pushUndo(state),
        clips: [...state.clips, copy],
        selectedClipId: copy.id,
      };
    }),

  splitClip: (clipId, splitFrame) =>
    set((state) => {
      const src = state.clips.find((c) => c.id === clipId);
      if (!src || state.tracks[src.trackId]?.locked) return state;
      const endFrame = src.startFrame + src.durationFrames;
      const cut = Math.round(splitFrame);
      if (cut <= src.startFrame + 2 || cut >= endFrame - 2) return state;

      const leftDuration = cut - src.startFrame;
      const rightDuration = endFrame - cut;
      const leftClip: Clip = { ...src, durationFrames: leftDuration };
      const rightClip: Clip = {
        ...src,
        id: `clip-split-${Date.now()}-${Math.random().toString(36).slice(2, 5)}`,
        name: `${src.name} [B]`,
        startFrame: cut,
        durationFrames: rightDuration,
        inPoint: (src.inPoint ?? 0) + leftDuration,
        keyframes: src.keyframes ? structuredClone(src.keyframes) : undefined,
        expressions: src.expressions ? { ...src.expressions } : undefined,
      };
      const nextClips = state.clips.flatMap((c) => (c.id === clipId ? [leftClip, rightClip] : [c]));
      return {
        ...pushUndo(state),
        clips: nextClips,
        selectedClipId: rightClip.id,
      };
    }),

  moveClipTiming: (clipId, startFrame, durationFrames, inPoint) =>
    set((state) => {
      const src = state.clips.find((c) => c.id === clipId);
      if (!src || state.tracks[src.trackId]?.locked) return state;
      const clampedStart = Math.max(0, Math.min(state.composition.durationFrames - 10, Math.round(startFrame)));
      const clampedDur = Math.max(10, Math.min(state.composition.durationFrames - clampedStart, Math.round(durationFrames)));
      return {
        clips: state.clips.map((c) =>
          c.id === clipId
            ? {
                ...c,
                startFrame: clampedStart,
                durationFrames: clampedDur,
                ...(inPoint !== undefined ? { inPoint: Math.max(0, Math.round(inPoint)) } : {}),
              }
            : c
        ),
      };
    }),

  updateClip: (clipId, partial) =>
    set((state) => ({
      clips: state.clips.map((c) => (c.id === clipId ? { ...c, ...partial } : c)),
    })),

  updateClipTransform: (clipId, partial) =>
    set((state) => {
      const currentFrame = Math.round(usePlayheadStore.getState().currentFrame);
      return {
        clips: state.clips.map((c) => {
          if (c.id !== clipId) return c;
          const nextTransform = { ...c.transform, ...partial };
          const nextKeyframes = c.keyframes ? { ...c.keyframes } : {};
          let kfModified = false;

          const syncChannel = (key: string, val: number) => {
            const list = nextKeyframes[key];
            const hasStopwatch = Boolean(list && list.length > 0);
            if (!state.autoKeyframe && !hasStopwatch) return;
            kfModified = true;
            const cloned = list ? [...list] : [];
            const idx = cloned.findIndex((k) => k.frame === currentFrame);
            if (idx >= 0) {
              cloned[idx] = { ...cloned[idx], value: val };
            } else {
              cloned.push({
                id: `kf-${key.replace(/\W/g, '')}-${currentFrame}-${Date.now().toString(36)}`,
                frame: currentFrame,
                value: val,
                easing: 'bezier',
              });
              cloned.sort((a, b) => a.frame - b.frame);
            }
            nextKeyframes[key] = cloned;
          };

          if (partial.position) {
            if (partial.position[0] !== c.transform.position[0]) syncChannel('position.x', partial.position[0]);
            if (partial.position[1] !== c.transform.position[1]) syncChannel('position.y', partial.position[1]);
          }
          if (partial.scale && partial.scale[0] !== c.transform.scale[0]) {
            syncChannel('scale', partial.scale[0]);
          }
          if (partial.rotation && partial.rotation[2] !== c.transform.rotation[2]) {
            syncChannel('rotation', partial.rotation[2]);
          }
          if (partial.opacity !== undefined && partial.opacity !== c.transform.opacity) {
            syncChannel('opacity', partial.opacity);
          }
          if (partial.anchorPoint && partial.anchorPoint[0] !== (c.transform.anchorPoint?.[0] ?? 0)) {
            syncChannel('anchorPoint.x', partial.anchorPoint[0]);
          }

          return {
            ...c,
            transform: nextTransform,
            ...(kfModified ? { keyframes: nextKeyframes } : {}),
          };
        }),
      };
    }),

  setClipBlendMode: (clipId, blendMode) =>
    set((state) => ({
      ...pushUndo(state),
      clips: state.clips.map((c) => (c.id === clipId ? { ...c, blendMode } : c)),
    })),

  setClipParent: (clipId, parentId) =>
    set((state) => {
      if (parentId === clipId) return state;
      // Reject parenting cycles
      let cursor = parentId;
      const visited = new Set<string>([clipId]);
      while (cursor) {
        if (visited.has(cursor)) return state;
        visited.add(cursor);
        cursor = state.clips.find((c) => c.id === cursor)?.parentId ?? null;
      }
      return {
        ...pushUndo(state),
        clips: state.clips.map((c) => (c.id === clipId ? { ...c, parentId } : c)),
      };
    }),

  setClipTrackMatte: (clipId, trackMatteMode, trackMatteLayerId) =>
    set((state) => ({
      ...pushUndo(state),
      clips: state.clips.map((c) =>
        c.id === clipId ? { ...c, trackMatteMode, trackMatteLayerId } : c
      ),
    })),

  toggleClipSwitch: (clipId, key) =>
    set((state) => ({
      ...pushUndo(state),
      clips: state.clips.map((c) => {
        if (c.id !== clipId) return c;
        const curr: ClipSwitches = c.switches ?? {
          continuouslyRasterize: false,
          effectsEnabled: true,
          motionBlur: false,
          adjustmentLayer: false,
          is3D: false,
        };
        return { ...c, switches: { ...curr, [key]: !curr[key] } };
      }),
    })),

  setClipExpression: (clipId, propertyKey, expression) =>
    set((state) => ({
      ...pushUndo(state),
      clips: state.clips.map((c) => {
        if (c.id !== clipId) return c;
        const nextExpr = { ...(c.expressions ?? {}) };
        if (expression.trim() === '') delete nextExpr[propertyKey];
        else nextExpr[propertyKey] = expression;
        return { ...c, expressions: nextExpr };
      }),
    })),

  togglePropertyStopwatch: (clipId, propertyKey, frame, currentValue) =>
    set((state) => ({
      ...pushUndo(state),
      selectedPropertyKey: propertyKey,
      clips: state.clips.map((c) => {
        if (c.id !== clipId) return c;
        const kfs = { ...(c.keyframes ?? {}) };
        const existing = kfs[propertyKey];
        if (existing && existing.length > 0) {
          delete kfs[propertyKey];
        } else {
          kfs[propertyKey] = [
            {
              id: `kf-${propertyKey}-${Date.now()}`,
              frame: Math.round(frame),
              value: currentValue,
              easing: 'bezier',
            },
          ];
        }
        return { ...c, keyframes: kfs };
      }),
    })),

  upsertKeyframe: (clipId, propertyKey, keyframe) =>
    set((state) => ({
      ...pushUndo(state),
      selectedPropertyKey: propertyKey,
      clips: state.clips.map((c) => {
        if (c.id !== clipId) return c;
        const list = [...(c.keyframes?.[propertyKey] ?? [])];
        const sameFrameIdx = list.findIndex((k) => k.frame === keyframe.frame || k.id === keyframe.id);
        if (sameFrameIdx >= 0) list[sameFrameIdx] = keyframe;
        else list.push(keyframe);
        list.sort((a, b) => a.frame - b.frame);
        return { ...c, keyframes: { ...(c.keyframes ?? {}), [propertyKey]: list } };
      }),
    })),

  insertKeyframeAtFrame: (clipId, propertyKey, frame) =>
    set((state) => {
      const target = state.clips.find((c) => c.id === clipId);
      if (!target) return state;
      const key = propertyKey && propertyKey.length > 0 ? propertyKey : state.selectedPropertyKey || 'opacity';
      const targetFrame = Math.round(frame ?? state.telemetry.frame ?? 0);
      const t = target.transform;
      let baseValue = 0;
      if (key === 'position.x') baseValue = t.position[0];
      else if (key === 'position.y') baseValue = t.position[1];
      else if (key === 'position.z') baseValue = t.position[2] ?? 0;
      else if (key === 'scale' || key === 'scale.x') baseValue = t.scale[0];
      else if (key === 'scale.y') baseValue = t.scale[1];
      else if (key === 'scale.z') baseValue = t.scale[2] ?? 1;
      else if (key === 'rotation' || key === 'rotation.z') baseValue = t.rotation[2];
      else if (key === 'rotation.x') baseValue = t.rotation[0];
      else if (key === 'rotation.y') baseValue = t.rotation[1];
      else if (key === 'anchorPoint.x') baseValue = t.anchorPoint?.[0] ?? 0;
      else if (key === 'anchorPoint.y') baseValue = t.anchorPoint?.[1] ?? 0;
      else if (key === 'anchorPoint.z') baseValue = t.anchorPoint?.[2] ?? 0;
      else if (key === 'opacity') baseValue = t.opacity ?? 1;

      const evalVal = TimeDatabaseEngine.evaluateKeyframes(
        target.keyframes?.[key],
        targetFrame,
        baseValue,
        state.composition.fps || 30,
      );

      const newKf = {
        id: `kf-${key}-${targetFrame}-${Date.now().toString(36)}`,
        frame: targetFrame,
        value: evalVal,
        easing: 'bezier' as const,
      };

      return {
        ...pushUndo(state),
        selectedPropertyKey: key,
        clips: state.clips.map((c) => {
          if (c.id !== clipId) return c;
          const list = [...(c.keyframes?.[key] ?? [])];
          const sameFrameIdx = list.findIndex((k) => k.frame === targetFrame);
          if (sameFrameIdx >= 0) list[sameFrameIdx] = { ...list[sameFrameIdx], value: evalVal };
          else list.push(newKf);
          list.sort((a, b) => a.frame - b.frame);
          return { ...c, keyframes: { ...(c.keyframes ?? {}), [key]: list } };
        }),
      };
    }),

  updateKeyframe: (clipId, propertyKey, keyframeId, partial) =>
    set((state) => ({
      clips: state.clips.map((c) => {
        if (c.id !== clipId) return c;
        const list = (c.keyframes?.[propertyKey] ?? [])
          .map((k) => (k.id === keyframeId ? { ...k, ...partial } : k))
          .sort((a, b) => a.frame - b.frame);
        return { ...c, keyframes: { ...(c.keyframes ?? {}), [propertyKey]: list } };
      }),
    })),

  deleteKeyframe: (clipId, propertyKey, keyframeId) =>
    set((state) => ({
      ...pushUndo(state),
      clips: state.clips.map((c) => {
        if (c.id !== clipId) return c;
        const list = (c.keyframes?.[propertyKey] ?? []).filter((k) => k.id !== keyframeId);
        return { ...c, keyframes: { ...(c.keyframes ?? {}), [propertyKey]: list } };
      }),
    })),

  applyKeyframeEasing: (clipId, propertyKey, keyframeId, easing) =>
    set((state) => ({
      ...pushUndo(state),
      clips: state.clips.map((c) => {
        if (c.id !== clipId) return c;
        const list = c.keyframes?.[propertyKey];
        if (!list) return c;
        const nextList = TimeDatabaseEngine.applyEasingPreset(list, keyframeId, easing);
        return { ...c, keyframes: { ...(c.keyframes ?? {}), [propertyKey]: nextList } };
      }),
    })),

  loadImportedProject: (payload) =>
    set((state) => ({
      ...pushUndo(state),
      composition: payload.composition,
      clips: payload.clips,
      selectedClipId: payload.clips[0]?.id ?? null,
      ...(payload.nodeParams
        ? { nodeParams: { ...state.nodeParams, ...payload.nodeParams } }
        : {}),
    })),

  setTelemetry: (telemetry: CompositorTelemetry) => set(() => ({ telemetry })),
  setRenderBackend: (renderBackend: 'auto' | 'cuda' | 'cpu') => set({ renderBackend }),
  setDeviceInfo: (deviceInfo: RenderDeviceInfo | null) => set({ deviceInfo }),
  incrementRenderFrame: (backend: 'cuda' | 'gpu' | 'cpu' | 'js-fallback', frameMs: number) =>
    set((s) => {
      const stats = s.renderStats;
      const isGpu = backend === 'cuda' || backend === 'gpu';
      return {
        renderStats: {
          ...stats,
          totalFrames: stats.totalFrames + 1,
          cudaFrames: stats.cudaFrames + (isGpu ? 1 : 0),
          cpuFrames: stats.cpuFrames + (backend === 'cpu' ? 1 : 0),
          jsFallbackFrames: stats.jsFallbackFrames + (backend === 'js-fallback' ? 1 : 0),
          fallbackCount: stats.fallbackCount + (backend === 'js-fallback' ? 1 : 0),
          lastFrameMs: frameMs,
          lastFrameFrame: stats.lastFrameFrame + 1,
        },
      };
    }),
  setAudioGain: (channel, db) =>
    set((s) => ({ audioMix: { ...s.audioMix, [channel]: Math.max(-60, Math.min(6, db)) } })),
  resetAudioMix: () => set({ audioMix: { voice: -6, music: -18, sfx: -24, master: 0 } }),
  clearRenderStats: () =>
    set((s) => ({
      renderStats: {
        totalFrames: 0,
        cudaFrames: 0,
        cpuFrames: 0,
        jsFallbackFrames: 0,
        fallbackCount: 0,
        lastFrameMs: 0,
        lastFrameFrame: 0,
      },
    })),

  toggleTrackVisibility: (trackId) =>
    set((s) => ({
      tracks: {
        ...s.tracks,
        [trackId]: { ...s.tracks[trackId], visible: !s.tracks[trackId].visible },
      },
    })),

  toggleTrackMute: (trackId) =>
    set((s) => ({
      tracks: {
        ...s.tracks,
        [trackId]: { ...s.tracks[trackId], muted: !s.tracks[trackId].muted },
      },
    })),

  toggleTrackLock: (trackId) =>
    set((s) => ({
      tracks: {
        ...s.tracks,
        [trackId]: { ...s.tracks[trackId], locked: !s.tracks[trackId].locked },
      },
    })),

  toggleTrackSolo: (trackId) =>
    set((s) => ({
      tracks: {
        ...s.tracks,
        [trackId]: { ...s.tracks[trackId], solo: !s.tracks[trackId].solo },
      },
    })),

  setTrackState: (trackId, partial) =>
    set((s) => ({
      tracks: { ...s.tracks, [trackId]: { ...s.tracks[trackId], ...partial } },
    })),

  addMarker: (frame, label, color = '#fbbf24') =>
    set((s) => {
      const f = Math.max(0, Math.min(s.composition.durationFrames, Math.round(frame)));
      if (s.markers.some((m) => m.frame === f)) return s;
      const next: TimelineMarker = {
        id: `m-${Date.now().toString(36)}-${f}`,
        frame: f,
        label: label ?? `M${s.markers.length + 1}`,
        color,
      };
      return { markers: [...s.markers, next].sort((a, b) => a.frame - b.frame) };
    }),

  updateMarker: (id, partial) =>
    set((s) => ({
      markers: s.markers
        .map((m) => (m.id === id ? { ...m, ...partial } : m))
        .sort((a, b) => a.frame - b.frame),
    })),

  removeMarker: (id) =>
    set((s) => ({
      markers: s.markers.filter((m) => m.id !== id),
    })),

  toggleShyMaster: () => set((s) => ({ shyMaster: !s.shyMaster })),
  toggleCompMotionBlur: () => set((s) => ({ compMotionBlur: !s.compMotionBlur })),
  toggleCompFrameBlending: () => set((s) => ({ compFrameBlending: !s.compFrameBlending })),
  setLastRenderMs: (ms) => set({ lastRenderMs: Math.max(0, Math.round(ms)) }),

  precomposeClip: (clipId) =>
    set((s) => {
      const src = s.clips.find((c) => c.id === clipId);
      if (!src) return s;
      const preCompName = `${src.name.replace(/\.[^.]+$/, '')} Pre-comp`;
      const preCompId = `clip-precomp-${Date.now().toString(36)}`;
      const preCompClip: Clip = {
        ...src,
        id: preCompId,
        name: preCompName,
        labelColor: '#2dd4bf',
        switches: {
          ...(src.switches ?? {
            continuouslyRasterize: true,
            effectsEnabled: true,
            motionBlur: false,
            adjustmentLayer: false,
            is3D: false,
          }),
          continuouslyRasterize: true,
        },
      };
      return {
        ...pushUndo(s),
        clips: s.clips.map((c) => (c.id === clipId ? preCompClip : c)),
        selectedClipId: preCompId,
      };
    }),

  addClipEffect: (clipId, name, category, meta) =>
    set((s) => {
      const initial = createInitialEffectData(name, category, meta);
      const fx: ClipEffect = {
        id: `fx-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`,
        ...initial,
      };
      return {
        ...pushUndo(s),
        clips: s.clips.map((c) =>
          c.id === clipId
            ? {
                ...c,
                switches: {
                  ...(c.switches ?? {
                    continuouslyRasterize: false,
                    effectsEnabled: true,
                    motionBlur: false,
                    adjustmentLayer: false,
                    is3D: false,
                  }),
                  effectsEnabled: true,
                },
                effects: [...(c.effects ?? []), fx],
              }
            : c
        ),
      };
    }),

  toggleClipEffect: (clipId, effectId) =>
    set((s) => ({
      clips: s.clips.map((c) =>
        c.id === clipId
          ? {
              ...c,
              effects: (c.effects ?? []).map((fx) =>
                fx.id === effectId ? { ...fx, enabled: !fx.enabled } : fx
              ),
            }
          : c
      ),
    })),

  updateClipEffectParam: (clipId, effectId, param, value) =>
    set((s) => {
      const currentFrame = Math.round(usePlayheadStore.getState().currentFrame);
      const kfKey = `fx:${effectId}:${param}`;
      return {
        clips: s.clips.map((c) => {
          if (c.id !== clipId) return c;
          const nextEffects = (c.effects ?? []).map((fx) =>
            fx.id === effectId ? { ...fx, params: { ...fx.params, [param]: value } } : fx
          );
          const list = c.keyframes?.[kfKey];
          const hasStopwatch = Boolean(list && list.length > 0);
          if (!s.autoKeyframe && !hasStopwatch) {
            return { ...c, effects: nextEffects };
          }
          const cloned = list ? [...list] : [];
          const idx = cloned.findIndex((k) => k.frame === currentFrame);
          if (idx >= 0) {
            cloned[idx] = { ...cloned[idx], value };
          } else {
            cloned.push({
              id: `kf-${kfKey.replace(/\W/g, '')}-${currentFrame}-${Date.now().toString(36)}`,
              frame: currentFrame,
              value,
              easing: 'bezier',
            });
            cloned.sort((a, b) => a.frame - b.frame);
          }
          return {
            ...c,
            effects: nextEffects,
            keyframes: { ...(c.keyframes ?? {}), [kfKey]: cloned },
          };
        }),
      };
    }),

  updateClipEffectColorParam: (clipId, effectId, param, hex) =>
    set((s) => ({
      clips: s.clips.map((c) =>
        c.id === clipId
          ? {
              ...c,
              effects: (c.effects ?? []).map((fx) =>
                fx.id === effectId
                  ? { ...fx, colorParams: { ...(fx.colorParams ?? {}), [param]: hex } }
                  : fx
              ),
            }
          : c
      ),
    })),

  removeClipEffect: (clipId, effectId) =>
    set((s) => ({
      ...pushUndo(s),
      clips: s.clips.map((c) =>
        c.id === clipId
          ? { ...c, effects: (c.effects ?? []).filter((fx) => fx.id !== effectId) }
          : c
      ),
    })),

  undo: () =>
    set((s) => {
      if (s.historyPast.length === 0) return s;
      const prev = s.historyPast[s.historyPast.length - 1];
      const currentSnap: HistorySnapshot = {
        clips: s.clips,
        nodeParams: s.nodeParams,
        composition: s.composition,
      };
      return {
        clips: prev.clips,
        nodeParams: prev.nodeParams,
        composition: prev.composition,
        historyPast: s.historyPast.slice(0, -1),
        historyFuture: [currentSnap, ...s.historyFuture.slice(0, 29)],
      };
    }),

  redo: () =>
    set((s) => {
      if (s.historyFuture.length === 0) return s;
      const next = s.historyFuture[0];
      const currentSnap: HistorySnapshot = {
        clips: s.clips,
        nodeParams: s.nodeParams,
        composition: s.composition,
      };
      return {
        clips: next.clips,
        nodeParams: next.nodeParams,
        composition: next.composition,
        historyPast: [...s.historyPast.slice(-29), currentSnap],
        historyFuture: s.historyFuture.slice(1),
      };
    }),
}));

export default useStudioStore;
