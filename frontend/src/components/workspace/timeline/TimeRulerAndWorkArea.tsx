import React, { useEffect, useRef } from 'react';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import type { TimelineMarker } from '@/types/core';

const RulerCtiHead: React.FC<{ pxPerFrame: number }> = ({ pxPerFrame }) => {
  const headRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    const apply = (frame: number) => {
      const el = headRef.current;
      if (!el) return;
      el.style.left = `${frame * pxPerFrame}px`;
      el.title = `CTI @ Frame ${frame}`;
    };
    apply(usePlayheadStore.getState().currentFrame);
    return usePlayheadStore.subscribe((state, prev) => {
      if (state.currentFrame !== prev.currentFrame) {
        apply(state.currentFrame);
      }
    });
  }, [pxPerFrame]);

  return <div ref={headRef} className="ae-cti-head" />;
};

interface TimeRulerAndWorkAreaProps {
  timelineWidth: number;
  durationFrames: number;
  fps: number;
  pxPerFrame: number;
  workArea: [number, number];
  cachedRanges: Array<[number, number]>;
  markers: TimelineMarker[];
  onScrubStart: (clientX: number, rect: DOMRect) => void;
  onWorkAreaPointerDown: (e: React.PointerEvent, mode: 'start' | 'end' | 'slide') => void;
  onWorkAreaReset: () => void;
  onMarkerPointerDown: (e: React.PointerEvent, marker: TimelineMarker) => void;
  onMarkerRemove: (id: string) => void;
}

const TimeRulerAndWorkArea: React.FC<TimeRulerAndWorkAreaProps> = React.memo(({
  timelineWidth,
  durationFrames,
  fps,
  pxPerFrame,
  workArea,
  cachedRanges,
  markers,
  onScrubStart,
  onWorkAreaPointerDown,
  onWorkAreaReset,
  onMarkerPointerDown,
  onMarkerRemove,
}) => {
  const safeDur = Math.max(1, durationFrames);
  const safeFps = Math.max(1, Math.round(fps));

  // Adaptive tick step guaranteeing >= 72px spacing between labels so labels never collide
  const stepFrames = React.useMemo(() => {
    const candidates = [
      Math.max(1, Math.round(safeFps * 0.5)),
      safeFps,
      safeFps * 2,
      safeFps * 4,
      safeFps * 5,
      safeFps * 10,
      safeFps * 15,
      safeFps * 30,
    ];
    return candidates.find((c) => c * pxPerFrame >= 76) ?? candidates[candidates.length - 1];
  }, [pxPerFrame, safeFps]);

  const majorTicks = React.useMemo(() => {
    const ticks: number[] = [];
    for (let f = 0; f <= safeDur; f += stepFrames) {
      ticks.push(f);
    }
    return ticks;
  }, [safeDur, stepFrames]);

  const formatTickLabel = (frame: number): string => {
    const secs = frame / safeFps;
    if (frame % safeFps === 0) {
      const mm = Math.floor(secs / 60);
      const ss = Math.floor(secs % 60);
      return `${mm}:${String(ss).padStart(2, '0')}s`;
    }
    return `${frame}f`;
  };

  const waLeftPx = (workArea[0] / safeDur) * timelineWidth;
  const waWidthPx = Math.max(12, ((workArea[1] - workArea[0]) / safeDur) * timelineWidth);

  return (
    <div
      className="ae-ruler-wrap"
      style={{ width: timelineWidth }}
      onPointerDown={(e) => {
        onScrubStart(e.clientX, e.currentTarget.getBoundingClientRect());
      }}
    >
      {/* Time Navigator overview bar */}
      <div className="ae-time-nav" title="Time Navigator">
        <div
          className="ae-time-nav-span"
          style={{ left: waLeftPx, width: waWidthPx }}
        />
      </div>

      {/* Main Time Ruler with adaptive ticks & composition markers */}
      <div className="ae-ruler-scale">
        {majorTicks.map((tickFrame) => {
          const x = tickFrame * pxPerFrame;
          const minorX = x + (stepFrames * 0.5) * pxPerFrame;
          return (
            <React.Fragment key={tickFrame}>
              <div className="ae-ruler-tick-major" style={{ left: x }}>
                <span>{formatTickLabel(tickFrame)}</span>
              </div>
              {minorX < timelineWidth - 8 && (
                <div className="ae-ruler-tick-minor" style={{ left: minorX }} />
              )}
            </React.Fragment>
          );
        })}

        {/* Composition Markers (drag to retime, right-click to remove) */}
        {markers.map((marker) => (
          <button
            key={marker.id}
            type="button"
            className="ae-comp-marker"
            style={{
              left: marker.frame * pxPerFrame,
              borderColor: marker.color || '#fbbf24',
              color: marker.color || '#fde68a',
            }}
            title={`${marker.label} @ F${marker.frame} (Drag: move · Click: seek · Right-click: remove)`}
            onPointerDown={(e) => {
              e.stopPropagation();
              onMarkerPointerDown(e, marker);
            }}
            onContextMenu={(e) => {
              e.preventDefault();
              e.stopPropagation();
              onMarkerRemove(marker.id);
            }}
          >
            <span className="ae-comp-marker-diamond" style={{ background: marker.color || '#fbbf24' }} />
            <span>{marker.label}</span>
          </button>
        ))}

        {/* Draggable CTI Pentagon Head */}
        <RulerCtiHead pxPerFrame={pxPerFrame} />
      </div>

      {/* Draggable Work Area Bar (Start [B], Slide center, End [N]) */}
      <div
        className="ae-workarea-track"
        onDoubleClick={(e) => {
          e.stopPropagation();
          onWorkAreaReset();
        }}
        title="Work Area Bar (Drag brackets or B/N keys · Double-click to reset)"
      >
        <div
          className="ae-workarea-span"
          style={{ left: waLeftPx, width: waWidthPx }}
          onPointerDown={(e) => {
            e.stopPropagation();
            onWorkAreaPointerDown(e, 'slide');
          }}
        >
          <div
            className="ae-workarea-handle is-start"
            title="Drag Work Area Start (B)"
            onPointerDown={(e) => {
              e.stopPropagation();
              onWorkAreaPointerDown(e, 'start');
            }}
          />
          <div
            className="ae-workarea-handle is-end"
            title="Drag Work Area End (N)"
            onPointerDown={(e) => {
              e.stopPropagation();
              onWorkAreaPointerDown(e, 'end');
            }}
          />
        </div>
      </div>

      {/* Real Emerald-Green RAM Cached-Frame Bar */}
      <div className="ae-cache-track" title="RAM & GPU ImageBitmap Cached Frames">
        {cachedRanges.map(([startF, endF]) => {
          const leftPx = (startF / safeDur) * timelineWidth;
          const spanFrames = Math.max(1, endF - startF + 1);
          const widthPx = Math.max(4, (spanFrames / safeDur) * timelineWidth);
          return (
            <div
              key={`${startF}-${endF}`}
              className="ae-cache-bar"
              style={{ left: leftPx, width: widthPx }}
              title={`Cached Frames ${startF}–${endF}`}
            />
          );
        })}
      </div>
    </div>
  );
});

export default TimeRulerAndWorkArea;
