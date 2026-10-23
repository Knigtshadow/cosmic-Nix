import React, { useRef, useEffect } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { ProjectDataBin } from '@/components/ProjectDataBin.tsx';
import { ProgramMonitor } from '@/components/ProgramMonitor.tsx';
import { InspectorPanel } from '@/components/InspectorPanel.tsx';
import { TimelineAndGraphPanel } from '@/components/TimelineAndGraphPanel.tsx';

/* ── Crimson Workspace (NLE Timeline + Touch Ingestion & Program Monitor) ──
   Resizable 3-column upper area (ProjectDataBin | ProgramMonitor | InspectorPanel)
   + Bottom Accordion Timeline with Keyframe Lanes & Touch Toolbar.
   ────────────────────────────────────────────────────────────────────────── */

export const CrimsonWorkspace: React.FC = React.memo(() => {
  const { layoutState, setLayoutState } = useWorkspaceStore();
  const isDraggingDivider = useRef<'bin' | 'props' | 'timeline' | null>(null);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingDivider.current) return;
      const dir = isDraggingDivider.current;
      if (dir === 'bin') {
        setLayoutState({ binWidth: Math.max(200, Math.min(460, e.clientX)) });
      } else if (dir === 'props') {
        setLayoutState({ propsWidth: Math.max(260, Math.min(500, window.innerWidth - e.clientX)) });
      } else if (dir === 'timeline') {
        setLayoutState({ timelineHeight: Math.max(180, Math.min(560, window.innerHeight - e.clientY)) });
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
    <div className="flex-1 flex flex-col p-2 gap-1.5 overflow-hidden relative select-none bg-phoenix-bg h-full min-h-0">
      {/* Upper Section: Project & Data Bin | Program Monitor | Reorderable Inspector */}
      <div className="flex-1 flex gap-1.5 min-h-0 overflow-hidden">
        {/* Left: Project & Data Bin */}
        <div
          className="phoenix-panel flex flex-col shrink-0"
          style={{ width: `${layoutState.binWidth}px` }}
        >
          <ProjectDataBin />
        </div>

        {/* Left Horizontal Resize Handle */}
        <div
          className="resize-handle-h"
          onMouseDown={() => {
            isDraggingDivider.current = 'bin';
            document.body.style.cursor = 'col-resize';
          }}
        />

        {/* Center: Program Monitor with WebCodecs & Touch Transport */}
        <div className="phoenix-panel flex-1 flex flex-col min-w-0">
          <ProgramMonitor />
        </div>

        {/* Right Horizontal Resize Handle */}
        <div
          className="resize-handle-h"
          onMouseDown={() => {
            isDraggingDivider.current = 'props';
            document.body.style.cursor = 'col-resize';
          }}
        />

        {/* Right: Reorderable Modifier & Properties Inspector */}
        <div
          className="phoenix-panel flex flex-col overflow-hidden shrink-0"
          style={{ width: `${layoutState.propsWidth}px` }}
        >
          <InspectorPanel />
        </div>
      </div>

      {/* Vertical Resize Handle for Timeline */}
      <div
        className="resize-handle-v"
        onMouseDown={() => {
          isDraggingDivider.current = 'timeline';
          document.body.style.cursor = 'row-resize';
        }}
      />

      {/* Bottom: 8-Layer Stack & Simultaneous Dual Value/Speed Graph Timeline */}
      <div
        className="phoenix-panel flex flex-col shrink-0"
        style={{ height: `${layoutState.timelineHeight}px` }}
      >
        <TimelineAndGraphPanel />
      </div>
    </div>
  );
});

CrimsonWorkspace.displayName = 'CrimsonWorkspace';
export default CrimsonWorkspace;
