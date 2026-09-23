// ============================================================
// XState Editor Machine — playback/workflow state machine
// ============================================================

import { createMachine, assign } from 'xstate';

// Helper to silence xstate v4 assign type inference issues
// eslint-disable-next-line @typescript-eslint/no-explicit-any
const TAssign = assign as any;

export type EditorMachineEvent =
  | { type: 'PROJECT_LOAD' }
  | { type: 'PROJECT_UNLOAD' }
  | { type: 'PLAY' }
  | { type: 'PAUSE' }
  | { type: 'STOP' }
  | { type: 'SEEK'; time: number }
  | { type: 'TOGGLE_PANEL'; panel: string }
  | { type: 'TOGGLE_TOOL'; tool: string }
  | { type: 'NODE_SELECT'; id: string }
  | { type: 'NODE_DESELECT'; id: string }
  | { type: 'RENDER_START' }
  | { type: 'RENDER_PROGRESS'; progress: number }
  | { type: 'RENDER_COMPLETE' }
  | { type: 'EXPORT_START' }
  | { type: 'EXPORT_PROGRESS'; progress: number }
  | { type: 'EXPORT_COMPLETE' }
  | { type: 'AI_START' }
  | { type: 'AI_COMPLETE' }
  | { type: 'ERROR'; message: string }
  | { type: 'RESET' };

export type EditorMachineContext = {
  projectId: string | null;
  projectName: string;
  currentTime: number;
  duration: number;
  fps: number;
  selectedNodeIds: string[];
  activeTool: string;
  activePanel: string | null;
  isPlaying: boolean;
  volume: number;
  zoom: number;
  panX: number;
  panY: number;
  exportProgress: number;
  aiRunning: boolean;
  error: string | null;
  notifications: Array<{ id: string; message: string; type: 'info' | 'success' | 'warning' | 'error'; timestamp: number }>;
};

const editorMachine = createMachine({
  id: 'editor',
  initial: 'idle',
  context: {
    projectId: null,
    projectName: 'Untitled Project',
    currentTime: 0,
    duration: 0,
    fps: 24,
    selectedNodeIds: [] as string[],
    activeTool: 'select',
    activePanel: null,
    isPlaying: false,
    volume: 1,
    zoom: 1,
    panX: 0,
    panY: 0,
    exportProgress: 0,
    aiRunning: false,
    error: null,
    notifications: [] as Array<{ id: string; message: string; type: 'info' | 'success' | 'warning' | 'error'; timestamp: number }>,
  },
  states: {
    idle: {
      on: {
        PROJECT_LOAD: {
          actions: assign({
            projectId: () => 'loaded',
            projectName: () => 'Loaded Project',
          }),
        },
        PLAY: { target: 'playing' },
        RENDER_START: { target: 'rendering' },
        EXPORT_START: { target: 'exporting' },
        AI_START: { target: 'aiProcessing' },
        TOGGLE_PANEL: {
          actions: TAssign({
            activePanel: (context: EditorMachineContext, event: EditorMachineEvent) => {
              if (event.type !== 'TOGGLE_PANEL') return context.activePanel;
              const panel = event.panel as string;
              return context.activePanel === panel ? null : panel;
            },
          }),
        },
        NODE_SELECT: {
          actions: TAssign({
            selectedNodeIds: (ctx: EditorMachineContext, evt: EditorMachineEvent) => {
              if (evt.type !== 'NODE_SELECT') return ctx.selectedNodeIds;
              const id = evt.id as string;
              return ctx.selectedNodeIds.includes(id)
                ? ctx.selectedNodeIds.filter((nid) => nid !== id)
                : [...ctx.selectedNodeIds, id];
            },
          }),
        },
      },
    },
    playing: {
      on: {
        PAUSE: { target: 'idle' },
        STOP: { target: 'idle', actions: assign({ currentTime: 0 }) },
        SEEK: {
          actions: TAssign({
            currentTime: (ctx: EditorMachineContext, evt: EditorMachineEvent) => {
              if (evt.type !== 'SEEK') return ctx.currentTime;
              return evt.time as number;
            },
          }),
        },
        RENDER_START: { target: 'rendering' },
        EXPORT_START: { target: 'exporting' },
      },
    },
    exporting: {
      on: {
        EXPORT_PROGRESS: {
          actions: TAssign({
            exportProgress: (ctx: EditorMachineContext, evt: EditorMachineEvent) => {
              if (evt.type !== 'EXPORT_PROGRESS') return ctx.exportProgress;
              return evt.progress as number;
            },
          }),
        },
        EXPORT_COMPLETE: {
          target: 'idle',
          actions: assign({ exportProgress: 0 }),
        },
        RESET: { target: 'idle' },
      },
    },
    rendering: {
      on: {
        RENDER_PROGRESS: {
          actions: TAssign({
            exportProgress: (ctx: EditorMachineContext, evt: EditorMachineEvent) => {
              if (evt.type !== 'RENDER_PROGRESS') return ctx.exportProgress;
              return evt.progress as number;
            },
          }),
        },
        RENDER_COMPLETE: {
          target: 'idle',
          actions: assign({ exportProgress: 0 }),
        },
        RESET: { target: 'idle' },
      },
    },
    aiProcessing: {
      on: {
        AI_COMPLETE: {
          target: 'idle',
          actions: assign({ aiRunning: false }),
        },
        RESET: { target: 'idle' },
      },
    },
    error: {
      entry: assign({
        error: (ctx: EditorMachineContext, evt: EditorMachineEvent) => {
          if (evt.type !== 'ERROR') return ctx.error;
          return evt.message as string;
        },
      }),
      on: {
        RESET: {
          target: 'idle',
          actions: assign({ error: null }),
        },
      },
    },
  },
});

export { editorMachine };
// Aliases kept for backward compat with existing imports
export type { EditorMachineEvent as EditorMachineEvent_Alias, EditorMachineContext as EditorMachineContext_Alias };
