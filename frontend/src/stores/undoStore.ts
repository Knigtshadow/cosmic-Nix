/**
 * Undo/Redo Zustand Store
 *
 * Ported from D:/AI learn/09 - Undo Redo System/undo-engine.js
 * Phase 9 — Undo/Redo System
 *
 * Integrates with Zustand for state management in the React app.
 * Provides action factories for timeline operations:
 * clipMove, clipTrim, clipSplit, clipDelete, markerAdd, markerRemove
 */

import { create } from 'zustand';
import { useAppStore } from '../stores/appStore.ts';

export type ActionCategory =
  | 'clipMove'
  | 'clipTrim'
  | 'clipSplit'
  | 'clipDelete'
  | 'markerAdd'
  | 'markerRemove'
  | 'keyframeAdd'
  | 'keyframeRemove';

export interface UndoAction {
  id: string;
  timestamp: number;
  description: string;
  category: ActionCategory;
  undo: () => void;
  redo: () => void;
}

export interface UndoRedoState {
  undoStack: UndoAction[];
  redoStack: UndoAction[];
  maxHistory: number;
}

export interface UndoRedoStore extends UndoRedoState {
  push: (action: Omit<UndoAction, 'id' | 'timestamp'>) => string;
  undo: () => UndoAction | null;
  redo: () => UndoAction | null;
  clear: () => void;
  canUndo: () => boolean;
  canRedo: () => boolean;
  getLastUndoDescription: () => string;
  getLastRedoDescription: () => string;
  getUndoCount: () => number;
  getRedoCount: () => number;
  peekUndo: () => UndoAction | null;
  peekRedo: () => UndoAction | null;
  setMaxHistory: (n: number) => void;
}

let _actionIdCounter = 0;

export const useUndoRedoStore = create<UndoRedoStore>((set, get) => ({
  undoStack: [],
  redoStack: [],
  maxHistory: 100,

  push: (actionData) => {
    const action: UndoAction = {
      ...actionData,
      id: `action_${++_actionIdCounter}`,
      timestamp: Date.now(),
    };

    // Clear redo stack when new action is performed
    get().redoStack = [];
    const newUndoStack = [...get().undoStack, action];

    // Enforce max size
    const max = get().maxHistory;
    if (newUndoStack.length > max) {
      newUndoStack.shift();
    }

    set({
      undoStack: newUndoStack,
      redoStack: [],
    });

    return action.id;
  },

  undo: () => {
    const { undoStack, redoStack } = get();
    if (undoStack.length === 0) return null;

    const action = undoStack[undoStack.length - 1];
    const newUndoStack = undoStack.slice(0, -1);
    const newRedoStack = [...redoStack, action];

    // Enforce max size on redo
    const max = get().maxHistory;
    if (newRedoStack.length > max) newRedoStack.shift();

    action.undo();

    set({
      undoStack: newUndoStack,
      redoStack: newRedoStack,
    });

    return action;
  },

  redo: () => {
    const { undoStack, redoStack } = get();
    if (redoStack.length === 0) return null;

    const action = redoStack[redoStack.length - 1];
    const newRedoStack = redoStack.slice(0, -1);
    const newUndoStack = [...undoStack, action];

    const max = get().maxHistory;
    if (newUndoStack.length > max) newUndoStack.shift();

    action.redo();

    set({
      undoStack: newUndoStack,
      redoStack: newRedoStack,
    });

    return action;
  },

  clear: () => {
    _actionIdCounter = 0;
    set({ undoStack: [], redoStack: [] });
  },

  canUndo: () => get().undoStack.length > 0,
  canRedo: () => get().redoStack.length > 0,

  getLastUndoDescription: () => {
    const { undoStack } = get();
    if (undoStack.length === 0) return '';
    return undoStack[undoStack.length - 1].description || '';
  },

  getLastRedoDescription: () => {
    const { redoStack } = get();
    if (redoStack.length === 0) return '';
    return redoStack[redoStack.length - 1].description || '';
  },

  getUndoCount: () => get().undoStack.length,
  getRedoCount: () => get().redoStack.length,

  peekUndo: () => {
    const { undoStack } = get();
    return undoStack.length > 0 ? undoStack[undoStack.length - 1] : null;
  },

  peekRedo: () => {
    const { redoStack } = get();
    return redoStack.length > 0 ? redoStack[redoStack.length - 1] : null;
  },

  setMaxHistory: (n: number) => set({ maxHistory: n }),
}));

// ── Action Factories ─────────────────────────────────────────────
// These create undo/redo actions that operate on the app store.

export interface ClipData {
  id: string;
  trackId: string;
  name: string;
  type: 'video' | 'audio' | 'text' | 'image';
  startFrame: number;
  durationFrames: number;
  inPoint?: number;
  outPoint?: number;
  source?: string;
  metadata?: Record<string, unknown>;
  color?: string;
}

