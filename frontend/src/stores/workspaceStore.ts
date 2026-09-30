import { create } from 'zustand';
import { persist } from 'zustand/middleware';

/* ── Workspace State ───────────────────────────────────────────────
   Controls: active workspace (cosmic/crimson), panel tab selection,
   panel collapse states, inspector + timeline tab indices.
   Per architecture: Zustand is PRIMARY application state.
   ────────────────────────────────────────────────────────────────── */

export type WorkspaceMode = 'cosmic' | 'crimson';
export type InspectorTab = 'properties' | 'effects' | 'controls' | 'masks' | 'compositing' | 'animation';
export type TimelineTab = 'timeline' | 'graph' | 'keys' | 'markers';
export type GraphMode = 'value' | 'speed';
export type Project = { id: number; name: string };

interface WorkspaceState {
  // Project
  activeProject: Project | null;
  setActiveProject: (project: Project | null) => void;

  // Workspace mode
  activeWorkspace: WorkspaceMode;
  setActiveWorkspace: (mode: WorkspaceMode) => void;
  toggleWorkspace: () => void;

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

      activeWorkspace: 'crimson',
      setActiveWorkspace: (mode) => set({ activeWorkspace: mode }),
      toggleWorkspace: () => set((s) => ({ activeWorkspace: s.activeWorkspace === 'cosmic' ? 'crimson' : 'cosmic' })),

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
      }),
    }
  )
);

/* ── Helper: convert frame ↔ timecode ──────────────────────────── */
export function frameToTimecode(frame: number, fps: number): string {
  const totalSeconds = Math.floor(frame / fps);
  const ff = Math.max(0, frame % fps);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  return `00:${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}:${String(ff).padStart(2, '0')}`;
}

export function timecodeToFrame(tc: string, fps: number): number {
  const parts = tc.split(':').map(Number);
  if (parts.length !== 4) return 0;
  const [, mins, secs, ff] = parts;
  return mins * 60 * fps + secs * fps + ff;
}
