import { create } from 'zustand';

/* ── Selection State ───────────────────────────────────────────────
   Tracks the currently selected object in the workspace.
   Drives the contextual inspector — only relevant properties
   are shown based on the selected object type.
   ────────────────────────────────────────────────────────────────── */

export type SelectionType =
  | 'none'
  | 'project'
  | 'composition'
  | 'layer'
  | 'text-layer'
  | 'shape-layer'
  | 'camera'
  | 'light'
  | 'audio-layer'
  | 'video-layer'
  | 'effect'
  | 'keyframe'
  | 'mask'
  | 'marker'
  | 'clip'
  | 'transition'
  | 'render-job';

export interface Selection {
  type: SelectionType;
  id: number | null;
  name: string;
  parentId?: number | null;
  metadata?: Record<string, unknown>;
}

interface SelectionState {
  current: Selection;
  history: Selection[];
  setSelection: (sel: Selection) => void;
  clearSelection: () => void;
  goBack: () => void;
}

export const useSelectionStore = create<SelectionState>()((set, get) => ({
  current: { type: 'none', id: null, name: '' },
  history: [],

  setSelection: (sel) =>
    set((s) => ({
      current: sel,
      history: [...s.history.slice(-19), s.current],
    })),

  clearSelection: () =>
    set({ current: { type: 'none', id: null, name: '' } }),

  goBack: () =>
    set((s) => {
      const prev = s.history[s.history.length - 1];
      return {
        current: prev ?? { type: 'none', id: null, name: '' },
        history: s.history.slice(0, -1),
      };
    }),
}));
