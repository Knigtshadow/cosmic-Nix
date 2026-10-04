import { create } from 'zustand';

interface AppStoreState {
  project: {
    id: string;
    name: string;
    path: string;
    composition: unknown;
    lastModified: number;
  };
  timeline: {
    currentTime: number;
    playbackRate: number;
    zoom: number;
    selectedClips: string[];
    playheadPosition: number;
    mode: string;
  };
  playback: {
    isPlaying: boolean;
    startTime: number;
    endTime: number;
    loopStart: number;
    loopEnd: number;
  };
  tools: {
    activeTool: string;
    tools: string[];
  };
  panels: {
    visible: Record<string, boolean>;
    layout: Record<string, boolean>;
  };
  properties: {
    selectedLayer: unknown;
    properties: Record<string, unknown>;
  };
  preferences: {
    theme: string;
    fontScale: number;
    autoSave: boolean;
  };

  // ── Phase 6: Timeline data model ─────────────────────────────
  frameRate: number;
  durationFrames: number;
  timelineTracks: Track[];
  timelineClips: Clip[];
  markers: Marker[];
  projectName: string;
  projectDescription: string;
  projectWidth: number;
  projectHeight: number;
  projectMetadata: Record<string, unknown>;

  // ── Phase 6: Timeline view state ─────────────────────────────
  zoomLevel: number;
  scrollX: number;
  snapEnabled: boolean;
  rippleEnabled: boolean;
  isDragging: boolean;
  dragType: 'clip' | 'trim-start' | 'trim-end' | 'playhead' | null;

  // ── State setters ────────────────────────────────────────────
  setProject: (project: AppStoreState['project']) => void;
  setComposition: (composition: unknown) => void;
  addLayer: (layer: unknown) => void;
  setCurrentTime: (time: number) => void;
  togglePlay: () => void;
  setTool: (tool: string) => void;
  togglePanel: (panel: string, visible: boolean) => void;
  setSelectedLayer: (layer: unknown) => void;
  setPreference: (key: string, value: unknown) => void;

  // ── Phase 6: Track/Clip/Marker operations ────────────────────
  addTrack: (track: Track) => void;
  removeTrack: (trackId: string) => void;
  updateTrack: (trackId: string, updates: Partial<Track>) => void;
  addClip: (clip: Clip) => void;
  removeClip: (clipId: string) => void;
  moveClip: (clipId: string, newStartFrame: number, newTrackId: string) => void;
  trimClip: (clipId: string, newStartFrame: number, newDurationFrames: number) => void;
  updateClip: (clipId: string, updates: Partial<Clip>) => void;
  selectClips: (clipIds: string[], addToSelection?: boolean) => void;
  addMarker: (marker: Marker) => void;
  removeMarker: (markerId: string) => void;
  updateMarker: (markerId: string, updates: Partial<Marker>) => void;

  // ── Phase 6: Timeline view operations ───────────────────────
  setZoomLevel: (zoom: number) => void;
  setScrollX: (scrollX: number) => void;
  toggleSnap: () => void;
  toggleRipple: () => void;
  setDragging: (isDragging: boolean, dragType: 'clip' | 'trim-start' | 'trim-end' | 'playhead' | null) => void;
  splitClipAtPlayhead: (clipId: string) => void;

  // ── Phase 10: Project management ─────────────────────────────
  setProjectName: (name: string) => void;
  setProjectDescription: (description: string) => void;
  setProjectSettings: (settings: Partial<{ frameRate: number; durationFrames: number; width: number; height: number }>) => void;
  markDirty: () => void;
}

interface Track {
  id: string;
  name: string;
  type: 'video' | 'audio';
  index: number;
  muted: boolean;
  locked: boolean;
  clips: string[];
}

interface Clip {
  id: string;
  name: string;
  type: 'video' | 'audio' | 'text' | 'image';
  trackId: string;
  startFrame: number;
  durationFrames: number;
  color?: string;
  inPoint?: number;
  outPoint?: number;
  source?: string;
  metadata?: Record<string, unknown>;
  // Legacy fields for compatibility
  start?: number;
  width?: number;
}

