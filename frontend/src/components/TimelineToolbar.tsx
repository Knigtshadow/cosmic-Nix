import React, { useEffect, useCallback } from 'react';
import { useStudioStore, TimelineTool } from '@/store/useStudioStore.ts';
import { useWorkspaceStore, formatTimecode } from '@/stores/workspaceStore.ts';

/* ── Timeline Toolbar (Touch-First 44px+ Ergonomic Editing Suite) ─────────
   Tools:
   - Selection Tool (V)
   - Razor / Split Tool (B / ✂)
   - Ripple Trim Tool (R)
   - Delete / Ripple Delete (Trash)
   - Keyframe Toggle (◆)
   - Snapping & Zoom controls
   ────────────────────────────────────────────────────────────────────────── */

export const TimelineToolbar: React.FC<{
  snapping?: boolean;
  onToggleSnapping?: () => void;
}> = React.memo(({ snapping = true, onToggleSnapping }) => {
  const {
    activeTool,
    setActiveTool,
    splitClip,
    deleteClip,
    selectedLayerId,
    clips,
    playheadFrame,
    fps,
    toggleKeyframeAtPlayhead,
  } = useStudioStore();

  const { currentTime, zoom, setZoom, isPlaying, setIsPlaying } = useWorkspaceStore();

  // Selected clip if any
  const selectedClip = clips.find(
    (c) => c.trackId === selectedLayerId && playheadFrame >= c.startFrame && playheadFrame <= c.startFrame + c.durationFrames
  ) || clips.find((c) => c.trackId === selectedLayerId);

  const handleRazorSplit = useCallback(() => {
    splitClip(selectedClip?.id, playheadFrame);
  }, [splitClip, selectedClip?.id, playheadFrame]);

  const handleDelete = useCallback(() => {
    if (selectedClip) {
      deleteClip(selectedClip.id, activeTool === 'trim');
    }
  }, [deleteClip, selectedClip, activeTool]);

  const handleKeyframeToggle = useCallback(() => {
    toggleKeyframeAtPlayhead(selectedLayerId || 3, 'positionX');
  }, [toggleKeyframeAtPlayhead, selectedLayerId]);

  // Global Keyboard Shortcuts (V, B, R, Delete, Space)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ignore if user is typing in an input
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)) {
        return;
      }

      if (e.key === 'v' || e.key === 'V') {
        setActiveTool('select');
      } else if (e.key === 'b' || e.key === 'B') {
        setActiveTool('razor');
        handleRazorSplit();
      } else if (e.key === 'r' || e.key === 'R') {
        setActiveTool('trim');
      } else if (e.key === 'Delete' || e.key === 'Backspace') {
        handleDelete();
      } else if (e.key === 'k' || e.key === 'K') {
        handleKeyframeToggle();
      } else if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying(!isPlaying);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [setActiveTool, handleRazorSplit, handleDelete, handleKeyframeToggle, isPlaying, setIsPlaying]);

  const tools: { id: TimelineTool; label: string; icon: string; shortcut: string }[] = [
    { id: 'select', label: 'Selection', icon: 'fa-solid fa-arrow-pointer', shortcut: 'V' },
    { id: 'razor', label: 'Razor Split', icon: 'fa-solid fa-scissors', shortcut: 'B' },
    { id: 'trim', label: 'Ripple Trim', icon: 'fa-solid fa-arrows-left-right-to-line', shortcut: 'R' },
    { id: 'delete', label: 'Delete', icon: 'fa-solid fa-trash-can', shortcut: 'Del' },
    { id: 'keyframe', label: 'Keyframe', icon: 'fa-solid fa-diamond', shortcut: '◆' },
  ];

  return (
    <div
      data-tour="timeline-toolbar"
      className="h-12 bg-[#10131b] border-b border-[#242933] flex items-center justify-between px-3 shrink-0 select-none text-xs gap-3"
    >
      {/* Left: Touch Editing Tools (min 44px target) */}
      <div className="flex items-center gap-1.5">
        <div className="flex items-center bg-[#090b0f] p-1 rounded-xl border border-[#242933]">
          {tools.map((t) => {
            const isActive = activeTool === t.id;
            return (
              <button
                key={t.id}
                onClick={() => {
                  setActiveTool(t.id);
                  if (t.id === 'razor') handleRazorSplit();
                  if (t.id === 'delete') handleDelete();
                  if (t.id === 'keyframe') handleKeyframeToggle();
                }}
                title={`${t.label} Tool (${t.shortcut})`}
                className={`touch-target px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1.5 transition-all ${
                  isActive
                    ? 'bg-gradient-to-r from-indigo-500 to-sky-500 text-white shadow-[0_0_12px_rgba(99,102,241,0.5)] scale-[1.03]'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <i className={`${t.icon} text-sm`}></i>
                <span className="hidden sm:inline">{t.label}</span>
                <span className="text-[10px] opacity-60 font-mono hidden md:inline">[{t.shortcut}]</span>
              </button>
            );
          })}
        </div>

        {/* Action Button: Instant Razor Cut at Playhead */}
        <button
          onClick={handleRazorSplit}
          title="Split Selected Clip at Playhead (B)"
          className="touch-target px-3 py-1.5 rounded-xl bg-amber-500/15 border border-amber-400/30 text-amber-300 hover:bg-amber-500/25 transition-all flex items-center gap-1.5 font-semibold text-xs cursor-pointer shadow-sm"
        >
          <i className="fa-solid fa-scissors"></i>
          <span className="hidden lg:inline">Split at Playhead</span>
        </button>

        {/* Action Button: Instant Keyframe Toggle */}
        <button
          onClick={handleKeyframeToggle}
          title="Add/Toggle Keyframe (◆)"
          className="touch-target px-3 py-1.5 rounded-xl bg-sky-500/15 border border-sky-400/30 text-sky-300 hover:bg-sky-500/25 transition-all flex items-center gap-1.5 font-semibold text-xs cursor-pointer shadow-sm"
        >
          <span className="text-sm font-bold">◆</span>
          <span className="hidden lg:inline">Add Keyframe</span>
        </button>
      </div>

      {/* Center: Playhead Readout */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2 bg-[#090b0f] px-3 py-1 rounded-lg border border-[#242933] font-mono text-xs">
          <span className="text-slate-400 text-[10px]">TIME</span>
          <span className="text-sky-400 font-bold tracking-wider">{formatTimecode(currentTime)}</span>
          <span className="text-slate-600">|</span>
          <span className="text-slate-400 text-[10px]">FRAME</span>
          <span className="text-indigo-300 font-bold">{playheadFrame}</span>
          <span className="text-slate-500 text-[10px]">@{fps}fps</span>
        </div>
      </div>

      {/* Right: Snapping & Zoom controls */}
      <div className="flex items-center gap-2">
        {/* Snapping Toggle */}
        <button
          onClick={onToggleSnapping}
          title="Magnetic Snapping"
          className={`touch-target px-2.5 py-1.5 rounded-lg border text-xs font-semibold flex items-center gap-1.5 transition-all ${
            snapping
              ? 'bg-emerald-500/15 border-emerald-400/40 text-emerald-300'
              : 'bg-[#090b0f] border-[#242933] text-slate-500 hover:text-white'
          }`}
        >
          <i className="fa-solid fa-magnet text-xs"></i>
          <span className="hidden md:inline">Snapping</span>
        </button>

        {/* Zoom In / Out Buttons */}
        <div className="flex items-center bg-[#090b0f] rounded-lg border border-[#242933] p-0.5">
          <button
            onClick={() => setZoom(Math.max(0.5, zoom - 0.25))}
            aria-label="Zoom Out"
            title="Zoom Out (-)"
            className="touch-target w-9 h-8 rounded text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
          >
            <i className="fa-solid fa-minus text-xs"></i>
          </button>
          <span className="text-[10px] font-mono px-2 text-slate-300 min-w-[42px] text-center">
            {Math.round(zoom * 100)}%
          </span>
          <button
            onClick={() => setZoom(Math.min(4.0, zoom + 0.25))}
            aria-label="Zoom In"
            title="Zoom In (+)"
            className="touch-target w-9 h-8 rounded text-slate-400 hover:text-white hover:bg-white/5 transition-colors"
          >
            <i className="fa-solid fa-plus text-xs"></i>
          </button>
        </div>
      </div>
    </div>
  );
});

TimelineToolbar.displayName = 'TimelineToolbar';
export default TimelineToolbar;
