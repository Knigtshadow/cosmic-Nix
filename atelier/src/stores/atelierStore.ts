import { create } from 'zustand';

/* ── Cosmic Nix v5.0 — Atelier UI Studio Store ────────────────────────────
   Figma-style Independent Interface Editing & Responsive Design Engine.
   Runs in an independent process/window. Emits clean, validated responsive
   layout tokens to `frontend/src/config/layoutConfig.json` upon save.
   ────────────────────────────────────────────────────────────────────────── */

export type AtelierTool =
  | 'select'
  | 'frame'
  | 'button'
  | 'text'
  | 'input'
  | 'slider'
  | 'waveform'
  | 'badge'
  | 'card';

export type BackendApiMethod = 'GET' | 'POST' | 'PUT' | 'DELETE' | 'WS';

export type DevicePreset = 'desktop-1080p' | 'ultrawide' | 'mobile' | 'tablet';

export interface AtelierElement {
  id: string;
  name: string;
  type: 'frame' | 'button' | 'text' | 'input' | 'slider' | 'waveform' | 'badge' | 'card';
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  fill: string;
  stroke: string;
  strokeWidth: number;
  borderRadius: number;
  opacity: number;
  boxShadow?: string;
  // Typography
  textContent?: string;
  fontSize?: number;
  fontWeight?: string;
  textColor?: string;
  textAlign?: 'left' | 'center' | 'right';
  fontFamily?: 'sans' | 'mono';
  // Backend Mapping Specification
  backendEndpoint?: string;
  backendMethod?: BackendApiMethod;
  backendPayloadDesc?: string;
  // Layout token mapping (if element maps to a core UI token)
  tokenBinding?: 'binWidth' | 'propsWidth' | 'timelineHeight' | 'headerHeight' | 'accentColor' | null;
  // Children / nesting
  parentId?: string | null;
  locked?: boolean;
  visible?: boolean;
}

export interface AtelierTemplate {
  id: string;
  name: string;
  description: string;
  elements: AtelierElement[];
}

