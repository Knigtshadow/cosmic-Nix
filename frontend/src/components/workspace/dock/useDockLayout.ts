import { useCallback, useEffect, useState } from 'react';

export type AePanelId =
  | 'projects'
  | 'effects'
  | 'plugins'
  | 'media-browser'
  | 'libraries'
  | 'flowchart'
  | 'essential-graphics'
  | 'properties'
  | 'effect'
  | 'ai-agent'
  | 'tracker'
  | 'content-aware'
  | 'mask-interp'
  | 'character'
  | 'paragraph'
  | 'align'
  | 'preview'
  | 'audio'
  | 'motion-sketch'
  | 'physics'
  | 'smoother'
  | 'wiggler'
  | 'expressions'
  | 'paint'
  | 'brushes'
  | 'scopes'
  | 'info'
  | 'metadata';

export interface PanelMeta {
  id: AePanelId;
  label: string;
  shortLabel: string;
  group: string;
}

export const PANEL_CATALOG: ReadonlyArray<PanelMeta> = [
  { id: 'projects', label: 'Project', shortLabel: 'Project', group: 'Project & Bins' },
  { id: 'media-browser', label: 'Media Browser', shortLabel: 'Media', group: 'Project & Bins' },
  { id: 'libraries', label: 'Libraries', shortLabel: 'Libraries', group: 'Project & Bins' },
  { id: 'flowchart', label: 'Flowchart', shortLabel: 'Flowchart', group: 'Project & Bins' },
  { id: 'essential-graphics', label: 'Essential Graphics', shortLabel: 'Graphics', group: 'Templates' },
  { id: 'properties', label: 'Properties', shortLabel: 'Properties', group: 'Core' },
  { id: 'effect', label: 'Effect Controls', shortLabel: 'FX Ctrls', group: 'Core' },
  { id: 'ai-agent', label: 'AI Agent (Local+Cloud)', shortLabel: 'AI Agent', group: 'Track & AI' },
  { id: 'scopes', label: 'Lumetri Scopes', shortLabel: 'Scopes', group: 'Color' },
  { id: 'tracker', label: 'Tracker', shortLabel: 'Tracker', group: 'Track & AI' },
  { id: 'content-aware', label: 'Content-Aware Fill & AI', shortLabel: 'AI Fill', group: 'Track & AI' },
  { id: 'mask-interp', label: 'Mask Interpolation', shortLabel: 'Mask Int', group: 'Track & AI' },
  { id: 'character', label: 'Character', shortLabel: 'Character', group: 'Type & Align' },
  { id: 'paragraph', label: 'Paragraph', shortLabel: 'Paragraph', group: 'Type & Align' },
  { id: 'align', label: 'Align', shortLabel: 'Align', group: 'Type & Align' },
  { id: 'effects', label: 'Effects & Presets', shortLabel: 'Effects', group: 'Effects' },
  { id: 'plugins', label: 'AE Plugins & Hub', shortLabel: 'Plugins', group: 'Effects' },
  { id: 'preview', label: 'Preview', shortLabel: 'Preview', group: 'Playback' },
  { id: 'audio', label: 'Audio', shortLabel: 'Audio', group: 'Playback' },
  { id: 'motion-sketch', label: 'Motion Sketch', shortLabel: 'M.Sketch', group: 'Motion' },
  { id: 'physics', label: 'Physics & Simulation', shortLabel: 'Physics', group: 'Motion' },
  { id: 'smoother', label: 'Smoother', shortLabel: 'Smoother', group: 'Motion' },
  { id: 'wiggler', label: 'The Wiggler', shortLabel: 'Wiggler', group: 'Motion' },
  { id: 'expressions', label: 'Expressions & Scripting', shortLabel: 'Expr', group: 'Motion' },
  { id: 'paint', label: 'Paint', shortLabel: 'Paint', group: 'Paint' },
  { id: 'brushes', label: 'Brushes', shortLabel: 'Brushes', group: 'Paint' },
  { id: 'info', label: 'Info', shortLabel: 'Info', group: 'Diagnostics' },
  { id: 'metadata', label: 'Metadata', shortLabel: 'Metadata', group: 'Diagnostics' },
];

