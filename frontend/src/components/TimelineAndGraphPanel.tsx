import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { useStudioStore } from '@/store/useStudioStore.ts';
import { TimelineLayerRow } from '@/components/TimelineLayerRow.tsx';
import { AEGraphEditorPane } from '@/components/AEGraphEditorPane.tsx';
import { computeMagneticSnapFrame } from '@/engines/aeTimelineEngine.ts';

/* ── Crimson Studio v5.0 — Authentic After Effects Timeline (`TLW`) ─────────
   Built directly from Adobe After Effects 2026 C++ Architecture (`AfterFXLib.dll`,
   `TDB.dll`, `BEE.dll`):
   - Zero extra toolbar above the timeline: starts directly with the unified
     28px After Effects Outline Header + Work Area Bar + Time Ruler row.
   - Sticky 330px Left Outline Header with SMPTE/Frame counter, Layer Filter,
     Master Shy, Master Motion Blur, Graph Editor toggle (Value/Speed), Split,
     Duplicate, Marker, Snapping, and Zoom.
   - Interactive Work Area Bar (B / N brackets + Trim Comp to Work Area).
   - Compact 22px Layer Rows + 20px TDB Property Streams + CGraph Curve Editor.
   ────────────────────────────────────────────────────────────────────────── */

export const DualCurveGraphEditor: React.FC = React.memo(() => null);
DualCurveGraphEditor.displayName = 'DualCurveGraphEditor';

function formatAEFramesOrTimecode(
  frame: number,
  fps: number,
  showFrames: boolean
): string {
  if (showFrames) {
    return `${String(frame).padStart(5, '0')}f`;
  }
  const totalSec = Math.floor(frame / Math.max(1, fps));
  const ff = frame % Math.max(1, fps);
  const mm = Math.floor(totalSec / 60);
  const ss = totalSec % 60;
  return `0:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}:${String(ff).padStart(2, '0')}`;
}