export const ATELIER_PRESET_TEMPLATES: AtelierTemplate[] = [
  {
    id: 'studio-layout',
    name: 'Cosmic Nix Studio Master Frame (1600x900)',
    description: 'Complete high-resolution desktop layout: Header, Bin, Preview, Inspector, Timeline.',
    elements: [
      {
        id: 'frame-root',
        name: 'Master App Shell Frame',
        type: 'frame',
        x: 40,
        y: 40,
        width: 1400,
        height: 820,
        fill: '#0b0d13',
        stroke: '#242933',
        strokeWidth: 1,
        borderRadius: 8,
        opacity: 1,
        boxShadow: '0 20px 50px rgba(0,0,0,0.6)',
        parentId: null,
      },
      {
        id: 'header-bar',
        name: 'Global Header Bar (34px)',
        type: 'frame',
        x: 40,
        y: 40,
        width: 1400,
        height: 34,
        fill: '#07090e',
        stroke: '#1e2430',
        strokeWidth: 1,
        borderRadius: 0,
        opacity: 1,
        parentId: 'frame-root',
        tokenBinding: 'headerHeight',
        backendEndpoint: '/api/projects/current',
        backendMethod: 'GET',
        backendPayloadDesc: 'Syncs active project metadata & auto-save state',
      },
      {
        id: 'project-bin-panel',
        name: 'Project Data Bin (Left: 215px)',
        type: 'frame',
        x: 40,
        y: 74,
        width: 215,
        height: 466,
        fill: '#0e121a',
        stroke: '#1e2430',
        strokeWidth: 1,
        borderRadius: 0,
        opacity: 1,
        parentId: 'frame-root',
        tokenBinding: 'binWidth',
        backendEndpoint: '/api/media/import',
        backendMethod: 'POST',
        backendPayloadDesc: 'Uploads and catalogues audio/video/image assets',
      },
      {
        id: 'preview-monitor',
        name: '4K Motion Preview Canvas',
        type: 'frame',
        x: 255,
        y: 74,
        width: 920,
        height: 466,
        fill: '#05070a',
        stroke: '#1e2430',
        strokeWidth: 1,
        borderRadius: 0,
        opacity: 1,
        parentId: 'frame-root',
        backendEndpoint: '/api/timeline/preview_frame',
        backendMethod: 'GET',
        backendPayloadDesc: 'Returns hardware accelerated WebGPU/Vulkan frame render',
      },
      {
        id: 'inspector-panel',
        name: 'Design & Modifiers Inspector (Right: 265px)',
        type: 'frame',
        x: 1175,
        y: 74,
        width: 265,
        height: 466,
        fill: '#0e121a',
        stroke: '#1e2430',
        strokeWidth: 1,
        borderRadius: 0,
        opacity: 1,
        parentId: 'frame-root',
        tokenBinding: 'propsWidth',
        backendEndpoint: '/api/layers/properties',
        backendMethod: 'PUT',
        backendPayloadDesc: 'Updates transform matrices, Bezier handles, and modifiers',
      },
      {
        id: 'crimson-timeline-panel',
        name: 'Crimson NLE Timeline & Curves (Bottom: 280px)',
        type: 'frame',
        x: 40,
        y: 540,
        width: 1400,
        height: 280,
        fill: '#0a0d14',
        stroke: '#1e2430',
        strokeWidth: 1,
        borderRadius: 0,
        opacity: 1,
        parentId: 'frame-root',
        tokenBinding: 'timelineHeight',
        backendEndpoint: '/api/timeline/evaluate',
        backendMethod: 'POST',
        backendPayloadDesc: 'C++ Native Bezier solver stream evaluation (>40M evals/sec)',
      },
      {
        id: 'btn-export-cta',
        name: 'Export CTA Button',
        type: 'button',
        x: 1320,
        y: 44,
        width: 100,
        height: 24,
        fill: '#6366f1',
        stroke: '#818cf8',
        strokeWidth: 1,
        borderRadius: 4,
        opacity: 1,
        textContent: 'Export MP4',
        fontSize: 10,
        fontWeight: 'bold',
        textColor: '#ffffff',
        fontFamily: 'sans',
        parentId: 'header-bar',
        tokenBinding: 'accentColor',
        backendEndpoint: '/api/render/queue',
        backendMethod: 'POST',
        backendPayloadDesc: 'Queues multithreaded ffmpeg/nvenc 4K export job',
      },
      {
        id: 'timeline-playhead-sample',
        name: 'Active Layer Row 1 (Text)',
        type: 'waveform',
        x: 260,
        y: 600,
        width: 900,
        height: 22,
        fill: '#1a2233',
        stroke: '#38bdf8',
        strokeWidth: 1,
        borderRadius: 3,
        opacity: 0.9,
        parentId: 'crimson-timeline-panel',
      },
    ],
  },
  {
    id: 'mobile-companion',
    name: 'Cosmic Remote Companion (390x844 iPhone)',
    description: 'Wireless mobile remote control for timeline scrubbing, cue points, and color grading.',
    elements: [
      {
        id: 'frame-mobile',
        name: 'iPhone 15 Pro Frame',
        type: 'frame',
        x: 100,
        y: 60,
        width: 390,
        height: 844,
        fill: '#080a0f',
        stroke: '#334155',
        strokeWidth: 2,
        borderRadius: 40,
        opacity: 1,
        boxShadow: '0 25px 60px rgba(0,0,0,0.8)',
        parentId: null,
      },
      {
        id: 'mobile-header',
        name: 'Mobile Status Bar',
        type: 'text',
        x: 120,
        y: 80,
        width: 350,
        height: 28,
        fill: 'transparent',
        stroke: 'transparent',
        strokeWidth: 0,
        borderRadius: 0,
        opacity: 1,
        textContent: 'COSMIC NIX REMOTE • CONNECTED',
        fontSize: 11,
        fontWeight: 'bold',
        textColor: '#38bdf8',
        fontFamily: 'mono',
        parentId: 'frame-mobile',
      },
      {
        id: 'mobile-jog-wheel',
        name: 'Tactile Jog Wheel & Transport',
        type: 'card',
        x: 130,
        y: 130,
        width: 330,
        height: 240,
        fill: '#111520',
        stroke: '#1e293b',
        strokeWidth: 1,
        borderRadius: 16,
        opacity: 1,
        parentId: 'frame-mobile',
        backendEndpoint: '/api/timeline/scrub',
        backendMethod: 'POST',
        backendPayloadDesc: 'Real-time WebSocket transport scrub stream',
      },
      {
        id: 'mobile-btn-play',
        name: 'Master Play/Pause Button',
        type: 'button',
        x: 170,
        y: 390,
        width: 250,
        height: 48,
        fill: '#6366f1',
        stroke: '#818cf8',
        strokeWidth: 1,
        borderRadius: 24,
        opacity: 1,
        textContent: 'PLAY / PAUSE (SPACE)',
        fontSize: 13,
        fontWeight: 'bold',
        textColor: '#ffffff',
        fontFamily: 'sans',
        parentId: 'frame-mobile',
      },
    ],
  },
];

