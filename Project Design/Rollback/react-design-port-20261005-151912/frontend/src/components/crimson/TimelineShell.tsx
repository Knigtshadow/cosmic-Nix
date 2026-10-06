import React, { useState, useRef, useEffect } from 'react';
import { useWorkspaceStore, frameToTimecode } from '@/stores/workspaceStore.ts';
import { useSelectionStore } from '@/stores/selectionStore.ts';
import { useTimelineStore } from '@/stores/timelineStore.ts';

/* ── Timeline Shell ────────────────────────────────────────────────────
   Bottom panel of Crimson workspace.
   Split: left = layer list with type badges | right = time ruler + lanes
   Four tabs: Timeline | Graph Editor | Property Keys | Markers
   ────────────────────────────────────────────────────────────────── */

export type TimelineTab = 'timeline' | 'graph' | 'keys' | 'markers';

const TIMELINE_TABS: { id: TimelineTab; label: string }[] = [
  { id: 'timeline', label: 'Timeline' },
  { id: 'graph', label: 'Graph Editor' },
  { id: 'keys', label: 'Property Keys' },
  { id: 'markers', label: 'Markers' },
];

const LAYER_TYPE_COLORS: Record<string, string> = {
  video: 'bg-blue-400',
  audio: 'bg-green-400',
  text: 'bg-purple-400',
  shape: 'bg-yellow-400',
  camera: 'bg-teal-400',
  light: 'bg-yellow-300',
  adjustment: 'bg-red-400',
  null: 'bg-gray-400',
};

