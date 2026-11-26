import React, { useEffect, useRef, useState } from 'react';
import HorizontalBarrelWheelPicker from '../ui/HorizontalBarrelWheelPicker';
import {
  AePanelId,
  DockSlotId,
  DockSlotState,
  FloatingPanelState,
  HIDDEN_PANEL_IDS,
  PANEL_CATALOG,
  PANEL_MAP,
} from './useDockLayout';

export interface NoirDockFrameProps {
  slotId: DockSlotId;
  slot: DockSlotState;
  isSplitOpen: boolean;
  isMaximized: boolean;
  canSplit: boolean;
  onSelectPanel: (panelId: AePanelId) => void;
  onOpenPanel?: (panelId: AePanelId) => void;
  onStartDragPanel: (panelId: AePanelId, e: React.PointerEvent) => void;
  onFloatPanel: (panelId: AePanelId) => void;
  onToggleSplit: () => void;
  onToggleMaximize: () => void;
  onRestoreLayout: () => void;
  onHoverZone: (zone: DockSlotId) => void;
  style?: React.CSSProperties;
  children: React.ReactNode;
}

export const NoirDockFrame: React.FC<NoirDockFrameProps> = ({
  slotId,
  slot,
  isSplitOpen,
  isMaximized,
  canSplit,
  onSelectPanel,
  onOpenPanel,
  onStartDragPanel,
  onFloatPanel,
  onToggleSplit,
  onToggleMaximize,
  onRestoreLayout,
  onHoverZone,
  style,
  children,
}) => {
  const wheelItems = slot.panels.filter((id) => !HIDDEN_PANEL_IDS.has(id)).map((id) => ({
    value: id,
    label: PANEL_MAP[id]?.shortLabel ?? id,
  }));

  /* Category + quick-search finder for all AE panels. */
  const [finderOpen, setFinderOpen] = useState(false);
  const [finderQuery, setFinderQuery] = useState('');
  const [finderCategory, setFinderCategory] = useState('All');
  const visibleCatalog = PANEL_CATALOG.filter((p) => !HIDDEN_PANEL_IDS.has(p.id));
  const categories = ['All', ...Array.from(new Set(visibleCatalog.map((p) => p.group)))];
  const finderResults = visibleCatalog.filter((p) => {
    const inCat = finderCategory === 'All' || p.group === finderCategory;
    const q = finderQuery.trim().toLowerCase();
    return inCat && (!q || p.label.toLowerCase().includes(q) || p.shortLabel.toLowerCase().includes(q));
  });

  return (
    <div
      className={`noir-dock-frame ${isMaximized ? 'is-maximized' : ''}`}
      style={style}
      onPointerEnter={() => onHoverZone(slotId)}
    >
      <div className="noir-dock-frame-head">
        {slot.panels.length > 0 ? (
          <>
            <button
              type="button"
              className="noir-dock-grip"
              title="Drag panel to dock into another frame or center viewport to float"
              onPointerDown={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onStartDragPanel(slot.active, e);
              }}
            >
              ⋮⋮
            </button>

            <div className="noir-dock-wheel-cell">
              <HorizontalBarrelWheelPicker<AePanelId>
                ariaLabel={`${slotId} panel selector`}
                items={wheelItems}
                value={slot.active}
                itemWidth={82}
                height={26}
                onChange={(_idx, val) => onSelectPanel(val)}
              />
            </div>

            <button
              type="button"
              className={`noir-dock-act-btn ${finderOpen ? 'is-on' : ''}`}
              title="Find a panel — search by name or category"
              onClick={() => setFinderOpen((v) => !v)}
            >⌕</button>

            {finderOpen && (
              <div className="ae-panel-finder" onPointerDown={(e) => e.stopPropagation()}>
                <div className="ae-panel-finder-head">Panel Finder <button onClick={() => setFinderOpen(false)}>✕</button></div>
                <input
                  className="ae-panel-finder-input"
                  autoFocus
                  placeholder="Search panels…"
                  value={finderQuery}
                  onChange={(e) => setFinderQuery(e.target.value)}
                />
                <div className="ae-panel-finder-cats">
                  {categories.map((c) => (
                    <button key={c} className={finderCategory === c ? 'is-active' : ''} onClick={() => setFinderCategory(c)}>{c}</button>
                  ))}
                </div>
                <div className="ae-panel-finder-list">
                  {finderResults.map((p) => (
                    <button
                      key={p.id}
                      className={`ae-panel-finder-item ${slot.active === p.id ? 'is-active' : ''}`}
                      onClick={() => { (onOpenPanel ?? onSelectPanel)(p.id); setFinderOpen(false); setFinderQuery(''); }}
                    >
                      <span>{p.label}</span><em>{p.group}</em>
                    </button>
                  ))}
                  {finderResults.length === 0 && <div className="ae-panel-finder-empty">No panels match “{finderQuery}”</div>}
                </div>
              </div>
            )}

            <div className="noir-dock-frame-actions">
              {(canSplit || isSplitOpen) && (
                <button
                  type="button"
                  className="noir-dock-act-btn"
                  title={isSplitOpen ? 'Merge Stacked Split Frame' : 'Split Dock Vertically'}
                  onClick={onToggleSplit}
                >
                  {isSplitOpen ? '⊟' : '⊞'}
                </button>
              )}
              <button
                type="button"
                className="noir-dock-act-btn"
                title="Undock / Float Panel Window"
                onClick={() => onFloatPanel(slot.active)}
              >
                ⧉
              </button>
              <button
                type="button"
                className={`noir-dock-act-btn ${isMaximized ? 'is-on' : ''}`}
                title="Maximize / Restore Frame (~)"
                onClick={onToggleMaximize}
              >
                {isMaximized ? '🗗' : '⤢'}
              </button>
            </div>
          </>
        ) : (
          <div className="noir-dock-empty-bar">
            <span>Empty Frame</span>
            <button type="button" className="noir-dock-restore-btn" onClick={onRestoreLayout}>
              Restore Layout
            </button>
          </div>
        )}
      </div>

      <div className="noir-dock-frame-body">{children}</div>
    </div>
  );
};