/* All AE & integrated AI/Physics/Plugin panels are exposed in the dock and finder. */
export const HIDDEN_PANEL_IDS: ReadonlySet<AePanelId> = new Set();

export const PANEL_MAP: Record<AePanelId, PanelMeta> = PANEL_CATALOG.reduce(
  (acc, item) => {
    acc[item.id] = item;
    return acc;
  },
  {} as Record<AePanelId, PanelMeta>
);

export type DockSlotId = 'leftTop' | 'leftBottom' | 'rightTop' | 'rightBottom';

export interface DockSlotState {
  panels: AePanelId[];
  active: AePanelId;
}

export interface FloatingPanelState {
  id: AePanelId;
  x: number;
  y: number;
  w: number;
  h: number;
  z: number;
  bubbled?: boolean;
}

export type PreviewDockSide = 'left' | 'center' | 'right';

export interface DockLayoutState {
  leftTop: DockSlotState;
  leftBottom: DockSlotState | null;
  rightTop: DockSlotState;
  rightBottom: DockSlotState | null;
  leftWidth: number;
  rightWidth: number;
  leftSplitPct: number;
  rightSplitPct: number;
  leftCollapsed: boolean;
  rightCollapsed: boolean;
  previewDockSide: PreviewDockSide;
  floating: FloatingPanelState[];
  bubblePos: { x: number; y: number };
  bubbleOpen: boolean;
}

export const LS_DOCK_LAYOUT_KEY = 'cosmicnex.noir.dockLayout.v2';

export function createDefaultDockLayout(): DockLayoutState {
  return {
    leftTop: {
      panels: ['projects', 'media-browser', 'libraries', 'flowchart', 'essential-graphics'],
      active: 'projects',
    },
    leftBottom: null,
    rightTop: {
      panels: [
        'properties',
        'effect',
        'ai-agent',
        'tracker',
        'content-aware',
        'mask-interp',
        'character',
        'paragraph',
        'align',
        'scopes',
        'info',
        'metadata',
      ],
      active: 'properties',
    },
    rightBottom: {
      panels: [
        'effects',
        'plugins',
        'preview',
        'audio',
        'motion-sketch',
        'physics',
        'smoother',
        'wiggler',
        'expressions',
        'paint',
        'brushes',
      ],
      active: 'preview',
    },
    leftWidth: 256,
    rightWidth: 284,
    leftSplitPct: 56,
    rightSplitPct: 58,
    leftCollapsed: false,
    rightCollapsed: false,
    previewDockSide: 'center',
    floating: [],
    bubblePos: { x: 26, y: 118 },
    bubbleOpen: false,
  };
}

function isValidPanelId(x: unknown): x is AePanelId {
  return typeof x === 'string' && x in PANEL_MAP;
}

function sanitizeSlot(raw: unknown, fallback: DockSlotState): DockSlotState {
  if (!raw || typeof raw !== 'object') return fallback;
  const r = raw as Partial<DockSlotState>;
  const panels = Array.isArray(r.panels) ? r.panels.filter(isValidPanelId) : fallback.panels;
  const active = isValidPanelId(r.active) && panels.includes(r.active) ? r.active : (panels[0] ?? fallback.active);
  return { panels, active };
}

