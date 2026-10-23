import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useWorkspaceStore, DEFAULT_ASTRAL_LAYOUT, type AstralLayout } from '@/stores/workspaceStore.ts';
import { DockPanel, type DockTab } from './shared/DockPanel.tsx';
import { Accordion } from './shared/Accordion.tsx';
import { Splitter } from './shared/Splitter.tsx';
import { AstralHeader } from './header/AstralHeader.tsx';
import { AstralTimeline } from './timeline/AstralTimeline.tsx';
import { AstralViewport } from './viewport/AstralViewport.tsx';
import { AstralInspector } from './inspector/AstralInspector.tsx';
import './astral-tokens.css';
import './AstralMotionWorkspace.css';

/* ── Astral Motion Workspace (Phase 1: shell) ────────────────────────
   After Effects–style motion workspace.
   Grid: left dock | viewport | right inspector, bottom timeline dock.
   Sizes are fluid by default (clamp), user-resizable via splitters,
   collapsible to rails, and persisted in workspaceStore.astralLayout.
   Panel contents are scaffolds; later phases fill them in.
   ────────────────────────────────────────────────────────────────── */

const LEFT_TABS: DockTab<AstralLayout['leftTab']>[] = [
  { id: 'assets', label: 'Assets', icon: 'fa-solid fa-folder-tree' },
  { id: 'comps', label: 'Comps', icon: 'fa-solid fa-layer-group' },
  { id: 'fx', label: 'FX', icon: 'fa-solid fa-wand-magic-sparkles' },
];
const RIGHT_TABS: DockTab<AstralLayout['rightTab']>[] = [
  { id: 'properties', label: 'Properties', icon: 'fa-solid fa-sliders' },
  { id: 'shaders', label: 'Shaders', icon: 'fa-solid fa-star' },
];
const BOTTOM_TABS: DockTab<AstralLayout['bottomTab']>[] = [
  { id: 'timeline', label: 'Timeline', icon: 'fa-solid fa-timeline' },
  { id: 'graph', label: 'Graph Editor', icon: 'fa-solid fa-bezier-curve' },
  { id: 'audio', label: 'Audio', icon: 'fa-solid fa-wave-square' },
];

const INSPECTOR_SECTIONS = [
  { id: 'transform', title: 'Transform', icon: 'fa-solid fa-up-down-left-right' },
  { id: 'shape', title: 'Shape & Path', icon: 'fa-solid fa-draw-polygon' },
  { id: 'glow', title: 'Celestial Glow', icon: 'fa-solid fa-sun' },
  { id: 'motionblur', title: 'Motion Blur', icon: 'fa-solid fa-wind' },
  { id: 'masks', title: 'Masks', icon: 'fa-solid fa-mask' },
];

const TRANSFORM_ROWS = ['Anchor Point', 'Position', 'Scale', 'Rotation', 'Opacity'];

type PresetId = 'standard' | 'animation' | 'viewport' | 'effects';
const PRESETS: Record<PresetId, { label: string; patch: Partial<AstralLayout> }> = {
  standard: { label: 'Standard', patch: { leftW: null, rightW: null, bottomH: null, leftOpen: true, rightOpen: true, bottomOpen: true } },
  animation: { label: 'Animation', patch: { leftOpen: false, rightOpen: true, rightW: null, bottomOpen: true, bottomH: Math.round(window.innerHeight * 0.5) } },
  viewport: { label: 'Viewport', patch: { leftOpen: false, rightOpen: false, bottomOpen: true, bottomH: Math.round(window.innerHeight * 0.25) } },
  effects: { label: 'Effects', patch: { leftOpen: true, rightOpen: true, bottomOpen: true, leftW: Math.round(window.innerWidth * 0.2), rightW: Math.round(window.innerWidth * 0.24), bottomH: Math.round(window.innerHeight * 0.32) } },
};

const SCALE_OPTIONS = [
  { value: 0, label: 'Auto' },
  { value: 0.9, label: '90%' },
  { value: 1, label: '100%' },
  { value: 1.1, label: '110%' },
  { value: 1.25, label: '125%' },
];

/** Auto scale from CSS viewport width (already DPI-scaled by the OS, so no devicePixelRatio). */
function autoScale(width: number): number {
  if (width >= 3200) return 1.25;
  if (width >= 2400) return 1.1;
  return 1;
}

const MIN_VIEWPORT_W = 480;
const SPLIT = 4; // splitter track size (px) – doubles as the panel gap

