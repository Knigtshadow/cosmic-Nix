import { create } from 'zustand';
import {
  Clip,
  ClipSwitches,
  ClipTransform,
  Composition,
  Keyframe,
  KeyframeEasing,
  MediaSourceMetadata,
  TrackFlags,
  TrackMatteMode,
} from '@/types/core';
import { ImportedProjectPayload } from '@/engine/AepProjectImporter';
import { TimeDatabaseEngine } from '@/engine/TimeDatabaseEngine';

export interface StudioNodeParams {
  exposure: number;    // -4.0 .. +4.0 EV stops (default 0)
  contrast: number;    // 0.2 .. 2.5 (default 1.0)
  saturation: number;  // 0.0 .. 2.5 (default 1.0)
  blur: number;        // 0.0 .. 12.0 px sigma (default 0.0)
  vignette: number;    // 0.0 .. 1.0 (default 0.2)
  grain: number;       // 0.0 .. 1.0 (default 0.05)
  aiSuperResolution: boolean;
  aiDenoise: boolean;
  transform: ClipTransform;
}

export interface CompositorTelemetry {
  latencyMs: number;
  backend: 'CUDA' | 'CPU' | 'Fallback';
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

export type WorkspaceMode = 'crimson' | 'cosmos';
export type ToolMode = 'select' | 'hand' | 'rotate' | 'anchor' | 'shape' | 'pen' | 'text' | 'razor';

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

export interface StudioState {
  composition: Composition;
  clips: Clip[];
  selectedClipId: string | null;
  selectedMediaPath: string | null;
  selectedPropertyKey: string;
  nodeParams: StudioNodeParams;
  telemetry: CompositorTelemetry;
  tracks: Record<string, TrackFlags>;
  workspaceMode: WorkspaceMode;
  activeTool: ToolMode;
  showGraphEditor: boolean;
  cosmosOffsets: Record<string, { x: number; y: number }>;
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
  setShowGraphEditor: (show: boolean) => void;
  toggleGraphEditor: () => void;
  setSelectedPropertyKey: (key: string) => void;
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
  addGeneratedLayer: (kind: 'solid' | 'text' | 'shape' | 'null' | 'adjustment', startFrame?: number) => void;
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

export const useStudioStore = create<StudioState>((set) => ({
  composition: {
    id: 'comp-main',
    name: 'Deep Space Sequence',
    width: 1280,
    height: 720,
    fps: 30,
    durationFrames: 900,
  },
  clips: DEFAULT_CLIPS,
  selectedClipId: 'clip-main-titles',
  selectedMediaPath: null,
  selectedPropertyKey: 'opacity',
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
  tracks: {
    'track-v1': { visible: true, muted: false, locked: false, solo: false },
    'track-v2': { visible: true, muted: false, locked: false, solo: false },
    'track-v3': { visible: true, muted: false, locked: false, solo: false },
    'track-a1': { visible: true, muted: false, locked: false, solo: false },
  },
  workspaceMode: 'crimson',
  activeTool: 'select',
  showGraphEditor: false,
  cosmosOffsets: {},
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
  setShowGraphEditor: (showGraphEditor) => set({ showGraphEditor }),
  toggleGraphEditor: () => set((s) => ({ showGraphEditor: !s.showGraphEditor })),
  setSelectedPropertyKey: (selectedPropertyKey) => set({ selectedPropertyKey }),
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
          clips: nextClips,
          selectedClipId: nextClips[existingIndex].id,
          selectedMediaPath: fullPath,
        };
      }
      nextClips.push(updatedClip);
      return {
        ...pushUndo(state),
        clips: nextClips,
        selectedClipId: updatedClip.id,
        selectedMediaPath: fullPath,
      };
    }),

  addClipToTrack: (media, targetTrackId, startFrame = 0) =>
    set((state) => {
      const clipType = inferClipTypeFromExt(media.ext);
      const resolvedTrackId = targetTrackId || (clipType === 'audio' ? 'track-a1' : 'track-v2');
      if (state.tracks[resolvedTrackId]?.locked) return state;
      const clampedStart = Math.max(
        0,
        Math.min(state.composition.durationFrames - 30, Math.round(startFrame))
      );
      const probedFrames = media.meta?.durationFrames;
      const defaultDuration = Math.min(
        state.composition.durationFrames - clampedStart,
        Math.max(30, probedFrames ?? 450)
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

      return {
        ...pushUndo(state),
        clips: [...state.clips, newClip],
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
          is3D: kind === 'text',
        },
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
        clips: [...state.clips, newClip],
        selectedClipId: newClip.id,
      };
    }),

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
    set((state) => ({
      clips: state.clips.map((c) =>
        c.id === clipId ? { ...c, transform: { ...c.transform, ...partial } } : c
      ),
    })),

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

  setTelemetry: (telemetry) => set(() => ({ telemetry })),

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
