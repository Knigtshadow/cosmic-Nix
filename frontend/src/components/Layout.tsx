import React, { useEffect, useRef, useState } from 'react';
import { TopBar } from './panels/TopBar';
import { ProjectBin } from './panels/ProjectBin';
import { PreviewCanvas } from './panels/PreviewCanvas';
import { InspectorPanel } from './panels/InspectorPanel';
import { TimelinePanel } from './panels/TimelinePanel';
import { CosmosWorkspace } from './cosmos/CosmosWorkspace';
import { useStudioStore } from '@/store/useStudioStore';

export const PROJECT_BIN_WIDTH_PX = 280;
export const INSPECTOR_WIDTH_PX = 340;
export const TIMELINE_MIN_HEIGHT_PX = 260;

type ActiveSplitter = 'bin' | 'inspector' | 'timeline' | null;

export interface LayoutProps {
  binOpen: boolean;
  inspectorOpen: boolean;
  binWidth: number;
  inspectorWidth: number;
  timelineHeight: number;
  onToggleBin: () => void;
  onToggleInspector: () => void;
  onResizeBin: (nextWidth: number) => void;
  onResizeInspector: (nextWidth: number) => void;
  onResizeTimeline: (nextHeight: number) => void;
}

interface EdgeToggleProps {
  side: 'left' | 'right';
  collapsed: boolean;
  label: string;
  shortcut: string;
  onToggle: () => void;
}

const EdgeToggle: React.FC<EdgeToggleProps> = ({ side, collapsed, label, shortcut, onToggle }) => {
  const pointsRight = side === 'left' ? collapsed : !collapsed;
  const action = collapsed ? 'Show' : 'Hide';

  return (
    <button
      type="button"
      onPointerDown={(e) => e.stopPropagation()}
      onClick={onToggle}
      title={`${action} ${label} (${shortcut})`}
      aria-label={`${action} ${label}`}
      aria-expanded={!collapsed}
      className={`absolute top-1/2 -translate-y-1/2 z-30 w-6 h-16 flex items-center justify-center border border-[#2b394d] bg-[#0f151d]/90 text-gray-300 hover:text-cyan-300 hover:bg-[#182230] hover:border-cyan-400/50 text-base font-semibold leading-none shadow-lg backdrop-blur-sm transition-colors ${
        side === 'left' ? 'left-0 rounded-r-md border-l-0' : 'right-0 rounded-l-md border-r-0'
      }`}
    >
      {pointsRight ? '>' : '<'}
    </button>
  );
};