export const AstralMotionWorkspace: React.FC = () => {
  const { astralLayout: L, setAstralLayout, layersList, selectedLayerId, setSelectedLayerId } = useWorkspaceStore();
  const gridRef = useRef<HTMLDivElement>(null);
  const [winW, setWinW] = useState(() => window.innerWidth);
  const [maximized, setMaximized] = useState<'left' | 'right' | 'bottom' | 'view' | null>(null);

  useEffect(() => {
    const onResize = () => setWinW(window.innerWidth);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  const scale = L.uiScale === 0 ? autoScale(winW) : L.uiScale;

  /* ── Grid track sizes ─────────────────────────────────────────── */
  const gridVars = useMemo(() => {
    const rail = 'var(--ast-rail-w)';
    let left = L.leftOpen ? (L.leftW ? `${L.leftW}px` : 'clamp(220px, 15vw, 320px)') : rail;
    let right = L.rightOpen ? (L.rightW ? `${L.rightW}px` : 'clamp(260px, 18vw, 380px)') : rail;
    let bottom = L.bottomOpen ? (L.bottomH ? `${L.bottomH}px` : 'clamp(180px, 38vh, 60vh)') : 'var(--ast-tab-h)';
    let viewCol = `minmax(${MIN_VIEWPORT_W}px, 1fr)`;
    if (maximized === 'view') { left = '0px'; right = '0px'; bottom = '0px'; }
    if (maximized === 'bottom') { bottom = `calc(100% - ${SPLIT}px)`; }
    if (maximized === 'left') { left = `calc(100% - ${SPLIT * 2}px)`; right = '0px'; bottom = '0px'; viewCol = '0px'; }
    if (maximized === 'right') { right = `calc(100% - ${SPLIT * 2}px)`; left = '0px'; bottom = '0px'; viewCol = '0px'; }
    return { '--left-w': left, '--right-w': right, '--bottom-h': bottom, '--view-col': viewCol, '--ast-scale': String(scale) } as React.CSSProperties;
  }, [L.leftOpen, L.rightOpen, L.bottomOpen, L.leftW, L.rightW, L.bottomH, maximized, scale]);

  /** Read the resolved px size of a grid track (index into the computed template). */
  const trackPx = useCallback((axis: 'cols' | 'rows', index: number) => {
    const grid = gridRef.current;
    if (!grid) return 0;
    const cs = getComputedStyle(grid);
    const list = (axis === 'cols' ? cs.gridTemplateColumns : cs.gridTemplateRows).split(' ');
    return parseFloat(list[index]) || 0;
  }, []);

  const gridSize = () => gridRef.current?.getBoundingClientRect() ?? { width: 1920, height: 1080 };

  /* ── Backtick: maximize hovered panel ─────────────────────────── */
  const hovered = useRef<'left' | 'right' | 'bottom' | 'view' | null>(null);
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== '`') return;
      const t = e.target as HTMLElement;
      if (t && (t.tagName === 'INPUT' || t.tagName === 'TEXTAREA' || t.isContentEditable)) return;
      e.preventDefault();
      setMaximized((m) => (m ? null : hovered.current));
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);
  const hover = (zone: 'left' | 'right' | 'bottom' | 'view') => ({ onPointerEnter: () => { hovered.current = zone; } });

  const toggleSection = (id: string) => {
    const open = L.openSections.includes(id);
    setAstralLayout({ openSections: open ? L.openSections.filter((s) => s !== id) : [...L.openSections, id] });
  };

  const applyPreset = (id: PresetId) => { setMaximized(null); setAstralLayout(PRESETS[id].patch); };

  return (
    <div className="astral-root" data-density={L.density} style={{ '--ast-scale': String(scale) } as React.CSSProperties}>
      {/* ── Astral Header: Timecode, Transport, Presets, Render ────── */}
      <AstralHeader
        layoutPresets={PRESETS}
        onApplyPreset={(id) => applyPreset(id as PresetId)}
        onResetLayout={() => {
          setMaximized(null);
          setAstralLayout({ ...DEFAULT_ASTRAL_LAYOUT, uiScale: L.uiScale, density: L.density });
        }}
        scaleOptions={SCALE_OPTIONS}
        currentScaleLabel={`${Math.round(autoScale(winW) * 100)}%`}
      />

      <div ref={gridRef} className={`ast-grid ${maximized ? `is-max-${maximized}` : ''}`} style={gridVars}>
        {/* ── Left dock ───────────────────────────────────────────── */}
        <div className="ast-zone" style={{ gridArea: 'left' }} {...hover('left')}>
          <DockPanel
            side="left" gridArea="auto" tabs={LEFT_TABS} activeTab={L.leftTab} open={L.leftOpen}
            onTabChange={(t) => setAstralLayout({ leftTab: t })}
            onToggle={(o) => setAstralLayout({ leftOpen: o })}
          >
            <div className="ast-search">
              <i className="fa-solid fa-magnifying-glass" />
              <input placeholder={`Search ${L.leftTab}…`} aria-label="Search" />
            </div>
            <div className="ast-empty">
              <i className={LEFT_TABS.find((t) => t.id === L.leftTab)?.icon} />
              <p>{L.leftTab === 'assets' ? 'Drop media here or use Import' : L.leftTab === 'comps' ? 'No compositions yet' : 'Effects library'}</p>
            </div>
          </DockPanel>
        </div>
        {L.leftOpen && !maximized && (
          <Splitter
            orientation="vertical" gridArea="sl" label="Resize left panel" targetRef={gridRef} cssVar="--left-w"
            direction={1} min={200} max={() => Math.min(560, gridSize().width - trackPx('cols', 4) - MIN_VIEWPORT_W - SPLIT * 2)}
            getStartSize={() => trackPx('cols', 0)}
            onCommit={(w) => setAstralLayout({ leftW: w })}
            onReset={() => setAstralLayout({ leftW: null })}
          />
        )}

        {/* ── Viewport ────────────────────────────────────────────── */}
        <div style={{ gridArea: 'view', display: 'flex', minWidth: 0, minHeight: 0 }} {...hover('view')}>
          <AstralViewport
            isMaximized={maximized === 'view'}
            onToggleMaximize={() => setMaximized((m) => (m === 'view' ? null : 'view'))}
          />
        </div>

        {L.rightOpen && !maximized && (
          <Splitter
            orientation="vertical" gridArea="sr" label="Resize inspector" targetRef={gridRef} cssVar="--right-w"
            direction={-1} min={240} max={() => Math.min(560, gridSize().width - trackPx('cols', 0) - MIN_VIEWPORT_W - SPLIT * 2)}
            getStartSize={() => trackPx('cols', 4)}
            onCommit={(w) => setAstralLayout({ rightW: w })}
            onReset={() => setAstralLayout({ rightW: null })}
          />
        )}

        {/* ── Right inspector ─────────────────────────────────────── */}
        <div className="ast-zone" style={{ gridArea: 'right' }} {...hover('right')}>
          <DockPanel
            side="right" gridArea="auto" tabs={RIGHT_TABS} activeTab={L.rightTab} open={L.rightOpen}
            onTabChange={(t) => setAstralLayout({ rightTab: t })}
            onToggle={(o) => setAstralLayout({ rightOpen: o })}
          >
            {L.rightTab === 'properties' ? (
              <AstralInspector />
            ) : (
              <div className="ast-empty"><i className="fa-solid fa-star" /><p>No shaders applied</p></div>
            )}
          </DockPanel>
        </div>

        {L.bottomOpen && !maximized && (
          <Splitter
            orientation="horizontal" gridArea="sb" label="Resize timeline" targetRef={gridRef} cssVar="--bottom-h"
            direction={-1} min={140} max={() => Math.round(gridSize().height * 0.75)}
            getStartSize={() => trackPx('rows', 2)}
            onCommit={(h) => setAstralLayout({ bottomH: h })}
            onReset={() => setAstralLayout({ bottomH: null })}
          />
        )}

        {/* ── Bottom dock ─────────────────────────────────────────── */}
        <div className="ast-zone" style={{ gridArea: 'bottom' }} {...hover('bottom')}>
          <DockPanel
            side="bottom" gridArea="auto" tabs={BOTTOM_TABS} activeTab={L.bottomTab} open={L.bottomOpen}
            onTabChange={(t) => setAstralLayout({ bottomTab: t })}
            onToggle={(o) => setAstralLayout({ bottomOpen: o })}
          >
            {L.bottomTab === 'timeline' ? (
              <AstralTimeline />
            ) : (
              <div className="ast-empty">
                <i className={BOTTOM_TABS.find((t) => t.id === L.bottomTab)?.icon} />
                <p>{L.bottomTab === 'graph' ? 'Graph Editor arrives in Phase 8' : 'Audio waveforms arrive in a later phase'}</p>
              </div>
            )}
          </DockPanel>
        </div>
      </div>
    </div>
  );
};
