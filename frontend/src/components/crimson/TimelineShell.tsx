import React, { useState, useRef, useEffect } from 'react';
import { useWorkspaceStore, frameToTimecode } from '@/stores/workspaceStore';

/* ── Timeline Shell ────────────────────────────────────────────────────
   Bottom panel of Crimson workspace.
   Split: left = layer hierarchy tree | right = time ruler + lanes
   Four tabs: Timeline | Graph Editor | Property Keys | Markers
   ────────────────────────────────────────────────────────────────── */

export type TimelineTab = 'timeline' | 'graph' | 'keys' | 'markers';

const TIMELINE_TABS: { id: TimelineTab; label: string }[] = [
  { id: 'timeline', label: 'Timeline' },
  { id: 'graph', label: 'Graph Editor' },
  { id: 'keys', label: 'Property Keys' },
  { id: 'markers', label: 'Markers' },
];

const LAYER_TREE = [
  { id: 'video1', name: 'Video 1', type: 'video', muted: false, solo: false, expanded: true, props: ['Opacity', 'Position'] },
  { id: 'video2', name: 'Video 2', type: 'video', muted: false, solo: false, expanded: false, props: ['Scale'] },
  { id: 'audio1', name: 'Audio 1 - Ambient Score', type: 'audio', muted: false, solo: false, expanded: false, props: [] },
  { id: 'audio2', name: 'Audio 2 - SFX', type: 'audio', muted: false, solo: false, expanded: false, props: [] },
];

export const TimelineShell: React.FC = () => {
  const { currentFrame, isPlaying, playbackRate, setIsPlaying, setTimecode, activeTimelineTab, setActiveTimelineTab } = useWorkspaceStore();
  const timelineRef = useRef<HTMLDivElement>(null);
  const [isDragging, setIsDragging] = useState(false);
  const dragStartX = useRef(0);
  const ctiStartFrame = useRef(0);

  const DURATION_FRAMES = 3600; // 2:30 @ 24fps
  const PIXELS_PER_FRAME = 2;
  const timelineWidth = DURATION_FRAMES * PIXELS_PER_FRAME;

  // Scrubbing
  const handleMouseDown = (e: React.MouseEvent) => {
    if (!timelineRef.current) return;
    const rect = timelineRef.current.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const newFrame = Math.round(x / PIXELS_PER_FRAME);
    setTimecode(Math.max(0, Math.min(DURATION_FRAMES, newFrame)));
    setIsDragging(true);
    dragStartX.current = e.clientX;
    ctiStartFrame.current = currentFrame;
  };

  const handleMouseMove = (e: MouseEvent) => {
    if (!isDragging) return;
    const deltaX = e.clientX - dragStartX.current;
    const deltaFrames = Math.round(deltaX / PIXELS_PER_FRAME);
    const newFrame = Math.max(0, Math.min(DURATION_FRAMES, ctiStartFrame.current + deltaFrames));
    setTimecode(newFrame);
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
        {/* Layer Hierarchy (left) */}
        <div className="layer-tree" style={{ width: '240px' }}>
          <div className="layer-tree-header flex items-center gap-2">
            <span className="text-[10px] font-bold text-[#777]">LAYERS</span>
            <span className="text-[9px] text-[#555]">({LAYER_TREE.length})</span>
          </div>
          <div className="layer-list">
            {LAYER_TREE.map((layer) => (
              <div key={layer.id} className="layer-row">
                <div className="layer-header flex items-center gap-1">
                  <button
                    className="layer-toggle text-[#666] hover:text-white"
                    onClick={() => {}}
                  >
                    <span className={`transform transition-transform text-[7px]`}>
                      {layer.expanded ? '▼' : '▶'}
                    </span>
                  </button>
                  <div className={`layer-icon ${layer.type}`}>
                    <span className={layer.type === 'video' ? 'text-blue-400' : 'text-green-400'}>●</span>
                  </div>
                  <span className="layer-name text-[11px] text-[#AAA] truncate">{layer.name}</span>

                  <div className="layer-controls flex ml-auto gap-0.5">
                    <button className="layer-btn text-[#666] hover:text-yellow-400" title="Solo">
                      <span className="text-[7px]">S</span>
                    </button>
                    <button className="layer-btn text-[#666] hover:text-red-400" title="Mute">
                      <span className="text-[7px]">M</span>
                    </button>
                  </div>
                </div>

                {layer.expanded && layer.props.length > 0 && (
                  <div className="layer-props ml-4">
                    {layer.props.map((prop) => (
                      <div key={prop} className="prop-subitem flex items-center gap-1">
                        <span className="w-1 h-3 bg-[#444] rounded-sm"></span>
                        <span className="text-[9px] text-[#777]">{prop}</span>
                      </div>
                    ))}
                  </div>
                )}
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

          {/* Track Lanes */}
          <div className="track-lanes">
            {/* Video track 1 */}
            <div className="track-lane" style={{ height: '80px' }}>
              <div className="track-label text-[9px] text-[#777] px-2 py-1">V1 Video</div>
              <div className="track-content">
                <div
                  className="tl-clip clip-video"
                  style={{
                    left: '0%',
                    width: `${(1800 / DURATION_FRAMES) * 100}%`,
                  }}
                >
                  <span className="clip-label text-[8px] text-blue-300">Deep Space Suite</span>
                </div>
              </div>
            </div>

            {/* Video track 2 */}
            <div className="track-lane" style={{ height: '80px' }}>
              <div className="track-label text-[9px] text-[#777] px-2 py-1">V2 Video</div>
              <div className="track-content">
                <div
                  className="tl-clip clip-video"
                  style={{
                    left: '30%',
                    width: `${(600 / DURATION_FRAMES) * 100}%`,
                  }}
                >
                  <span className="clip-label text-[8px] text-blue-300">Title Seq</span>
                </div>
              </div>
            </div>

            {/* Audio track */}
            <div className="track-lane" style={{ height: '60px' }}>
              <div className="track-label text-[9px] text-[#777] px-2 py-1">A1 Audio</div>
              <div className="track-content h-full">
                <div className="audio-waveform h-full w-full flex items-end gap-[1px]">
                  {Array.from({ length: 60 }).map((_, i) => {
                    const height = Math.random() * 100;
                    return (
                      <div
                        key={i}
                        className="wave-bar bg-green-400/30"
                        style={{ height: `${height}%` }}
                      />
                    );
                  })}
                </div>
              </div>
            </div>
          </div>

          {/* CTI (Current Time Indicator) */}
          <div
            className="cti absolute top-0 bottom-0 pointer-events-none"
            style={{ left: `${(currentFrame / DURATION_FRAMES) * 100}%` }}
          >
            <div className="cti-line" />
            <span className="cti-label text-[8px] text-blue-400 font-mono">{frameToTimecode(currentFrame, 24)}</span>
          </div>

          {/* Markers */}
          <div className="markers absolute" style={{ top: '60px', bottom: 0 }}>
            {[400, 1200, 2800].map((frame) => (
              <div
                key={frame}
                className="marker"
                style={{ left: `${(frame / DURATION_FRAMES) * 100}%` }}
                title={`Marker: Scene ${frame / 200 + 1} - ${frameToTimecode(frame, 24)}`}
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
          <button className="btn btn-sm">
            <span className="text-[#777] text-[9px]">00:00</span>
          </button>
          <button className="btn btn-sm text-[8px]">Snap</button>
          <button className="btn btn-sm text-[8px]">Audio</button>
        </div>

        <div className="flex gap-1">
          <span className="text-[9px] text-[#777] font-mono">Rate: {playbackRate}x</span>
        </div>
      </div>
    </div>
  );
};