export const TimelineAndGraphPanel: React.FC = React.memo(() => {
  const {
    duration,
    setCurrentTime,
    zoom,
    setZoom,
    isPlaying,
    setIsPlaying,
  } = useWorkspaceStore();

  const {
    layers,
    selectedLayerId,
    setSelectedLayerId,
    toggleLayerFlag,
    toggleContinuouslyRasterize,
    cycleLayerColor,
    setLayerBlendMode,
    setLayerParent,
    expandedLayerIds,
    toggleLayerExpanded,
    clips,
    trimClipLeft,
    trimClipRight,
    moveClip,
    splitClip,
    deleteClip,
    splitLayerAtPlayhead,
    duplicateLayer,
    addNewLayer,
    deleteLayer,
    fps,
    playheadFrame,
    setPlayhead,
    workAreaStartFrame,
    workAreaEndFrame,
    setWorkArea,
    trimCompToWorkArea,
    liftWorkArea,
    extractWorkArea,
    compMarkers,
    addCompMarker,
    removeCompMarker,
    hideShyLayers,
    toggleHideShyLayers,
    motionBlurMaster,
    toggleMotionBlurMaster,
    graphEditorOpen,
    setGraphEditorOpen,
    graphEditorType,
    setGraphEditorType,
    layerSearchQuery,
    setLayerSearchQuery,
    showModesColumn,
    toggleShowModesColumn,
    showParentColumn,
    toggleShowParentColumn,
    trackKeyframes,
    toggleKeyframeAtPlayhead,
    updateKeyframeFrame,
    updateTrackKeyframeValue,
    setKeyframeInterpolation,
    setPropertyValueAtPlayhead,
    jumpToNearestKeyframe,
    deleteKeyframe,
    setShowPrototypeTester,
  } = useStudioStore();

  const rulerRef = useRef<HTMLDivElement | null>(null);
  const lanesContainerRef = useRef<HTMLDivElement | null>(null);

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [snapping, setSnapping] = useState(true);
  const [showFramesReadout, setShowFramesReadout] = useState(false);

  // Timeline Geometry
  const totalFrames = useMemo(
    () => Math.max(30, Math.round(duration * fps)),
    [duration, fps]
  );

  const pxPerSecond = useMemo(() => 80 * zoom, [zoom]);
  const pxPerFrame = useMemo(() => pxPerSecond / fps, [pxPerSecond, fps]);
  const totalWidth = useMemo(
    () => Math.max(1200, Math.round(totalFrames * pxPerFrame)),
    [totalFrames, pxPerFrame]
  );

  // Visible layers filtered by Shy switch and search query
  const visibleLayers = useMemo(() => {
    return layers.filter((l) => {
      if (hideShyLayers && l.shy) return false;
      if (
        layerSearchQuery.trim() &&
        !l.name.toLowerCase().includes(layerSearchQuery.trim().toLowerCase()) &&
        !l.type.toLowerCase().includes(layerSearchQuery.trim().toLowerCase())
      ) {
        return false;
      }
      return true;
    });
  }, [layers, hideShyLayers, layerSearchQuery]);

  const selectedLayer = useMemo(
    () => layers.find((l) => l.id === selectedLayerId) || layers[0],
    [layers, selectedLayerId]
  );

  // Scrubbing with TLW Magnetic Snapping
  const scrubToClientX = useCallback(
    (clientX: number) => {
      if (!rulerRef.current) return;
      const rect = rulerRef.current.getBoundingClientRect();
      const offsetX = clientX - rect.left;
      let frame = Math.round(offsetX / Math.max(0.001, pxPerFrame));
      frame = Math.max(0, Math.min(totalFrames, frame));

      if (snapping) {
        const snapped = computeMagneticSnapFrame({
          rawFrame: frame,
          thresholdFrames: Math.max(2, Math.round(fps * 0.07)),
          playheadFrame: -9999,
          workAreaStart: workAreaStartFrame,
          workAreaEnd: workAreaEndFrame,
          fps,
          clips,
          keyframes: trackKeyframes,
          compMarkers,
        });
        frame = snapped.frame;
      }

      setPlayhead(frame);
      setCurrentTime(frame / fps);
    },
    [
      pxPerFrame,
      totalFrames,
      snapping,
      fps,
      workAreaStartFrame,
      workAreaEndFrame,
      clips,
      trackKeyframes,
      compMarkers,
      setPlayhead,
      setCurrentTime,
    ]
  );

  const handleRulerMouseDown = (e: React.MouseEvent) => {
    if (e.button !== 0) return;
    setIsScrubbing(true);
    scrubToClientX(e.clientX);
  };

  useEffect(() => {
    if (!isScrubbing) return;
    const onMouseMove = (e: MouseEvent) => scrubToClientX(e.clientX);
    const onMouseUp = () => setIsScrubbing(false);

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);
    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [isScrubbing, scrubToClientX]);

  // Work Area Bracket Dragging (B / N handles)
  const handleWorkAreaDragStart = (
    e: React.MouseEvent,
    side: 'start' | 'end'
  ) => {
    e.stopPropagation();
    const startX = e.clientX;
    const initStart = workAreaStartFrame;
    const initEnd = workAreaEndFrame;

    const onMove = (mv: MouseEvent) => {
      const df = Math.round((mv.clientX - startX) / Math.max(0.01, pxPerFrame));
      if (side === 'start') {
        setWorkArea(
          Math.max(0, Math.min(initEnd - 5, initStart + df)),
          initEnd
        );
      } else {
        setWorkArea(
          initStart,
          Math.max(initStart + 5, Math.min(totalFrames, initEnd + df))
        );
      }
    };

    const onUp = () => {
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
    };

    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
  };

  // Two-finger touch scrub/zoom
  const touchState = useRef<{ initialDist: number; initialZoom: number } | null>(null);

  const handleRulerTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      setIsScrubbing(true);
      scrubToClientX(e.touches[0].clientX);
    } else if (e.touches.length === 2) {
      setIsScrubbing(false);
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      touchState.current = { initialDist: Math.hypot(dx, dy), initialZoom: zoom };
    }
  };

  const handleRulerTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 1 && isScrubbing) {
      scrubToClientX(e.touches[0].clientX);
    } else if (e.touches.length === 2 && touchState.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const scale = Math.hypot(dx, dy) / Math.max(1, touchState.current.initialDist);
      setZoom(Number(Math.max(0.5, Math.min(4.0, touchState.current.initialZoom * scale)).toFixed(2)));
    }
  };

  const handleRulerTouchEnd = () => {
    setIsScrubbing(false);
    touchState.current = null;
  };

  // Global After Effects Keyboard Shortcuts
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (['INPUT', 'TEXTAREA', 'SELECT'].includes((e.target as HTMLElement).tagName)) {
        return;
      }

      // Space: Play/Pause
      if (e.code === 'Space') {
        e.preventDefault();
        setIsPlaying(!isPlaying);
        return;
      }

      // Ctrl+Shift+D: Split Layer at Playhead (After Effects SplitLayer_2158)
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        splitLayerAtPlayhead(selectedLayerId);
        return;
      }

      // Ctrl+D: Duplicate Layer
      if ((e.ctrlKey || e.metaKey) && !e.shiftKey && (e.key === 'd' || e.key === 'D')) {
        e.preventDefault();
        duplicateLayer(selectedLayerId);
        return;
      }

      // B / N: Set Work Area Start / End to CTI
      if (!e.ctrlKey && !e.metaKey && (e.key === 'b' || e.key === 'B')) {
        setWorkArea(playheadFrame, Math.max(playheadFrame + 10, workAreaEndFrame));
        return;
      }
      if (!e.ctrlKey && !e.metaKey && (e.key === 'n' || e.key === 'N')) {
        setWorkArea(Math.min(workAreaStartFrame, playheadFrame - 10), playheadFrame);
        return;
      }

      // J / K: Jump to Previous / Next Visible Keyframe
      if (e.key === 'j' || e.key === 'J') {
        jumpToNearestKeyframe('prev');
        return;
      }
      if (e.key === 'k' || e.key === 'K') {
        jumpToNearestKeyframe('next');
        return;
      }

      // U / P / S / R / T: Toggle Layer Stream Accordion
      if (
        !e.ctrlKey &&
        !e.metaKey &&
        ['u', 'U', 'p', 'P', 's', 'S', 'r', 'R', 't', 'T'].includes(e.key)
      ) {
        toggleLayerExpanded(selectedLayerId);
        return;
      }

      // [ / ]: Move or Trim (with Alt) Layer Clip In/Out to Playhead
      if (e.key === '[' || e.key === ']') {
        const clip = clips.find((c) => c.trackId === selectedLayerId);
        if (!clip) return;
        if (e.altKey) {
          if (e.key === '[') {
            trimClipLeft(clip.id, playheadFrame - clip.startFrame);
          } else {
            trimClipRight(clip.id, playheadFrame - (clip.startFrame + clip.durationFrames));
          }
        } else {
          if (e.key === '[') {
            moveClip(clip.id, playheadFrame);
          } else {
            moveClip(clip.id, Math.max(0, playheadFrame - clip.durationFrames));
          }
        }
        return;
      }

      // F9: QuickEase (Easy Ease all keyframes on selected layer)
      if (e.key === 'F9') {
        e.preventDefault();
        const kfs = trackKeyframes[selectedLayerId] || [];
        kfs.forEach((kf) => setKeyframeInterpolation(selectedLayerId, kf.id, 'easyEase'));
        return;
      }

      // * : Add Comp Marker
      if (e.key === '*') {
        addCompMarker(playheadFrame);
        return;
      }

      // Delete / Backspace: Delete active clip on selected layer
      if (e.key === 'Delete' || e.key === 'Backspace') {
        const clip = clips.find((c) => c.trackId === selectedLayerId);
        if (clip) deleteClip(clip.id, false);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isPlaying,
    setIsPlaying,
    splitLayerAtPlayhead,
    duplicateLayer,
    selectedLayerId,
    setWorkArea,
    playheadFrame,
    workAreaStartFrame,
    workAreaEndFrame,
    jumpToNearestKeyframe,
    toggleLayerExpanded,
    clips,
    trimClipLeft,
    trimClipRight,
    moveClip,
    trackKeyframes,
    setKeyframeInterpolation,
    addCompMarker,
    deleteClip,
  ]);

  const handleTimelineWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.altKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.15 : -0.15;
      setZoom(Math.max(0.5, Math.min(4.0, Number((zoom + delta).toFixed(2)))));
    }
  };

  // Ruler ticks
  const tickStepSec = zoom < 0.8 ? 5 : zoom < 1.5 ? 1 : 0.5;
  const numTicks = Math.ceil(duration / tickStepSec);
  const ticks = Array.from({ length: numTicks + 1 }, (_, i) => i * tickStepSec);

  const playheadPx = playheadFrame * pxPerFrame;
  const workAreaLeftPx = workAreaStartFrame * pxPerFrame;
  const workAreaWidthPx = Math.max(12, (workAreaEndFrame - workAreaStartFrame) * pxPerFrame);

  return (
    <div
      data-tour="timeline-tracks"
      className="timeline-shell h-full flex flex-col min-h-0 select-none bg-[#080a0f] text-[#f1f5f9] relative"
    >
      {/* ── Unified Scroll Viewport (Starts Directly with AE Header + Time Ruler) ── */}
      <div
        ref={lanesContainerRef}
        onWheel={handleTimelineWheel}
        className="flex-1 overflow-auto custom-scrollbar relative bg-[#06080c]"
      >
        <div style={{ minWidth: `${330 + totalWidth}px` }} className="relative">
          {/* ── Sticky 28px After Effects Header & Time Ruler Row ────────────── */}
          <div className="sticky top-0 z-30 flex items-stretch h-[28px] bg-[#0d1018] border-b border-[#1e2330]">
            {/* Pinned Top-Left AE Outline Header (330px) */}
            <div className="sticky left-0 z-40 w-[330px] shrink-0 bg-[#10141f] border-r border-[#1e2330] px-1.5 flex items-center justify-between gap-1 text-[10px]">
              {/* CTI Timecode / Frame Counter (Click to toggle Timecode <-> Frames) */}
              <button
                type="button"
                onClick={() => setShowFramesReadout(!showFramesReadout)}
                title="Click to toggle SMPTE Timecode / Frame Number (After Effects CTI)"
                className="px-1.5 py-0.5 rounded bg-[#07090e] border border-sky-500/30 font-mono text-[10px] font-bold text-sky-400 hover:border-sky-400 cursor-pointer shrink-0"
              >
                {formatAEFramesOrTimecode(playheadFrame, fps, showFramesReadout)}
              </button>

              {/* Compact Layer Search Input */}
              <div className="flex items-center bg-[#07090e] border border-white/10 rounded px-1.5 h-[19px] flex-1 min-w-[60px] max-w-[95px]">
                <i className="fa-solid fa-magnifying-glass text-[8px] text-slate-500 mr-1"></i>
                <input
                  type="text"
                  value={layerSearchQuery}
                  onChange={(e) => setLayerSearchQuery(e.target.value)}
                  placeholder="Filter..."
                  className="bg-transparent text-[9px] text-white outline-none w-full placeholder:text-slate-600"
                />
              </div>

              {/* Master AE Switches & Quick Actions */}
              <div className="flex items-center gap-0.5 shrink-0">
                {/* Master Shy Toggle */}
                <button
                  type="button"
                  onClick={toggleHideShyLayers}
                  title="Hide All Shy Layers (Master Shy)"
                  className={`w-4 h-[18px] rounded text-[8px] font-mono font-bold flex items-center justify-center cursor-pointer border ${
                    hideShyLayers
                      ? 'bg-sky-500/25 text-sky-300 border-sky-400/50'
                      : 'bg-white/5 text-slate-400 border-white/5 hover:text-white'
                  }`}
                >
                  s
                </button>

                {/* Master Motion Blur Toggle */}
                <button
                  type="button"
                  onClick={toggleMotionBlurMaster}
                  title="Enable Motion Blur for All Layers with Motion Blur Switch Set"
                  className={`w-4 h-[18px] rounded text-[9px] font-bold flex items-center justify-center cursor-pointer border ${
                    motionBlurMaster
                      ? 'bg-sky-500/25 text-sky-300 border-sky-400/50'
                      : 'bg-white/5 text-slate-400 border-white/5 hover:text-white'
                  }`}
                >
                  ≋
                </button>

                {/* Modes / Parent Column Toggle */}
                <button
                  type="button"
                  onClick={() => {
                    toggleShowModesColumn();
                    toggleShowParentColumn();
                  }}
                  title="Toggle Blend Modes & Parent Columns"
                  className={`px-1 h-[18px] rounded text-[8px] font-mono flex items-center justify-center cursor-pointer border ${
                    showModesColumn
                      ? 'bg-indigo-500/20 text-indigo-300 border-indigo-400/40'
                      : 'bg-white/5 text-slate-400 border-white/5 hover:text-white'
                  }`}
                >
                  Modes
                </button>

                {/* Add Layer (+) */}
                <button
                  type="button"
                  onClick={() => addNewLayer('adjustment')}
                  title="New Adjustment Layer (Ctrl+Alt+Y)"
                  className="w-4 h-[18px] rounded bg-indigo-600/30 hover:bg-indigo-600/50 border border-indigo-400/50 text-indigo-200 flex items-center justify-center text-[8px] font-bold cursor-pointer"
                >
                  <i className="fa-solid fa-plus"></i>
                </button>

                {/* Delete Layer (Trash) */}
                <button
                  type="button"
                  onClick={() => deleteLayer(selectedLayerId)}
                  title="Delete Selected Layer"
                  className="w-4 h-[18px] rounded bg-rose-500/20 hover:bg-rose-500/40 border border-rose-400/40 text-rose-300 flex items-center justify-center text-[8px] cursor-pointer"
                >
                  <i className="fa-solid fa-trash-can"></i>
                </button>

                {/* Split Layer at CTI (Ctrl+Shift+D) */}
                <button
                  type="button"
                  onClick={() => splitLayerAtPlayhead(selectedLayerId)}
                  title="Split Layer at Playhead (Ctrl+Shift+D)"
                  className="w-4 h-[18px] rounded bg-amber-500/15 hover:bg-amber-500/30 border border-amber-400/30 text-amber-300 flex items-center justify-center text-[8px] cursor-pointer"
                >
                  <i className="fa-solid fa-scissors"></i>
                </button>

                {/* Duplicate Layer (Ctrl+D) */}
                <button
                  type="button"
                  onClick={() => duplicateLayer(selectedLayerId)}
                  title="Duplicate Selected Layer (Ctrl+D)"
                  className="w-4 h-[18px] rounded bg-white/5 hover:bg-white/15 border border-white/10 text-slate-300 flex items-center justify-center text-[8px] cursor-pointer"
                >
                  <i className="fa-solid fa-clone"></i>
                </button>

                {/* Add Marker (*) */}
                <button
                  type="button"
                  onClick={() => addCompMarker(playheadFrame)}
                  title="Add Composition Marker at Playhead (*)"
                  className="w-4 h-[18px] rounded bg-white/5 hover:bg-white/15 border border-white/10 text-emerald-300 flex items-center justify-center text-[9px] font-mono font-bold cursor-pointer"
                >
                  *
                </button>

                {/* Magnetic Snapping */}
                <button
                  type="button"
                  onClick={() => setSnapping(!snapping)}
                  title="Toggle Magnetic Snapping"
                  className={`w-4 h-[18px] rounded flex items-center justify-center text-[8px] cursor-pointer border ${
                    snapping
                      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
                      : 'bg-white/5 text-slate-500 border-white/5'
                  }`}
                >
                  <i className="fa-solid fa-magnet"></i>
                </button>

                {/* Graph Editor Toggle (📈) */}
                <button
                  type="button"
                  onClick={() => setGraphEditorOpen(!graphEditorOpen)}
                  title="Toggle After Effects Graph Editor (Value / Speed Curves)"
                  className={`px-1.5 h-[18px] rounded text-[8px] font-mono font-bold flex items-center gap-0.5 cursor-pointer border ${
                    graphEditorOpen
                      ? 'bg-sky-500 text-slate-950 border-sky-300 shadow-[0_0_8px_rgba(56,189,248,0.6)]'
                      : 'bg-white/5 text-slate-300 border-white/10 hover:text-white'
                  }`}
                >
                  <i className="fa-solid fa-chart-line text-[8px]"></i>
                  <span>Graph</span>
                </button>

                {/* Prototype Tester & Auto-Router Lab Button (🧪) */}
                <button
                  type="button"
                  onClick={() => setShowPrototypeTester(true)}
                  title="Open Prototype Tester Lab (Test & Auto-Route to Main Project)"
                  className="px-1.5 h-[18px] rounded bg-emerald-500/15 hover:bg-emerald-500/30 border border-emerald-400/40 text-emerald-300 text-[8px] font-mono font-bold flex items-center gap-0.5 cursor-pointer"
                >
                  <i className="fa-solid fa-flask-vial text-[8px]"></i>
                  <span>Test</span>
                </button>

                {/* Value vs Speed Graph Switcher when Graph Editor is Open */}
                {graphEditorOpen && (
                  <button
                    type="button"
                    onClick={() =>
                      setGraphEditorType(graphEditorType === 'value' ? 'speed' : 'value')
                    }
                    title="Switch between Value Graph and Speed Graph"
                    className="px-1 h-[18px] rounded bg-amber-500/20 border border-amber-400/40 text-amber-300 text-[8px] font-mono font-bold cursor-pointer"
                  >
                    {graphEditorType === 'value' ? 'Val' : 'Spd'}
                  </button>
                )}

                {/* Compact Zoom - / + */}
                <div className="flex items-center bg-[#07090e] rounded border border-white/10">
                  <button
                    type="button"
                    onClick={() => setZoom(Math.max(0.5, Number((zoom - 0.25).toFixed(2))))}
                    title="Zoom Out (-)"
                    className="w-3.5 h-[16px] text-[8px] text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
                  >
                    -
                  </button>
                  <button
                    type="button"
                    onClick={() => setZoom(Math.min(4.0, Number((zoom + 0.25).toFixed(2))))}
                    title="Zoom In (+)"
                    className="w-3.5 h-[16px] text-[8px] text-slate-400 hover:text-white flex items-center justify-center cursor-pointer border-l border-white/10"
                  >
                    +
                  </button>
                </div>
              </div>
            </div>

            {/* ── Right Time Ruler + Work Area Bar (`CPaneItemRuler`) ───────── */}
            <div
              ref={rulerRef}
              onMouseDown={handleRulerMouseDown}
              onTouchStart={handleRulerTouchStart}
              onTouchMove={handleRulerTouchMove}
              onTouchEnd={handleRulerTouchEnd}
              style={{ width: `${totalWidth}px` }}
              className="relative h-full shrink-0 cursor-ew-resize select-none touch-none bg-[#090c14]"
              title="Drag to scrub CTI Playhead | Press B/N to set Work Area In/Out | Pinch to Zoom"
            >
              {/* Top 9px Work Area Bar (`WorkAreaStart` .. `WorkAreaEnd`) */}
              <div
                onDoubleClick={(e) => {
                  e.stopPropagation();
                  trimCompToWorkArea();
                }}
                style={{
                  left: `${workAreaLeftPx}px`,
                  width: `${workAreaWidthPx}px`,
                }}
                className="absolute top-0 h-[9px] bg-white/[0.12] border-y border-sky-400/40 flex items-center justify-between z-20 group"
                title="Work Area (B = Set Start, N = Set End, Double-click to Trim Comp to Work Area)"
              >
                {/* Left Work Area Bracket (B) */}
                <div
                  onMouseDown={(e) => handleWorkAreaDragStart(e, 'start')}
                  className="w-1.5 h-full bg-sky-400 hover:bg-amber-300 cursor-ew-resize"
                  title="Drag Work Area Start (B)"
                />

                {/* Work Area Micro Actions on Hover */}
                <div
                  onMouseDown={(e) => e.stopPropagation()}
                  className="hidden group-hover:flex items-center gap-1 px-1 bg-black/80 rounded text-[7px] font-mono text-sky-300"
                >
                  <button
                    type="button"
                    onClick={trimCompToWorkArea}
                    className="hover:text-white cursor-pointer"
                    title="Trim Comp to Work Area"
                  >
                    Trim
                  </button>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={liftWorkArea}
                    className="hover:text-white cursor-pointer"
                    title="Lift Work Area"
                  >
                    Lift
                  </button>
                  <span>•</span>
                  <button
                    type="button"
                    onClick={extractWorkArea}
                    className="hover:text-white cursor-pointer"
                    title="Extract Work Area"
                  >
                    Extract
                  </button>
                </div>

                {/* Right Work Area Bracket (N) */}
                <div
                  onMouseDown={(e) => handleWorkAreaDragStart(e, 'end')}
                  className="w-1.5 h-full bg-sky-400 hover:bg-amber-300 cursor-ew-resize"
                  title="Drag Work Area End (N)"
                />
              </div>

              {/* Bottom 19px Timecode Tick Marks */}
              {ticks.map((t) => {
                const xPos = t * pxPerSecond;
                const min = Math.floor(t / 60);
                const sec = Math.floor(t % 60);
                const frameRemainder = Math.round((t % 1) * fps);
                const timeStr =
                  zoom >= 2
                    ? `${min}:${String(sec).padStart(2, '0')}:${String(frameRemainder).padStart(2, '0')}`
                    : `${min}:${String(sec).padStart(2, '0')}s`;

                return (
                  <div
                    key={t}
                    className="absolute top-[9px] bottom-0 flex flex-col justify-between pointer-events-none"
                    style={{ left: `${xPos}px` }}
                  >
                    <span className="text-[8px] font-mono text-slate-400 pl-1 leading-none pt-0.5">
                      {timeStr}
                    </span>
                    <div className="w-[1px] h-1.5 bg-white/20" />
                  </div>
                );
              })}

              {/* Composition Markers (*) */}
              {compMarkers.map((mk) => {
                const mkPx = mk.frame * pxPerFrame;
                return (
                  <div
                    key={mk.id}
                    onMouseDown={(e) => {
                      e.stopPropagation();
                      setPlayhead(mk.frame);
                    }}
                    onContextMenu={(e) => {
                      e.preventDefault();
                      removeCompMarker(mk.id);
                    }}
                    style={{ left: `${mkPx}px` }}
                    className="absolute bottom-0.5 -ml-1 z-30 flex items-center gap-0.5 cursor-pointer group"
                    title={`Marker "${mk.label}" @ ${mk.frame}f (Click to jump, Right-click to delete)`}
                  >
                    <span className="w-2 h-2 rotate-45 bg-emerald-400 border border-black block shadow-sm" />
                    <span className="text-[7px] font-mono bg-emerald-950/90 text-emerald-300 px-1 rounded border border-emerald-500/30 pointer-events-none">
                      {mk.label}
                    </span>
                  </div>
                );
              })}

              {/* After Effects Blue CTI Playhead Cap (`TimeNeedle`) */}
              <div
                className="absolute top-[7px] w-3 h-3 -ml-1.5 z-50 pointer-events-none"
                style={{ left: `${playheadPx}px` }}
              >
                <div className="w-3 h-1.5 bg-[#38bdf8] rounded-t-[1px]" />
                <div className="w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[6px] border-t-[#38bdf8] drop-shadow-[0_0_6px_rgba(56,189,248,0.95)]" />
              </div>
            </div>
          </div>

          {/* Continuous Glowing Blue Playhead Line (`TimeNeedle` tracking line) */}
          <div
            className="absolute top-[28px] bottom-0 w-[1px] bg-[#38bdf8] pointer-events-none z-30 shadow-[0_0_6px_rgba(56,189,248,0.9)]"
            style={{ left: `${330 + playheadPx}px` }}
          />

          {/* Work Area Shaded Out-of-Bounds Regions */}
          {workAreaStartFrame > 0 && (
            <div
              style={{
                left: '330px',
                width: `${workAreaLeftPx}px`,
              }}
              className="absolute top-[28px] bottom-0 bg-black/35 pointer-events-none z-10 border-r border-sky-500/20"
            />
          )}
          {workAreaEndFrame < totalFrames && (
            <div
              style={{
                left: `${330 + workAreaLeftPx + workAreaWidthPx}px`,
                width: `${Math.max(0, totalWidth - (workAreaLeftPx + workAreaWidthPx))}px`,
              }}
              className="absolute top-[28px] bottom-0 bg-black/35 pointer-events-none z-10 border-l border-sky-500/20"
            />
          )}

          {/* ── Optional Live After Effects Graph Editor (`CGraph`) ─────────── */}
          {graphEditorOpen && selectedLayer && (
            <AEGraphEditorPane
              layerId={selectedLayer.id}
              layerName={selectedLayer.name}
              keyframes={trackKeyframes[selectedLayer.id] || []}
              totalFrames={totalFrames}
              fps={fps}
              pxPerFrame={pxPerFrame}
              totalWidth={totalWidth}
              playheadFrame={playheadFrame}
              graphType={graphEditorType}
              onUpdateKeyframeFrame={updateKeyframeFrame}
              onUpdateKeyframeValue={updateTrackKeyframeValue}
              onSetKeyframeInterp={setKeyframeInterpolation}
            />
          )}

          {/* ── Compact 22px After Effects Layer Stack ──────────────────────── */}
          <div className="flex flex-col">
            {visibleLayers.map((layer, idx) => (
              <TimelineLayerRow
                key={layer.id}
                layer={layer}
                allLayers={layers}
                idx={idx}
                isSelected={selectedLayerId === layer.id}
                isExpanded={expandedLayerIds.includes(layer.id)}
                totalFrames={totalFrames}
                fps={fps}
                pxPerFrame={pxPerFrame}
                totalWidth={totalWidth}
                playheadFrame={playheadFrame}
                workAreaStart={workAreaStartFrame}
                workAreaEnd={workAreaEndFrame}
                snapping={snapping}
                showModesColumn={showModesColumn}
                showParentColumn={showParentColumn}
                clips={clips}
                keyframes={trackKeyframes[layer.id] || []}
                onSelectLayer={setSelectedLayerId}
                onToggleExpanded={toggleLayerExpanded}
                onToggleFlag={toggleLayerFlag}
                onToggleTME={toggleContinuouslyRasterize}
                onCycleColor={cycleLayerColor}
                onSetBlendMode={setLayerBlendMode}
                onSetParent={setLayerParent}
                onToggleKeyframe={toggleKeyframeAtPlayhead}
                onUpdateKeyframeFrame={updateKeyframeFrame}
                onSetKeyframeInterp={setKeyframeInterpolation}
                onSetPropertyValueAtPlayhead={setPropertyValueAtPlayhead}
                onDeleteKeyframe={deleteKeyframe}
                onTrimClipLeft={trimClipLeft}
                onTrimClipRight={trimClipRight}
                onMoveClip={moveClip}
                onSplitClip={splitClip}
                onDeleteClip={(clipId) => deleteClip(clipId, false)}
                onSetPlayhead={setPlayhead}
              />
            ))}
          </div>
        </div>
      </div>
    </div>
  );
});

TimelineAndGraphPanel.displayName = 'TimelineAndGraphPanel';
export default TimelineAndGraphPanel;
