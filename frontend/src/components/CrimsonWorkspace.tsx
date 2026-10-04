import React from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { Icon } from '@/components/Icon.tsx';
import { ProjectPanel } from './crimson/ProjectPanel.tsx';
import { PreviewPanel } from './crimson/PreviewPanel.tsx';
import { InspectorPanel } from './crimson/InspectorPanel.tsx';
import { TimelineShell } from './crimson/TimelineShell.tsx';


/* ── Crimson Workspace ────────────────────────────────────────────────
   The panel-layout workspace — the primary editing environment.
   CSS Grid: Project | Preview | Inspector
   Timeline anchored below via grid row.
   Matches the design file's #crimson-workspace exactly.
   ────────────────────────────────────────────────────────────────── */

export const CrimsonWorkspace: React.FC = () => {
  const { activeWorkspace, toggleWorkspace, isPlaying, setIsPlaying, activeModal, setActiveModal } = useWorkspaceStore();

  return (
    <div
      id="crimson-workspace"
      className={`absolute inset-0 transition-all duration-300 ${
        activeWorkspace === 'crimson' ? 'opacity-100' : 'opacity-0 pointer-events-none'
      }`}
    >
      {/* Main grid: Project | Preview | Inspector — then Timeline below */}
      <div className="flex flex-col h-[calc(100vh-48px)]">
        {/* Top row: Project | Preview | Inspector */}
        <div className="grid flex-1" style={{
          gridTemplateColumns: '280px 1fr 320px',
          gap: '1px',
        }}>
          {/* Project Panel */}
          <div className="border-r border-[#282828] bg-[#161616]">
            <ProjectPanel />
          </div>

          {/* Preview Panel */}
          <div className="bg-[#000] flex flex-col">
            <PreviewPanel />
          </div>

          {/* Inspector Panel */}
          <div className="border-l border-[#282828] bg-[#161616]">
            <InspectorPanel />
          </div>
        </div>

        {/* Timeline Shell (full width, bottom) */}
        <div className="border-t border-[#282828] bg-[#161616]" style={{ height: '280px' }}>
          <TimelineShell />
        </div>
      </div>

      {/* Modal overlays */}
    </div>
  );
};