function loadDockLayout(): DockLayoutState {
  const def = createDefaultDockLayout();
  try {
    const raw = window.localStorage.getItem(LS_DOCK_LAYOUT_KEY);
    if (!raw) return def;
    const parsed = JSON.parse(raw) as Partial<DockLayoutState>;
    const leftTop = sanitizeSlot(parsed.leftTop, def.leftTop);
    const rightTop = sanitizeSlot(parsed.rightTop, def.rightTop);
    const leftBottom = parsed.leftBottom ? sanitizeSlot(parsed.leftBottom, { panels: [], active: 'effects' }) : null;
    const rightBottom = parsed.rightBottom ? sanitizeSlot(parsed.rightBottom, def.rightBottom!) : null;
    const floating = Array.isArray(parsed.floating)
      ? parsed.floating
          .filter((f) => f && isValidPanelId(f.id) && typeof f.x === 'number' && typeof f.y === 'number')
          .map((f) => ({ ...f, bubbled: Boolean(f.bubbled) }))
      : [];

    // Ensure newly added built-in panels ('plugins', 'ai-agent') exist in the workspace
    const existingAll = new Set<AePanelId>([
      ...leftTop.panels,
      ...(leftBottom?.panels ?? []),
      ...rightTop.panels,
      ...(rightBottom?.panels ?? []),
      ...floating.map((f) => f.id),
    ]);
    if (!existingAll.has('ai-agent')) {
      rightTop.panels = [...rightTop.panels, 'ai-agent'];
    }
    if (!existingAll.has('plugins')) {
      if (rightBottom) rightBottom.panels = [...rightBottom.panels, 'plugins'];
      else rightTop.panels = [...rightTop.panels, 'plugins'];
    }
    if (!existingAll.has('physics')) {
      if (rightBottom) rightBottom.panels = [...rightBottom.panels, 'physics'];
      else rightTop.panels = [...rightTop.panels, 'physics'];
    }

    const bubblePos =
      parsed.bubblePos && typeof parsed.bubblePos.x === 'number' && typeof parsed.bubblePos.y === 'number'
        ? parsed.bubblePos
        : def.bubblePos;

    return {
      leftTop,
      leftBottom: leftBottom && leftBottom.panels.length > 0 ? leftBottom : null,
      rightTop,
      rightBottom: rightBottom && rightBottom.panels.length > 0 ? rightBottom : null,
      leftWidth: typeof parsed.leftWidth === 'number' ? Math.max(190, Math.min(480, parsed.leftWidth)) : def.leftWidth,
      rightWidth: typeof parsed.rightWidth === 'number' ? Math.max(210, Math.min(500, parsed.rightWidth)) : def.rightWidth,
      leftSplitPct: typeof parsed.leftSplitPct === 'number' ? Math.max(20, Math.min(80, parsed.leftSplitPct)) : def.leftSplitPct,
      rightSplitPct: typeof parsed.rightSplitPct === 'number' ? Math.max(20, Math.min(80, parsed.rightSplitPct)) : def.rightSplitPct,
      leftCollapsed: Boolean(parsed.leftCollapsed),
      rightCollapsed: Boolean(parsed.rightCollapsed),
      previewDockSide:
        parsed.previewDockSide === 'left' || parsed.previewDockSide === 'right' || parsed.previewDockSide === 'center'
          ? parsed.previewDockSide
          : 'center',
      floating,
      bubblePos,
      bubbleOpen: false,
    };
  } catch {
    return def;
  }
}

function removePanelFromAll(state: DockLayoutState, panelId: AePanelId): DockLayoutState {
  const stripSlot = (slot: DockSlotState | null, collapseIfEmpty: boolean): DockSlotState | null => {
    if (!slot) return null;
    if (!slot.panels.includes(panelId)) return slot;
    const nextPanels = slot.panels.filter((p) => p !== panelId);
    if (collapseIfEmpty && nextPanels.length === 0) return null;
    const nextActive = slot.active === panelId ? (nextPanels[0] ?? slot.active) : slot.active;
    return { panels: nextPanels, active: nextActive };
  };

  return {
    ...state,
    leftTop: stripSlot(state.leftTop, false)!,
    leftBottom: stripSlot(state.leftBottom, true),
    rightTop: stripSlot(state.rightTop, false)!,
    rightBottom: stripSlot(state.rightBottom, true),
    floating: state.floating.filter((f) => f.id !== panelId),
  };
}

export function normalizePanelId(raw: string): AePanelId | null {
  if (raw === 'media') return 'projects';
  return isValidPanelId(raw) ? raw : null;
}

