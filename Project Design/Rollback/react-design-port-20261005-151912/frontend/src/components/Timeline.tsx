// ============================================================
// Timeline.tsx — Timeline player component
// Phase 5: Timeline View
// ============================================================

import React, { useState, useCallback } from 'react';

interface TimelineProps {
  xts: any;
  currentTime: number;
  setCurrentTime: (t: number) => void;
  duration: number;
  clippedClips?: Array<{
    id: string;
    trackId: string;
    clipId?: string;
    start: number;
    end: number;
    visible?: boolean;
    locked?: boolean;
    type?: string;
  }>;
  visibleTracks?: string[];
  onSlice?: (clipId: string, t: number) => void;
  onSlide?: (clipId: string, newStart: number) => void;
  onAddKeyframe?: (clipId: string, prop: string, t: number, v: number) => void;
  timelineMode?: 'ae' | 'premiere' | 'resolve';
  onTimelineModeChange?: (mode: 'ae' | 'premiere' | 'resolve') => void;
  showPlayhead?: boolean;
  clips?: Array<{
    id: string;
    trackId: string;
    clipId?: string;
    start: number;
    end: number;
    visible?: boolean;
    locked?: boolean;
    type?: string;
  }>;
}

export const Timeline: React.FC<TimelineProps> = ({
  xts,
  currentTime,
  setCurrentTime,
  duration,
  clippedClips,
  visibleTracks,
  onSlice,
  onSlide,
  onAddKeyframe,
}) => {
  const [timelineMode, setTimelineMode] = useState<'ae' | 'premiere' | 'resolve'>('ae');
  const [showPlayhead, setShowPlayhead] = useState(true);
  const [playheadTime, setPlayheadTime] = useState<number | null>(null);

  const handlePlayheadClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const time = (x / rect.width) * duration;
    setCurrentTime(Math.max(0, Math.min(duration, time)));
  }, [duration, setCurrentTime]);

  // Group clips by track
  const clipsByTrack = clippedClips.reduce((acc, clip) => {
    if (!acc[clip.trackId]) acc[clip.trackId] = [];
    acc[clip.trackId].push(clip);
    return acc;
  }, {} as Record<string, typeof clippedClips>);

  return (
    <div className="timeline-dock">
      {/* Timeline toolbar */}
      <div className="timeline-toolbar">
        <div className="toolbar-left">
          <div className="playhead-controls">
            <button
              className="btn icon-btn"
              onClick={() => setPlayheadTime(currentTime - 0.5)}
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
                <path d="M11 18V6l-8.5 6 8.5 6zm.5-6l8.5 6V6l-8.5 6z"/>
              </svg>
            </button>
            <button
              className="btn icon-btn"
              onClick={() => setPlayheadTime(currentTime + 0.5)}
            >
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
                <path d="M4 18l8.5-6L4 6v12zm9-12v12l8.5-6L13 6z"/>
              </svg>
            </button>
            <div className="time-display">
              <span className="time-unit">{currentTime.toFixed(2)}s</span>
            </div>
          </div>
        </div>

        <div className="toolbar-center">
          <div className="zoom-controls">
            <button
              className="btn icon-btn"
              onClick={() => {/* zoom out */}}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                <circle cx="11" cy="11" r="8"/>
                <line x1="21" y1="21" x2="16.65" y2="16.65"/>
                <line x1="8" y1="11" x2="14" y2="11"/>
              </svg>
            </button>
            <div className="zoom-slider-wrap">
              <input
                type="range"
                min="0.1"
                max="2"
                step="0.05"
                defaultValue="1"
                className="zoom-slider"
              />
            </div>
            <button
              className="btn icon-btn"
              onClick={() => {/* zoom in */}}
            >
              <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="w-4 h-4">
                <circle cx="11" cy="11" r="8"/>
                <line x1="21" y1="21" x2="16.65" y2="16.65"/>
                <line x1="11" y1="8" x2="11" y2="14"/>
                <line x1="8" y1="11" x2="14" y2="11"/>
              </svg>
            </button>
          </div>

          <div className="mode-toggle">
            <button
              className={`btn mode-btn ${timelineMode === 'ae' ? 'active' : ''}`}
              onClick={() => setTimelineMode('ae')}
            >
              AE
            </button>
            <button
              className={`btn mode-btn ${timelineMode === 'premiere' ? 'active' : ''}`}
              onClick={() => setTimelineMode('premiere')}
            >
              PR
            </button>
            <button
              className={`btn mode-btn ${timelineMode === 'resolve' ? 'active' : ''}`}
              onClick={() => setTimelineMode('resolve')}
            >
              DR
            </button>
          </div>
        </div>

        <div className="toolbar-right">
          <button
            className="btn icon-btn"
            onClick={() => setShowPlayhead(!showPlayhead)}
          >
            <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4">
              <polygon points="5,3 19,12 5,21"/>
            </svg>
          </button>
        </div>
      </div>

      {/* Tracks area */}
      <div className="timeline-content">
        {/* Ruler */}
        <div className="timeline-ruler" onClick={handlePlayheadClick}>
          <div className="ruler-ticks">
            {Array.from({ length: Math.ceil(duration) + 1 }, (_, i) => (
              <div key={i} className="ruler-tick" style={{ left: `${(i / duration) * 100}%` }}>
                <span className="tick-label">{i}s</span>
              </div>
            ))}
          </div>
          <div className="ruler-markers">
            <div className="ruler-marker orange" style={{ left: '50%' }}>Scene 1</div>
          </div>
        </div>

        {/* Track lanes */}
        <div className="track-lanes">
          {visibleTracks.map((trackId, idx) => {
            const track = xts?.tracks?.[trackId];
            if (!track) return null;
            const clips = clipsByTrack[trackId] || [];

            return (
              <div
                key={trackId}
                className="track-lane"
                style={{ bottom: `${idx * 32}px` }}
                onDoubleClick={(e) => {
                  const rect = (e.currentTarget as HTMLDivElement).getBoundingClientRect();
                  const x = e.clientX - rect.left;
                  const time = (x / rect.width) * duration;
                  onSlice('new-clip', time);
                }}
              >
                {/* Track label */}
                <div className="track-label" style={{ bottom: 0, left: 0 }}>
                  <span className="track-name">{track.name || trackId}</span>
                  {track.type === 'video' ? (
                    <span className="track-badge video">V{idx + 1}</span>
                  ) : (
                    <span className="track-badge audio">A{idx + 1}</span>
                  )}
                </div>

                {/* Clip lane */}
                <div className="clip-lane">
                  {clips.map(clip => (
                    <div
                      key={clip.id}
                      className={`clip-bar ${clip.type === 'text' ? 'clip-text' : clip.type === 'audio' ? 'clip-audio' : 'clip-video'} ${!clip.visible ? 'clip-invisible' : ''} ${clip.locked ? 'clip-locked' : ''}`}
                      style={{
                        left: `${(clip.start / duration) * 100}%`,
                        width: `${((clip.end - clip.start) / duration) * 100}%`,
                      }}
                      onClick={(e) => {
                        e.stopPropagation();
                        // Set active clip, show props
                      }}
                      onDoubleClick={(e) => {
                        e.stopPropagation();
                        onSlice(clip.id, currentTime);
                      }}
                    >
                      <div className="clip-header">
                        <span className="clip-name">{clip.clipId || clip.id}</span>
                        {clip.locked && (
                          <svg viewBox="0 0 24 24" fill="currentColor" className="w-3 h-3">
                            <rect x="3" y="11" width="18" height="11" rx="2"/>
                            <path d="M7 11V7a5 5 0 0 1 10 0v4"/>
                          </svg>
                        )}
                      </div>
                      <div className="clip-body">
                        {/* Audio waveform placeholder for audio clips */}
                        {clip.type === 'audio' && (
                          <div className="waveform">
                            {[...Array(20)].map((_, i) => (
                              <div
                                key={i}
                                className="waveform-bar"
                                style={{
                                  height: `${20 + Math.sin(i * 0.5) * 15 + Math.random() * 10}%`,
                                  width: '4px',
                                  background: `var(--clip-color-${clip.id})`,
                                }}
                              />
                            ))}
                          </div>
                        )}
                        {/* Text clip content */}
                        {clip.type === 'text' && (
                          <div className="clip-text-content">MAIN TITLE TEXT</div>
                        )}
                        {/* Keyframes indicator */}
                        {clip.id in (xts?.keyframes || {}) && (
                          <div className="clip-keyframes">
                            {(xts?.keyframes?.[clip.id] || []).map((kf: any, kidx: number) => (
                              <div
                                key={kidx}
                                className="keyframe-diamond"
                                title={`${kf.prop}: ${kf.value} at ${kf.time}s`}
                              />
                            ))}
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}

          {/* Playhead */}
          {showPlayhead && (
            <div className="playhead" style={{ left: `${(currentTime / duration) * 100}%` }}>
              <div className="playhead-head">
                <svg viewBox="0 0 24 24" fill="currentColor" className="w-2 h-2">
                  <polygon points="5,3 19,12 5,21"/>
                </svg>
              </div>
              <div className="playhead-line" />
            </div>
          )}
        </div>
      </div>

      {/* Audio mixer strip */}
      <div className="audio-mixer">
        <div className="mixer-title">AUDIO</div>
        <div className="mixer-levels">
          {[1, 2].map(ch => (
            <div key={ch} className="mixer-channel">
              <div className="mixer-label">A{ch}</div>
              <div className="mixer-meter">
                <div className="mixer-level-fill" style={{ height: '65%' }}></div>
              </div>
              <div className="mixer-value">0.0</div>
            </div>
          ))}
          <div className="mixer-channel master">
            <div className="mixer-label">MASTER</div>
            <div className="mixer-meter">
              <div className="mixer-level-fill" style={{ height: '70%' }}></div>
            </div>
            <div className="mixer-value">0.0</div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default Timeline;
