import { create } from 'zustand';
import { persist } from 'zustand/middleware';
import defaultLayoutConfig from '@/config/layoutConfig.json';

/* ── Workspace State ───────────────────────────────────────────────
   Controls: active workspace (cosmic/crimson), panel tab selection,
   panel collapse states, inspector + timeline tab indices.
   Per architecture: Zustand is PRIMARY application state.
   ────────────────────────────────────────────────────────────────── */

export type WorkspaceMode = 'cosmic' | 'crimson' | 'astral';

export interface AstralLayout {
  leftW: number | null;   // px; null = fluid default clamp()
  rightW: number | null;
  bottomH: number | null;
  leftOpen: boolean;
  rightOpen: boolean;
  bottomOpen: boolean;
  leftTab: 'assets' | 'comps' | 'fx';
  rightTab: 'properties' | 'shaders';
  bottomTab: 'timeline' | 'graph' | 'audio';
  openSections: string[];
  uiScale: number;        // 0.9 | 1 | 1.1 | 1.25, 0 = auto
  density: 'compact' | 'comfortable';
}

export const DEFAULT_ASTRAL_LAYOUT: AstralLayout = {
  leftW: null,
  rightW: null,
  bottomH: null,
  leftOpen: true,
  rightOpen: true,
  bottomOpen: true,
  leftTab: 'assets',
  rightTab: 'properties',
  bottomTab: 'timeline',
  openSections: ['transform'],
  uiScale: 0,
  density: 'compact',
};
export type InspectorTab = 'properties' | 'effects' | 'controls' | 'masks' | 'compositing' | 'animation';
export type TimelineTab = 'timeline' | 'graph' | 'keys' | 'markers';
export type GraphMode = 'value' | 'speed';
export type Project = { id: number; name: string };

export interface LayerInfo {
  id: number;
  name: string;
  type: string;
  active: boolean;
  is3D: boolean;
}

export interface EffectInfo {
  id: string;
  name: string;
  category: string;
  active: boolean;
  intensity?: number;
  split?: number;
  amount?: number;
  radius?: number;
  contrast?: number;
}

export interface LayoutState {
  binWidth: number;
  propsWidth: number;
  timelineHeight: number;
}

interface WorkspaceState {
  // Project
  activeProject: Project | null;
  setActiveProject: (project: Project | null) => void;

  // Layer selection (shared between Cosmic + Crimson)
  layersList: LayerInfo[];
  setLayersList: (layers: LayerInfo[]) => void;
  selectedLayerId: number;
  setSelectedLayerId: (id: number) => void;

  // Effects list
  effectsList: EffectInfo[];
  setEffectsList: (effects: EffectInfo[]) => void;
  toggleEffect: (id: string) => void;

  // Resizable layout state
  layoutState: LayoutState;
  setLayoutState: (layout: Partial<LayoutState>) => void;

  // Composition selection
  selectedCompId: number | null;
  setSelectedCompId: (id: number | null) => void;

  // Workspace mode
  activeWorkspace: WorkspaceMode;
  setActiveWorkspace: (mode: WorkspaceMode) => void;
  toggleWorkspace: () => void;

  // Astral Motion layout (persisted)
  astralLayout: AstralLayout;
  setAstralLayout: (patch: Partial<AstralLayout>) => void;
  resetAstralLayout: () => void;

  // Inspector panels
  activeInspectorTab: InspectorTab;
  setActiveInspectorTab: (tab: InspectorTab) => void;
  inspectorPanelsExpanded: Set<string>;
  toggleInspectorPanel: (id: string) => void;

  // Timeline panels
  activeTimelineTab: TimelineTab;
  setActiveTimelineTab: (tab: TimelineTab) => void;
  timelineTabsExpanded: Set<string>;
  toggleTimelineTab: (id: string) => void;

  // Graph editor
  graphMode: GraphMode;
  setGraphMode: (mode: GraphMode) => void;

  // Playback transport
  currentTime: number;
  setCurrentTime: (time: number | ((prev: number) => number)) => void;
  duration: number;
  setDuration: (duration: number) => void;
  zoom: number;
  setZoom: (zoom: number) => void;

