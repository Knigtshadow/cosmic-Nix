import React from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { useAnimationStore, type Keyframe } from '@/stores/animationStore.ts';

interface StopwatchProps {
  layerId: number;
  propPath: string;
  currentVal: number | number[];
}

export const Stopwatch: React.FC<StopwatchProps> = ({ layerId, propPath, currentVal }) => {
  const { currentFrame, setCurrentFrame, setCurrentTime, playbackRate } = useWorkspaceStore();
  const { properties, toggleStopwatch, addOrUpdateKeyframe, removeKeyframe } = useAnimationStore();

  const fps = playbackRate || 24;
  const prop = properties[layerId]?.[propPath];
  const isArmed = !!prop?.animated;
  const keyframes: Keyframe[] = prop?.keyframes || [];

  const keyframeAtCurrent = keyframes.find((k) => k.frame === currentFrame);
  const prevKeyframe = [...keyframes].reverse().find((k) => k.frame < currentFrame);
  const nextKeyframe = keyframes.find((k) => k.frame > currentFrame);

  const handleToggleStopwatch = (e: React.MouseEvent) => {
    e.stopPropagation();
    toggleStopwatch(layerId, propPath, currentFrame, currentVal);
  };

  const handleJumpPrev = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (prevKeyframe) {
      setCurrentFrame(prevKeyframe.frame);
      setCurrentTime(prevKeyframe.frame / fps);
    }
  };

  const handleToggleCurrentKeyframe = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (!isArmed) return;
    if (keyframeAtCurrent) {
      removeKeyframe(layerId, propPath, keyframeAtCurrent.id);
    } else {
      addOrUpdateKeyframe(layerId, propPath, currentFrame, currentVal);
    }
  };

  const handleJumpNext = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (nextKeyframe) {
      setCurrentFrame(nextKeyframe.frame);
      setCurrentTime(nextKeyframe.frame / fps);
    }
  };

  return (
    <div className="ast-stopwatch-group">
      {/* Stopwatch Arm / Disarm */}
      <button
        className={`ast-stopwatch-btn ${isArmed ? 'is-armed' : ''}`}
        onClick={handleToggleStopwatch}
        title={isArmed ? 'Stop animation & clear keyframes' : 'Arm stopwatch to animate property'}
        aria-label="Toggle animation stopwatch"
      >
        <i className="fa-solid fa-stopwatch" />
      </button>

      {/* Keyframe Navigation (when armed) */}
      {isArmed && (
        <div className="ast-kf-nav">
          <button
            className="ast-kf-nav-btn"
            disabled={!prevKeyframe}
            onClick={handleJumpPrev}
            title="Jump to previous keyframe (J)"
          >
            <i className="fa-solid fa-caret-left" />
          </button>
          <button
            className={`ast-kf-nav-btn ast-kf-dot ${keyframeAtCurrent ? 'has-key' : ''}`}
            onClick={handleToggleCurrentKeyframe}
            title={keyframeAtCurrent ? 'Delete keyframe at current frame' : 'Add keyframe at current frame'}
          >
            <i className="fa-solid fa-diamond" />
          </button>
          <button
            className="ast-kf-nav-btn"
            disabled={!nextKeyframe}
            onClick={handleJumpNext}
            title="Jump to next keyframe (K)"
          >
            <i className="fa-solid fa-caret-right" />
          </button>
        </div>
      )}
    </div>
  );
};
