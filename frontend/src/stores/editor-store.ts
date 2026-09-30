import { create, type StateCreator } from 'zustand';

export type Tool = 'select' | 'move' | 'rotate' | 'scale' | 'text' | 'shape' | 'hand' | 'razor' | 'none';

export interface EditorState {
  projectId: string | null;
  projectName: string;
  currentTime: number;
  duration: number;
  fps: number;
  isPlaying: boolean;
  volume: number;
  compositionId: string | null;
  zoom: number;
  panX: number;
  panY: number;
  selectedNodeIds: string[];
  activeTool: Tool;
  activePanel: string | null;
  propertiesVisible: boolean;
  isWiring: boolean;
  wireStartNode: string | null;
  wireStartPort: HTMLElement | null;
  timelineWidth: number;
  timelineHeight: number;
  scrollLeft: number;
  scrollTop: number;
  connections: Array<{ from: string; to: string }>;
  exportProgress: number;
  aiRunning: boolean;
  playbackRate: number;
  loopEnabled: boolean;
  loopStart: number;
  loopEnd: number;
  playheadX: number;
  isPanning: boolean;
  isDraggingNode: boolean;
  safeMargins: boolean;
  proxyMode: boolean;
  snapEnabled: boolean;
}

export interface EditorActions {
  setProjectId: (id: string | null) => void;
  setProjectName: (name: string) => void;
  setCurrentTime: (t: number) => void;
  setDuration: (d: number) => void;
  setFps: (fps: number) => void;
  setIsPlaying: (playing: boolean) => void;
  setVolume: (v: number) => void;
  setCompositionId: (id: string | null) => void;
  setZoom: (z: number) => void;
  setPan: (x: number, y: number) => void;
  setPlayheadX: (v: number) => void;
  setIsPanning: (v: boolean) => void;
  setIsDraggingNode: (v: boolean) => void;
  selectNode: (id: string, add?: boolean) => void;
  deselectNode: (id: string) => void;
  clearSelection: () => void;
  setSelectedNodeIds: (ids: string[]) => void;
  setActiveTool: (tool: Tool) => void;
  setActivePanel: (panel: string | null) => void;
  toggleProperties: () => void;
  setIsWiring: (v: boolean) => void;
  setWireStartNode: (id: string | null) => void;
  setWireStartPort: (el: HTMLElement | null) => void;
  setTimelineSize: (w: number, h: number) => void;
  setTimelineScroll: (left: number, top: number) => void;
  addConnection: (from: string, to: string) => void;
  removeConnection: (from: string, to: string) => void;
  clearConnections: () => void;
  setPlaybackRate: (rate: number) => void;
  setLoopEnabled: (enabled: boolean) => void;
  setLoopRange: (start: number, end: number) => void;
  reset: () => void;
}

const DEFAULT_STATE: EditorState = {
  projectId: null,
  projectName: 'Untitled Project',
  currentTime: 0,
  duration: 0,
  fps: 24,
  isPlaying: false,
  volume: 1,
  compositionId: null,
  zoom: 1,
  panX: 0,
  panY: 0,
  selectedNodeIds: [],
  activeTool: 'select',
  activePanel: null,
  propertiesVisible: false,
  isWiring: false,
  wireStartNode: null,
  wireStartPort: null as HTMLElement | null,
  timelineWidth: 1200,
  timelineHeight: 200,
  scrollLeft: 0,
  scrollTop: 0,
  connections: [],
  exportProgress: 0,
  aiRunning: false,
  playbackRate: 1,
  loopEnabled: false,
  loopStart: 0,
  loopEnd: 0,
  playheadX: 0,
  isPanning: false,
  isDraggingNode: false,
  safeMargins: false,
  proxyMode: false,
  snapEnabled: false,
};

const storeCreator: StateCreator<EditorState & EditorActions, [], []> = (set, get) => ({
  ...DEFAULT_STATE,

  setProjectId: (id) => set({ projectId: id }),
  setProjectName: (name) => set({ projectName: name }),
  setCurrentTime: (t) => set({ currentTime: t }),
  setDuration: (d) => set({ duration: d }),
  setFps: (fps) => set({ fps }),
  setIsPlaying: (playing) => set({ isPlaying: playing }),
  setVolume: (v) => set({ volume: v }),
  setCompositionId: (id) => set({ compositionId: id }),
  setZoom: (z) => set({ zoom: Math.max(0.1, Math.min(5, z)) }),
  setPan: (x: number, y: number) => set({ panX: x, panY: y }),
  setPlayheadX: (v: number) => set({ playheadX: v }),
  setIsPanning: (v: boolean) => set({ isPanning: v }),
  setIsDraggingNode: (v: boolean) => set({ isDraggingNode: v }),
  selectNode: (id, add = false) => set((s) => ({
    selectedNodeIds: add && s.selectedNodeIds.includes(id)
      ? s.selectedNodeIds.filter((nid) => nid !== id)
      : add
        ? [...s.selectedNodeIds, id]
        : [id],
  })),
  deselectNode: (id) => set((s) => ({
    selectedNodeIds: s.selectedNodeIds.filter((nid) => nid !== id),
  })),
  clearSelection: () => set({ selectedNodeIds: [] }),
  setSelectedNodeIds: (ids) => set({ selectedNodeIds: ids }),
  setActiveTool: (tool) => set({ activeTool: tool }),
  setActivePanel: (panel) => set({ activePanel: panel }),
  toggleProperties: () => set((s) => ({ propertiesVisible: !s.propertiesVisible })),
  setIsWiring: (v) => set({ isWiring: v }),
  setWireStartNode: (id) => set({ wireStartNode: id }),
  setWireStartPort: (el: HTMLElement | null) => set({ wireStartPort: el }),
  setTimelineSize: (w, h) => set({ timelineWidth: w, timelineHeight: h }),
  setTimelineScroll: (left, top) => set({ scrollLeft: left, scrollTop: top }),
  addConnection: (from, to) => set((s) => ({
    connections: [...s.connections, { from, to }],
  })),
  removeConnection: (from, to) => set((s) => ({
    connections: s.connections.filter(c => !(c.from === from && c.to === to)),
  })),
  clearConnections: () => set({ connections: [] }),
  setPlaybackRate: (rate) => set({ playbackRate: rate }),
  setLoopEnabled: (enabled) => set({ loopEnabled: enabled }),
  setLoopRange: (start, end) => set({ loopStart: start, loopEnd: end }),
  reset: () => set(DEFAULT_STATE),
});

export const useEditorStore = create<EditorState & EditorActions>(storeCreator);

export const selectCurrentTime = (state: EditorState & EditorActions) => state.currentTime;
export const selectIsPlaying = (state: EditorState & EditorActions) => state.isPlaying;
export const selectZoom = (state: EditorState & EditorActions) => state.zoom;
export const selectPan = (state: EditorState & EditorActions) => ({ x: state.panX, y: state.panY });
export const selectSelectedNodes = (state: EditorState & EditorActions) => state.selectedNodeIds;
export const selectActiveTool = (state: EditorState & EditorActions) => state.activeTool;
export const selectFps = (state: EditorState & EditorActions) => state.fps;
