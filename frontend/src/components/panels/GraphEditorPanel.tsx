import React, { useMemo, useRef, useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { TimeDatabaseEngine } from '@/engine/TimeDatabaseEngine';
import { Keyframe } from '@/types/core';

type GraphMode = 'value' | 'speed' | 'both';

const ANIMATABLE_PROPS: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'opacity', label: 'Opacity' },
  { key: 'position.x', label: 'Position X' },
  { key: 'position.y', label: 'Position Y' },
  { key: 'scale', label: 'Scale' },
  { key: 'rotation', label: 'Rotation' },
];

export const GraphEditorPanel: React.FC = () => {
  const svgRef = useRef<SVGSVGElement | null>(null);
  const [graphMode, setGraphMode] = useState<GraphMode>('value');
  const [selectedKfId, setSelectedKfId] = useState<string | null>(null);
  const [draggingHandle, setDraggingHandle] = useState<{
    kfId: string;
    part: 'keyframe' | 'outTangent' | 'inTangent';
  } | null>(null);

  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const selectedPropertyKey = useStudioStore((s) => s.selectedPropertyKey);
  const setSelectedPropertyKey = useStudioStore((s) => s.setSelectedPropertyKey);
  const updateKeyframe = useStudioStore((s) => s.updateKeyframe);
  const upsertKeyframe = useStudioStore((s) => s.upsertKeyframe);
  const applyKeyframeEasing = useStudioStore((s) => s.applyKeyframeEasing);

  const currentFrame = usePlayheadStore((s) => s.currentFrame);
  const totalFrames = usePlayheadStore((s) => s.totalFrames);
  const fps = usePlayheadStore((s) => s.fps);
  const setCurrentFrame = usePlayheadStore((s) => s.setCurrentFrame);

  const selectedClip = clips.find((c) => c.id === selectedClipId) ?? clips[0] ?? null;
  const keyframes = useMemo<Keyframe<number>[]>(() => {
    const raw = selectedClip?.keyframes?.[selectedPropertyKey] ?? [];
    return [...raw].sort((a, b) => a.frame - b.frame);
  }, [selectedClip, selectedPropertyKey]);

  const bounds = useMemo(() => {
    if (keyframes.length === 0) return { minV: 0, maxV: 1 };
    const vals = keyframes.map((k) => k.value);
    let minV = Math.min(...vals);
    let maxV = Math.max(...vals);
    if (Math.abs(maxV - minV) < 1e-3) {
      minV -= 1;
      maxV += 1;
    } else {
      const pad = (maxV - minV) * 0.25;
      minV -= pad;
      maxV += pad;
    }
    return { minV, maxV };
  }, [keyframes]);

  const W = 800;
  const H = 180;
  const safeTotal = Math.max(1, totalFrames);
  const frameToX = (f: number) => (f / safeTotal) * W;
  const valToY = (v: number) => H - ((v - bounds.minV) / (bounds.maxV - bounds.minV)) * (H - 24) - 12;
  const xToFrame = (x: number) => Math.max(0, Math.min(safeTotal, Math.round((x / W) * safeTotal)));
  const yToVal = (y: number) =>
    bounds.minV + ((H - 12 - y) / Math.max(1, H - 24)) * (bounds.maxV - bounds.minV);

  const sampledValuePath = useMemo(() => {
    if (keyframes.length < 2) return '';
    const pts: string[] = [];
    for (let i = 0; i < keyframes.length - 1; i++) {
      const seg = TimeDatabaseEngine.sampleSegmentCurve(keyframes[i], keyframes[i + 1], fps, 24);
      seg.forEach((pt, idx) => {
        const cmd = i === 0 && idx === 0 ? 'M' : 'L';
        pts.push(`${cmd}${frameToX(pt.frame).toFixed(1)},${valToY(pt.value).toFixed(1)}`);
      });
    }
    return pts.join(' ');
  }, [keyframes, fps, bounds, safeTotal]);

  const sampledSpeedPath = useMemo(() => {
    if (keyframes.length < 2) return '';
    const allSamples: Array<{ frame: number; speed: number }> = [];
    for (let i = 0; i < keyframes.length - 1; i++) {
      allSamples.push(...TimeDatabaseEngine.sampleSegmentCurve(keyframes[i], keyframes[i + 1], fps, 20));
    }
    const maxS = Math.max(0.01, ...allSamples.map((s) => s.speed));
    return allSamples
      .map((s, idx) => {
        const x = frameToX(s.frame);
        const y = H - 12 - (s.speed / maxS) * (H - 30);
        return `${idx === 0 ? 'M' : 'L'}${x.toFixed(1)},${y.toFixed(1)}`;
      })
      .join(' ');
  }, [keyframes, fps, safeTotal]);

  const handleSvgPointerMove = (e: React.PointerEvent<SVGSVGElement>) => {
    if (!draggingHandle || !selectedClip || !svgRef.current) return;
    const rect = svgRef.current.getBoundingClientRect();
    const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
    const y = ((e.clientY - rect.top) / Math.max(1, rect.height)) * H;

    const targetKf = keyframes.find((k) => k.id === draggingHandle.kfId);
    if (!targetKf) return;

    if (draggingHandle.part === 'keyframe') {
      updateKeyframe(selectedClip.id, selectedPropertyKey, targetKf.id, {
        frame: xToFrame(x),
        value: Number(yToVal(y).toFixed(3)),
      });
      return;
    }

    const kfX = frameToX(targetKf.frame);
    const kfY = valToY(targetKf.value);
    const dxFrames = draggingHandle.part === 'outTangent' ? Math.max(2, xToFrame(x) - targetKf.frame) : Math.max(2, targetKf.frame - xToFrame(x));
    const inf = Math.max(10, Math.min(100, (dxFrames / Math.max(10, safeTotal * 0.15)) * 100));
    const dv = yToVal(y) - targetKf.value;
    const dtSec = dxFrames / Math.max(1, fps);
    const vel = Number(((draggingHandle.part === 'outTangent' ? dv : -dv) / dtSec).toFixed(3));
    const tangent = { velocity: vel, influence: Number(inf.toFixed(1)) };

    updateKeyframe(selectedClip.id, selectedPropertyKey, targetKf.id, {
      easing: 'bezier',
      ...(draggingHandle.part === 'outTangent' ? { outTangent: tangent } : { inTangent: tangent }),
    });
    void kfX;
    void kfY;
  };

  const handleAddKeyAtPlayhead = () => {
    if (!selectedClip) return;
    const currentVal = TimeDatabaseEngine.evaluateKeyframes(keyframes, currentFrame, 1, fps);
    upsertKeyframe(selectedClip.id, selectedPropertyKey, {
      id: `kf-${selectedPropertyKey}-${currentFrame}-${Date.now()}`,
      frame: currentFrame,
      value: Number(currentVal.toFixed(3)),
      easing: 'bezier',
      inTangent: { velocity: 0, influence: 33.33 },
      outTangent: { velocity: 0, influence: 33.33 },
    });
  };

  return (
    <div className="flex-1 bg-[#0a0f16] flex flex-col min-h-0 overflow-hidden">
      {/* Toolbar */}
      <div className="px-3 py-1.5 border-b border-[#1f2937] bg-[#0f151d] flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="text-xs font-semibold uppercase tracking-wide text-cyan-300">
            Graph Editor
          </span>
          <select
            value={selectedPropertyKey}
            onChange={(e) => setSelectedPropertyKey(e.target.value)}
            className="bg-[#182230] border border-[#2b394d] rounded py-1 px-2.5 text-xs font-medium text-gray-200 focus:outline-none"
          >
            {ANIMATABLE_PROPS.map((p) => (
              <option key={p.key} value={p.key}>
                {p.label}
              </option>
            ))}
          </select>

          <div className="flex items-center rounded border border-[#2b394d] bg-[#141c27] p-0.5">
            {(['value', 'speed', 'both'] as const).map((m) => (
              <button
                key={m}
                type="button"
                onClick={() => setGraphMode(m)}
                className={`py-1 px-2.5 rounded text-xs font-medium capitalize transition-colors ${
                  graphMode === m ? 'bg-sky-500/25 text-cyan-300' : 'text-gray-400 hover:text-gray-200'
                }`}
              >
                {m === 'value' ? 'Value V(t)' : m === 'speed' ? 'Speed dV/dt' : 'Both'}
              </button>
            ))}
          </div>
        </div>

        <div className="flex items-center gap-1.5">
          <button
            type="button"
            onClick={handleAddKeyAtPlayhead}
            className="py-1 px-2.5 rounded bg-sky-500/20 hover:bg-sky-500/35 text-sky-200 border border-sky-500/40 text-xs font-medium"
          >
            + Keyframe
          </button>
          <button
            type="button"
            onClick={() =>
              selectedClip && applyKeyframeEasing(selectedClip.id, selectedPropertyKey, selectedKfId, 'bezier')
            }
            title="Easy Ease (F9)"
            className="py-1 px-2.5 rounded bg-[#182230] hover:bg-[#223042] text-amber-300 border border-[#2b394d] text-xs font-medium"
          >
            Easy Ease (F9)
          </button>
          <button
            type="button"
            onClick={() =>
              selectedClip && applyKeyframeEasing(selectedClip.id, selectedPropertyKey, selectedKfId, 'linear')
            }
            className="py-1 px-2.5 rounded bg-[#182230] hover:bg-[#223042] text-gray-300 border border-[#2b394d] text-xs font-medium"
          >
            Linear
          </button>
          <button
            type="button"
            onClick={() =>
              selectedClip && applyKeyframeEasing(selectedClip.id, selectedPropertyKey, selectedKfId, 'hold')
            }
            className="py-1 px-2.5 rounded bg-[#182230] hover:bg-[#223042] text-gray-300 border border-[#2b394d] text-xs font-medium"
          >
            Hold
          </button>
        </div>
      </div>

      {/* Curve Canvas */}
      <div className="relative flex-1 min-h-0">
        {keyframes.length === 0 ? (
          <div className="h-full flex items-center justify-center text-xs text-gray-400">
            No keyframes on <strong className="mx-1 text-cyan-300">{selectedPropertyKey}</strong>. Click{' '}
            <strong className="mx-1 text-sky-300">+ Keyframe</strong> or toggle its Stopwatch (⏱) to animate.
          </div>
        ) : (
          <svg
            ref={svgRef}
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            onPointerMove={handleSvgPointerMove}
            onPointerUp={() => setDraggingHandle(null)}
            onPointerLeave={() => setDraggingHandle(null)}
            onDoubleClick={(e) => {
              if (!svgRef.current) return;
              const rect = svgRef.current.getBoundingClientRect();
              const x = ((e.clientX - rect.left) / Math.max(1, rect.width)) * W;
              setCurrentFrame(xToFrame(x));
            }}
            className="w-full h-full cursor-crosshair"
          >
            {/* Grid lines */}
            {[0.25, 0.5, 0.75].map((r) => (
              <line key={r} x1={0} y1={H * r} x2={W} y2={H * r} stroke="#1f2937" strokeWidth="1" />
            ))}
            {/* Speed Graph */}
            {(graphMode === 'speed' || graphMode === 'both') && sampledSpeedPath && (
              <path
                d={sampledSpeedPath}
                fill="none"
                stroke="#f5bd09"
                strokeWidth={graphMode === 'both' ? '1.5' : '2.2'}
                strokeDasharray={graphMode === 'both' ? '4 4' : undefined}
              />
            )}
            {/* Value Graph */}
            {(graphMode === 'value' || graphMode === 'both') && sampledValuePath && (
              <path d={sampledValuePath} fill="none" stroke="#00f0ff" strokeWidth="2.4" />
            )}
            {/* Playhead indicator */}
            <line
              x1={frameToX(currentFrame)}
              y1={0}
              x2={frameToX(currentFrame)}
              y2={H}
              stroke="#f43f5e"
              strokeWidth="1.5"
            />
            {/* Keyframe vertices & Bezier tangent handles */}
            {keyframes.map((kf) => {
              const cx = frameToX(kf.frame);
              const cy = valToY(kf.value);
              const isSel = selectedKfId === kf.id;
              const outInf = kf.outTangent?.influence ?? 33.33;
              const outVel = kf.outTangent?.velocity ?? 0;
              const handleOutX = Math.min(W, cx + (outInf / 100) * 65);
              const handleOutY = Math.max(8, Math.min(H - 8, cy - outVel * 8));
              const inInf = kf.inTangent?.influence ?? 33.33;
              const inVel = kf.inTangent?.velocity ?? 0;
              const handleInX = Math.max(0, cx - (inInf / 100) * 65);
              const handleInY = Math.max(8, Math.min(H - 8, cy + inVel * 8));

              return (
                <g key={kf.id}>
                  {kf.easing !== 'hold' && (
                    <>
                      <line x1={cx} y1={cy} x2={handleOutX} y2={handleOutY} stroke="#f5bd09" strokeWidth="1.2" />
                      <circle
                        cx={handleOutX}
                        cy={handleOutY}
                        r={4.5}
                        fill="#f5bd09"
                        className="cursor-ew-resize"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedKfId(kf.id);
                          setDraggingHandle({ kfId: kf.id, part: 'outTangent' });
                        }}
                      />
                      <line x1={cx} y1={cy} x2={handleInX} y2={handleInY} stroke="#38bdf8" strokeWidth="1.2" />
                      <circle
                        cx={handleInX}
                        cy={handleInY}
                        r={4.5}
                        fill="#38bdf8"
                        className="cursor-ew-resize"
                        onPointerDown={(e) => {
                          e.stopPropagation();
                          setSelectedKfId(kf.id);
                          setDraggingHandle({ kfId: kf.id, part: 'inTangent' });
                        }}
                      />
                    </>
                  )}
                  <rect
                    x={cx - 5}
                    y={cy - 5}
                    width={10}
                    height={10}
                    transform={`rotate(45 ${cx} ${cy})`}
                    fill={isSel ? '#ffffff' : '#00f0ff'}
                    stroke="#0b1017"
                    strokeWidth="1.5"
                    className="cursor-move"
                    onPointerDown={(e) => {
                      e.stopPropagation();
                      setSelectedKfId(kf.id);
                      setDraggingHandle({ kfId: kf.id, part: 'keyframe' });
                    }}
                  />
                </g>
              );
            })}
          </svg>
        )}
      </div>
    </div>
  );
};

export default GraphEditorPanel;