interface AtelierState {
  // Canvas Viewport State
  canvasPan: { x: number; y: number };
  setCanvasPan: (pan: { x: number; y: number } | ((prev: { x: number; y: number }) => { x: number; y: number })) => void;
  canvasZoom: number;
  setCanvasZoom: (zoom: number | ((prev: number) => number)) => void;
  resetCanvasView: () => void;
  snapToGrid: boolean;
  setSnapToGrid: (snap: boolean) => void;
  gridSize: number;
  setGridSize: (size: number) => void;
  devicePreset: DevicePreset;
  setDevicePreset: (preset: DevicePreset) => void;

  // Tools & Modes
  activeTool: AtelierTool;
  setActiveTool: (tool: AtelierTool) => void;
  previewMode: boolean;
  setPreviewMode: (mode: boolean) => void;

  // Elements State
  elements: AtelierElement[];
  selectedElementId: string | null;
  selectElement: (id: string | null) => void;
  addElement: (type: AtelierElement['type'], x?: number, y?: number) => string;
  updateElement: (id: string, patch: Partial<AtelierElement>) => void;
  deleteElement: (id: string) => void;
  duplicateElement: (id: string) => void;
  reorderElement: (id: string, direction: 'up' | 'down') => void;

  // Layout Tokens & Core App Integration
  saveDesignToMainApp: () => Promise<{ success: boolean; message: string; payload?: unknown }>;

  // Templates & Import/Export
  loadTemplate: (templateId: string) => void;
  clearCanvas: () => void;
  exportDesignJson: () => string;
  importDesignJson: (json: string) => boolean;
}

