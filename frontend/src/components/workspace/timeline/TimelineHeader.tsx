import React, { useState } from 'react';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { formatSmpte } from './types';

interface TimelineCurrentTimeDisplayProps {
  fps: number;
  showFramesMode: boolean;
  onClick: (e: React.MouseEvent) => void;
}

const TimelineCurrentTimeDisplay: React.FC<TimelineCurrentTimeDisplayProps> = React.memo(({
  fps,
  showFramesMode,
  onClick,
}) => {
  const currentFrame = usePlayheadStore((s) => s.currentFrame);
  return (
    <button
      type="button"
      className="ae-tl-ctd"
      onClick={onClick}
      title="Current-Time Display (Click to jump to frame · Ctrl+Click for Frames/Timecode)"
    >
      <span className="ae-tl-ctd-main">{formatSmpte(currentFrame, fps, showFramesMode)}</span>
      <span className="ae-tl-ctd-sub">{String(currentFrame).padStart(5, '0')} ({fps.toFixed(2)} fps)</span>
    </button>
  );
});

interface TimelineHeaderProps {
  compositionName: string;
  fps: number;
  totalFrames: number;
  isPlaying: boolean;
  online: boolean;
  autoKey: boolean;
  shyMaster: boolean;
  compFrameBlending: boolean;
  compMotionBlur: boolean;
  snapEnabled: boolean;
  graphEditor: boolean;
  hasSelectedLayer: boolean;
  searchQuery: string;
  onSearchChange: (q: string) => void;
  onSetFrame: (frame: number) => void;
  onTogglePlay: () => void;
  onStepKeyframe: (dir: -1 | 1) => void;
  onToggleAutoKey: () => void;
  onSplitLayer: () => void;
  onAddMarker: () => void;
  onToggleShyMaster: () => void;
  onToggleFrameBlending: () => void;
  onToggleMotionBlur: () => void;
  onToggleSnap: () => void;
  onToggleGraphEditor: () => void;
  onOpenFlowchart: () => void;
  onAddLayer: (kind: 'solid' | 'text' | 'shape' | 'null' | 'adjustment' | 'camera' | 'light') => void;
  onPrecompose: () => void;
}