export interface FloatingPanelWindowProps {
  win: FloatingPanelState;
  onFocus: () => void;
  onUpdateRect: (patch: Partial<Omit<FloatingPanelState, 'id'>>) => void;
  onDock: (slot: DockSlotId) => void;
  onBubble: () => void;
  onClose: () => void;
  children: React.ReactNode;
}

export const FloatingPanelWindow: React.FC<FloatingPanelWindowProps> = ({
  win,
  onFocus,
  onUpdateRect,
  onDock,
  onBubble,
  onClose,
  children,
}) => {
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);
  const resizeRef = useRef<{ startX: number; startY: number; origW: number; origH: number } | null>(null);
  const meta = PANEL_MAP[win.id];

  const startMove = (e: React.PointerEvent) => {
    e.preventDefault();
    onFocus();
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: win.x, origY: win.y };
    const onMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      const nx = Math.max(8, Math.min(window.innerWidth - 120, dragRef.current.origX + (ev.clientX - dragRef.current.startX)));
      const ny = Math.max(36, Math.min(window.innerHeight - 80, dragRef.current.origY + (ev.clientY - dragRef.current.startY)));
      onUpdateRect({ x: nx, y: ny });
    };
    const onUp = () => {
      dragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  const startResize = (e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    onFocus();
    resizeRef.current = { startX: e.clientX, startY: e.clientY, origW: win.w, origH: win.h };
    const onMove = (ev: PointerEvent) => {
      if (!resizeRef.current) return;
      const nw = Math.max(220, Math.min(window.innerWidth - win.x - 10, resizeRef.current.origW + (ev.clientX - resizeRef.current.startX)));
      const nh = Math.max(180, Math.min(window.innerHeight - win.y - 10, resizeRef.current.origH + (ev.clientY - resizeRef.current.startY)));
      onUpdateRect({ w: nw, h: nh });
    };
    const onUp = () => {
      resizeRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  return (
    <div
      className="noir-float-win"
      style={{ left: win.x, top: win.y, width: win.w, height: win.h, zIndex: win.z }}
      onPointerDown={onFocus}
    >
      <div className="noir-float-head" onPointerDown={startMove}>
        <span className="noir-dock-grip" aria-hidden="true">⋮⋮</span>
        <span className="noir-float-title">{meta?.label ?? win.id}</span>
        <button
          type="button"
          className="noir-float-dock-btn"
          title="Dock into Left Dock"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onDock('leftTop')}
        >
          Dock L
        </button>
        <button
          type="button"
          className="noir-float-dock-btn"
          title="Dock into Right Dock"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={() => onDock('rightTop')}
        >
          Dock R
        </button>
        <button
          type="button"
          className="noir-float-bubble-btn"
          title="Collapse to Floating Bubble Hub"
          aria-label="Collapse panel into floating bubble"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onBubble}
        >
          <svg width="11" height="11" viewBox="0 0 16 16" fill="none" aria-hidden="true">
            <circle cx="8" cy="8" r="5.6" stroke="currentColor" strokeWidth="1.5" />
            <circle cx="8" cy="8" r="2.3" fill="currentColor" />
          </svg>
        </button>
        <button
          type="button"
          className="noir-float-close"
          title="Close / Re-Dock Panel"
          onPointerDown={(e) => e.stopPropagation()}
          onClick={onClose}
        >
          ✕
        </button>
      </div>
      <div className="noir-float-body">{children}</div>
      <div className="noir-float-resize" title="Drag to resize window" onPointerDown={startResize} />
    </div>
  );
};

export interface FloatingBubbleHubProps {
  bubbledPanels: FloatingPanelState[];
  pos: { x: number; y: number };
  open: boolean;
  onMovePos: (x: number, y: number) => void;
  onSetOpen: (open: boolean) => void;
  onExpandPanel: (panelId: AePanelId) => void;
  onDockAll: () => void;
}

