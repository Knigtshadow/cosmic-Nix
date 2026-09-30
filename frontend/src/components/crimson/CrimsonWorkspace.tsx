import React from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { InspectorPanel } from './InspectorPanel';
import { PreviewPanel } from './PreviewPanel';
import { ProjectPanel as CrimsonProjectPanel } from './ProjectPanel';
import { TimelineShell } from './TimelineShell';

/* ── Crimson Workspace ────────────────────────────────────────────────
   The panel-layout workspace.
   CSS Grid: Project (280px) | Preview (1fr) | Inspector (320px)
   Timeline below: 280px height, 4 tabs
   Matches the design file's #crimson-workspace exactly.
   ────────────────────────────────────────────────────────────────── */

export const CrimsonWorkspace: React.FC = () => {
  const { activeInspectorTab, setActiveInspectorTab, activeTimelineTab, setActiveTimelineTab } = useWorkspaceStore();

  return (
    <div id="crimson-workspace" className="crimson-workspace-grid h-full flex flex-col overflow-hidden">
      {/* ── Main 3-column grid ─────────────────────────────── */}
      <div className="flex-1 flex overflow-hidden">
        {/* Left: Project Panel */}
        <aside className="crimson-panel border-r border-[var(--border-panel)] flex flex-col shrink-0 z-30 relative" style={{ width: '280px' }}>
          <div className="resize-handle-right absolute right-0 top-0 bottom-0 w-1.5 z-50 cursor-col-resize hover:bg-white/20 active:bg-white/30" />
          <CrimsonProjectPanel />
        </aside>

        {/* Center: Preview */}
        <main className="flex-1 flex flex-col overflow-hidden">
          <PreviewPanel />
        </main>

        {/* Right: Inspector */}
        <aside className="crimson-panel border-l border-[var(--border-panel)] flex flex-col shrink-0 z-30 relative" style={{ width: '320px' }}>
          <div className="resize-handle-left absolute left-0 top-0 bottom-0 w-1.5 z-50 cursor-col-resize hover:bg-white/20 active:bg-white/30" />
          <InspectorPanel />
        </aside>
      </div>

      {/* ── Timeline (bottom, 280px) ───────────────────────── */}
      <div className="timeline-shell-container border-t border-[var(--border-panel)] shrink-0 z-30 relative" style={{ height: '280px' }}>
        <div className="resize-handle-top absolute top-0 left-0 right-0 h-1.5 z-50 cursor-row-resize hover:bg-white/20 active:bg-white/30" />

        {/* Timeline tab bar */}
        <div className="flex border-b border-[var(--border-tab)] shrink-0 bg-[var(--bg-toolbar)]">
          {TIMELINE_TABS.map((tab) => (
            <button
              key={tab.id}
              onClick={() => setActiveTimelineTab(tab.id)}
              className={`flex-1 text-[10px] py-1.5 border-b-2 transition px-2 ${
                activeTimelineTab === tab.id
                  ? 'text-white border-[var(--accent-blue)] bg-[var(--accent-blue)]/5'
                  : 'text-[var(--text-muted)] border-transparent hover:text-white'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Timeline content */}
        <div className="flex-1 overflow-hidden">
          <TimelineShell />
        </div>
      </div>
    </div>
  );
};

const TIMELINE_TABS = [
  { id: 'timeline' as const, label: 'Timeline' },
  { id: 'graph' as const, label: 'Graph Editor' },
  { id: 'keys' as const, label: 'Property Keys' },
  { id: 'markers' as const, label: 'Markers' },
];