const TimelineHeader: React.FC<TimelineHeaderProps> = React.memo(({
  compositionName,
  fps,
  totalFrames,
  isPlaying,
  online,
  autoKey,
  shyMaster,
  compFrameBlending,
  compMotionBlur,
  snapEnabled,
  graphEditor,
  hasSelectedLayer,
  searchQuery,
  onSearchChange,
  onSetFrame,
  onTogglePlay,
  onStepKeyframe,
  onToggleAutoKey,
  onSplitLayer,
  onAddMarker,
  onToggleShyMaster,
  onToggleFrameBlending,
  onToggleMotionBlur,
  onToggleSnap,
  onToggleGraphEditor,
  onOpenFlowchart,
  onAddLayer,
  onPrecompose,
}) => {
  const [showFramesMode, setShowFramesMode] = useState(false);
  const [editingTime, setEditingTime] = useState(false);
  const [timeDraft, setTimeDraft] = useState('');
  const [newMenuOpen, setNewMenuOpen] = useState(false);

  const handleTimeClick = (e: React.MouseEvent) => {
    if (e.ctrlKey || e.metaKey) {
      setShowFramesMode((v) => !v);
      return;
    }
    setTimeDraft(String(usePlayheadStore.getState().currentFrame));
    setEditingTime(true);
  };

  const commitTimeJump = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number.parseInt(timeDraft.trim(), 10);
    if (Number.isFinite(parsed)) {
      onSetFrame(Math.max(0, Math.min(totalFrames, parsed)));
    }
    setEditingTime(false);
  };

  return (
    <div className="noir-timeline-head">
      {/* Zone 1A: Composition Tab + Current-Time Display */}
      <div className="ae-tl-left-head">
        <div className="ae-tl-tab" title="Active Composition Timeline">
          <span className={`noir-live-dot ${online ? '' : 'is-off'}`} />
          <span>Timeline: <b>{compositionName}</b></span>
        </div>

        {editingTime ? (
          <form onSubmit={commitTimeJump} className="ae-tl-time-form">
            <input
              autoFocus
              className="ae-tl-time-input"
              value={timeDraft}
              onChange={(e) => setTimeDraft(e.target.value)}
              onBlur={() => setEditingTime(false)}
              onKeyDown={(e) => { if (e.key === 'Escape') setEditingTime(false); }}
              title="Enter target frame and press Enter"
            />
          </form>
        ) : (
          <TimelineCurrentTimeDisplay
            fps={fps}
            showFramesMode={showFramesMode}
            onClick={handleTimeClick}
          />
        )}

        {/* Zone 1B: Timeline Search Filter */}
        <div className="ae-tl-search">
          <span className="ae-tl-search-ico" aria-hidden="true">⌕</span>
          <input
            type="text"
            className="ae-tl-search-input"
            value={searchQuery}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Search layers, properties…"
            title="Filter Timeline layers & reveal matching properties"
          />
          {searchQuery && (
            <button
              type="button"
              className="ae-tl-search-clear"
              onClick={() => onSearchChange('')}
              title="Clear Timeline filter"
            >
              ×
            </button>
          )}
        </div>
      </div>

      {/* Transport + Keyframe Navigation + Edit Strip */}
      <div className="ae-tl-controls">
        <button type="button" className="ae-tl-icon-btn" title="Go to Start (Home)" onClick={() => onSetFrame(0)}>|◀</button>
        <button type="button" className="ae-tl-icon-btn" title="Step Back 1 Frame" onClick={() => onSetFrame(Math.max(0, usePlayheadStore.getState().currentFrame - 1))}>◀</button>
        <button type="button" className={`ae-tl-icon-btn ${isPlaying ? 'is-active-play' : ''}`} title="Play / Pause (Space)" onClick={onTogglePlay}>
          {isPlaying ? '❚❚' : '▶'}
        </button>
        <button type="button" className="ae-tl-icon-btn" title="Step Forward 1 Frame" onClick={() => onSetFrame(Math.min(totalFrames, usePlayheadStore.getState().currentFrame + 1))}>▶</button>
        <button type="button" className="ae-tl-icon-btn" title="Go to End (End)" onClick={() => onSetFrame(totalFrames)}>▶|</button>

        <span className="ae-tl-divider" />

        <button type="button" className="ae-tl-icon-btn" title="Previous Keyframe (J)" onClick={() => onStepKeyframe(-1)}>◀◆</button>
        <button
          type="button"
          className={`ae-tl-icon-btn ae-tl-autokey ${autoKey ? 'is-on' : ''}`}
          title="Auto-Keyframe modified properties"
          onClick={onToggleAutoKey}
        >◆</button>
        <button type="button" className="ae-tl-icon-btn" title="Next Keyframe (K)" onClick={() => onStepKeyframe(1)}>◆▶</button>

        <span className="ae-tl-divider" />

        <button
          type="button"
          className="ae-tl-icon-btn"
          disabled={!hasSelectedLayer}
          title="Split Selected Layer at CTI (Ctrl+Shift+D)"
          onClick={onSplitLayer}
        >✂</button>
        <button
          type="button"
          className="ae-tl-icon-btn ae-tl-bracket"
          title="Add Composition Marker at CTI (*)"
          onClick={onAddMarker}
        >+◆</button>
        <div style={{ position: 'relative' }}>
          <button
            type="button"
            className={`ae-tl-icon-btn ${newMenuOpen ? 'is-on' : ''}`}
            title="New AE Layer (Solid, Text, Shape, Null, Adjustment, Camera, Light)"
            onClick={() => setNewMenuOpen((v) => !v)}
          >+L</button>
          {newMenuOpen && (
            <div className="ae-tl-new-layer-menu">
              {(
                [
                  ['solid', 'Solid'],
                  ['text', 'Text'],
                  ['shape', 'Shape'],
                  ['null', 'Null Object'],
                  ['adjustment', 'Adjustment'],
                  ['camera', 'Camera 3D'],
                  ['light', 'Point Light'],
                ] as const
              ).map(([kind, label]) => (
                <button
                  key={kind}
                  type="button"
                  onClick={() => {
                    onAddLayer(kind);
                    setNewMenuOpen(false);
                  }}
                >
                  {label}
                </button>
              ))}
            </div>
          )}
        </div>
        <button
          type="button"
          className="ae-tl-icon-btn"
          disabled={!hasSelectedLayer}
          title="Pre-Compose Selected Layer (Ctrl+Shift+C)"
          onClick={onPrecompose}
        >⊞C</button>
      </div>

      {/* Zone 2: Master Composition Switches */}
      <div className="ae-tl-masters">
        <button
          type="button"
          className={`ae-tl-icon-btn ${shyMaster ? 'is-on' : ''}`}
          title="Hide Shy Layers (Master Shy Switch)"
          onClick={onToggleShyMaster}
        >◌</button>
        <button
          type="button"
          className={`ae-tl-icon-btn ${compFrameBlending ? 'is-on' : ''}`}
          title="Enable Frame Blending (Composition Master)"
          onClick={onToggleFrameBlending}
        >🎞</button>
        <button
          type="button"
          className={`ae-tl-icon-btn ${compMotionBlur ? 'is-on' : ''}`}
          title="Enable Motion Blur (Composition Master)"
          onClick={onToggleMotionBlur}
        >◍</button>
        <button
          type="button"
          className={`ae-tl-icon-btn ${snapEnabled ? 'is-on' : ''}`}
          title="Toggle Magnetic Snapping (Shift while dragging)"
          onClick={onToggleSnap}
        >🧲</button>
        <button
          type="button"
          className={`ae-tl-icon-btn ${graphEditor ? 'is-on' : ''}`}
          title="Toggle Graph Editor (Shift+F3)"
          onClick={onToggleGraphEditor}
        >📈</button>
        <button
          type="button"
          className="ae-tl-icon-btn"
          title="Composition Mini-Flowchart (Tab)"
          onClick={onOpenFlowchart}
        >▦</button>
      </div>
    </div>
  );
});

export default TimelineHeader;