export const useAtelierStore = create<AtelierState>((set, get) => ({
  canvasPan: { x: 40, y: 30 },
  setCanvasPan: (pan) =>
    set((s) => ({ canvasPan: typeof pan === 'function' ? pan(s.canvasPan) : pan })),
  canvasZoom: 0.85,
  setCanvasZoom: (zoom) =>
    set((s) => ({
      canvasZoom: Math.max(0.2, Math.min(3.0, typeof zoom === 'function' ? zoom(s.canvasZoom) : zoom)),
    })),
  resetCanvasView: () => set({ canvasPan: { x: 40, y: 30 }, canvasZoom: 0.85 }),
  snapToGrid: true,
  setSnapToGrid: (snapToGrid) => set({ snapToGrid }),
  gridSize: 10,
  setGridSize: (gridSize) => set({ gridSize }),
  devicePreset: 'desktop-1080p',
  setDevicePreset: (devicePreset) => set({ devicePreset }),

  activeTool: 'select',
  setActiveTool: (activeTool) => set({ activeTool }),
  previewMode: false,
  setPreviewMode: (previewMode) => set({ previewMode }),

  elements: ATELIER_PRESET_TEMPLATES[0].elements,
  selectedElementId: 'frame-root',

  selectElement: (id) => set({ selectedElementId: id }),

  addElement: (type, posX, posY) => {
    const s = get();
    const id = `${type}-${Date.now().toString(36).slice(-4)}`;
    const x = posX ?? 120 + s.elements.length * 15;
    const y = posY ?? 100 + s.elements.length * 15;

    let defaultEl: AtelierElement;
    switch (type) {
      case 'frame':
        defaultEl = {
          id,
          name: 'Frame Container',
          type: 'frame',
          x,
          y,
          width: 320,
          height: 220,
          fill: '#0e121a',
          stroke: '#242933',
          strokeWidth: 1,
          borderRadius: 6,
          opacity: 1,
          boxShadow: '0 4px 20px rgba(0,0,0,0.4)',
        };
        break;
      case 'button':
        defaultEl = {
          id,
          name: 'Primary Button',
          type: 'button',
          x,
          y,
          width: 120,
          height: 32,
          fill: '#6366f1',
          stroke: '#818cf8',
          strokeWidth: 1,
          borderRadius: 4,
          opacity: 1,
          textContent: 'Execute Action',
          fontSize: 11,
          fontWeight: 'bold',
          textColor: '#ffffff',
          fontFamily: 'sans',
          backendEndpoint: '/api/action',
          backendMethod: 'POST',
        };
        break;
      case 'text':
        defaultEl = {
          id,
          name: 'Typography Label',
          type: 'text',
          x,
          y,
          width: 180,
          height: 24,
          fill: 'transparent',
          stroke: 'transparent',
          strokeWidth: 0,
          borderRadius: 0,
          opacity: 1,
          textContent: 'Label String',
          fontSize: 12,
          fontWeight: 'normal',
          textColor: '#e2e8f0',
          fontFamily: 'sans',
        };
        break;
      case 'input':
        defaultEl = {
          id,
          name: 'Text Input Field',
          type: 'input',
          x,
          y,
          width: 200,
          height: 32,
          fill: '#07090e',
          stroke: '#242933',
          strokeWidth: 1,
          borderRadius: 4,
          opacity: 1,
          textContent: 'Search assets or nodes...',
          textColor: '#94a3b8',
        };
        break;
      case 'slider':
        defaultEl = {
          id,
          name: 'Parameter Slider',
          type: 'slider',
          x,
          y,
          width: 180,
          height: 28,
          fill: '#0b0e15',
          stroke: '#1e2430',
          strokeWidth: 1,
          borderRadius: 4,
          opacity: 1,
          textContent: 'Opacity: 100%',
        };
        break;
      case 'waveform':
        defaultEl = {
          id,
          name: 'Audio Waveform Strip',
          type: 'waveform',
          x,
          y,
          width: 280,
          height: 28,
          fill: '#0f1420',
          stroke: '#38bdf8',
          strokeWidth: 1,
          borderRadius: 4,
          opacity: 1,
        };
        break;
      default:
        defaultEl = {
          id,
          name: 'Card Widget',
          type: 'card',
          x,
          y,
          width: 260,
          height: 180,
          fill: '#11151f',
          stroke: '#232938',
          strokeWidth: 1,
          borderRadius: 6,
          opacity: 1,
        };
    }

    set((state) => ({
      elements: [...state.elements, defaultEl],
      selectedElementId: id,
    }));
    return id;
  },

  updateElement: (id, patch) =>
    set((s) => ({
      elements: s.elements.map((el) => (el.id === id ? { ...el, ...patch } : el)),
    })),

  deleteElement: (id) =>
    set((s) => ({
      elements: s.elements.filter((el) => el.id !== id && el.parentId !== id),
      selectedElementId: s.selectedElementId === id ? null : s.selectedElementId,
    })),

  duplicateElement: (id) => {
    const s = get();
    const target = s.elements.find((el) => el.id === id);
    if (!target) return;
    const newId = `${target.id}-copy-${Date.now().toString(36).slice(-3)}`;
    const duplicate: AtelierElement = {
      ...target,
      id: newId,
      name: `${target.name} (Copy)`,
      x: target.x + 20,
      y: target.y + 20,
    };
    set({
      elements: [...s.elements, duplicate],
      selectedElementId: newId,
    });
  },

  reorderElement: (id, direction) =>
    set((s) => {
      const idx = s.elements.findIndex((el) => el.id === id);
      if (idx === -1) return s;
      const targetIdx = direction === 'up' ? idx + 1 : idx - 1;
      if (targetIdx < 0 || targetIdx >= s.elements.length) return s;
      const next = [...s.elements];
      const [moved] = next.splice(idx, 1);
      next.splice(targetIdx, 0, moved);
      return { elements: next };
    }),

  saveDesignToMainApp: async () => {
    const s = get();
    // Scan elements for token bindings or infer sensible dimensions
    const binEl = s.elements.find((e) => e.tokenBinding === 'binWidth' || e.name.toLowerCase().includes('bin'));
    const propsEl = s.elements.find((e) => e.tokenBinding === 'propsWidth' || e.name.toLowerCase().includes('inspector'));
    const timelineEl = s.elements.find((e) => e.tokenBinding === 'timelineHeight' || e.name.toLowerCase().includes('timeline'));
    const headerEl = s.elements.find((e) => e.tokenBinding === 'headerHeight' || e.name.toLowerCase().includes('header'));
    const accentEl = s.elements.find((e) => e.tokenBinding === 'accentColor' || e.type === 'button');

    const layoutPayload = {
      $schema: 'http://json-schema.org/draft-07/schema#',
      version: '1.0.0',
      name: 'Cosmic Nix Layout Tokens (From Atelier Studio)',
      updatedAt: new Date().toISOString(),
      layout: {
        binWidth: binEl ? Math.round(binEl.width) : 215,
        propsWidth: propsEl ? Math.round(propsEl.width) : 265,
        timelineHeight: timelineEl ? Math.round(timelineEl.height) : 280,
        headerHeight: headerEl ? Math.round(headerEl.height) : 34,
        timelineHeaderHeight: 28,
        layerRowHeight: 22,
      },
      theme: {
        accentColor: accentEl?.fill || '#6366f1',
        primaryGradientStart: accentEl?.fill || '#6366f1',
        primaryGradientEnd: '#38bdf8',
        surfaceBackground: '#0d0f12',
        headerBackground: '#0b0d13',
        borderSubtle: 'rgba(255, 255, 255, 0.07)',
      },
      elementsCount: s.elements.length,
    };

    // Save via Electron IPC if running inside Electron
    const electronAPI = (window as unknown as { atelierAPI?: { saveLayoutConfig: (payload: unknown) => Promise<{ success: boolean; path?: string; error?: string }> } }).atelierAPI;
    if (electronAPI?.saveLayoutConfig) {
      const res = await electronAPI.saveLayoutConfig(layoutPayload);
      if (res.success) {
        return {
          success: true,
          message: `Saved responsive layout tokens directly to Cosmic Nix config (${res.path})!`,
          payload: layoutPayload,
        };
      }
      return { success: false, message: `Electron write failed: ${res.error}` };
    }

    // Browser fallback: write to localStorage and download
    localStorage.setItem('cosmic_nix_layout_config', JSON.stringify(layoutPayload, null, 2));
    return {
      success: true,
      message: 'Design saved locally. Layout tokens ready to bridge to main app.',
      payload: layoutPayload,
    };
  },

  loadTemplate: (templateId) => {
    const tmpl = ATELIER_PRESET_TEMPLATES.find((t) => t.id === templateId);
    if (tmpl) {
      set({
        elements: tmpl.elements,
        selectedElementId: tmpl.elements[0]?.id || null,
      });
    }
  },

  clearCanvas: () => set({ elements: [], selectedElementId: null }),

  exportDesignJson: () => {
    const s = get();
    return JSON.stringify(
      {
        version: '5.0.0',
        exportedAt: new Date().toISOString(),
        elements: s.elements,
      },
      null,
      2
    );
  },

  importDesignJson: (json) => {
    try {
      const data = JSON.parse(json);
      if (Array.isArray(data.elements)) {
        set({
          elements: data.elements,
          selectedElementId: data.elements[0]?.id || null,
        });
        return true;
      }
    } catch {
      // ignore
    }
    return false;
  },
}));