interface Marker {
  id: string;
  frame: number;
  name: string;
  color: string;
}

const defaultTracks = (): Track[] => [
  { id: 'v1', name: 'V1', type: 'video', index: 2, muted: false, locked: false, clips: [] },
  { id: 'v2', name: 'V2', type: 'video', index: 1, muted: false, locked: false, clips: [] },
  { id: 'v3', name: 'V3', type: 'video', index: 0, muted: false, locked: false, clips: [] },
  { id: 'a1', name: 'A1', type: 'audio', index: 3, muted: false, locked: false, clips: [] },
  { id: 'a2', name: 'A2', type: 'audio', index: 4, muted: false, locked: false, clips: [] },
];

// Phase 6: Time utilities (ported from implementation-architecture.md)
export const timeUtils = {
  framesToSeconds: (frames: number, fps: number): number => frames / fps,
  secondsToFrames: (seconds: number, fps: number): number => Math.round(seconds * fps),
  framesToTimecode: (frames: number, fps: number): string => {
    const totalSeconds = Math.floor(frames / fps);
    const secs = totalSeconds % 60;
    const mins = Math.floor(totalSeconds / 60) % 60;
    const hours = Math.floor(totalSeconds / 3600);
    const remainingFrames = frames % fps;
    const pad = (n: number) => n.toString().padStart(2, '0');
    const digits = fps >= 100 ? 3 : 2;
    return `${pad(hours)}:${pad(mins)}:${pad(secs)}:${remainingFrames.toString().padStart(digits, '0')}`;
  },
  timecodeToFrames: (timecode: string, fps: number): number => {
    const parts = timecode.split(':').map(Number);
    if (parts.length === 4) {
      const [h, m, s, f] = parts;
      return (h * 3600 + m * 60 + s) * fps + f;
    } else if (parts.length === 3) {
      const [m, s, f] = parts;
      return (m * 60 + s) * fps + f;
    }
    return 0;
  },
};

// Phase 6: Snap system (ported from implementation-architecture.md)
export const snapUtils = {
  getSnapThreshold: (zoom: number): number => 5 / Math.max(1, zoom / 50),

  findSnapPosition: (frame: number, snapTargets: SnapTarget[], snapEnabled: boolean): number => {
    if (!snapEnabled) return Math.round(frame);
    const threshold = snapUtils.getSnapThreshold(100);
    let snappedFrame = frame;
    let closestDist = Infinity;
    let closestTarget: SnapTarget | null = null;

    for (const target of snapTargets) {
      const distance = Math.abs(frame - target.frame);
      if (distance < threshold && distance < closestDist) {
        closestDist = distance;
        closestTarget = target;
      }
    }

    return closestTarget ? closestTarget.frame : Math.round(frame);
  },
};

interface SnapTarget {
  frame: number;
  type: 'playhead' | 'marker' | 'clip-start' | 'clip-end' | 'frame';
  clipId?: string;
}

// ── Store ────────────────────────────────────────────────────────

