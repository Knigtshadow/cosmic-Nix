import React, { useMemo, useState, useCallback } from 'react';
import { TrackPropertyKeyframe } from '@/store/useStudioStore.ts';
import {
  evaluateStreamAtFrame,
  computeSpeedAtFrame,
} from '@/engines/aeTimelineEngine.ts';

/* ── After Effects Graph Editor (`CGraph` — Value & Speed Curves) ─────────
   Plots live TDB Cubic Bezier / Hermite / Hold interpolation curves for the
   selected layer's animated streams directly inside the Timeline track pane.
   Supports dragging keyframes vertically (Value) and horizontally (Frame),
   plus switching between Value Graph and Speed Graph.
   ────────────────────────────────────────────────────────────────────────── */

const PROP_COLORS: Record<string, { color: string; label: string }> = {
  positionX: { color: '#ef4444', label: 'Position X' },
  positionY: { color: '#10b981', label: 'Position Y' },
  scale: { color: '#38bdf8', label: 'Scale %' },
  rotation: { color: '#f59e0b', label: 'Rotation °' },
  opacity: { color: '#c084fc', label: 'Opacity %' },
};

export const AEGraphEditorPane: React.FC<{
  layerId: number;
  layerName: string;
  keyframes: TrackPropertyKeyframe[];
  totalFrames: number;
  fps: number;
  pxPerFrame: number;
  totalWidth: number;
  playheadFrame: number;
  graphType: 'value' | 'speed';
  onUpdateKeyframeFrame: (layerId: number, kfId: string, newFrame: number) => void;
  onUpdateKeyframeValue: (layerId: number, kfId: string, newValue: number) => void;
  onSetKeyframeInterp: (
    layerId: number,
    kfId: string,
    interp: NonNullable<TrackPropertyKeyframe['interp']>
  ) => void;
}> = React.memo(
  ({
    layerId,
    layerName,
    keyframes,
    totalFrames,
    fps,
    pxPerFrame,
    totalWidth,
    playheadFrame,
    graphType,
    onUpdateKeyframeFrame,
    onUpdateKeyframeValue,
    onSetKeyframeInterp,
  }) => {
    const [activePropFilter, setActivePropFilter] = useState<string | 'all'>('all');
    const graphHeight = 168;
    const padTop = 18;
    const padBottom = 18;
    const plotHeight = graphHeight - padTop - padBottom;

    // Group keyframes by property
    const activeProps = useMemo(() => {
      const keys = Array.from(new Set(keyframes.map((k) => k.property)));
      if (keys.length === 0) return ['positionX', 'scale', 'opacity'];
      return activePropFilter === 'all' ? keys : keys.filter((k) => k === activePropFilter);
    }, [keyframes, activePropFilter]);

    // Compute value bounds for normalization
    const { minVal, maxVal } = useMemo(() => {
      if (graphType === 'speed') {
        return { minVal: -250, maxVal: 250 };
      }
      if (keyframes.length === 0) return { minVal: -50, maxVal: 150 };
      const vals = keyframes.map((k) => k.value);
      const lo = Math.min(...vals, 0);
      const hi = Math.max(...vals, 100);
      const span = Math.max(20, hi - lo);
      return { minVal: lo - span * 0.12, maxVal: hi + span * 0.12 };
    }, [keyframes, graphType]);

    const valToY = useCallback(
      (v: number) => {
        const norm = (v - minVal) / Math.max(1e-3, maxVal - minVal);
        const clamped = Math.max(0, Math.min(1, norm));
        return padTop + (1 - clamped) * plotHeight;
      },
      [minVal, maxVal, plotHeight]
    );

    const yToVal = useCallback(
      (y: number) => {
        const norm = 1 - (y - padTop) / Math.max(1, plotHeight);
        return minVal + norm * (maxVal - minVal);
      },
      [minVal, maxVal, plotHeight]
    );

    // Sample curves using our C++/TS TDB stream engine
    const curvePaths = useMemo(() => {
      const stepFrames = Math.max(1, Math.round(totalFrames / 150));
      return activeProps.map((prop) => {
        const pts: string[] = [];
        for (let f = 0; f <= totalFrames; f += stepFrames) {
          const x = f * pxPerFrame;
          const v =
            graphType === 'value'
              ? evaluateStreamAtFrame(keyframes, prop, f, fps, 0)
              : computeSpeedAtFrame(keyframes, prop, f, fps, 0);
          const y = valToY(v);
          pts.push(`${f === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`);
        }
        return {
          prop,
          d: pts.join(' '),
          color: PROP_COLORS[prop]?.color || '#38bdf8',
          label: PROP_COLORS[prop]?.label || prop,
        };
      });
    }, [activeProps, totalFrames, pxPerFrame, graphType, keyframes, fps, valToY]);

    // Drag keyframe point in 2D (Frame X + Value Y)
    const handlePointDragStart = (
      e: React.MouseEvent,
      kf: TrackPropertyKeyframe
    ) => {
      e.stopPropagation();
      const startX = e.clientX;
      const startY = e.clientY;
      const initFrame = kf.frame;
      const initY = valToY(kf.value);

      const onMove = (mv: MouseEvent) => {
        const dx = mv.clientX - startX;
        const dy = mv.clientY - startY;
        const nextFrame = Math.max(
          0,
          Math.min(totalFrames, Math.round(initFrame + dx / Math.max(0.01, pxPerFrame)))
        );
        onUpdateKeyframeFrame(layerId, kf.id, nextFrame);

        if (graphType === 'value') {
          const nextVal = yToVal(initY + dy);
          onUpdateKeyframeValue(layerId, kf.id, nextVal);
        }
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    };

    const gridValues = [
      maxVal,
      minVal + (maxVal - minVal) * 0.75,
      minVal + (maxVal - minVal) * 0.5,
      minVal + (maxVal - minVal) * 0.25,
      minVal,
    ];

    return (
      <div className="flex items-stretch border-b border-[#1e2330] bg-[#06080d] select-none">
        {/* Left Sticky Sidebar for Graph Controls */}
        <div
          style={{ height: `${graphHeight}px` }}
          className="sticky left-0 z-20 w-[330px] shrink-0 bg-[#0b0e15] border-r border-[#1e2330] p-2 flex flex-col justify-between text-[10px]"
        >
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <span className="font-bold text-sky-400 flex items-center gap-1">
                <i className="fa-solid fa-bezier-curve text-[10px]"></i>
                <span>AE Graph Editor ({graphType === 'value' ? 'Value' : 'Speed'})</span>
              </span>
              <span className="font-mono text-[9px] text-slate-400 truncate max-w-[120px]">
                {layerName}
              </span>
            </div>

            {/* Stream Filter Pills */}
            <div className="flex flex-wrap gap-1 pt-1">
              <button
                type="button"
                onClick={() => setActivePropFilter('all')}
                className={`px-1.5 py-0.5 rounded text-[9px] font-mono cursor-pointer border ${
                  activePropFilter === 'all'
                    ? 'bg-sky-500/20 text-sky-300 border-sky-400/50 font-bold'
                    : 'bg-black/40 text-slate-400 border-white/10 hover:text-white'
                }`}
              >
                All Streams
              </button>
              {Object.entries(PROP_COLORS).map(([k, meta]) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setActivePropFilter(k)}
                  className={`px-1.5 py-0.5 rounded text-[9px] font-mono cursor-pointer border flex items-center gap-1 ${
                    activePropFilter === k
                      ? 'bg-white/10 text-white border-white/30 font-bold'
                      : 'bg-black/30 text-slate-400 border-white/5 hover:text-white'
                  }`}
                >
                  <span
                    className="w-1.5 h-1.5 rounded-full"
                    style={{ backgroundColor: meta.color }}
                  />
                  <span>{meta.label.split(' ')[0]}</span>
                </button>
              ))}
            </div>
          </div>

          {/* Quick Ease Preset Bar (F9 / Linear / Hold) */}
          <div className="space-y-1 border-t border-white/5 pt-1.5">
            <div className="text-[9px] font-mono text-slate-400 flex items-center justify-between">
              <span>Convert Layer Keyframes:</span>
              <span className="text-amber-300">TDB Bezier Solver</span>
            </div>
            <div className="flex items-center gap-1">
              {(
                [
                  { id: 'easyEase', label: 'Easy Ease (F9)', glyph: '⧗' },
                  { id: 'linear', label: 'Linear', glyph: '◆' },
                  { id: 'hold', label: 'Hold', glyph: '■' },
                ] as const
              ).map((preset) => (
                <button
                  key={preset.id}
                  type="button"
                  onClick={() => {
                    keyframes.forEach((kf) =>
                      onSetKeyframeInterp(layerId, kf.id, preset.id)
                    );
                  }}
                  className="flex-1 py-0.5 px-1.5 rounded bg-[#131824] hover:bg-sky-500/20 border border-white/10 hover:border-sky-400/40 text-[9px] font-mono text-slate-300 hover:text-white cursor-pointer transition-colors"
                >
                  {preset.glyph} {preset.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Right Coordinate Grid & Interactive SVG Bezier Curves */}
        <div
          style={{ width: `${totalWidth}px`, height: `${graphHeight}px` }}
          className="relative bg-[#05070b] shrink-0 overflow-hidden"
        >
          <svg
            width={totalWidth}
            height={graphHeight}
            className="block overflow-visible"
          >
            {/* Horizontal Value Grid Lines */}
            {gridValues.map((gv, i) => {
              const y = valToY(gv);
              return (
                <g key={i}>
                  <line
                    x1={0}
                    y1={y}
                    x2={totalWidth}
                    y2={y}
                    stroke="rgba(255,255,255,0.05)"
                    strokeDasharray={i === 2 ? 'none' : '3,3'}
                  />
                  <text
                    x={6}
                    y={y - 3}
                    fill="rgba(148,163,184,0.55)"
                    fontSize="8"
                    fontFamily="monospace"
                  >
                    {Math.round(gv)}
                    {graphType === 'speed' ? '/s' : ''}
                  </text>
                </g>
              );
            })}

            {/* Evaluated TDB Curves */}
            {curvePaths.map((c) => (
              <path
                key={c.prop}
                d={c.d}
                fill="none"
                stroke={c.color}
                strokeWidth={1.75}
                strokeLinecap="round"
              />
            ))}

            {/* Keyframe Nodes & Tangent Handles */}
            {keyframes
              .filter((k) => activePropFilter === 'all' || k.property === activePropFilter)
              .map((kf) => {
                const cx = kf.frame * pxPerFrame;
                const cy =
                  graphType === 'value'
                    ? valToY(kf.value)
                    : valToY(computeSpeedAtFrame(keyframes, kf.property, kf.frame, fps, 0));
                const color = PROP_COLORS[kf.property]?.color || '#38bdf8';
                const handleLen = ((kf.influenceOut ?? 33.3) / 100) * 48;

                return (
                  <g key={kf.id}>
                    {/* Bezier Tangent Wing Lines */}
                    {kf.interp !== 'linear' && kf.interp !== 'hold' && (
                      <>
                        <line
                          x1={cx - handleLen}
                          y1={cy}
                          x2={cx + handleLen}
                          y2={cy}
                          stroke="#f59e0b"
                          strokeWidth={1}
                          strokeOpacity={0.75}
                        />
                        <circle
                          cx={cx - handleLen}
                          cy={cy}
                          r={2.5}
                          fill="#f59e0b"
                        />
                        <circle
                          cx={cx + handleLen}
                          cy={cy}
                          r={2.5}
                          fill="#f59e0b"
                        />
                      </>
                    )}

                    {/* Draggable Keyframe Control Vertex */}
                    <rect
                      x={cx - 4}
                      y={cy - 4}
                      width={8}
                      height={8}
                      fill={color}
                      stroke="#05070b"
                      strokeWidth={1.5}
                      transform={
                        kf.interp === 'hold'
                          ? undefined
                          : `rotate(45 ${cx} ${cy})`
                      }
                      className="cursor-move hover:scale-125 transition-transform"
                      onMouseDown={(e) => handlePointDragStart(e, kf)}
                    >
                      <title>
                        {`${kf.property}: ${kf.value} @ ${kf.frame}f (${kf.interp || 'linear'}) — Drag to adjust`}
                      </title>
                    </rect>
                  </g>
                );
              })}

            {/* Live CTI Playhead Intersection Line */}
            <line
              x1={playheadFrame * pxPerFrame}
              y1={0}
              x2={playheadFrame * pxPerFrame}
              y2={graphHeight}
              stroke="#38bdf8"
              strokeWidth={1}
              strokeDasharray="2,2"
            />
          </svg>
        </div>
      </div>
    );
  }
);

AEGraphEditorPane.displayName = 'AEGraphEditorPane';
export default AEGraphEditorPane;