/**
 * Create a clip move action.
 * Stores old/new position and track for undo/redo.
 */
export const createClipMoveAction = (
  clipId: string,
  oldStart: number,
  oldTrackId: string,
  newStart: number,
  newTrackId: string
): Omit<UndoAction, 'id' | 'timestamp'> => ({
  description: 'Move clip',
  category: 'clipMove',
  undo: () => {
    useAppStore.getState().moveClip(clipId, oldStart, oldTrackId);
  },
  redo: () => {
    useAppStore.getState().moveClip(clipId, newStart, newTrackId);
  },
});

/**
 * Create a clip trim action.
 */
export const createClipTrimAction = (
  clipId: string,
  oldStart: number,
  oldDuration: number,
  newStart: number,
  newDuration: number
): Omit<UndoAction, 'id' | 'timestamp'> => ({
  description: 'Trim clip',
  category: 'clipTrim',
  undo: () => {
    useAppStore.getState().trimClip(clipId, oldStart, oldDuration);
  },
  redo: () => {
    useAppStore.getState().trimClip(clipId, newStart, newDuration);
  },
});

/**
 * Create a clip split action.
 */
export const createClipSplitAction = (
  originalClip: ClipData,
  newClip: ClipData,
  splitPoint: number
): Omit<UndoAction, 'id' | 'timestamp'> => ({
  description: 'Split clip',
  category: 'clipSplit',
  undo: () => {
    useAppStore.getState().removeClip(newClip.id);
    useAppStore.getState().updateClip(originalClip.id, {
      startFrame: originalClip.startFrame,
      durationFrames: originalClip.durationFrames,
    });
  },
  redo: () => {
    useAppStore.getState().updateClip(originalClip.id, {
      startFrame: originalClip.startFrame,
      durationFrames: splitPoint - originalClip.startFrame,
    });
    useAppStore.getState().addClip(newClip);
  },
});

/**
 * Create a clip delete action.
 */
export const createClipDeleteAction = (
  deletedClips: ClipData[]
): Omit<UndoAction, 'id' | 'timestamp'> => ({
  description: 'Delete clips',
  category: 'clipDelete',
  undo: () => {
    deletedClips.forEach((clip) => useAppStore.getState().addClip(clip));
  },
  redo: () => {
    deletedClips.forEach((clip) => useAppStore.getState().removeClip(clip.id));
  },
});

/**
 * Create a marker add/remove action.
 */
export const createMarkerAction = (
  marker: { id: string; frame: number; name: string; color: string },
  isAdd: boolean
): Omit<UndoAction, 'id' | 'timestamp'> => ({
  description: isAdd ? 'Add marker' : 'Remove marker',
  category: isAdd ? 'markerAdd' : 'markerRemove',
  undo: () => {
    if (isAdd) {
      useAppStore.getState().removeMarker(marker.id);
    } else {
      useAppStore.getState().addMarker(marker);
    }
  },
  redo: () => {
    if (isAdd) {
      useAppStore.getState().addMarker(marker);
    } else {
      useAppStore.getState().removeMarker(marker.id);
    }
  },
});

// ── Keyboard Shortcut Hook ────────────────────────────────────────

import { useEffect, useCallback } from 'react';
import { showToast } from '../utils/toast.ts';

/**
 * React hook to set up undo/redo keyboard shortcuts (Ctrl+Z / Ctrl+Y)
 */
export const useUndoRedoShortcuts = (): void => {
  const undo = useUndoRedoStore((s) => s.undo);
  const redo = useUndoRedoStore((s) => s.redo);

  const handleKeydown = useCallback(
    (e: KeyboardEvent) => {
      if (e.target instanceof HTMLElement && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;

      // Ctrl+Z: Undo
      if ((e.ctrlKey || e.metaKey) && e.key === 'z' && !e.shiftKey) {
        e.preventDefault();
        const action = undo();
        if (action) {
          showToast('Undone: ' + action.description, 'info');
        } else {
          showToast('Nothing to undo', 'info');
        }
      }

      // Ctrl+Y or Ctrl+Shift+Z: Redo
      if (
        (e.ctrlKey || e.metaKey) &&
        (e.key === 'y' || (e.shiftKey && e.key === 'z'))
      ) {
        e.preventDefault();
        const action = redo();
        if (action) {
          showToast('Redone: ' + action.description, 'info');
        } else {
          showToast('Nothing to redo', 'info');
        }
      }
    },
    [undo, redo]
  );

  useEffect(() => {
    window.addEventListener('keydown', handleKeydown);
    return () => window.removeEventListener('keydown', handleKeydown);
  }, [handleKeydown]);
};
