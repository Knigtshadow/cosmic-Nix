import React, { useRef, useState, useCallback } from 'react';
import {
  StudioLayerItem,
  StudioClip,
  TrackPropertyKeyframe,
} from '@/store/useStudioStore.ts';

/* ── Accordion Timeline Layer Row (Zero Shift, Pixel-Accurate Scaling) ─────
   Features:
   - Sticky Left Header (260px): Always pinned to left during horizontal scroll.
     Contains chevron, color dot, track title, Mute/Eye, Solo, Lock, and 3D.
   - Right Track Lane: Pixel-scaled according to (frame * pxPerFrame).
     Clips start at 0px immediately adjacent to the 260px header border.
     Matches the ruler 100% with zero shifting.
   - Accordion Expansion: 5 sub-rows for Transform (Position X/Y, Scale, Rotation, Opacity).
     Each sub-row has a stopwatch (⏱) on left and draggable diamond markers (◆) on right.
   - Touch drag handles on clip edges for left/right trimming.
   ────────────────────────────────────────────────────────────────────────── */

interface TransformPropDef {
  key: string;
  label: string;
  icon: string;
  unit: string;
}

const TRANSFORM_PROPERTIES: TransformPropDef[] = [
  { key: 'positionX', label: 'Position X', icon: 'fa-solid fa-arrows-left-right', unit: 'px' },
  { key: 'positionY', label: 'Position Y', icon: 'fa-solid fa-arrows-up-down', unit: 'px' },
  { key: 'scale', label: 'Scale', icon: 'fa-solid fa-expand', unit: '%' },
  { key: 'rotation', label: 'Rotation', icon: 'fa-solid fa-rotate', unit: '°' },
  { key: 'opacity', label: 'Opacity', icon: 'fa-solid fa-circle-half-stroke', unit: '%' },
];

