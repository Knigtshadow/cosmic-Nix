import React, { useState, useEffect, useRef } from 'react';
import { useWorkspaceStore, frameToTimecode, timecodeToFrame, type AstralLayout } from '@/stores/workspaceStore.ts';

interface AstralHeaderProps {
  layoutPresets: Record<string, { label: string; patch: Partial<AstralLayout> }>;
  onApplyPreset: (id: string) => void;
  onResetLayout: () => void;
  scaleOptions: { value: number; label: string }[];
  currentScaleLabel: string;
}

export const AstralHeader: React.FC<AstralHeaderProps> = ({
  layoutPresets,
  onApplyPreset,
  onResetLayout,
  scaleOptions,
  currentScaleLabel,
}) => {
  const {
    currentTime,
    setCurrentTime,
    currentFrame,
    setCurrentFrame,
    duration,
    isPlaying,
    setIsPlaying,
    playbackRate,
    activeProject,
    setActiveModal,
    astralLayout: L,
    setAstralLayout,
  } = useWorkspaceStore();

  const [isEditingTimecode, setIsEditingTimecode] = useState(false);
  const [timecodeInput, setTimecodeInput] = useState('');
  const [isLooping, setIsLooping] = useState(true);
  const inputRef = useRef<HTMLInputElement>(null);

  const fps = playbackRate || 24;
  const totalFrames = Math.max(1, Math.round(duration * fps));

  // Sync timecode input when not editing
  useEffect(() => {
    if (!isEditingTimecode) {
      setTimecodeInput(frameToTimecode(currentFrame, fps));
    }
  }, [currentFrame, fps, isEditingTimecode]);

  const handleStartEditing = () => {
    setIsEditingTimecode(true);
    setTimecodeInput(frameToTimecode(currentFrame, fps));
    setTimeout(() => inputRef.current?.select(), 10);
  };

  const handleCommitTimecode = () => {
    setIsEditingTimecode(false);
    const trimmed = timecodeInput.trim();
    if (!trimmed) return;

    // Check if input is pure frame number or HH:MM:SS:FF
    if (/^\d+$/.test(trimmed)) {
      const targetFrame = Math.max(0, Math.min(totalFrames, parseInt(trimmed, 10)));
      setCurrentFrame(targetFrame);
      setCurrentTime(targetFrame / fps);
    } else {
      const parsedFrame = timecodeToFrame(trimmed, fps);
      if (!isNaN(parsedFrame)) {
        const clamped = Math.max(0, Math.min(totalFrames, parsedFrame));
        setCurrentFrame(clamped);
        setCurrentTime(clamped / fps);
      }
    }
  };

  const handleJumpToStart = () => {
    setCurrentTime(0);
    setCurrentFrame(0);
  };

  const handleStepBack = () => {
    const nextFrame = Math.max(0, currentFrame - 1);
    setCurrentFrame(nextFrame);
    setCurrentTime(nextFrame / fps);
  };

  const handleTogglePlay = () => {
    setIsPlaying(!isPlaying);
  };

  const handleStepForward = () => {
    const nextFrame = Math.min(totalFrames, currentFrame + 1);
    setCurrentFrame(nextFrame);
    setCurrentTime(nextFrame / fps);
  };

  // Cache fill ratio (simulated RAM preview cache for demonstration)
  const cachedPercent = Math.min(100, Math.max(15, Math.round(((currentFrame + 40) / totalFrames) * 100)));

  return (
    <header className="ast-header" role="banner">
      {/* ── Left: Brand & Comp Info ──────────────────────────────── */}
      <div className="ast-header-left">
        <div className="ast-brand">
          <i className="fa-solid fa-meteor ast-brand-icon" />
          <span className="ast-brand-title">ASTRAL MOTION</span>
        </div>
        <div className="ast-breadcrumb">
          <span className="ast-bc-proj">{activeProject?.name || 'Project'}</span>
          <i className="fa-solid fa-chevron-right ast-bc-sep" />
          <span className="ast-bc-comp">Intro_Comp</span>
        </div>
      </div>

      {/* ── Center: Timecode & Precision Transport ───────────────── */}
      <div className="ast-header-center">
        {/* SMPTE Monospace Timecode */}
        <div className="ast-timecode-box" onClick={handleStartEditing} title="Click to enter frame or timecode">
          {isEditingTimecode ? (
            <input
              ref={inputRef}
              className="ast-timecode-input"
              value={timecodeInput}
              onChange={(e) => setTimecodeInput(e.target.value)}
              onBlur={handleCommitTimecode}
              onKeyDown={(e) => {
                if (e.key === 'Enter') handleCommitTimecode();
                if (e.key === 'Escape') setIsEditingTimecode(false);
              }}
              autoFocus
            />
          ) : (
            <span className="ast-timecode-display font-mono">
              {frameToTimecode(currentFrame, fps)}
            </span>
          )}
          <span className="ast-timecode-badge font-mono">F:{currentFrame}</span>
        </div>

        {/* Transport Controls */}
        <div className="ast-transport-group">
          <button
            className="ast-transport-btn"
            onClick={handleJumpToStart}
            title="Jump to Start (Home)"
            aria-label="Jump to start"
          >
            <i className="fa-solid fa-backward-step" />
          </button>
          <button
            className="ast-transport-btn"
            onClick={handleStepBack}
            title="Step Back 1 Frame (Left Arrow / PgUp)"
            aria-label="Step back 1 frame"
          >
            <i className="fa-solid fa-backward" />
          </button>
          <button
            className={`ast-transport-btn ast-play-btn ${isPlaying ? 'is-playing' : ''}`}
            onClick={handleTogglePlay}
            title="Play / Pause (Space)"
            aria-label={isPlaying ? 'Pause' : 'Play'}
          >
            <i className={`fa-solid ${isPlaying ? 'fa-pause' : 'fa-play'}`} />
          </button>
          <button
            className="ast-transport-btn"
            onClick={handleStepForward}
            title="Step Forward 1 Frame (Right Arrow / PgDn)"
            aria-label="Step forward 1 frame"
          >
            <i className="fa-solid fa-forward" />
          </button>
          <button
            className={`ast-transport-btn ${isLooping ? 'is-active' : ''}`}
            onClick={() => setIsLooping(!isLooping)}
            title="Toggle Loop Playback"
            aria-label="Toggle loop"
          >
            <i className="fa-solid fa-repeat" />
          </button>
        </div>

        {/* RAM Preview Cache Bar */}
        <div className="ast-cache-container" title={`RAM Preview Cache: ${cachedPercent}% buffer`}>
          <div className="ast-cache-label">
            <span>RAM</span>
          </div>
          <div className="ast-cache-track">
            <div className="ast-cache-fill" style={{ width: `${cachedPercent}%` }} />
          </div>
        </div>
      </div>

      {/* ── Right: Presets, Scale & Render Action ────────────────── */}
      <div className="ast-header-right">
        {/* Layout Presets */}
        <label className="ast-field">
          <select
            aria-label="Layout preset"
            defaultValue=""
            onChange={(e) => {
              if (e.target.value) onApplyPreset(e.target.value);
              e.target.value = '';
            }}
          >
            <option value="" disabled>Layout Preset…</option>
            {Object.keys(layoutPresets).map((id) => (
              <option key={id} value={id}>
                {layoutPresets[id].label}
              </option>
            ))}
          </select>
        </label>

        {/* UI Scale Dropdown */}
        <label className="ast-field">
          <select
            aria-label="UI scale"
            value={L.uiScale}
            onChange={(e) => setAstralLayout({ uiScale: Number(e.target.value) })}
          >
            {scaleOptions.map((o) => (
              <option key={o.value} value={o.value}>
                {o.value === 0 ? `Scale: Auto (${currentScaleLabel})` : o.label}
              </option>
            ))}
          </select>
        </label>

        {/* Density Dropdown */}
        <label className="ast-field">
          <select
            aria-label="Density"
            value={L.density}
            onChange={(e) => setAstralLayout({ density: e.target.value as AstralLayout['density'] })}
          >
            <option value="compact">Compact</option>
            <option value="comfortable">Comfortable</option>
          </select>
        </label>

        {/* Reset Layout */}
        <button
          className="ast-icon-btn"
          title="Reset layout to default"
          aria-label="Reset layout"
          onClick={onResetLayout}
        >
          <i className="fa-solid fa-rotate-left" />
        </button>

        {/* Render Button */}
        <button
          className="ast-render-btn"
          onClick={() => setActiveModal('export')}
          title="Export / Render Video"
        >
          <i className="fa-solid fa-clapperboard mr-1.5" />
          <span>Render</span>
        </button>
      </div>
    </header>
  );
};
