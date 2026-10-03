import { describe, it, expect, beforeEach } from 'vitest';
import { useUndoRedoStore, createClipMoveAction, createClipTrimAction, createMarkerAction } from '../stores/undoStore.ts';
import { useAppStore } from '../stores/appStore.ts';

describe('UndoRedoStore', () => {
  beforeEach(() => {
    useUndoRedoStore.getState().clear();
    useAppStore.setState({
      timelineTracks: [
        { id: 't1', name: 'V1', type: 'video', index: 0, muted: false, locked: false, clips: [] },
        { id: 't2', name: 'A1', type: 'audio', index: 1, muted: false, locked: false, clips: [] },
      ],
      timelineClips: [],
      markers: [],
    });
  });

  it('should start with empty stacks', () => {
    const state = useUndoRedoStore.getState();
    expect(state.undoStack).toHaveLength(0);
    expect(state.redoStack).toHaveLength(0);
  });

  it('should push actions onto undo stack', () => {
    const action = createClipMoveAction('clip1', 0, 't1', 100, 't2');
    useUndoRedoStore.getState().push(action);
    expect(useUndoRedoStore.getState().undoStack).toHaveLength(1);
  });

  it('should clear redo stack on new action', () => {
    const action1 = createClipMoveAction('clip1', 0, 't1', 100, 't2');
    useUndoRedoStore.getState().push(action1);
    useUndoRedoStore.getState().undo();
    expect(useUndoRedoStore.getState().redoStack).toHaveLength(1);

    const action2 = createClipMoveAction('clip2', 0, 't1', 200, 't2');
    useUndoRedoStore.getState().push(action2);
    expect(useUndoRedoStore.getState().redoStack).toHaveLength(0);
  });

  it('should undo and redo correctly', () => {
    const action = createClipMoveAction('clip1', 0, 't1', 100, 't2');
    useUndoRedoStore.getState().push(action);

    const undone = useUndoRedoStore.getState().undo();
    expect(undone).not.toBeNull();
    expect(undone!.description).toBe('Move clip');

    const redone = useUndoRedoStore.getState().redo();
    expect(redone).not.toBeNull();
    expect(redone!.description).toBe('Move clip');
  });

  it('should respect max history limit', () => {
    useUndoRedoStore.getState().setMaxHistory(3);
    for (let i = 0; i < 5; i++) {
      const action = createClipMoveAction(`clip${i}`, 0, 't1', i * 100, 't2');
      useUndoRedoStore.getState().push(action);
    }
    expect(useUndoRedoStore.getState().undoStack).toHaveLength(3);
  });

  it('should report canUndo and canRedo correctly', () => {
    expect(useUndoRedoStore.getState().canUndo()).toBe(false);
    expect(useUndoRedoStore.getState().canRedo()).toBe(false);

    const action = createMarkerAction({ id: 'm1', frame: 100, name: 'Test', color: '#FFF' }, true);
    useUndoRedoStore.getState().push(action);
    expect(useUndoRedoStore.getState().canUndo()).toBe(true);
    expect(useUndoRedoStore.getState().canRedo()).toBe(false);

    useUndoRedoStore.getState().undo();
    expect(useUndoRedoStore.getState().canUndo()).toBe(false);
    expect(useUndoRedoStore.getState().canRedo()).toBe(true);
  });

  it('should clear all history', () => {
    const action = createClipMoveAction('clip1', 0, 't1', 100, 't2');
    useUndoRedoStore.getState().push(action);
    useUndoRedoStore.getState().clear();
    expect(useUndoRedoStore.getState().undoStack).toHaveLength(0);
    expect(useUndoRedoStore.getState().redoStack).toHaveLength(0);
  });
});
