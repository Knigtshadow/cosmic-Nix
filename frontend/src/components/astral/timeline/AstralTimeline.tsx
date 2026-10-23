import React, { useState, useRef, useCallback } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { useAnimationStore } from '@/stores/animationStore.ts';
import { LayerRow } from './LayerRow.tsx';

export const AstralTimeline: React.FC = () => {
  const {
    layersList,
    selectedLayerId,
    setSelectedLayerId,
    currentFrame,
    setCurrentFrame,
    setCurrentTime,
    duration,
    playbackRate,
  } = useWorkspaceStore();

  const {
    properties,
    selectedKeyframeIds,
    selectKeyframe,
    clearKeyframeSelection,
    workArea,
    setWorkArea,
  } = useAnimationStore();

  const [expandedLayerIds, setExpandedLayerIds] = useState<Set<number>>(new Set([1]));
  const [zoomLevel, setZoomLevel] = useState<number>(1); // 1 = normal, 2 = 2x zoom
  const rulerRef = useRef<HTMLDivElement>(null);
  const isScrubbingRef = useRef(false);

  const fps = playbackRate || 24;
  const totalFrames = Math.max(1, Math.round(duration * fps));
  const pixelsPerFrame = 4 * zoomLevel;
  const trackWidth = Math.max(800, totalFrames * pixelsPerFrame);

  const toggleExpand = (id: number) => {
    setExpandedLayerIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  // Playhead scrubbing handler
  const handleRulerPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    isScrubbingRef.current = true;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);

    const updateFrame = (clientX: number) => {
      if (!rulerRef.current) return;
      const rect = rulerRef.current.getBoundingClientRect();
      const offsetX = Math.max(0, clientX - rect.left);
      const frame = Math.round(offsetX / pixelsPerFrame);
      const clamped = Math.max(0, Math.min(totalFrames, frame));
      setCurrentFrame(clamped);
      setCurrentTime(clamped / fps);
    };

    updateFrame(e.clientX);

    const onPointerMove = (ev: PointerEvent) => {
      if (isScrubbingRef.current) {
        updateFrame(ev.clientX);
      }
    };

    const onPointerUp = () => {
      isScrubbingRef.current = false;
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  // Playhead position in px
  const playheadX = currentFrame * pixelsPerFrame;

  // Generate frame ticks for the ruler (e.g. every 10 frames or 24 frames)
  const tickStep = zoomLevel >= 1.5 ? 6 : 12;
  const ticks: number[] = [];
  for (let f = 0; f <= totalFrames; f += tickStep) {
    ticks.push(f);
  }

  return (
    <div className="ast-timeline-container" onClick={() => clearKeyframeSelection()}>
      {/* ── Left Side: Layer Control Table ────────────────────────── */}
      <div className="ast-timeline-left">
        <div className="ast-table-header">
          <span className="ast-hdr-col ast-hdr-sw">Switches</span>
          <span className="ast-hdr-col ast-hdr-num">#</span>
          <span className="ast-hdr-col ast-hdr-name">Layer Name</span>
          <span className="ast-hdr-col ast-hdr-mode">Mode</span>
          <span className="ast-hdr-col ast-hdr-parent">Parent</span>
        </div>

        <div className="ast-table-body">
          {layersList.map((layer, idx) => (
            <LayerRow
              key={layer.id}
              layer={layer}
              index={idx}
              isSelected={layer.id === selectedLayerId}
              isExpanded={expandedLayerIds.has(layer.id)}
              onToggleExpand={() => toggleExpand(layer.id)}
              onSelect={() => setSelectedLayerId(layer.id)}
            />
          ))}
        </div>
      </div>

      {/* ── Right Side: Time Ruler & Track Bars ────────────────────── */}
      <div className="ast-timeline-right">
        {/* Synchronized Time Ruler */}
        <div
          ref={rulerRef}
          className="ast-ruler-track"
          style={{ width: `${trackWidth}px` }}
          onPointerDown={handleRulerPointerDown}
        >
          {ticks.map((frame) => {
            const isSecond = frame % fps === 0;
            return (
              <div
                key={frame}
                className={`ast-ruler-tick ${isSecond ? 'is-second' : ''}`}
                style={{ left: `${frame * pixelsPerFrame}px` }}
              >
                {isSecond && <span className="ast-ruler-label font-mono">{frame}f</span>}
              </div>
            );
          })}

          {/* Work Area Bar */}
          <div
            className="ast-workarea-bar"
            style={{
              left: `${workArea.inFrame * pixelsPerFrame}px`,
              width: `${(workArea.outFrame - workArea.inFrame) * pixelsPerFrame}px`,
            }}
          >
            <span className="ast-workarea-handle ast-workarea-in" title="Work Area Start [B]">
              [
            </span>
            <span className="ast-workarea-handle ast-workarea-out" title="Work Area End [N]">
              ]
            </span>
          </div>

          {/* Vertical Playhead Cursor in Ruler */}
          <div className="ast-playhead-head" style={{ left: `${playheadX}px` }}>
            <span className="ast-playhead-badge font-mono">{currentFrame}</span>
          </div>
        </div>

        {/* Tracks and Keyframes Container */}
        <div className="ast-tracks-scroll" style={{ width: `${trackWidth}px` }}>
          {/* Global Playhead Vertical Line */}
          <div className="ast-playhead-line" style={{ left: `${playheadX}px` }} />

          {/* Per-Layer Track Bars and Keyframe Rows */}
          {layersList.map((layer) => {
            const isSelected = layer.id === selectedLayerId;
            const isExpanded = expandedLayerIds.has(layer.id);
            const layerProps = properties[layer.id] || {};
            const propKeys = Object.keys(layerProps);

            return (
              <div key={layer.id} className="ast-track-group">
                {/* Main layer clip duration bar */}
                <div className={`ast-clip-lane ${isSelected ? 'is-selected' : ''}`}>
                  <div
                    className="ast-clip-bar"
                    style={{
                      left: '0px',
                      width: `${totalFrames * pixelsPerFrame}px`,
                    }}
                  >
                    <span className="ast-clip-name">{layer.name}</span>
                  </div>
                </div>

                {/* Expanded Property Keyframe Tracks */}
                {isExpanded &&
                  propKeys.map((propPath) => {
                    const prop = layerProps[propPath];
                    return (
                      <div key={propPath} className="ast-keyframe-lane">
                        {prop.keyframes.map((kf) => {
                          const kfX = kf.frame * pixelsPerFrame;
                          const isKfSelected = selectedKeyframeIds.has(kf.id);

                          return (
                            <div
                              key={kf.id}
                              className={`ast-keyframe-diamond ${isKfSelected ? 'is-selected' : ''}`}
                              style={{ left: `${kfX}px` }}
                              title={`Keyframe at frame ${kf.frame} (${prop.name})`}
                              onClick={(e) => {
                                e.stopPropagation();
                                selectKeyframe(kf.id, e.shiftKey || e.ctrlKey);
                              }}
                            />
                          );
                        })}
                      </div>
                    );
                  })}
              </div>
            );
          })}
        </div>

        {/* Timeline Bottom Controls: Frame Zoom Slider */}
        <div className="ast-timeline-footer">
          <div className="ast-zoom-controls">
            <i className="fa-solid fa-mountain ast-zoom-icon" title="Zoom out" />
            <input
              type="range"
              min="0.5"
              max="3"
              step="0.1"
              value={zoomLevel}
              onChange={(e) => setZoomLevel(parseFloat(e.target.value))}
              className="ast-zoom-slider"
              title="Timeline frame zoom"
            />
            <i className="fa-solid fa-mountain-sun ast-zoom-icon" title="Zoom in" />
          </div>
          <span className="ast-zoom-readout font-mono">{Math.round(zoomLevel * 100)}%</span>
        </div>
      </div>
    </div>
  );
};
