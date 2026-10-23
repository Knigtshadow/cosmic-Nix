import React, { useRef, useState, useEffect, useCallback, useMemo } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { useStudioStore } from '@/store/useStudioStore.ts';
import { TimelineToolbar } from '@/components/TimelineToolbar.tsx';
import { TimelineLayerRow } from '@/components/TimelineLayerRow.tsx';

/* ── Crimson Studio v5.0 NLE Timeline ─────────────────────────────────────
   Zero-Shift, Pixel-Accurate Unified Timeline:
   - Synchronized single viewport: The top ruler and all track lanes share the
     identical horizontal scroll domain and pixel-per-frame metrics.
   - Pinned 260px Track Headers: Sticky left column keeps track labels, icons,
     mutes, and accordion chevrons fixed while zooming/panning horizontally.
   - Pinned Top Ruler: Sticky top row keeps the timecode ruler visible while
     scrolling down through many layers.
   - Pixel-Accurate Alignment: Clips start at (startFrame * pxPerFrame) adjacent
     to the 260px header border, matching 0:00:00 on the time ruler with zero drift.
   - Glowing Cyan Playhead: Continuous cursor line running from the ruler triangle
     down through all tracks and accordion property lanes.
   ────────────────────────────────────────────────────────────────────────── */

// Backward-compatible export for any legacy imports
export const DualCurveGraphEditor: React.FC = React.memo(() => null);
DualCurveGraphEditor.displayName = 'DualCurveGraphEditor';

