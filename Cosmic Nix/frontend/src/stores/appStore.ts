import { create } from 'zustand';

interface AppStoreState {
  project: {
    id: string;
    name: string;
    path: string;
    composition: any;
    lastModified: number;
  };
  timeline: {
    currentTime: number;
    playbackRate: number;
    zoom: number;
    selectedClips: any[];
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
    selectedLayer: any;
    properties: Record<string, any>;
  };
  preferences: {
    theme: string;
    fontScale: number;
    autoSave: boolean;
  };
  setProject: (project: AppStoreState['project']) => void;
  setComposition: (composition: any) => void;
  addLayer: (layer: any) => void;
  setCurrentTime: (time: number) => void;
  togglePlay: () => void;
  setTool: (tool: string) => void;
  togglePanel: (panel: string, visible: boolean) => void;
  setSelectedLayer: (layer: any) => void;
  setPreference: (key: string, value: any) => void;
}

const useAppStore = create<AppStoreState>((set, get) => ({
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
  // Actions
  setProject: (project) => set({ project }),
  setComposition: (composition) => set(state => ({
    project: { ...state.project, composition }
  })),
  addLayer: (layer) => set(state => {
    if (!state.project.composition) {
      state.project.composition = {
        id: 'comp1',
        name: 'Composition 1',
        width: 1920,
        height: 1080,
        frameRate: 24,
        duration: 10,
        layers: [],
      };
    }
    state.project.composition.layers.push(layer);
    return state;
  }),
  setCurrentTime: (time) => set(state => ({
    timeline: { ...state.timeline, currentTime: time, playheadPosition: time }
  })),
  togglePlay: () => set(state => ({
    playback: { ...state.playback, isPlaying: !state.playback.isPlaying }
  })),
  setTool: (tool) => set(state => ({
    tools: { ...state.tools, activeTool: tool }
  })),
  togglePanel: (panel, visible) => set(state => ({
    panels: {
      ...state.panels,
      visible: { ...state.panels.visible, [panel]: visible },
      layout: { ...state.panels.layout, [panel]: visible }
    }
  })),
  setSelectedLayer: (layer) => set(state => ({
    properties: { ...state.properties, selectedLayer: layer }
  })),
  setPreference: (key, value) => set(state => ({
    preferences: { ...state.preferences, [key]: value }
  })),
}));

export { useAppStore };