export function useDockLayout() {
  const [layout, setLayout] = useState<DockLayoutState>(() => loadDockLayout());

  useEffect(() => {
    try {
      window.localStorage.setItem(LS_DOCK_LAYOUT_KEY, JSON.stringify(layout));
    } catch {
      /* ignore quota errors */
    }
  }, [layout]);

  const setSlotActive = useCallback((slot: DockSlotId, panelId: AePanelId) => {
    setLayout((prev) => {
      const target = prev[slot];
      if (!target || !target.panels.includes(panelId) || target.active === panelId) return prev;
      return {
        ...prev,
        [slot]: { ...target, active: panelId },
      };
    });
  }, []);

  const movePanelToSlot = useCallback((panelId: AePanelId, targetSlot: DockSlotId) => {
    setLayout((prev) => {
      const clean = removePanelFromAll(prev, panelId);
      const existing = clean[targetSlot];
      const nextPanels = existing ? [...existing.panels, panelId] : [panelId];
      const expandLeft = targetSlot === 'leftTop' || targetSlot === 'leftBottom';
      const expandRight = targetSlot === 'rightTop' || targetSlot === 'rightBottom';
      return {
        ...clean,
        [targetSlot]: { panels: nextPanels, active: panelId },
        leftCollapsed: expandLeft ? false : clean.leftCollapsed,
        rightCollapsed: expandRight ? false : clean.rightCollapsed,
      };
    });
  }, []);

  const floatPanel = useCallback((panelId: AePanelId, x?: number, y?: number) => {
    setLayout((prev) => {
      const clean = removePanelFromAll(prev, panelId);
      const maxZ = clean.floating.reduce((m, f) => Math.max(m, f.z), 60);
      const w = 304;
      const h = 372;
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
      const offsetIdx = clean.floating.filter((f) => !f.bubbled).length;
      const resolvedX = Math.max(12, Math.min(vw - w - 12, (x ?? Math.round((vw - w) / 2)) + offsetIdx * 18));
      const resolvedY = Math.max(46, Math.min(vh - h - 12, (y ?? Math.round((vh - h) / 2)) + offsetIdx * 14));
      return {
        ...clean,
        floating: [
          ...clean.floating,
          { id: panelId, x: resolvedX, y: resolvedY, w, h, z: maxZ + 1, bubbled: false },
        ],
      };
    });
  }, []);

  const bubbleFloating = useCallback((panelId: AePanelId) => {
    setLayout((prev) => ({
      ...prev,
      bubbleOpen: false,
      floating: prev.floating.map((f) => (f.id === panelId ? { ...f, bubbled: true } : f)),
    }));
  }, []);

  const unbubbleFloating = useCallback((panelId: AePanelId) => {
    setLayout((prev) => {
      const maxZ = prev.floating.reduce((m, f) => Math.max(m, f.z), 60);
      const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
      const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
      const compactW = 304;
      const compactH = 372;
      const anchorX = Math.max(12, Math.min(vw - compactW - 12, prev.bubblePos.x + 54));
      const anchorY = Math.max(48, Math.min(vh - compactH - 12, prev.bubblePos.y));
      return {
        ...prev,
        bubbleOpen: false,
        floating: prev.floating.map((f) =>
          f.id === panelId
            ? {
                ...f,
                bubbled: false,
                z: maxZ + 1,
                w: Math.min(f.w || compactW, compactW),
                h: Math.min(f.h || compactH, compactH),
                x: f.x >= 12 && f.x <= vw - compactW - 12 ? f.x : anchorX,
                y: f.y >= 46 && f.y <= vh - compactH - 12 ? f.y : anchorY,
              }
            : f
        ),
      };
    });
  }, []);

  const bubbleAllFloating = useCallback(() => {
    setLayout((prev) => ({
      ...prev,
      bubbleOpen: false,
      floating: prev.floating.map((f) => ({ ...f, bubbled: true })),
    }));
  }, []);

  const dockAllBubbled = useCallback((targetSlot: DockSlotId = 'rightTop') => {
    setLayout((prev) => {
      const bubbled = prev.floating.filter((f) => f.bubbled);
      if (bubbled.length === 0) return prev;
      let next = { ...prev, bubbleOpen: false };
      for (const b of bubbled) {
        const clean = removePanelFromAll(next, b.id);
        const existing = clean[targetSlot];
        const panels = existing ? [...existing.panels, b.id] : [b.id];
        next = {
          ...clean,
          [targetSlot]: { panels, active: b.id },
        };
      }
      return next;
    });
  }, []);

  const setBubblePos = useCallback((x: number, y: number) => {
    setLayout((prev) => ({ ...prev, bubblePos: { x, y } }));
  }, []);

  const setBubbleOpen = useCallback((open: boolean) => {
    setLayout((prev) => ({ ...prev, bubbleOpen: open }));
  }, []);

  const closeFloating = useCallback((panelId: AePanelId, preferredSlot: DockSlotId = 'rightTop') => {
    movePanelToSlot(panelId, preferredSlot);
  }, [movePanelToSlot]);

  const updateFloatingRect = useCallback((panelId: AePanelId, patch: Partial<Omit<FloatingPanelState, 'id'>>) => {
    setLayout((prev) => ({
      ...prev,
      floating: prev.floating.map((f) => (f.id === panelId ? { ...f, ...patch } : f)),
    }));
  }, []);

  const focusFloating = useCallback((panelId: AePanelId) => {
    setLayout((prev) => {
      const maxZ = prev.floating.reduce((m, f) => Math.max(m, f.z), 60);
      return {
        ...prev,
        floating: prev.floating.map((f) => (f.id === panelId ? { ...f, z: maxZ + 1 } : f)),
      };
    });
  }, []);

  const splitDock = useCallback((side: 'left' | 'right') => {
    setLayout((prev) => {
      const topKey = side === 'left' ? 'leftTop' : 'rightTop';
      const botKey = side === 'left' ? 'leftBottom' : 'rightBottom';
      if (prev[botKey] !== null) return prev;
      const top = prev[topKey];
      if (top.panels.length >= 2) {
        const moved = top.panels[top.panels.length - 1];
        const remaining = top.panels.slice(0, -1);
        return {
          ...prev,
          [topKey]: {
            panels: remaining,
            active: remaining.includes(top.active) ? top.active : remaining[0],
          },
          [botKey]: { panels: [moved], active: moved },
        };
      }
      return prev;
    });
  }, []);

  const mergeDock = useCallback((side: 'left' | 'right') => {
    setLayout((prev) => {
      const topKey = side === 'left' ? 'leftTop' : 'rightTop';
      const botKey = side === 'left' ? 'leftBottom' : 'rightBottom';
      const bot = prev[botKey];
      if (!bot) return prev;
      return {
        ...prev,
        [topKey]: {
          panels: [...prev[topKey].panels, ...bot.panels],
          active: prev[topKey].active,
        },
        [botKey]: null,
      };
    });
  }, []);

  const activatePanel = useCallback((rawId: string) => {
    const id = normalizePanelId(rawId);
    if (!id) return;
    setLayout((prev) => {
      const next = { ...prev };
      const inLeftTop = next.leftTop.panels.includes(id);
      const inLeftBot = next.leftBottom?.panels.includes(id) ?? false;
      const inRightTop = next.rightTop.panels.includes(id);
      const inRightBot = next.rightBottom?.panels.includes(id) ?? false;
      const inFloat = next.floating.find((f) => f.id === id);

      if (inFloat) {
        const maxZ = next.floating.reduce((m, f) => Math.max(m, f.z), 60);
        return {
          ...next,
          bubbleOpen: false,
          floating: next.floating.map((f) => (f.id === id ? { ...f, bubbled: false, z: maxZ + 1 } : f)),
        };
      }
      if (inLeftTop) return { ...next, leftCollapsed: false, leftTop: { ...next.leftTop, active: id } };
      if (inLeftBot && next.leftBottom) return { ...next, leftCollapsed: false, leftBottom: { ...next.leftBottom, active: id } };
      if (inRightTop) return { ...next, rightCollapsed: false, rightTop: { ...next.rightTop, active: id } };
      if (inRightBot && next.rightBottom) return { ...next, rightCollapsed: false, rightBottom: { ...next.rightBottom, active: id } };
      return {
        ...next,
        rightCollapsed: false,
        rightTop: { panels: [...next.rightTop.panels, id], active: id },
      };
    });
  }, []);

  const applyWorkspacePreset = useCallback((presetName: string) => {
    const p = presetName.toLowerCase();
    const def = createDefaultDockLayout();
    if (p.includes('color')) {
      setLayout({
        ...def,
        rightTop: { panels: ['scopes', 'effect', 'properties', 'ai-agent', 'metadata'], active: 'scopes' },
        rightBottom: { panels: ['effects', 'plugins', 'preview', 'info'], active: 'effects' },
        rightWidth: 312,
      });
    } else if (p.includes('effect')) {
      setLayout({
        ...def,
        rightTop: { panels: ['effect', 'properties', 'ai-agent', 'tracker', 'content-aware'], active: 'effect' },
        rightBottom: { panels: ['effects', 'plugins', 'preview', 'expressions'], active: 'effects' },
      });
    } else if (p.includes('text') || p.includes('title')) {
      setLayout({
        ...def,
        rightTop: { panels: ['character', 'paragraph', 'align', 'properties', 'essential-graphics'], active: 'character' },
        rightBottom: { panels: ['effects', 'plugins', 'preview', 'expressions'], active: 'preview' },
      });
    } else if (p.includes('paint')) {
      setLayout({
        ...def,
        rightTop: { panels: ['paint', 'brushes', 'properties', 'effect'], active: 'paint' },
        rightBottom: { panels: ['preview', 'effects', 'plugins', 'info'], active: 'brushes' },
      });
    } else if (p.includes('animation')) {
      setLayout({
        ...def,
        rightTop: { panels: ['properties', 'motion-sketch', 'smoother', 'wiggler', 'expressions'], active: 'motion-sketch' },
        rightBottom: { panels: ['preview', 'effects', 'plugins', 'audio'], active: 'preview' },
      });
    } else {
      setLayout(def);
    }
  }, []);

  const resetLayout = useCallback(() => {
    setLayout(createDefaultDockLayout());
  }, []);

  const setLeftWidth = useCallback((w: number) => {
    setLayout((prev) => ({ ...prev, leftWidth: Math.max(190, Math.min(480, Math.round(w))) }));
  }, []);

  const setRightWidth = useCallback((w: number) => {
    setLayout((prev) => ({ ...prev, rightWidth: Math.max(210, Math.min(500, Math.round(w))) }));
  }, []);

  const setLeftSplitPct = useCallback((pct: number) => {
    setLayout((prev) => ({ ...prev, leftSplitPct: Math.max(20, Math.min(80, Math.round(pct))) }));
  }, []);

  const setRightSplitPct = useCallback((pct: number) => {
    setLayout((prev) => ({ ...prev, rightSplitPct: Math.max(20, Math.min(80, Math.round(pct))) }));
  }, []);

  const toggleLeftCollapsed = useCallback(() => {
    setLayout((prev) => ({ ...prev, leftCollapsed: !prev.leftCollapsed }));
  }, []);

  const toggleRightCollapsed = useCallback(() => {
    setLayout((prev) => ({ ...prev, rightCollapsed: !prev.rightCollapsed }));
  }, []);

  const setPreviewDockSide = useCallback((side: PreviewDockSide) => {
    setLayout((prev) => ({ ...prev, previewDockSide: side }));
  }, []);

  return {
    layout,
    setSlotActive,
    movePanelToSlot,
    floatPanel,
    bubbleFloating,
    unbubbleFloating,
    bubbleAllFloating,
    dockAllBubbled,
    setBubblePos,
    setBubbleOpen,
    closeFloating,
    updateFloatingRect,
    focusFloating,
    splitDock,
    mergeDock,
    activatePanel,
    applyWorkspacePreset,
    resetLayout,
    setLeftWidth,
    setRightWidth,
    setLeftSplitPct,
    setRightSplitPct,
    toggleLeftCollapsed,
    toggleRightCollapsed,
    setPreviewDockSide,
  };
}