export const TimelineLayerRow: React.FC<{
  layer: StudioLayerItem;
  idx: number;
  isSelected: boolean;
  isExpanded: boolean;
  totalFrames: number;
  fps: number;
  pxPerFrame: number;
  totalWidth: number;
  playheadFrame: number;
  clips: StudioClip[];
  keyframes: TrackPropertyKeyframe[];
  onSelectLayer: (id: number) => void;
  onToggleExpanded: (id: number) => void;
  onToggleFlag: (id: number, flag: 'visible' | 'solo' | 'locked' | 'is3D') => void;
  onToggleKeyframe: (layerId: number, property: string) => void;
  onUpdateKeyframeFrame: (layerId: number, kfId: string, newFrame: number) => void;
  onDeleteKeyframe: (layerId: number, kfId: string) => void;
  onTrimClipLeft: (clipId: string, deltaFrames: number) => void;
  onTrimClipRight: (clipId: string, deltaFrames: number) => void;
  onSplitClip: (clipId: string) => void;
  onDeleteClip: (clipId: string) => void;
}> = React.memo(
  ({
    layer,
    idx,
    isSelected,
    isExpanded,
    totalFrames,
    pxPerFrame,
    totalWidth,
    playheadFrame,
    clips,
    keyframes,
    onSelectLayer,
    onToggleExpanded,
    onToggleFlag,
    onToggleKeyframe,
    onUpdateKeyframeFrame,
    onDeleteKeyframe,
    onTrimClipLeft,
    onTrimClipRight,
  }) => {
    const laneRef = useRef<HTMLDivElement | null>(null);

    // Filter clips belonging to this layer
    const layerClips = clips.filter((c) => c.trackId === layer.id);

    // Trim drag handler
    const handleTrimStart = (
      e: React.MouseEvent | React.TouchEvent,
      clipId: string,
      side: 'left' | 'right'
    ) => {
      e.stopPropagation();
      const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;

      const onMove = (moveEvt: MouseEvent | TouchEvent) => {
        const curX = 'touches' in moveEvt ? moveEvt.touches[0].clientX : moveEvt.clientX;
        const deltaPx = curX - clientX;
        const deltaFrames = Math.round(deltaPx / Math.max(0.01, pxPerFrame));

        if (side === 'left') {
          onTrimClipLeft(clipId, deltaFrames);
        } else {
          onTrimClipRight(clipId, deltaFrames);
        }
      };

      const onEnd = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onEnd);
        window.removeEventListener('touchmove', onMove);
        window.removeEventListener('touchend', onEnd);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onEnd);
      window.addEventListener('touchmove', onMove);
      window.addEventListener('touchend', onEnd);
    };

    // Keyframe drag handler
    const handleKeyframeDragStart = useCallback(
      (
        e: React.MouseEvent | React.TouchEvent,
        kfId: string,
        currentFrame: number
      ) => {
        e.stopPropagation();
        const clientX = 'touches' in e ? e.touches[0].clientX : e.clientX;

        const onMove = (moveEvt: MouseEvent | TouchEvent) => {
          const curX = 'touches' in moveEvt ? moveEvt.touches[0].clientX : moveEvt.clientX;
          const deltaX = curX - clientX;
          const deltaFrames = Math.round(deltaX / Math.max(0.01, pxPerFrame));
          const newF = Math.max(0, Math.min(totalFrames, currentFrame + deltaFrames));
          onUpdateKeyframeFrame(layer.id, kfId, newF);
        };

        const onEnd = () => {
          window.removeEventListener('mousemove', onMove);
          window.removeEventListener('mouseup', onEnd);
          window.removeEventListener('touchmove', onMove);
          window.removeEventListener('touchend', onEnd);
        };

        window.addEventListener('mousemove', onMove);
        window.addEventListener('mouseup', onEnd);
        window.addEventListener('touchmove', onMove);
        window.addEventListener('touchend', onEnd);
      },
      [layer.id, totalFrames, pxPerFrame, onUpdateKeyframeFrame]
    );

    return (
      <div
        data-tour={idx === 2 ? 'accordion-layer' : undefined}
        className="flex flex-col border-b border-white/[0.06] select-none"
      >
        {/* Main Track Row (Sticky Header Left + Pixel-Exact Clip Lane Right) */}
        <div className="flex items-stretch h-11">
          {/* Left Column: Track Header (Sticky, 260px Width) */}
          <div
            onClick={() => onSelectLayer(layer.id)}
            className={`sticky left-0 z-20 w-[260px] shrink-0 border-r border-[#242933] px-2.5 flex items-center justify-between text-xs cursor-pointer select-none transition-colors ${
              isSelected ? 'bg-[#181d2c]' : 'bg-[#0f121a] hover:bg-[#141824]'
            }`}
          >
            {/* Chevron, Color Dot & Track Name */}
            <div className="flex items-center gap-1.5 min-w-0 flex-1">
              {/* Expandable Chevron */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleExpanded(layer.id);
                }}
                aria-label={`Toggle accordion for ${layer.name}`}
                className="w-6 h-6 rounded flex items-center justify-center text-slate-400 hover:text-white hover:bg-white/10 transition-colors"
                title="Expand Transform Properties"
              >
                <i
                  className={`fa-solid fa-chevron-right text-[10px] accordion-chevron ${
                    isExpanded ? 'expanded' : ''
                  }`}
                ></i>
              </button>

              {/* Layer Color Badge */}
              <span
                className="w-2.5 h-2.5 rounded-full shrink-0 shadow-sm"
                style={{ backgroundColor: layer.color }}
              />

              {/* Track Name */}
              <span className="truncate font-semibold text-white text-[11px]">
                {idx + 1}. {layer.name}
              </span>
            </div>

            {/* Track Switch Controls (Eye, Solo, Lock, 3D) */}
            <div className="flex items-center gap-1 shrink-0 ml-1.5" onClick={(e) => e.stopPropagation()}>
              {/* Eye Visibility */}
              <button
                type="button"
                onClick={() => onToggleFlag(layer.id, 'visible')}
                aria-label="Toggle Visibility"
                className={`w-6 h-6 rounded text-[11px] flex items-center justify-center transition-colors ${
                  layer.visible
                    ? 'text-sky-400 hover:bg-sky-500/10'
                    : 'text-slate-600 hover:text-slate-400'
                }`}
                title={layer.visible ? 'Hide Layer' : 'Show Layer'}
              >
                <i className={`fa-solid ${layer.visible ? 'fa-eye' : 'fa-eye-slash'}`}></i>
              </button>

              {/* Solo (S) */}
              <button
                type="button"
                onClick={() => onToggleFlag(layer.id, 'solo')}
                aria-label="Toggle Solo"
                className={`w-5 h-5 rounded text-[9px] font-bold font-mono transition-colors flex items-center justify-center ${
                  layer.solo
                    ? 'bg-amber-500/25 text-amber-300 border border-amber-400/50'
                    : 'text-slate-500 hover:text-white'
                }`}
                title="Solo Track"
              >
                S
              </button>

              {/* Lock (L) */}
              <button
                type="button"
                onClick={() => onToggleFlag(layer.id, 'locked')}
                aria-label="Toggle Lock"
                className={`w-6 h-6 rounded text-[10px] flex items-center justify-center transition-colors ${
                  layer.locked
                    ? 'text-rose-400 hover:bg-rose-500/10'
                    : 'text-slate-600 hover:text-slate-400'
                }`}
                title={layer.locked ? 'Unlock Layer' : 'Lock Layer'}
              >
                <i className={`fa-solid ${layer.locked ? 'fa-lock' : 'fa-lock-open'}`}></i>
              </button>

              {/* 3D Switch */}
              <button
                type="button"
                onClick={() => onToggleFlag(layer.id, 'is3D')}
                aria-label="Toggle 3D"
                className={`w-5 h-5 rounded text-[9px] flex items-center justify-center transition-colors ${
                  layer.is3D
                    ? 'text-indigo-400 hover:bg-indigo-500/10'
                    : 'text-slate-600 hover:text-slate-400'
                }`}
                title="3D Layer"
              >
                <i className="fa-solid fa-cube text-[9px]"></i>
              </button>
            </div>
          </div>

          {/* Right Column: Pixel-Exact Track Lane (Starts at 0px adjacent to header) */}
          <div
            ref={laneRef}
            onClick={() => onSelectLayer(layer.id)}
            style={{ width: `${totalWidth}px` }}
            className="relative bg-[#07090e] h-11 flex items-center shrink-0 cursor-pointer overflow-visible"
          >
            {/* Render Clips with Pixel-Accurate Sizing and Positioning */}
            {layerClips.map((clip) => {
              const leftPx = clip.startFrame * pxPerFrame;
              const widthPx = Math.max(16, clip.durationFrames * pxPerFrame);

              return (
                <div
                  key={clip.id}
                  onClick={(e) => {
                    e.stopPropagation();
                    onSelectLayer(layer.id);
                  }}
                  className="absolute h-8 rounded-md border flex items-center justify-between px-2 text-xs font-semibold shadow-md select-none transition-all group overflow-hidden"
                  style={{
                    left: `${leftPx}px`,
                    width: `${widthPx}px`,
                    backgroundColor: `${clip.color}25`,
                    borderColor: `${clip.color}88`,
                    color: '#ffffff',
                  }}
                >
                  {/* Left Touch Drag Handle (Trimming Start) */}
                  <div
                    onMouseDown={(e) => handleTrimStart(e, clip.id, 'left')}
                    onTouchStart={(e) => handleTrimStart(e, clip.id, 'left')}
                    className="touch-drag-handle touch-drag-handle-left hover:bg-sky-400/50"
                    title="Touch drag to trim start"
                  />

                  {/* Clip Name */}
                  <div className="flex items-center gap-1.5 min-w-0 pl-1 pr-1 pointer-events-none truncate">
                    {clip.thumbnailUrl && (
                      <img
                        src={clip.thumbnailUrl}
                        alt="thumb"
                        className="w-4 h-4 rounded object-cover border border-white/20 shrink-0 bg-black"
                      />
                    )}
                    <span className="truncate text-[10px] font-medium drop-shadow-sm">
                      {clip.name}
                    </span>
                  </div>

                  {/* Clip Frame Count Badge */}
                  <span className="text-[8px] font-mono opacity-80 shrink-0 pointer-events-none bg-black/50 px-1 py-0.2 rounded">
                    {clip.durationFrames}f
                  </span>

                  {/* Right Touch Drag Handle (Trimming End) */}
                  <div
                    onMouseDown={(e) => handleTrimStart(e, clip.id, 'right')}
                    onTouchStart={(e) => handleTrimStart(e, clip.id, 'right')}
                    className="touch-drag-handle touch-drag-handle-right hover:bg-sky-400/50"
                    title="Touch drag to trim end"
                  />
                </div>
              );
            })}
          </div>
        </div>

        {/* Accordion Expansion: 5 Transform Sub-rows & Keyframe Lanes */}
        {isExpanded && (
          <div className="flex flex-col bg-[#07090f]">
            {TRANSFORM_PROPERTIES.map((prop) => {
              const propKeyframes = keyframes.filter((k) => k.property === prop.key);
              const hasKeyframeAtPlayhead = propKeyframes.some(
                (k) => Math.abs(k.frame - playheadFrame) <= 2
              );

              return (
                <div key={prop.key} className="flex items-stretch h-7 border-b border-white/[0.03] last:border-b-0">
                  {/* Left Sub-row Header (Sticky 260px) */}
                  <div className="sticky left-0 z-20 w-[260px] shrink-0 border-r border-[#202533] pl-8 pr-2.5 flex items-center justify-between text-[10px] text-slate-300 select-none bg-[#0a0d14]">
                    <div className="flex items-center gap-1.5">
                      {/* Stopwatch (⏱) Toggle */}
                      <button
                        type="button"
                        onClick={() => onToggleKeyframe(layer.id, prop.key)}
                        aria-label={`Toggle keyframe for ${prop.label}`}
                        className={`w-5 h-5 rounded flex items-center justify-center text-[10px] transition-colors cursor-pointer ${
                          hasKeyframeAtPlayhead || propKeyframes.length > 0
                            ? 'text-sky-400 drop-shadow-[0_0_6px_rgba(56,189,248,0.7)]'
                            : 'text-slate-500 hover:text-slate-300'
                        }`}
                        title="Toggle Keyframe at Playhead (⏱)"
                      >
                        <i className="fa-solid fa-stopwatch"></i>
                      </button>

                      <span className="flex items-center gap-1 font-medium">
                        <i className={`${prop.icon} text-[9px] text-slate-500`}></i>
                        <span>{prop.label}</span>
                      </span>
                    </div>

                    <div className="flex items-center gap-1 text-[8px] font-mono text-slate-400">
                      <span>{propKeyframes.length}</span>
                      <span className="text-sky-400">◆</span>
                    </div>
                  </div>

                  {/* Right Sub-row Keyframe Lane (Width matches timeline total width) */}
                  <div
                    style={{ width: `${totalWidth}px` }}
                    className="relative bg-[#04060a] h-7 flex items-center shrink-0 overflow-visible"
                  >
                    {/* Horizontal Guide Line */}
                    <div className="absolute inset-x-0 h-[1px] bg-white/[0.04] pointer-events-none" />

                    {/* Diamond Keyframe Markers (Exact pixel calculation) */}
                    {propKeyframes.map((kf) => {
                      const posPx = kf.frame * pxPerFrame;
                      const isAtPlayhead = Math.abs(kf.frame - playheadFrame) <= 2;

                      return (
                        <div
                          key={kf.id}
                          onMouseDown={(e) => handleKeyframeDragStart(e, kf.id, kf.frame)}
                          onTouchStart={(e) => handleKeyframeDragStart(e, kf.id, kf.frame)}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            onDeleteKeyframe(layer.id, kf.id);
                          }}
                          className={`absolute keyframe-diamond ${
                            isAtPlayhead ? 'selected' : ''
                          }`}
                          style={{
                            left: `${posPx - 6}px`,
                          }}
                          title={`${prop.label} @ Frame ${kf.frame} (Drag to change, right-click to delete)`}
                        />
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    );
  }
);

TimelineLayerRow.displayName = 'TimelineLayerRow';
export default TimelineLayerRow;