export const FloatingBubbleHub: React.FC<FloatingBubbleHubProps> = ({
  bubbledPanels,
  pos,
  open,
  onMovePos,
  onSetOpen,
  onExpandPanel,
  onDockAll,
}) => {
  const [selectedId, setSelectedId] = useState<AePanelId>(() => bubbledPanels[0]?.id ?? 'properties');
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number; moved: boolean } | null>(null);

  useEffect(() => {
    if (bubbledPanels.length > 0 && !bubbledPanels.some((p) => p.id === selectedId)) {
      setSelectedId(bubbledPanels[0].id);
    }
  }, [bubbledPanels, selectedId]);

  if (bubbledPanels.length === 0) return null;

  const vw = typeof window !== 'undefined' ? window.innerWidth : 1440;
  const vh = typeof window !== 'undefined' ? window.innerHeight : 900;
  const orbX = Math.max(10, Math.min(vw - 56, pos.x));
  const orbY = Math.max(44, Math.min(vh - 56, pos.y));

  const wheelItems = bubbledPanels.map((p) => ({
    value: p.id,
    label: PANEL_MAP[p.id]?.shortLabel ?? p.id,
  }));

  const drawerW = 290;
  const drawerH = 122;
  const drawerLeft = orbX + drawerW + 58 < vw ? orbX + 52 : Math.max(10, orbX - drawerW - 10);
  const drawerTop = Math.max(46, Math.min(vh - drawerH - 12, orbY - 12));

  const onOrbPointerDown = (e: React.PointerEvent) => {
    e.preventDefault();
    dragRef.current = { startX: e.clientX, startY: e.clientY, origX: orbX, origY: orbY, moved: false };
    const onMove = (ev: PointerEvent) => {
      if (!dragRef.current) return;
      const dx = ev.clientX - dragRef.current.startX;
      const dy = ev.clientY - dragRef.current.startY;
      if (Math.hypot(dx, dy) > 4) {
        dragRef.current.moved = true;
      }
      const nx = Math.max(10, Math.min(window.innerWidth - 56, dragRef.current.origX + dx));
      const ny = Math.max(44, Math.min(window.innerHeight - 56, dragRef.current.origY + dy));
      onMovePos(nx, ny);
    };
    const onUp = () => {
      const wasClick = dragRef.current && !dragRef.current.moved;
      dragRef.current = null;
      window.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
      window.removeEventListener('pointercancel', onUp);
      if (wasClick) {
        onSetOpen(!open);
      }
    };
    window.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    window.addEventListener('pointercancel', onUp);
  };

  return (
    <>
      <button
        type="button"
        className={`noir-bubble-orb ${open ? 'is-open' : ''}`}
        style={{ left: orbX, top: orbY }}
        title={`Floating Bubble Hub (${bubbledPanels.length} collapsed panel${bubbledPanels.length > 1 ? 's' : ''}) — Drag to move, click to select`}
        onPointerDown={onOrbPointerDown}
      >
        <span className="noir-bubble-ring" />
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true">
          <rect x="4" y="4" width="7" height="7" rx="1.6" />
          <rect x="13" y="4" width="7" height="7" rx="1.6" />
          <rect x="4" y="13" width="7" height="7" rx="1.6" />
          <circle cx="16.5" cy="16.5" r="3.5" fill="#22d3ee" stroke="none" />
        </svg>
        <span className="noir-bubble-badge">{bubbledPanels.length}</span>
      </button>

      {open && (
        <div
          className="noir-bubble-drawer"
          style={{ left: drawerLeft, top: drawerTop, width: drawerW }}
        >
          <div className="noir-bubble-drawer-head">
            <span className="noir-fx-dot" />
            <span>Grouped Bubble Hub · {bubbledPanels.length}</span>
            <button type="button" className="noir-float-dock-btn" onClick={onDockAll}>
              Dock All
            </button>
            <button type="button" className="noir-float-close" onClick={() => onSetOpen(false)}>
              ✕
            </button>
          </div>

          <div className="noir-bubble-wheel-wrap">
            <HorizontalBarrelWheelPicker<AePanelId>
              ariaLabel="Grouped Bubbled Panels Selector"
              items={wheelItems}
              value={selectedId}
              height={34}
              itemWidth={102}
              onChange={(_idx, val) => setSelectedId(val)}
            />
          </div>

          <div className="noir-bubble-drawer-foot">
            <span className="noir-bubble-picked-name">
              {PANEL_MAP[selectedId]?.label ?? selectedId}
            </span>
            <button
              type="button"
              className="ae-mini-btn is-primary"
              onClick={() => onExpandPanel(selectedId)}
            >
              Expand Panel ↗
            </button>
          </div>
        </div>
      )}
    </>
  );
};

export default NoirDockFrame;
