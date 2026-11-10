import React, { useRef, useCallback } from 'react';
import {
  StudioLayerItem,
  StudioClip,
  TrackPropertyKeyframe,
} from '@/store/useStudioStore.ts';
import {
  evaluateStreamAtFrame,
  computeMagneticSnapFrame,
} from '@/engines/aeTimelineEngine.ts';
import { AudioWaveformCanvas } from '@/components/AudioWaveformCanvas.tsx';

/* ── After Effects Compact Layer Row (`TLW` / `COutline` / `TDB_StreamBase`) ─
   Ultra-compact 22px layer rows and 20px property stream rows matching
   Adobe After Effects 2026 Timeline Window (`TLW`) specifications:
   - Sticky 330px Left Outline: Color Swatch, #, Switches (Eye, Audio, Solo,
     Lock, Shy, TME ☀, FX, Motion Blur ≋, 3D), Layer Name, Blend Mode & Parent.
   - Right Track Bar Lane: Draggable & Trimmable Layer Bar, Audio Waveform,
     Collapsed Keyframe Dots, and Split-on-Double-Click.
   - Accordion Property Streams: Keyframe Navigator (◄ ◆ ►), Stopwatch (⏱),
     Live TDB Numeric Value Scrubber, and Linear (◆) / Easy Ease (⧗) / Hold (■)
     Keyframe Glyphs.
   ────────────────────────────────────────────────────────────────────────── */

interface TransformPropDef {
  key: string;
  label: string;
  shortCode: string;
  unit: string;
  defaultVal: number;
  step: number;
}

const TRANSFORM_PROPERTIES: TransformPropDef[] = [
  { key: 'positionX', label: 'Position X', shortCode: 'P.x', unit: 'px', defaultVal: 0, step: 1 },
  { key: 'positionY', label: 'Position Y', shortCode: 'P.y', unit: 'px', defaultVal: 0, step: 1 },
  { key: 'scale', label: 'Scale', shortCode: 'S', unit: '%', defaultVal: 100, step: 1 },
  { key: 'rotation', label: 'Rotation', shortCode: 'R', unit: '°', defaultVal: 0, step: 1 },
  { key: 'opacity', label: 'Opacity', shortCode: 'T', unit: '%', defaultVal: 100, step: 1 },
];

const LAYER_TYPE_ICONS: Record<StudioLayerItem['type'], string> = {
  camera: 'fa-solid fa-video',
  light: 'fa-solid fa-lightbulb',
  text: 'fa-solid fa-font',
  shape: 'fa-solid fa-shapes',
  adjustment: 'fa-solid fa-sliders',
  video: 'fa-solid fa-film',
  audio: 'fa-solid fa-volume-high',
  null: 'fa-solid fa-crosshairs',
};

const BLEND_MODES: NonNullable<StudioLayerItem['blendMode']>[] = [
  'Normal',
  'Add',
  'Screen',
  'Multiply',
  'Overlay',
  'Difference',
];