export const useAppStore = create<AppStoreState>((set, get) => ({
  project: {
    id: 'default',
    name: 'Untitled',
    path: '',
    composition: null,
    lastModified: Date.now(),
  },
  timeline: {
    currentTime: 0,
    playbackRate: 1,
    zoom: 1,
    selectedClips: [],
    playheadPosition: 0,
    mode: 'edit',
  },
  playback: {
    isPlaying: false,
    startTime: 0,
    endTime: 0,
    loopStart: 0,
    loopEnd: 0,
  },
  tools: {
    activeTool: 'selection',
    tools: ['selection', 'pen', 'text', 'hand', 'slate', 'handDrawn'],
  },
  panels: {
    visible: {
      editorDocked: true,
      scopesVisible: false,
      effectsVisible: false,
      aiVisible: false,
      colorVisible: false,
      audioVisible: false,
      deliverVisible: false,
      captionsVisible: false,
    },
    layout: {
      editorDocked: true,
      scopesVisible: false,
      effectsVisible: false,
      aiVisible: false,
      colorVisible: false,
      audioVisible: false,
      deliverVisible: false,
      captionsVisible: false,
    },
  },
  properties: {
    selectedLayer: null,
    properties: {},
  },
  preferences: {
    theme: 'dark',
    fontScale: 1,
    autoSave: true,
  },

  // Phase 6: Timeline defaults
  frameRate: 23.976,
  durationFrames: 2160,
  timelineTracks: defaultTracks(),
  timelineClips: [],
  markers: [],
  projectName: 'Untitled',
  projectDescription: '',
  projectWidth: 1920,
  projectHeight: 1080,
  projectMetadata: {},

  // Phase 6: Timeline view state
  zoomLevel: 100,
  scrollX: 0,
  snapEnabled: true,
  rippleEnabled: false,
  isDragging: false,
  dragType: null,

  // ── Existing state setters ───────────────────────────────────
  setProject: (project) => set({ project }),
  setComposition: (composition) =>
    set((s) => ({ project: { ...s.project, composition } })),
  addLayer: (layer) =>
    set((s) => {
      if (!s.project.composition) {
        s.project.composition = {
          id: 'comp1',
          name: 'Composition 1',
          width: 1920,
          height: 1080,
          frameRate: 24,
          duration: 10,
          layers: [],
        };
      }
      (s.project.composition as any).layers.push(layer);
      return s;
    }),
  setCurrentTime: (time) =>
    set((s) => ({
      timeline: { ...s.timeline, currentTime: time, playheadPosition: time },
    })),
  togglePlay: () =>
    set((s) => ({
      playback: { ...s.playback, isPlaying: !s.playback.isPlaying },
    })),
  setTool: (tool) => set((s) => ({ tools: { ...s.tools, activeTool: tool } })),
  togglePanel: (panel, visible) =>
    set((s) => ({
      panels: {
        ...s.panels,
        visible: { ...s.panels.visible, [panel]: visible },
        layout: { ...s.panels.layout, [panel]: visible },
      },
    })),
  setSelectedLayer: (layer) =>
    set((s) => ({ properties: { ...s.properties, selectedLayer: layer } })),
  setPreference: (key, value) =>
    set((s) => ({
      preferences: { ...s.preferences, [key]: value },
    })),

  // ── Phase 6: Track/Clip/Marker operations ────────────────────
  addTrack: (track) =>
    set((s) => ({ timelineTracks: [...s.timelineTracks, track] })),
  removeTrack: (trackId) =>
    set((s) => ({
      timelineTracks: s.timelineTracks.filter((t) => t.id !== trackId),
      timelineClips: s.timelineClips.filter((c) => c.trackId !== trackId),
    })),
  updateTrack: (trackId, updates) =>
    set((s) => ({
      timelineTracks: s.timelineTracks.map((t) =>
        t.id === trackId ? { ...t, ...updates } : t
      ),
    })),
  addClip: (clip) =>
    set((s) => {
      const tracks = [...s.timelineTracks];
      const track = tracks.find((t) => t.id === clip.trackId);
      if (track) {
        track.clips = [...track.clips, clip.id];
      }
      return { timelineClips: [...s.timelineClips, clip], timelineTracks: tracks };
    }),
  removeClip: (clipId) =>
    set((s) => {
      const clip = s.timelineClips.find((c) => c.id === clipId);
      const trackId = clip?.trackId;
      return {
        timelineClips: s.timelineClips.filter((c) => c.id !== clipId),
        timelineTracks: trackId
          ? s.timelineTracks.map((t) =>
              t.id === trackId ? { ...t, clips: t.clips.filter((c) => c !== clipId) } : t
            )
          : s.timelineTracks,
      };
    }),
  moveClip: (clipId, newStartFrame, newTrackId) =>
    set((s) => {
      const tracks = [...s.timelineTracks];
      const oldClip = s.timelineClips.find((c) => c.id === clipId);
      if (!oldClip) return {};

      // Remove from old track
      const oldTrack = tracks.find((t) => t.id === oldClip.trackId);
      if (oldTrack) {
        oldTrack.clips = oldTrack.clips.filter((c) => c !== clipId);
      }

      // Add to new track
      const newTrack = tracks.find((t) => t.id === newTrackId);
      if (newTrack) {
        newTrack.clips = [...newTrack.clips, clipId];
      }

      return {
        timelineClips: s.timelineClips.map((c) =>
          c.id === clipId ? { ...c, startFrame: newStartFrame, trackId: newTrackId } : c
        ),
        timelineTracks: tracks,
      };
    }),
  trimClip: (clipId, newStartFrame, newDurationFrames) =>
    set((s) => ({
      timelineClips: s.timelineClips.map((c) =>
        c.id === clipId
          ? { ...c, startFrame: newStartFrame, durationFrames: newDurationFrames }
          : c
      ),
    })),
  updateClip: (clipId, updates) =>
    set((s) => ({
      timelineClips: s.timelineClips.map((c) =>
        c.id === clipId ? { ...c, ...updates } : c
      ),
    })),
  selectClips: (clipIds, addToSelection = false) =>
    set((s) => ({
      timeline: addToSelection
        ? {
            ...s.timeline,
            selectedClips: Array.from(new Set([...s.timeline.selectedClips, ...clipIds])),
          }
        : { ...s.timeline, selectedClips: clipIds },
    })),
  addMarker: (marker) =>
    set((s) => ({ markers: [...s.markers, marker] })),
  removeMarker: (markerId) =>
    set((s) => ({ markers: s.markers.filter((m) => m.id !== markerId) })),
  updateMarker: (markerId, updates) =>
    set((s) => ({
      markers: s.markers.map((m) =>
        m.id === markerId ? { ...m, ...updates } : m
      ),
    })),

  // ── Phase 6: Timeline view operations ─────────────────────────
  setZoomLevel: (zoom) => set({ zoomLevel: zoom }),
  setScrollX: (scrollX) => set({ scrollX }),
  toggleSnap: () => set((s) => ({ snapEnabled: !s.snapEnabled })),
  toggleRipple: () => set((s) => ({ rippleEnabled: !s.rippleEnabled })),
  setDragging: (isDragging, dragType) => set({ isDragging, dragType }),
  splitClipAtPlayhead: (clipId) => {
    const s = get();
    const clip = s.timelineClips.find((c) => c.id === clipId);
    if (!clip) return;
    const splitFrame = s.timeline.playheadPosition;
    if (splitFrame <= clip.startFrame || splitFrame >= clip.startFrame + clip.durationFrames) return;

    const leftClip: Clip = { ...clip, id: `${clip.id}-L`, durationFrames: splitFrame - clip.startFrame };
    const rightClip: Clip = { ...clip, id: `${clip.id}-R`, startFrame: splitFrame, durationFrames: clip.startFrame + clip.durationFrames - splitFrame };

    set((s) => ({
      timelineClips: s.timelineClips.filter((c) => c.id !== clipId).concat([leftClip, rightClip]),
      timelineTracks: s.timelineTracks.map((t) =>
        t.id === clip.trackId
          ? { ...t, clips: t.clips.filter((c) => c !== clipId).concat([leftClip.id, rightClip.id]) }
          : t
      ),
    }));
  },

  // ── Phase 10: Project management ─────────────────────────────
  setProjectName: (name) => set({ projectName: name }),
  setProjectDescription: (description) => set({ projectDescription: description }),
  setProjectSettings: (settings) =>
    set((s) => ({
      frameRate: settings.frameRate ?? s.frameRate,
      durationFrames: settings.durationFrames ?? s.durationFrames,
      projectWidth: settings.width ?? s.projectWidth,
      projectHeight: settings.height ?? s.projectHeight,
    })),
  markDirty: () => {},
}));

export { useAppStore as default };
export type { AppStoreState, Track, Clip, Marker, SnapTarget };