  currentFrame: number;
  setCurrentFrame: (frame: number) => void;
  setTimecode: (frame: number) => void; // alias
  isPlaying: boolean;
  setIsPlaying: (playing: boolean) => void;
  playbackRate: number;
  setPlaybackRate: (rate: number) => void;

  // Snap
  snappingEnabled: boolean;
  toggleSnapping: () => void;

  // Timeline mode badge (AE/Premiere/Resolve styling)
  timelineMode: 'ae' | 'premiere' | 'resolve';
  setTimelineMode: (mode: 'ae' | 'premiere' | 'resolve') => void;

  // Panel collapse states (persisted)
  collapsedPanels: Set<string>;
  togglePanelCollapse: (id: string) => void;

  // Modals
  activeModal: 'tts' | 'storyboard' | 'export' | null;
  setActiveModal: (modal: 'tts' | 'storyboard' | 'export' | null) => void;
}

export const useWorkspaceStore = create<WorkspaceState>()(
  persist(
    (set, get) => ({
      activeProject: { id: 1, name: 'Deep Space Sequence' },
      setActiveProject: (project) => set({ activeProject: project }),

      layersList: [
        { id: 1, name: 'Camera Layer 1 (Active 3D)', type: 'camera', active: true, is3D: true },
        { id: 2, name: 'Point Light 1', type: 'light', active: true, is3D: true },
        { id: 3, name: 'Text Layer ("DEEP SPACE SUITE")', type: 'text', active: true, is3D: true },
        { id: 4, name: 'Shape Layer (Nebula Ring)', type: 'shape', active: true, is3D: true },
        { id: 5, name: 'Adjustment Layer (Grade)', type: 'adjustment', active: true, is3D: true },
        { id: 6, name: 'Video Footage (1_DeepSpace_Main.mov)', type: 'video', active: true, is3D: true },
        { id: 7, name: 'Audio Layer (ambient_space.wav)', type: 'audio', active: true, is3D: false },
        { id: 8, name: 'Null Object 1', type: 'null', active: true, is3D: true },
      ],
      setLayersList: (layers) => set({ layersList: layers }),
      selectedLayerId: 3,
      setSelectedLayerId: (id) => set({ selectedLayerId: id }),

      effectsList: [
        { id: 'fx1', name: 'Deep Space Glow', category: 'Stylize', active: true, intensity: 75 },
        { id: 'fx2', name: 'Nebula Chromatic Aberration', category: 'Distort', active: false, split: 12 },
        { id: 'fx3', name: 'Cinematic Film Grain', category: 'Noise & Grain', active: true, amount: 24 },
        { id: 'fx4', name: 'Starfield Lens Blur', category: 'Blur & Sharpen', active: false, radius: 15 },
        { id: 'fx5', name: 'Phoenix Color Grading LUT', category: 'Color Correction', active: true, contrast: 18 },
      ],
      setEffectsList: (effects) => set({ effectsList: effects }),
      toggleEffect: (id) =>
        set((s) => ({
          effectsList: s.effectsList.map((fx) => (fx.id === id ? { ...fx, active: !fx.active } : fx)),
        })),

      layoutState: {
        binWidth: defaultLayoutConfig?.layout?.binWidth ?? 215,
        propsWidth: defaultLayoutConfig?.layout?.propsWidth ?? 265,
        timelineHeight: defaultLayoutConfig?.layout?.timelineHeight ?? 280,
      },
      setLayoutState: (layout) =>
        set((s) => ({
          layoutState: { ...s.layoutState, ...layout },
        })),

      currentTime: 4.2,
      setCurrentTime: (time) =>
        set((s) => {
          const newTime = typeof time === 'function' ? time(s.currentTime) : time;
          return { currentTime: Math.max(0, newTime), currentFrame: Math.floor(newTime * 30) };
        }),
      duration: 10.0,
      setDuration: (duration) => set({ duration }),
      zoom: 1.0,
      setZoom: (zoom) => set({ zoom }),

      selectedCompId: null,
      setSelectedCompId: (id) => set({ selectedCompId: id }),

      activeWorkspace: 'crimson',
      setActiveWorkspace: (mode) => set({ activeWorkspace: mode }),
      toggleWorkspace: () =>
        set((s) => {
          const order: WorkspaceMode[] = ['cosmic', 'crimson', 'astral'];
          const i = order.indexOf(s.activeWorkspace);
          return { activeWorkspace: order[(i + 1) % order.length] };
        }),

      astralLayout: DEFAULT_ASTRAL_LAYOUT,
      setAstralLayout: (patch) => set((s) => ({ astralLayout: { ...s.astralLayout, ...patch } })),
      resetAstralLayout: () => set({ astralLayout: DEFAULT_ASTRAL_LAYOUT }),

      activeInspectorTab: 'properties',
      setActiveInspectorTab: (tab) => set({ activeInspectorTab: tab }),
      inspectorPanelsExpanded: new Set(),
      toggleInspectorPanel: (id) =>
        set((s) => {
          const next = new Set(s.inspectorPanelsExpanded);
          if (next.has(id)) next.delete(id); else next.add(id);
          return { inspectorPanelsExpanded: next };
        }),

      activeTimelineTab: 'timeline',
      setActiveTimelineTab: (tab) => set({ activeTimelineTab: tab }),
      timelineTabsExpanded: new Set(),
      toggleTimelineTab: (id) =>
        set((s) => {
          const next = new Set(s.timelineTabsExpanded);
          if (next.has(id)) next.delete(id); else next.add(id);
          return { timelineTabsExpanded: next };
        }),

      graphMode: 'value',
      setGraphMode: (mode) => set({ graphMode: mode }),

      currentFrame: 348,
      setCurrentFrame: (frame) => set({ currentFrame: Math.max(0, frame) }),
      setTimecode: (frame) => set({ currentFrame: Math.max(0, frame) }), // alias for TimelineShell
      isPlaying: false,
      setIsPlaying: (playing) => set({ isPlaying: playing }),
      playbackRate: 24,
      setPlaybackRate: (rate) => set({ playbackRate: rate }),

      snappingEnabled: true,
      toggleSnapping: () => set((s) => ({ snappingEnabled: !s.snappingEnabled })),

      timelineMode: 'premiere',
      setTimelineMode: (mode) => set({ timelineMode: mode }),

      collapsedPanels: new Set(['']),
      togglePanelCollapse: (id) =>
        set((s) => {
          const next = new Set(s.collapsedPanels);
          if (id && next.has(id)) next.delete(id); else if (id) next.add(id);
          return { collapsedPanels: next };
        }),

      activeModal: null,
      setActiveModal: (modal) => set({ activeModal: modal }),
    }),
    {
      name: 'cosmic-nix-workspace',
      partialize: (state) => ({
        activeWorkspace: state.activeWorkspace,
        activeInspectorTab: state.activeInspectorTab,
        activeTimelineTab: state.activeTimelineTab,
        graphMode: state.graphMode,
        timelineMode: state.timelineMode,
        snappingEnabled: state.snappingEnabled,
        collapsedPanels: state.collapsedPanels,
        astralLayout: state.astralLayout,
      }),
    }
  )
);

/* ── Helper: convert seconds ↔ timecode (Cosmic Nix standard) ─────── */
export function formatTimecode(sec: number): string {
  const totalFrames = Math.floor(sec * 30);
  const mins = Math.floor((totalFrames % 108000) / 1800);
  const secs = Math.floor((totalFrames % 1800) / 30);
  const frames = totalFrames % 30;
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

/* ── Helper: convert frame ↔ timecode ──────────────────────────── */
export function frameToTimecode(frame: number, fps: number): string {
  const totalFrames = Math.floor(frame);
  const ff = Math.max(0, totalFrames % fps);
  const totalSeconds = Math.floor(totalFrames / fps);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}:${String(ff).padStart(2, '0')}`;
}

export function timecodeToFrame(tc: string, fps: number): number {
  const parts = tc.split(':').map(Number);
  if (parts.length !== 3) return 0;
  const [mins, secs, ff] = parts;
  return mins * 60 * fps + secs * fps + ff;
}