export const TimelineLayerRow: React.FC<{
  layer: StudioLayerItem;
  allLayers: StudioLayerItem[];
  idx: number;
  isSelected: boolean;
  isExpanded: boolean;
  totalFrames: number;
  fps: number;
  pxPerFrame: number;
  totalWidth: number;
  playheadFrame: number;
  workAreaStart: number;
  workAreaEnd: number;
  snapping: boolean;
  showModesColumn: boolean;
  showParentColumn: boolean;
  clips: StudioClip[];
  keyframes: TrackPropertyKeyframe[];
  onSelectLayer: (id: number) => void;
  onToggleExpanded: (id: number) => void;
  onToggleFlag: (
    id: number,
    flag:
      | 'visible'
      | 'solo'
      | 'locked'
      | 'is3D'
      | 'shy'
      | 'motionBlur'
      | 'effectsEnabled'
      | 'audioEnabled'
  ) => void;
  onToggleTME: (id: number) => void;
  onCycleColor: (id: number) => void;
  onSetBlendMode: (id: number, mode: NonNullable<StudioLayerItem['blendMode']>) => void;
  onSetParent: (id: number, parentId: number | null) => void;
  onToggleKeyframe: (layerId: number, property: string) => void;
  onUpdateKeyframeFrame: (layerId: number, kfId: string, newFrame: number) => void;
  onSetKeyframeInterp: (
    layerId: number,
    kfId: string,
    interp: NonNullable<TrackPropertyKeyframe['interp']>
  ) => void;
  onSetPropertyValueAtPlayhead: (layerId: number, property: string, value: number) => void;
  onDeleteKeyframe: (layerId: number, kfId: string) => void;
  onTrimClipLeft: (clipId: string, deltaFrames: number) => void;
  onTrimClipRight: (clipId: string, deltaFrames: number) => void;
  onMoveClip: (clipId: string, newStartFrame: number) => void;
  onSplitClip: (clipId: string) => void;
  onDeleteClip: (clipId: string) => void;
  onSetPlayhead: (frame: number) => void;
}> = React.memo(
  ({
    layer,
    allLayers,
    idx,
    isSelected,
    isExpanded,
    totalFrames,
    fps,
    pxPerFrame,
    totalWidth,
    playheadFrame,
    workAreaStart,
    workAreaEnd,
    snapping,
    showModesColumn,
    showParentColumn,
    clips,
    keyframes,
    onSelectLayer,
    onToggleExpanded,
    onToggleFlag,
    onToggleTME,
    onCycleColor,
    onSetBlendMode,
    onSetParent,
    onToggleKeyframe,
    onUpdateKeyframeFrame,
    onSetKeyframeInterp,
    onSetPropertyValueAtPlayhead,
    onDeleteKeyframe,
    onTrimClipLeft,
    onTrimClipRight,
    onMoveClip,
    onSplitClip,
    onSetPlayhead,
  }) => {
    const laneRef = useRef<HTMLDivElement | null>(null);
    const layerClips = clips.filter((c) => c.trackId === layer.id);

    // Clip Trim Left / Right Drag
    const handleTrimStart = (
      e: React.MouseEvent | React.TouchEvent,
      clipId: string,
      side: 'left' | 'right'
    ) => {
      e.stopPropagation();
      if (layer.locked) return;
      let prevX = 'touches' in e ? e.touches[0].clientX : e.clientX;

      const onMove = (moveEvt: MouseEvent | TouchEvent) => {
        const curX = 'touches' in moveEvt ? moveEvt.touches[0].clientX : moveEvt.clientX;
        const deltaPx = curX - prevX;
        const deltaFrames = Math.round(deltaPx / Math.max(0.01, pxPerFrame));
        if (deltaFrames === 0) return;
        prevX += deltaFrames * pxPerFrame;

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

    // Clip Horizontal Slide / Slip Drag (with TLW Magnetic Snapping)
    const handleClipMoveStart = (
      e: React.MouseEvent,
      clip: StudioClip
    ) => {
      if (e.button !== 0 || layer.locked) return;
      e.stopPropagation();
      onSelectLayer(layer.id);

      const startX = e.clientX;
      const initialStartFrame = clip.startFrame;

      const onMove = (mv: MouseEvent) => {
        const dx = mv.clientX - startX;
        const deltaFrames = Math.round(dx / Math.max(0.01, pxPerFrame));
        let nextStart = Math.max(0, initialStartFrame + deltaFrames);

        if (snapping) {
          const snapped = computeMagneticSnapFrame({
            rawFrame: nextStart,
            thresholdFrames: Math.max(2, Math.round(fps * 0.08)),
            playheadFrame,
            workAreaStart,
            workAreaEnd,
            fps,
            clips,
            excludeClipId: clip.id,
          });
          nextStart = snapped.frame;
        }
        onMoveClip(clip.id, nextStart);
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
      };

      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    };

    // Keyframe Horizontal Drag (with Magnetic Snapping)
    const handleKeyframeDragStart = useCallback(
      (
        e: React.MouseEvent | React.TouchEvent,
        kfId: string,
        currentFrame: number
      ) => {
        e.stopPropagation();
        if (layer.locked) return;
        const startX = 'touches' in e ? e.touches[0].clientX : e.clientX;

        const onMove = (moveEvt: MouseEvent | TouchEvent) => {
          const curX = 'touches' in moveEvt ? moveEvt.touches[0].clientX : moveEvt.clientX;
          const deltaX = curX - startX;
          const deltaFrames = Math.round(deltaX / Math.max(0.01, pxPerFrame));
          let newF = Math.max(0, Math.min(totalFrames, currentFrame + deltaFrames));

          if (snapping && Math.abs(newF - playheadFrame) <= 3) {
            newF = playheadFrame;
          }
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
      [layer.id, layer.locked, totalFrames, pxPerFrame, snapping, playheadFrame, onUpdateKeyframeFrame]
    );

    // Inline Numeric Value Scrubber Drag (TDB Blue Hot-Text Scrubber)
    const handleValueScrubStart = (
      e: React.MouseEvent,
      propKey: string,
      currentValue: number,
      step: number
    ) => {
      e.stopPropagation();
      if (layer.locked) return;
      const startX = e.clientX;

      const onMove = (mv: MouseEvent) => {
        const dx = mv.clientX - startX;
        const nextVal = currentValue + Math.round(dx * 0.5) * step;
        onSetPropertyValueAtPlayhead(layer.id, propKey, nextVal);
      };

      const onUp = () => {
        window.removeEventListener('mousemove', onMove);
        window.removeEventListener('mouseup', onUp);
        document.body.style.cursor = 'default';
      };

      document.body.style.cursor = 'ew-resize';
      window.addEventListener('mousemove', onMove);
      window.addEventListener('mouseup', onUp);
    };

    const cycleInterp = (kf: TrackPropertyKeyframe) => {
      const order: NonNullable<TrackPropertyKeyframe['interp']>[] = [
        'linear',
        'easyEase',
        'hold',
      ];
      const cur = kf.interp || 'linear';
      const next = order[(order.indexOf(cur) + 1) % order.length];
      onSetKeyframeInterp(layer.id, kf.id, next);
    };

    return (
      <div
        data-tour={idx === 2 ? 'accordion-layer' : undefined}
        className="flex flex-col border-b border-white/[0.04] select-none"
      >
        {/* ── Main Compact After Effects Layer Row (22px Height) ─────────── */}
        <div className="flex items-stretch h-[22px]">
          {/* Left Sticky Outline Column (330px) */}
          <div
            onClick={() => onSelectLayer(layer.id)}
            className={`sticky left-0 z-20 w-[330px] shrink-0 border-r border-[#1e2330] px-1.5 flex items-center justify-between text-[10px] cursor-pointer select-none transition-colors ${
              isSelected
                ? 'bg-[#1b2234] text-white'
                : idx % 2 === 0
                ? 'bg-[#0c0f17] text-slate-200 hover:bg-[#131824]'
                : 'bg-[#0e121b] text-slate-200 hover:bg-[#131824]'
            }`}
          >
            {/* Left Group: A/V Switches, Chevron, Color Label, # & Layer Name */}
            <div className="flex items-center gap-1 min-w-0 flex-1">
              {/* Eye (Video) */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFlag(layer.id, 'visible');
                }}
                aria-label="Toggle Visibility"
                title={layer.visible ? 'Hide Video (Eye)' : 'Show Video (Eye)'}
                className={`w-4 h-4 rounded flex items-center justify-center text-[9px] transition-colors ${
                  layer.visible ? 'text-sky-400' : 'text-slate-600 hover:text-slate-400'
                }`}
              >
                <i className={`fa-solid ${layer.visible ? 'fa-eye' : 'fa-eye-slash'}`}></i>
              </button>

              {/* Solo Dot (●) */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFlag(layer.id, 'solo');
                }}
                aria-label="Toggle Solo"
                title="Solo Layer"
                className={`w-3.5 h-3.5 rounded flex items-center justify-center text-[8px] font-mono font-bold transition-colors ${
                  layer.solo
                    ? 'bg-amber-400 text-black'
                    : 'text-slate-600 hover:text-slate-300'
                }`}
              >
                ●
              </button>

              {/* Lock (🔒) */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleFlag(layer.id, 'locked');
                }}
                aria-label="Toggle Lock"
                title={layer.locked ? 'Unlock Layer' : 'Lock Layer'}
                className={`w-3.5 h-3.5 rounded flex items-center justify-center text-[8px] transition-colors ${
                  layer.locked ? 'text-rose-400' : 'text-slate-600 hover:text-slate-400'
                }`}
              >
                <i className={`fa-solid ${layer.locked ? 'fa-lock' : 'fa-lock-open'}`}></i>
              </button>

              {/* Expand Chevron (►) */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onToggleExpanded(layer.id);
                }}
                aria-label={`Toggle properties for ${layer.name}`}
                title="Expand/Collapse Transform Streams (U / P / S / R / T)"
                className="w-4 h-4 rounded flex items-center justify-center text-slate-400 hover:text-white"
              >
                <i
                  className={`fa-solid fa-caret-right text-[9px] transition-transform duration-150 ${
                    isExpanded ? 'rotate-90 text-sky-400' : ''
                  }`}
                ></i>
              </button>

              {/* Clickable AE Label Color Swatch */}
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  onCycleColor(layer.id);
                }}
                title="Click to cycle After Effects Label Color"
                className="w-2.5 h-2.5 rounded-[2px] shrink-0 border border-white/25 hover:scale-110 transition-transform"
                style={{ backgroundColor: layer.color }}
              />

              {/* Layer Number */}
              <span className="text-[9px] font-mono text-slate-400 w-3.5 text-right shrink-0">
                {idx + 1}
              </span>

              {/* Layer Type Icon */}
              <i
                className={`${LAYER_TYPE_ICONS[layer.type]} text-[9px] shrink-0 opacity-80`}
                style={{ color: layer.color }}
              />

              {/* Layer Name */}
              <span className="truncate font-medium text-[10px] tracking-tight">
                {layer.name}
              </span>
            </div>

            {/* Right Group: AE Switches (Shy, TME ☀, MotionBlur ≋, 3D) + Modes + Parent */}
            <div
              className="flex items-center gap-0.5 shrink-0 ml-1"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Shy Switch */}
              <button
                type="button"
                onClick={() => onToggleFlag(layer.id, 'shy')}
                title="Shy Layer Switch (Hides when Master Shy is active)"
                className={`w-3.5 h-4 rounded text-[8px] font-mono flex items-center justify-center ${
                  layer.shy ? 'text-sky-300 bg-sky-500/20' : 'text-slate-600 hover:text-slate-300'
                }`}
              >
                s
              </button>

              {/* Continuously Rasterize / Collapse Transformations (☀ TME) */}
              <button
                type="button"
                onClick={() => onToggleTME(layer.id)}
                title="Continuously Rasterize / Vector TME (☀)"
                className={`w-3.5 h-4 rounded text-[9px] flex items-center justify-center ${
                  layer.continuouslyRasterizeTME
                    ? 'text-amber-300 bg-amber-500/20'
                    : 'text-slate-600 hover:text-slate-300'
                }`}
              >
                ☀
              </button>

              {/* Motion Blur Switch (≋) */}
              <button
                type="button"
                onClick={() => onToggleFlag(layer.id, 'motionBlur')}
                title="Motion Blur Switch"
                className={`w-3.5 h-4 rounded text-[9px] font-bold flex items-center justify-center ${
                  layer.motionBlur
                    ? 'text-sky-400 bg-sky-500/20'
                    : 'text-slate-600 hover:text-slate-300'
                }`}
              >
                ≋
              </button>

              {/* 3D Layer Switch (🧊) */}
              <button
                type="button"
                onClick={() => onToggleFlag(layer.id, 'is3D')}
                aria-label="Toggle 3D"
                title="3D Layer Switch"
                className={`w-4 h-4 rounded text-[8px] flex items-center justify-center ${
                  layer.is3D
                    ? 'text-indigo-400 bg-indigo-500/20'
                    : 'text-slate-600 hover:text-slate-300'
                }`}
              >
                <i className="fa-solid fa-cube"></i>
              </button>

              {/* Blend Mode Selector */}
              {showModesColumn && (
                <select
                  value={layer.blendMode || 'Normal'}
                  onChange={(e) =>
                    onSetBlendMode(
                      layer.id,
                      e.target.value as NonNullable<StudioLayerItem['blendMode']>
                    )
                  }
                  title="Layer Blend Mode"
                  className="bg-[#080a10] border border-white/10 rounded px-1 py-0 text-[8px] font-mono text-slate-300 outline-none w-[52px] h-4 cursor-pointer"
                >
                  {BLEND_MODES.map((m) => (
                    <option key={m} value={m}>
                      {m}
                    </option>
                  ))}
                </select>
              )}

              {/* Parent & Link Selector (@ Pick-Whip) */}
              {showParentColumn && (
                <select
                  value={layer.parentId ?? ''}
                  onChange={(e) =>
                    onSetParent(
                      layer.id,
                      e.target.value === '' ? null : Number(e.target.value)
                    )
                  }
                  title="Parent & Link (@)"
                  className="bg-[#080a10] border border-white/10 rounded px-0.5 py-0 text-[8px] font-mono text-indigo-300 outline-none w-[44px] h-4 cursor-pointer"
                >
                  <option value="">None</option>
                  {allLayers
                    .filter((other) => other.id !== layer.id)
                    .map((other, oIdx) => (
                      <option key={other.id} value={other.id}>
                        {oIdx + 1}.{other.name.slice(0, 6)}
                      </option>
                    ))}
                </select>
              )}
            </div>
          </div>

          {/* ── Right Column: Pixel-Exact Track Bar Lane (22px Height) ─────── */}
          <div
            ref={laneRef}
            onClick={() => onSelectLayer(layer.id)}
            style={{ width: `${totalWidth}px` }}
            className={`relative h-[22px] flex items-center shrink-0 cursor-pointer overflow-visible ${
              isSelected ? 'bg-[#101624]' : idx % 2 === 0 ? 'bg-[#07090e]' : 'bg-[#090c12]'
            }`}
          >
            {layerClips.map((clip) => {
              const leftPx = clip.startFrame * pxPerFrame;
              const widthPx = Math.max(12, clip.durationFrames * pxPerFrame);

              return (
                <div
                  key={clip.id}
                  onMouseDown={(e) => handleClipMoveStart(e, clip)}
                  onDoubleClick={(e) => {
                    e.stopPropagation();
                    onSplitClip(clip.id);
                  }}
                  className={`absolute h-[17px] rounded-[3px] border flex items-center justify-between px-1.5 text-[9px] font-medium select-none group overflow-hidden ${
                    layer.locked ? 'opacity-60 cursor-not-allowed' : 'cursor-grab active:cursor-grabbing'
                  }`}
                  style={{
                    left: `${leftPx}px`,
                    width: `${widthPx}px`,
                    backgroundColor: `${clip.color}38`,
                    borderColor: isSelected ? '#ffffff' : `${clip.color}aa`,
                    color: '#f8fafc',
                  }}
                  title={`${clip.name} [In: ${clip.startFrame}f | Dur: ${clip.durationFrames}f] — Drag to slide, drag [ ] edges to trim, double-click to split`}
                >
                  {/* Top AE Color Accent Bar */}
                  <div
                    className="absolute top-0 inset-x-0 h-[2px] pointer-events-none"
                    style={{ backgroundColor: clip.color }}
                  />

                  {/* Audio Waveform Overlay for Audio Tracks */}
                  {(clip.type === 'audio' || layer.type === 'audio') && (
                    <div className="absolute inset-0 flex items-center pointer-events-none opacity-80">
                      <AudioWaveformCanvas
                        clipId={clip.id}
                        widthPx={widthPx}
                        heightPx={15}
                        color={clip.color}
                      />
                    </div>
                  )}

                  {/* Left In-Point Bracket Handle [ */}
                  <div
                    onMouseDown={(e) => handleTrimStart(e, clip.id, 'left')}
                    onTouchStart={(e) => handleTrimStart(e, clip.id, 'left')}
                    className="absolute left-0 top-0 bottom-0 w-2 bg-black/50 hover:bg-sky-400 border-r border-white/30 cursor-ew-resize z-10 flex items-center justify-center text-[8px] font-mono text-white/80"
                    title="Drag to trim In-Point (Alt+[)"
                  >
                    [
                  </div>

                  {/* Clip Title & Duration */}
                  <div className="flex items-center gap-1 min-w-0 pl-2 pr-2 pointer-events-none truncate z-[1]">
                    <span className="truncate text-[9px] font-semibold drop-shadow">
                      {clip.name}
                    </span>
                  </div>

                  {/* Collapsed Keyframe Summary Dots on Layer Bar */}
                  {!isExpanded && keyframes.length > 0 && (
                    <div className="absolute inset-0 pointer-events-none">
                      {keyframes.map((kf) => {
                        const relPx = (kf.frame - clip.startFrame) * pxPerFrame;
                        if (relPx < 0 || relPx > widthPx) return null;
                        return (
                          <span
                            key={kf.id}
                            style={{ left: `${relPx - 2}px` }}
                            className="absolute bottom-0.5 w-1.5 h-1.5 rounded-full bg-amber-300 shadow-[0_0_4px_rgba(251,191,36,0.9)]"
                          />
                        );
                      })}
                    </div>
                  )}

                  {/* Right Out-Point Bracket Handle ] */}
                  <div
                    onMouseDown={(e) => handleTrimStart(e, clip.id, 'right')}
                    onTouchStart={(e) => handleTrimStart(e, clip.id, 'right')}
                    className="absolute right-0 top-0 bottom-0 w-2 bg-black/50 hover:bg-sky-400 border-l border-white/30 cursor-ew-resize z-10 flex items-center justify-center text-[8px] font-mono text-white/80"
                    title="Drag to trim Out-Point (Alt+])"
                  >
                    ]
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* ── Expanded Property Tree (`TDB_StreamBase`, 20px Sub-rows) ─────── */}
        {isExpanded && (
          <div className="flex flex-col bg-[#06080d]">
            {/* Dedicated Audio Waveform Stream for Audio Layers */}
            {layer.type === 'audio' && (
              <div className="flex items-stretch h-[26px] border-b border-white/[0.03]">
                <div className="sticky left-0 z-20 w-[330px] shrink-0 border-r border-[#1e2330] pl-7 pr-2 flex items-center justify-between text-[9px] text-emerald-300 bg-[#090c14]">
                  <span className="flex items-center gap-1.5 font-mono">
                    <i className="fa-solid fa-wave-square text-[9px]"></i>
                    <span>Audio → Waveform Amplitude</span>
                  </span>
                  <span className="font-mono text-[8px] text-emerald-400">0.0 dB</span>
                </div>
                <div
                  style={{ width: `${totalWidth}px` }}
                  className="relative bg-[#04060a] h-[26px] flex items-center shrink-0"
                >
                  {layerClips.map((clip) => (
                    <div
                      key={clip.id}
                      style={{ left: `${clip.startFrame * pxPerFrame}px` }}
                      className="absolute inset-y-0 flex items-center"
                    >
                      <AudioWaveformCanvas
                        clipId={clip.id}
                        widthPx={clip.durationFrames * pxPerFrame}
                        heightPx={22}
                        color="#10b981"
                      />
                    </div>
                  ))}
                </div>
              </div>
            )}

            {/* Transform Property Streams */}
            {TRANSFORM_PROPERTIES.map((prop) => {
              const propKeyframes = keyframes
                .filter((k) => k.property === prop.key)
                .sort((a, b) => a.frame - b.frame);
              const hasKeyframeAtPlayhead = propKeyframes.some(
                (k) => Math.abs(k.frame - playheadFrame) <= 1
              );
              const liveValue = evaluateStreamAtFrame(
                keyframes,
                prop.key,
                playheadFrame,
                fps,
                prop.defaultVal
              );

              const jumpPrevKf = () => {
                const prev = [...propKeyframes].reverse().find((k) => k.frame < playheadFrame);
                if (prev) onSetPlayhead(prev.frame);
              };

              const jumpNextKf = () => {
                const next = propKeyframes.find((k) => k.frame > playheadFrame);
                if (next) onSetPlayhead(next.frame);
              };

              return (
                <div
                  key={prop.key}
                  className="flex items-stretch h-[20px] border-b border-white/[0.03] last:border-b-0"
                >
                  {/* Left Stream Header (330px Sticky) */}
                  <div className="sticky left-0 z-20 w-[330px] shrink-0 border-r border-[#1e2330] pl-5 pr-2 flex items-center justify-between text-[9px] text-slate-300 select-none bg-[#090c14]">
                    <div className="flex items-center gap-1">
                      {/* Keyframe Navigator (◄ ◆ ►) */}
                      <div className="flex items-center gap-0.5 mr-0.5">
                        <button
                          type="button"
                          onClick={jumpPrevKf}
                          disabled={propKeyframes.length === 0}
                          title="Previous Keyframe (J)"
                          className="w-3 h-3 flex items-center justify-center text-[7px] text-slate-500 hover:text-white disabled:opacity-25 cursor-pointer"
                        >
                          ◄
                        </button>
                        <button
                          type="button"
                          onClick={() => onToggleKeyframe(layer.id, prop.key)}
                          title="Add or Remove Keyframe at Current Time"
                          className={`w-3.5 h-3.5 flex items-center justify-center text-[8px] cursor-pointer ${
                            hasKeyframeAtPlayhead
                              ? 'text-sky-400 font-bold'
                              : 'text-slate-500 hover:text-sky-300'
                          }`}
                        >
                          ◆
                        </button>
                        <button
                          type="button"
                          onClick={jumpNextKf}
                          disabled={propKeyframes.length === 0}
                          title="Next Keyframe (K)"
                          className="w-3 h-3 flex items-center justify-center text-[7px] text-slate-500 hover:text-white disabled:opacity-25 cursor-pointer"
                        >
                          ►
                        </button>
                      </div>

                      {/* Stopwatch (⏱) Toggle */}
                      <button
                        type="button"
                        onClick={() => onToggleKeyframe(layer.id, prop.key)}
                        aria-label={`Toggle keyframe for ${prop.label}`}
                        title="Time-Varying Stopwatch (⏱)"
                        className={`w-4 h-4 rounded flex items-center justify-center text-[9px] transition-colors cursor-pointer ${
                          propKeyframes.length > 0
                            ? 'text-sky-400 drop-shadow-[0_0_5px_rgba(56,189,248,0.8)]'
                            : 'text-slate-600 hover:text-slate-300'
                        }`}
                      >
                        <i className="fa-solid fa-stopwatch"></i>
                      </button>

                      {/* Property Name & Shortcut Hint */}
                      <span className="font-medium text-slate-300">{prop.label}</span>
                      <span className="text-[8px] font-mono text-slate-500">[{prop.shortCode}]</span>
                    </div>

                    {/* Right: Hot-Text Scrubber Value & Keyframe Count */}
                    <div className="flex items-center gap-2 font-mono">
                      <span
                        onMouseDown={(e) =>
                          handleValueScrubStart(e, prop.key, liveValue, prop.step)
                        }
                        title="Drag horizontally to scrub property value at playhead"
                        className="text-[9px] text-sky-400 hover:text-sky-300 hover:underline cursor-ew-resize px-1 rounded bg-sky-500/10 border border-sky-500/20"
                      >
                        {liveValue.toFixed(prop.step < 1 ? 1 : 0)}
                        {prop.unit}
                      </span>
                      <span className="text-[8px] text-slate-500 w-5 text-right">
                        {propKeyframes.length}◆
                      </span>
                    </div>
                  </div>

                  {/* Right Keyframe Track Lane (20px Height) */}
                  <div
                    style={{ width: `${totalWidth}px` }}
                    className="relative bg-[#05070b] h-[20px] flex items-center shrink-0 overflow-visible"
                  >
                    <div className="absolute inset-x-0 h-[1px] bg-white/[0.03] pointer-events-none" />

                    {/* Keyframe Glyphs (Linear ◆, Easy Ease ⧗, Hold ■) */}
                    {propKeyframes.map((kf) => {
                      const posPx = kf.frame * pxPerFrame;
                      const isAtPlayhead = Math.abs(kf.frame - playheadFrame) <= 1;
                      const interp = kf.interp || 'linear';

                      return (
                        <div
                          key={kf.id}
                          onMouseDown={(e) => handleKeyframeDragStart(e, kf.id, kf.frame)}
                          onTouchStart={(e) => handleKeyframeDragStart(e, kf.id, kf.frame)}
                          onClick={(e) => {
                            e.stopPropagation();
                            cycleInterp(kf);
                          }}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            onDeleteKeyframe(layer.id, kf.id);
                          }}
                          style={{ left: `${posPx - 5}px` }}
                          className={`absolute w-2.5 h-2.5 flex items-center justify-center text-[9px] leading-none cursor-pointer select-none transition-transform hover:scale-125 ${
                            isAtPlayhead
                              ? 'text-amber-300 drop-shadow-[0_0_6px_rgba(251,191,36,1)] scale-110'
                              : interp === 'easyEase' || interp === 'easeIn' || interp === 'easeOut'
                              ? 'text-amber-400'
                              : interp === 'hold'
                              ? 'text-emerald-400'
                              : 'text-sky-400'
                          }`}
                          title={`${prop.label}: ${kf.value}${prop.unit} @ ${kf.frame}f [${interp}] — Drag to move, Click to cycle Linear/EasyEase/Hold, Right-click to delete`}
                        >
                          {interp === 'hold'
                            ? '■'
                            : interp === 'easyEase' || interp === 'easeIn' || interp === 'easeOut'
                            ? '⧗'
                            : '◆'}
                        </div>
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