export const TimelineShell: React.FC = () => {
  const { activeTimelineTab, setActiveTimelineTab, layersList, selectedLayerId, setSelectedLayerId } = useWorkspaceStore();
  const { setSelection } = useSelectionStore();
  const {
    tracks, markers, currentFrame, durationFrames, isPlaying, playbackRate,
    loading, error, loadTimeline, setPlayhead, play, pause, stop, step,
  } = useTimelineStore();
  const timelineRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartX = useRef(0);
  const ctiStartFrame = useRef(0);

  const LAYER_TYPE_TO_SELECTION: Record<string, string> = {
    video: 'video-layer',
    audio: 'audio-layer',
    text: 'text-layer',
    shape: 'shape-layer',
    camera: 'camera-layer',
    light: 'light-layer',
    adjustment: 'adjustment-layer',
    null: 'null-layer',
  };

  const handleLayerClick = (layer: { id: number; name: string; type: string }) => {
    setSelectedLayerId(layer.id);
    const selType = LAYER_TYPE_TO_SELECTION[layer.type] || 'layer';
    setSelection({
      type: selType as any,
      id: layer.id,
      name: layer.name,
    });
  };

  const handleClipClick = (clipName: string, trackType: string) => {
    const selType = trackType === 'audio' ? 'audio-layer' : 'video-layer';
    setSelection({
      type: selType as any,
      id: null,
      name: clipName,
    });
  };

  const DURATION_FRAMES = durationFrames;
  const PIXELS_PER_FRAME = 2;
  const timelineWidth = DURATION_FRAMES * PIXELS_PER_FRAME;

  // Load timeline on mount
  useEffect(() => {
    loadTimeline(1); // Default project ID
  }, [loadTimeline]);

  // Scrubbing
  const handleMouseDown = (e: React.MouseEvent) => {
    if (!timelineRef.current) return;
    const rect = timelineRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const newFrame = Math.round(x / PIXELS_PER_FRAME);
    setPlayhead(Math.max(0, Math.min(DURATION_FRAMES, newFrame)));
    setIsDragging(true);
    dragStartX.current = e.clientX;
    ctiStartFrame.current = currentFrame;
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (!isDragging) return;
    const deltaX = e.clientX - dragStartX.current;
    const deltaFrames = Math.round(deltaX / PIXELS_PER_FRAME);
    const newFrame = Math.max(0, Math.min(DURATION_FRAMES, ctiStartFrame.current + deltaFrames));
    setPlayhead(newFrame);
  };

  const handleMouseUp = () => {
    setIsDragging(false);
  };

  useEffect(() => {
    if (isDragging) {
      window.addEventListener('mousemove', handleMouseMove);
      window.addEventListener('mouseup', handleMouseUp);
      return () => {
        window.removeEventListener('mousemove', handleMouseMove);
        window.removeEventListener('mouseup', handleMouseUp);
      };
    }
  }, [isDragging, currentFrame]);

  // Generate timecode labels
  const tcLabels = [];
  for (let f = 0; f <= DURATION_FRAMES; f += 300) {
    // Every 5 seconds at 24fps
    tcLabels.push({ frame: f, tc: frameToTimecode(f, 24) });
  }

  return (
    <div className="timeline-shell" style={{ height: '280px' }}>
      {/* Tab header */}
      <div className="timeline-header" style={{ height: '28px' }}>
        {TIMELINE_TABS.map((tab) => (
          <button
            key={tab.id}
            className={`tl-tab ${activeTimelineTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveTimelineTab(tab.id)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Body — split row */}
      <div className="tl-body flex h-[calc(280px-28px)]">
        {/* Layer List (left) — matches UI reference */}
        <div className="layer-tree" style={{ width: '240px' }}>
          <div className="layer-tree-header flex items-center gap-2">
            <span className="text-[10px] font-bold text-[#777]">LAYERS</span>
            <span className="text-[9px] text-[#555]">({layersList.length})</span>
          </div>
          <div className="layer-list">
            {layersList.map((layer) => (
              <div
                key={layer.id}
                className={`layer-row ae-track-row ${selectedLayerId === layer.id ? 'selected' : ''}`}
                onClick={() => handleLayerClick(layer)}
              >
                <div className="layer-header flex items-center gap-2 px-3">
                  <span className={`w-2 h-2 rounded-full ${LAYER_TYPE_COLORS[layer.type] || 'bg-gray-400'}`}></span>
                  <span className="layer-name text-[11px] text-white truncate">{layer.id}. {layer.name}</span>
                </div>
              </div>
            ))}
          </div>
        </div>

        {/* Timeline Canvas (right) */}
        <div
          ref={timelineRef}
          className="timeline-canvas flex-1 relative overflow-hidden cursor-col-resize"
          onMouseDown={handleMouseDown}
          style={{ minWidth: 0 }}
        >
          {/* Time ruler */}
          <div className="time-ruler" style={{ height: '20px' }}>
            {tcLabels.map(({ frame, tc }) => (
              <div
                key={frame}
                className="tc-label"
                style={{ left: `${(frame / DURATION_FRAMES) * 100}%` }}
              >
                <span className="tc-text text-[9px] text-[#666]">{tc}</span>
              </div>
            ))}
          </div>

          {/* Track Lanes — rendered from real backend data */}
          <div className="track-lanes">
            {tracks.length === 0 && !loading && (
              <div className="flex items-center justify-center h-full text-[10px] text-[#555]">
                No tracks yet — add a track to get started
              </div>
            )}
            {loading && (
              <div className="flex items-center justify-center h-full text-[10px] text-[#555]">
                Loading timeline...
              </div>
            )}
            {tracks.map((track) => (
              <div key={track.id} className="track-lane" style={{ height: track.track_type === 'audio' ? '60px' : '80px' }}>
                <div className="track-label text-[9px] text-[#777] px-2 py-1">
                  {track.track_type === 'audio' ? 'A' : 'V'}{track.index + 1} {track.name}
                </div>
                <div className="track-content">
                  {track.clips.map((clip) => (
                    <div
                      key={clip.id}
                      className={`tl-clip ${track.track_type === 'audio' ? 'clip-audio' : 'clip-video'}`}
                      style={{
                        left: `${(clip.start_frame / DURATION_FRAMES) * 100}%`,
                        width: `${(clip.duration_frames / DURATION_FRAMES) * 100}%`,
                      }}
                      onClick={() => handleClipClick(clip.name, track.track_type)}
                    >
                      <span className={`clip-label text-[8px] ${track.track_type === 'audio' ? 'text-green-300' : 'text-blue-300'}`}>
                        {clip.name}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>

          {/* CTI (Current Time Indicator) */}
          <div
            className="cti absolute top-0 bottom-0 pointer-events-none"
            style={{ left: `${(currentFrame / DURATION_FRAMES) * 100}%` }}
          >
            <div className="cti-line" />
            <span className="cti-label text-[8px] text-blue-400 font-mono">{frameToTimecode(currentFrame, 24)}</span>
          </div>

          {/* Markers — rendered from real backend data */}
          <div className="markers absolute" style={{ top: '60px', bottom: 0 }}>
            {markers.map((marker) => (
              <div
                key={marker.id}
                className="marker"
                style={{ left: `${(marker.frame / DURATION_FRAMES) * 100}%` }}
                title={`Marker: ${marker.name} - ${frameToTimecode(marker.frame, 24)}`}
              >
                <span className="marker-line" />
              </div>
            ))}
          </div>

          {/* Playback head indicator during play */}
          {isPlaying && (
            <div className="playhead-glow absolute top-0 bottom-0 w-[2px] bg-blue-400/30 blur-sm" />
          )}
        </div>
      </div>

      {/* Transport controls (bottom of timeline) */}
      <div className="tl-transport flex justify-between items-center" style={{ height: '32px' }}>
        <div className="flex gap-1">
          {/* Playhead info */}
          <button className="btn btn-sm text-[9px]">
            <span className="text-[#777] font-mono">{frameToTimecode(currentFrame, 24)}</span>
          </button>
        </div>

        <div className="flex gap-1">
          <button className="btn btn-sm" onClick={() => stop()}>
            <span className="text-[#777] text-[9px]">00:00</span>
          </button>
          <button className="btn btn-sm text-[8px]" onClick={() => step(-1)}>⏮</button>
          {isPlaying ? (
            <button className="btn btn-sm text-[8px]" onClick={() => pause()}>⏸</button>
          ) : (
            <button className="btn btn-sm text-[8px]" onClick={() => play()}>▶</button>
          )}
          <button className="btn btn-sm text-[8px]" onClick={() => step(1)}>⏭</button>
        </div>

        <div className="flex gap-1">
          <span className="text-[9px] text-[#777] font-mono">Rate: {playbackRate}x</span>
        </div>
      </div>
    </div>
  );
};
