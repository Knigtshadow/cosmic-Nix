import React, { useRef, useEffect } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { ProjectDataBin } from '@/components/ProjectDataBin.tsx';
import { ProgramMonitor } from '@/components/ProgramMonitor.tsx';
import { InspectorPanel } from '@/components/InspectorPanel.tsx';
import { TimelineAndGraphPanel } from '@/components/TimelineAndGraphPanel.tsx';

/* ── Crimson Workspace (Compact After Effects NLE + Compositor Layout) ────
   Resizable 3-column upper area (ProjectDataBin | ProgramMonitor | InspectorPanel)
   + Bottom Authentic After Effects Timeline (`TLW` / `TDB` / `BEE` / `CGraph`).
   ────────────────────────────────────────────────────────────────────────── */

export const CrimsonWorkspace: React.FC = React.memo(() => {
  const { layoutState, setLayoutState } = useWorkspaceStore();
  const isDraggingDivider = useRef<'bin' | 'props' | 'timeline' | null>(null);

  useEffect(() => {
    const handleMouseMove = (e: MouseEvent) => {
      if (!isDraggingDivider.current) return;
      const dir = isDraggingDivider.current;
      if (dir === 'bin') {
        setLayoutState({ binWidth: Math.max(175, Math.min(400, e.clientX)) });
      } else if (dir === 'props') {
        setLayoutState({ propsWidth: Math.max(220, Math.min(440, window.innerWidth - e.clientX)) });
      } else if (dir === 'timeline') {
        setLayoutState({ timelineHeight: Math.max(170, Math.min(540, window.innerHeight - e.clientY)) });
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
    <div className="flex-1 flex flex-col p-1 gap-1 overflow-hidden relative select-none bg-phoenix-bg h-full min-h-0">
      {/* Upper Section: Project Media | Composition Viewer | Properties Inspector */}
      <div className="flex-1 flex gap-1 min-h-0 overflow-hidden">
        {/* Left: Project Media Bin */}
        <div
          className="phoenix-panel flex flex-col shrink-0"
          style={{ width: `${layoutState.binWidth}px` }}
        >
          <ProjectDataBin />
        </div>

        <div
          className="resize-handle-h"
          onMouseDown={() => {
            isDraggingDivider.current = 'bin';
            document.body.style.cursor = 'col-resize';
          }}
        />

        {/* Center: Composition Viewer */}
        <div className="phoenix-panel flex-1 flex flex-col min-w-0">
          <ProgramMonitor />
        </div>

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

      {/* Bottom: After Effects Timeline (`TLW`) & Graph Editor (`CGraph`) */}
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