export const TimelineAndGraphPanel: React.FC = React.memo(() => {
  const {
    duration,
    setCurrentTime,
    zoom,
    setZoom,
  } = useWorkspaceStore();

  const {
    layers,
    selectedLayerId,
    setSelectedLayerId,
    toggleLayerFlag,
    expandedLayerIds,
    toggleLayerExpanded,
    clips,
    trimClipLeft,
    trimClipRight,
    splitClip,
    deleteClip,
    fps,
    playheadFrame,
    setPlayhead,
    trackKeyframes,
    toggleKeyframeAtPlayhead,
    updateKeyframeFrame,
    deleteKeyframe,
  } = useStudioStore();

  const rulerRef = useRef<HTMLDivElement | null>(null);
  const lanesContainerRef = useRef<HTMLDivElement | null>(null);

  const [isScrubbing, setIsScrubbing] = useState(false);
  const [snapping, setSnapping] = useState(true);

  // Exact timeline geometry calculations
  const totalFrames = useMemo(
    () => Math.max(1, Math.round(duration * fps)),
    [duration, fps]
  );

  // 80px per second at zoom = 1.0 (clamped between 0.5x and 4.0x)
  const pxPerSecond = useMemo(() => 80 * zoom, [zoom]);
  const pxPerFrame = useMemo(() => pxPerSecond / fps, [pxPerSecond, fps]);
  const totalWidth = useMemo(
    () => Math.max(1200, Math.round(totalFrames * pxPerFrame)),
    [totalFrames, pxPerFrame]
  );

  // Calculate frame from clientX position along ruler or tracks
  const scrubToClientX = useCallback(
    (clientX: number) => {
      if (!rulerRef.current) return;
      const rect = rulerRef.current.getBoundingClientRect();
      const offsetX = clientX - rect.left;
      let frame = Math.round(offsetX / Math.max(0.001, pxPerFrame));
      frame = Math.max(0, Math.min(totalFrames, frame));

      // Snap to nearest 1-second interval or nearest clip edge if snapping is active
      if (snapping) {
        const snapThreshold = Math.max(2, Math.round(fps * 0.08)); // ~2-3 frames

        // Snap to second mark
        const nearestSecFrame = Math.round(frame / fps) * fps;
        if (Math.abs(frame - nearestSecFrame) <= snapThreshold) {
          frame = nearestSecFrame;
        }

        // Snap to clip start / end edges
        for (const clip of clips) {
          if (Math.abs(frame - clip.startFrame) <= snapThreshold) {
            frame = clip.startFrame;
            break;
          }
          const clipEnd = clip.startFrame + clip.durationFrames;
          if (Math.abs(frame - clipEnd) <= snapThreshold) {
            frame = clipEnd;
            break;
          }
        }
      }

      setPlayhead(frame);
      setCurrentTime(frame / fps);
    },
    [pxPerFrame, totalFrames, snapping, fps, clips, setPlayhead, setCurrentTime]
  );

  // Mouse scrub handlers
  const handleRulerMouseDown = (e: React.MouseEvent) => {
    setIsScrubbing(true);
    scrubToClientX(e.clientX);
  };

  useEffect(() => {
    if (!isScrubbing) return;

    const onMouseMove = (e: MouseEvent) => {
      scrubToClientX(e.clientX);
    };

    const onMouseUp = () => {
      setIsScrubbing(false);
    };

    window.addEventListener('mousemove', onMouseMove);
    window.addEventListener('mouseup', onMouseUp);

    return () => {
      window.removeEventListener('mousemove', onMouseMove);
      window.removeEventListener('mouseup', onMouseUp);
    };
  }, [isScrubbing, scrubToClientX]);

  // Touch two-finger pan/zoom and one-finger scrub on timeline ruler
  const touchState = useRef<{
    initialDist: number;
    initialZoom: number;
  } | null>(null);

  const handleRulerTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) {
      setIsScrubbing(true);
      scrubToClientX(e.touches[0].clientX);
    } else if (e.touches.length === 2) {
      setIsScrubbing(false);
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      touchState.current = { initialDist: dist, initialZoom: zoom };
    }
  };

  const handleRulerTouchMove = (e: React.TouchEvent) => {
    if (e.touches.length === 1 && isScrubbing) {
      scrubToClientX(e.touches[0].clientX);
    } else if (e.touches.length === 2 && touchState.current) {
      const dx = e.touches[0].clientX - e.touches[1].clientX;
      const dy = e.touches[0].clientY - e.touches[1].clientY;
      const dist = Math.sqrt(dx * dx + dy * dy);
      const scale = dist / Math.max(1, touchState.current.initialDist);
      const newZoom = Math.max(0.5, Math.min(4.0, touchState.current.initialZoom * scale));
      setZoom(Number(newZoom.toFixed(2)));
    }
  };

  const handleRulerTouchEnd = () => {
    setIsScrubbing(false);
    touchState.current = null;
  };

  // Wheel zoom with Ctrl or Alt key
  const handleTimelineWheel = (e: React.WheelEvent) => {
    if (e.ctrlKey || e.altKey || e.metaKey) {
      e.preventDefault();
      const delta = e.deltaY < 0 ? 0.15 : -0.15;
      const nextZoom = Math.max(0.5, Math.min(4.0, Number((zoom + delta).toFixed(2))));
      setZoom(nextZoom);
    }
  };

  // Generate ruler tick marks
  const tickStepSec = zoom < 0.8 ? 5 : zoom < 1.5 ? 1 : 0.5;
  const numTicks = Math.ceil(duration / tickStepSec);
  const ticks = Array.from({ length: numTicks + 1 }, (_, i) => i * tickStepSec);

  // Pixel position of playhead
  const playheadPx = playheadFrame * pxPerFrame;

  return (
    <div
      data-tour="timeline-tracks"
      className="timeline-shell h-full flex flex-col min-h-0 select-none bg-[#090b10] text-[#f1f5f9] relative"
    >
      {/* 44px Touch-Sized Timeline Toolbar */}
      <TimelineToolbar
        snapping={snapping}
        onToggleSnapping={() => setSnapping(!snapping)}
      />

      {/* Unified Main Timeline Scroll Viewport (Ruler + Tracks in Synchronized Container) */}
      <div
        ref={lanesContainerRef}
        onWheel={handleTimelineWheel}
        className="flex-1 overflow-auto custom-scrollbar relative bg-[#07090d]"
      >
        <div style={{ minWidth: `${260 + totalWidth}px` }} className="relative">
          {/* Sticky Top Header & Time Ruler Row */}
          <div className="sticky top-0 z-30 flex items-stretch h-9 bg-[#0c0f16] border-b border-[#242933]">
            {/* Pinned Top-Left Corner: 260px Sticky Header */}
            <div className="sticky left-0 z-40 w-[260px] shrink-0 bg-[#0e121b] border-r border-[#242933] px-3 flex items-center justify-between text-[11px] font-bold text-white shadow-sm">
              <span className="flex items-center gap-1.5">
                <i className="fa-solid fa-layer-group text-sky-400"></i>
                <span>Tracks &amp; Layers ({layers.length})</span>
              </span>
              <span className="text-[10px] font-mono text-slate-400">
                V/M • S • L • 3D
              </span>
            </div>

            {/* Timecode Ruler Lane (Pixel-Accurate, Matches Track Lanes 1:1) */}
            <div
              ref={rulerRef}
              onMouseDown={handleRulerMouseDown}
              onTouchStart={handleRulerTouchStart}
              onTouchMove={handleRulerTouchMove}
              onTouchEnd={handleRulerTouchEnd}
              style={{ width: `${totalWidth}px` }}
              className="relative h-full shrink-0 cursor-ew-resize select-none touch-none bg-[#0a0d14]"
              title="Drag to scrub playhead, or pinch with two fingers to zoom"
            >
              {ticks.map((t) => {
                const xPos = t * pxPerSecond;
                const min = Math.floor(t / 60);
                const sec = Math.floor(t % 60);
                const frameRemainder = Math.round((t % 1) * fps);
                const timeStr =
                  zoom >= 2
                    ? `${min}:${String(sec).padStart(2, '0')}:${String(frameRemainder).padStart(2, '0')}`
                    : `${min}:${String(sec).padStart(2, '0')}`;

                return (
                  <div
                    key={t}
                    className="absolute top-0 bottom-0 flex flex-col justify-between pointer-events-none"
                    style={{ left: `${xPos}px` }}
                  >
                    <span className="text-[9px] font-mono text-slate-400 pl-1">
                      {timeStr}
                    </span>
                    <div className="w-[1px] h-2 bg-white/20"></div>
                  </div>
                );
              })}

              {/* Cyan Playhead Triangle Cursor on Ruler */}
              <div
                className="absolute top-0 w-3 h-3 -ml-1.5 z-50 pointer-events-none"
                style={{ left: `${playheadPx}px` }}
              >
                <div className="w-0 h-0 border-l-[6px] border-l-transparent border-r-[6px] border-r-transparent border-t-[8px] border-t-[#38bdf8] drop-shadow-[0_0_6px_rgba(56,189,248,0.9)]" />
              </div>
            </div>
          </div>

          {/* Continuous Glowing Cyan Playhead Line across all tracks */}
          <div
            className="absolute top-9 bottom-0 w-[1.5px] bg-[#38bdf8] pointer-events-none z-30 shadow-[0_0_8px_rgba(56,189,248,0.95)]"
            style={{ left: `${260 + playheadPx}px` }}
          />

          {/* Track Rows Container */}
          <div className="flex flex-col">
            {layers.map((layer, idx) => (
              <TimelineLayerRow
                key={layer.id}
                layer={layer}
                idx={idx}
                isSelected={selectedLayerId === layer.id}
                isExpanded={expandedLayerIds.includes(layer.id)}
                totalFrames={totalFrames}
                fps={fps}
                pxPerFrame={pxPerFrame}
                totalWidth={totalWidth}
                playheadFrame={playheadFrame}
                clips={clips}
                keyframes={trackKeyframes[layer.id] || []}
                onSelectLayer={setSelectedLayerId}
                onToggleExpanded={toggleLayerExpanded}
                onToggleFlag={toggleLayerFlag}
                onToggleKeyframe={toggleKeyframeAtPlayhead}
                onUpdateKeyframeFrame={updateKeyframeFrame}
                onDeleteKeyframe={deleteKeyframe}
                onTrimClipLeft={trimClipLeft}
                onTrimClipRight={trimClipRight}
                onSplitClip={splitClip}
                onDeleteClip={deleteClip}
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
