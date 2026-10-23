import React, { useRef, useEffect } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { ProjectPanel } from './crimson/ProjectPanel.tsx';
import { PreviewPanel } from './crimson/PreviewPanel.tsx';
import { InspectorPanel } from './crimson/InspectorPanel.tsx';
import { TimelineShell } from './crimson/TimelineShell.tsx';

/* ── Crimson Workspace ────────────────────────────────────────────────
   The panel-layout workspace — the primary editing environment.
   Resizable 3-column upper area (Bin | Preview | Inspector) + Timeline below.
   Matches Cosmic_Nix_Alpha.html structure with full dynamic resize handles.
   ────────────────────────────────────────────────────────────────── */

export const CrimsonWorkspace: React.FC = () => {
  const { layoutState, setLayoutState } = useWorkspaceStore();
  const isDraggingDivider = useRef<'bin' | 'props' | 'timeline' | null>(null);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingDivider.current) return;
      const dir = isDraggingDivider.current;
      if (dir === 'bin') {
        setLayoutState({ binWidth: Math.max(180, Math.min(500, e.clientX)) });
      } else if (dir === 'props') {
        setLayoutState({ propsWidth: Math.max(220, Math.min(500, window.innerWidth - e.clientX)) });
      } else if (dir === 'timeline') {
        setLayoutState({ timelineHeight: Math.max(150, Math.min(600, window.innerHeight - e.clientY)) });
      }
    };

    const handleMouseUp = () => {
      if (isDraggingDivider.current) {
        isDraggingDivider.current = null;
        document.body.style.cursor = 'default';
      }
    };

    window.addEventListener('mousemove', handleMouseMove);
    window.addEventListener('mouseup', handleMouseUp);
    return () => {
      window.removeEventListener('mousemove', handleMouseMove);
      window.removeEventListener('mouseup', handleMouseUp);
    };
  }, [setLayoutState]);

  return (
    <div className="flex-1 flex flex-col p-4 gap-4 overflow-hidden relative select-none">
      {/* Upper Section: Project Bin | Preview Monitor | Inspector */}
      <div className="flex-1 flex gap-2 min-h-0">
        {/* Project Bin */}
        <div className="phoenix-panel flex flex-col" style={{ width: `${layoutState.binWidth}px` }}>
          <ProjectPanel />
        </div>

        {/* Left Resize Handle */}
        <div
          className="resize-handle-h"
          onMouseDown={() => {
            isDraggingDivider.current = 'bin';
            document.body.style.cursor = 'col-resize';
          }}
        />

        {/* Viewport & Monitor */}
        <div className="phoenix-panel flex-1 flex flex-col min-w-0">
          <PreviewPanel />
        </div>

        {/* Right Resize Handle */}
        <div
          className="resize-handle-h"
          onMouseDown={() => {
            isDraggingDivider.current = 'props';
            document.body.style.cursor = 'col-resize';
          }}
        />

        {/* Properties / Inspector Panel */}
        <div className="phoenix-panel flex flex-col overflow-hidden" style={{ width: `${layoutState.propsWidth}px` }}>
          <InspectorPanel />
        </div>
      </div>

      {/* Horizontal Resize Handle for Timeline */}
      <div
        className="resize-handle-v"
        onMouseDown={() => {
          isDraggingDivider.current = 'timeline';
          document.body.style.cursor = 'row-resize';
        }}
      />

      {/* Timeline Panel */}
      <div className="phoenix-panel flex flex-col" style={{ height: `${layoutState.timelineHeight}px` }}>
        <TimelineShell />
      </div>
    </div>
  );
};

export default CrimsonWorkspace;
