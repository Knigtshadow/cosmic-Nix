import React from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { InspectorPanel } from './InspectorPanel.tsx';
import { PreviewPanel } from './PreviewPanel.tsx';
import { ProjectPanel as CrimsonProjectPanel } from './ProjectPanel.tsx';
import { TimelineShell } from './TimelineShell.tsx';
import { AudioMixer } from './AudioMixer.tsx';
import { ProjectManager } from './ProjectManager.tsx';
import { RenderQueue } from './RenderQueue.tsx';
import { MediaLibrary } from './MediaLibrary.tsx';
import { CompositionPanel } from './CompositionPanel.tsx';
import { LayerPanel } from './LayerPanel.tsx';
import './CrimsonWorkspace.css';

/* ── Crimson Workspace ────────────────────────────────────────────────
   The panel-layout workspace.
   CSS Grid: Project (280px) | Preview (1fr) | Inspector (320px)
   Timeline below: 280px height, 4 tabs
   Matches the design file's #crimson-workspace exactly.
   ────────────────────────────────────────────────────────────────── */

export const CrimsonWorkspace: React.FC = () => {
  const { activeInspectorTab, setActiveInspectorTab, activeTimelineTab, setActiveTimelineTab, selectedCompId, setSelectedCompId, selectedLayerId, setSelectedLayerId } = useWorkspaceStore();
  const [leftPanelTab, setLeftPanelTab] = React.useState<'projects' | 'render' | 'media' | 'comps' | 'layers'>('projects');

  return (
    <div id="crimson-workspace" className="crimson-workspace-grid">
      {/* ── Left: Project Bin ─────────────────────────────────── */}
      <aside className="crimson-panel" style={{ gridArea: 'left' }}>
        <div className="px-4 py-2.5 border-b border-[var(--border-panel)] text-xs font-bold flex items-center gap-2 bg-[var(--bg-toolbar)]">
          <i className="fa-solid fa-folder-tree text-indigo-400"></i>
          <span>Project Bin</span>
        </div>
        <div className="p-2 space-y-1 text-xs overflow-y-auto flex-1">
          <div className="p-2 bg-[var(--bg-toolbar)] rounded text-white flex items-center gap-2">
            <i className="fa-solid fa-film text-purple-400"></i>
            Deep_Space_Sequence
          </div>
          <div className="p-2 hover:bg-[var(--bg-toolbar)] rounded text-[var(--text-muted)] flex items-center gap-2 cursor-pointer">
            <i className="fa-solid fa-video text-sky-400"></i>
            1_DeepSpace_Main.mov
          </div>
          <div className="p-2 hover:bg-[var(--bg-toolbar)] rounded text-[var(--text-muted)] flex items-center gap-2 cursor-pointer">
            <i className="fa-solid fa-music text-green-400"></i>
            ambient_space.wav
          </div>
        </div>
      </aside>

      {/* ── Center: Program Monitor ───────────────────────────── */}
      <main className="crimson-panel" style={{ gridArea: 'preview' }}>
        <PreviewPanel />
      </main>

      {/* ── Right: Inspector ─────────────────────────────────── */}
      <aside className="crimson-panel" style={{ gridArea: 'right' }}>
        <InspectorPanel />
      </aside>

      {/* ── Bottom: Timeline ─────────────────────────────────── */}
      <div className="crimson-panel" style={{ gridArea: 'timeline' }}>
        <TimelineShell />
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