export const Layout: React.FC<LayoutProps> = ({
  binOpen,
  inspectorOpen,
  binWidth,
  inspectorWidth,
  timelineHeight,
  onToggleBin,
  onToggleInspector,
  onResizeBin,
  onResizeInspector,
  onResizeTimeline,
}) => {
  const workspaceMode = useStudioStore((s) => s.workspaceMode);
  const [activeSplitter, setActiveSplitter] = useState<ActiveSplitter>(null);
  const dragOriginRef = useRef<{ pointerCoord: number; initialSize: number }>({
    pointerCoord: 0,
    initialSize: 0,
  });

  useEffect(() => {
    if (!activeSplitter) return undefined;

    const onPointerMove = (e: PointerEvent): void => {
      const { pointerCoord, initialSize } = dragOriginRef.current;
      if (activeSplitter === 'bin') {
        onResizeBin(initialSize + (e.clientX - pointerCoord));
      } else if (activeSplitter === 'inspector') {
        onResizeInspector(initialSize + (pointerCoord - e.clientX));
      } else if (activeSplitter === 'timeline') {
        onResizeTimeline(initialSize + (pointerCoord - e.clientY));
      }
    };

    const onPointerUp = (): void => {
      setActiveSplitter(null);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, [activeSplitter, onResizeBin, onResizeInspector, onResizeTimeline]);

  const startSplitterDrag = (
    splitter: Exclude<ActiveSplitter, null>,
    pointerCoord: number,
    initialSize: number
  ) => {
    dragOriginRef.current = { pointerCoord, initialSize };
    setActiveSplitter(splitter);
  };

  const columns = `${binOpen ? binWidth : 0}px minmax(0, 1fr) ${
    inspectorOpen ? inspectorWidth : 0
  }px`;
  const effectiveTimelineHeight = Math.max(TIMELINE_MIN_HEIGHT_PX, timelineHeight);

  return (
    <div className="h-screen w-screen bg-[#121922] text-gray-300 overflow-hidden flex flex-col">
      {/* Global Workstation TopBar */}
      <TopBar />

      {/* Main Workspace Split Grid */}
      <div
        className={`flex-1 min-h-0 overflow-hidden grid ${
          activeSplitter
            ? 'select-none'
            : 'transition-[grid-template-columns] duration-200 ease-out'
        }`}
        style={{
          gridTemplateColumns: workspaceMode === 'cosmos' ? 'minmax(0, 1fr)' : columns,
          gridTemplateRows: `minmax(0, 1fr) ${effectiveTimelineHeight}px`,
        }}
      >
        {workspaceMode === 'cosmos' ? (
          <div className="min-w-0 min-h-0 overflow-hidden">
            <CosmosWorkspace />
          </div>
        ) : (
          <>
            {/* Top-Left: Project Bin */}
            <div className="min-w-0 min-h-0 overflow-hidden" aria-hidden={!binOpen}>
              <div className={`h-full ${binOpen ? '' : 'invisible'}`} style={{ width: binWidth }}>
                <ProjectBin />
              </div>
            </div>

            {/* Top-Center: Preview Canvas */}
            <div className="relative min-w-0 min-h-0 overflow-hidden">
              <PreviewCanvas />

              {binOpen && (
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Resize Project Bin"
                  title="Drag to resize Project Bin (Double-click to reset)"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    startSplitterDrag('bin', e.clientX, binWidth);
                  }}
                  onDoubleClick={() => onResizeBin(PROJECT_BIN_WIDTH_PX)}
                  className={`absolute top-0 bottom-0 left-0 w-1.5 z-20 cursor-col-resize transition-colors ${
                    activeSplitter === 'bin' ? 'bg-cyan-400/70' : 'hover:bg-cyan-400/45'
                  }`}
                />
              )}

              <EdgeToggle
                side="left"
                collapsed={!binOpen}
                label="Project Bin"
                shortcut="["
                onToggle={onToggleBin}
              />

              {inspectorOpen && (
                <div
                  role="separator"
                  aria-orientation="vertical"
                  aria-label="Resize Inspector"
                  title="Drag to resize Inspector (Double-click to reset)"
                  onPointerDown={(e) => {
                    e.preventDefault();
                    startSplitterDrag('inspector', e.clientX, inspectorWidth);
                  }}
                  onDoubleClick={() => onResizeInspector(INSPECTOR_WIDTH_PX)}
                  className={`absolute top-0 bottom-0 right-0 w-1.5 z-20 cursor-col-resize transition-colors ${
                    activeSplitter === 'inspector' ? 'bg-cyan-400/70' : 'hover:bg-cyan-400/45'
                  }`}
                />
              )}

              <EdgeToggle
                side="right"
                collapsed={!inspectorOpen}
                label="Inspector"
                shortcut="]"
                onToggle={onToggleInspector}
              />
            </div>

            {/* Top-Right: Inspector Panel */}
            <div className="min-w-0 min-h-0 overflow-hidden" aria-hidden={!inspectorOpen}>
              <div
                className={`h-full ${inspectorOpen ? '' : 'invisible'}`}
                style={{ width: inspectorWidth }}
              >
                <InspectorPanel />
              </div>
            </div>
          </>
        )}

        {/* Bottom Dock: Timeline + Graph Editor */}
        <div
          className={`relative z-10 min-w-0 min-h-0 border-t-2 border-[#2b394d] shadow-[0_-8px_20px_rgba(0,0,0,0.45)] ${
            workspaceMode === 'cosmos' ? '' : 'col-span-3'
          }`}
          style={{ minHeight: TIMELINE_MIN_HEIGHT_PX }}
        >
          <div
            role="separator"
            aria-orientation="horizontal"
            aria-label="Resize Timeline"
            title="Drag to resize Timeline height (Double-click to reset)"
            onPointerDown={(e) => {
              e.preventDefault();
              startSplitterDrag('timeline', e.clientY, effectiveTimelineHeight);
            }}
            onDoubleClick={() => onResizeTimeline(280)}
            className={`absolute -top-1 left-0 right-0 h-2 z-30 cursor-row-resize transition-colors ${
              activeSplitter === 'timeline' ? 'bg-cyan-400/70' : 'hover:bg-cyan-400/45'
            }`}
          />
          <TimelinePanel />
        </div>
      </div>
    </div>
  );
};

export default Layout;
