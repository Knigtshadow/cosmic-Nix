import React from 'react';

/* ── DockPanel ────────────────────────────────────────────────────────
   Tabbed panel that collapses to a slim rail.
   side='left'|'right' → collapses to a vertical 36px icon rail.
   side='bottom'      → collapses to its horizontal tab strip.
   Clicking a rail icon re-opens the panel on that tab.
   ────────────────────────────────────────────────────────────────── */

export interface DockTab<T extends string> {
  id: T;
  label: string;
  icon: string; // FontAwesome class, e.g. 'fa-solid fa-folder'
}

interface DockPanelProps<T extends string> {
  side: 'left' | 'right' | 'bottom';
  tabs: DockTab<T>[];
  activeTab: T;
  open: boolean;
  onTabChange: (tab: T) => void;
  onToggle: (open: boolean) => void;
  actions?: React.ReactNode;
  children: React.ReactNode;
  gridArea: string;
}

const COLLAPSE_ICON: Record<'left' | 'right' | 'bottom', [string, string]> = {
  // [icon when open (collapse), icon when closed (expand)]
  left: ['fa-angles-left', 'fa-angles-right'],
  right: ['fa-angles-right', 'fa-angles-left'],
  bottom: ['fa-angles-down', 'fa-angles-up'],
};

export function DockPanel<T extends string>({
  side, tabs, activeTab, open, onTabChange, onToggle, actions, children, gridArea,
}: DockPanelProps<T>) {
  const [collapseIcon, expandIcon] = COLLAPSE_ICON[side];
  const isSide = side !== 'bottom';

  if (!open && isSide) {
    return (
      <aside className={`ast-panel ast-rail ast-rail--${side}`} style={{ gridArea }}>
        <button
          className="ast-icon-btn"
          onClick={() => onToggle(true)}
          title="Expand panel"
          aria-label="Expand panel"
        >
          <i className={`fa-solid ${expandIcon}`} />
        </button>
        <div className="ast-rail-divider" />
        {tabs.map((t) => (
          <button
            key={t.id}
            className={`ast-icon-btn ${t.id === activeTab ? 'is-active' : ''}`}
            onClick={() => { onTabChange(t.id); onToggle(true); }}
            title={t.label}
            aria-label={t.label}
          >
            <i className={t.icon} />
          </button>
        ))}
      </aside>
    );
  }

  const Tag = isSide ? 'aside' : 'section';

  return (
    <Tag className={`ast-panel ast-dock ast-dock--${side} ${open ? '' : 'is-collapsed'}`} style={{ gridArea }}>
      <header className="ast-dock-header">
        <div className="ast-tabs" role="tablist">
          {tabs.map((t) => (
            <button
              key={t.id}
              role="tab"
              aria-selected={t.id === activeTab}
              className={`ast-tab ${t.id === activeTab ? 'is-active' : ''}`}
              onClick={() => { onTabChange(t.id); if (!open) onToggle(true); }}
            >
              <i className={t.icon} />
              <span>{t.label}</span>
            </button>
          ))}
        </div>
        <div className="ast-dock-actions">
          {actions}
          <button
            className="ast-icon-btn"
            onClick={() => onToggle(!open)}
            title={open ? 'Collapse panel' : 'Expand panel'}
            aria-label={open ? 'Collapse panel' : 'Expand panel'}
          >
            <i className={`fa-solid ${open ? collapseIcon : expandIcon}`} />
          </button>
        </div>
      </header>
      {open && <div className="ast-dock-body" role="tabpanel">{children}</div>}
    </Tag>
  );
}
