import React from 'react';
import type { Clip, Keyframe } from '@/types/core';
import { getKeyframesSorted, SelectedKeyframeRef, TransformPropSpec } from './types';

interface LayerBarMainProps {
  clip: Clip;
  timelineWidth: number;
  pxPerFrame: number;
  isSelected: boolean;
  locked: boolean;
  muted: boolean;
  onSelect: () => void;
  onBarPointerDown: (e: React.PointerEvent, mode: 'move' | 'trim-in' | 'trim-out') => void;
}

export const LayerBarMain: React.FC<LayerBarMainProps> = React.memo(({
  clip,
  timelineWidth,
  pxPerFrame,
  isSelected,
  locked,
  muted,
  onSelect,
  onBarPointerDown,
}) => {
  const left = clip.startFrame * pxPerFrame;
  const width = Math.max(14, clip.durationFrames * pxPerFrame);
  const ghostInPx = Math.max(0, (clip.inPoint ?? 0) * pxPerFrame);
  const allKfFrames = React.useMemo(() => {
    if (!clip.keyframes) return [];
    return [...new Set(Object.values(clip.keyframes).flat().map((k) => k.frame))];
  }, [clip.keyframes]);

  const barTint = clip.labelColor || undefined;

  return (
    <div
      className="ae-lane-cell ae-lane-row"
      style={{ width: timelineWidth }}
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          onSelect();
        }
      }}
    >
      {/* Ghosted Source Extent behind trimmed head */}
      {ghostInPx > 2 && (
        <div
          className="ae-clip-ghost"
          style={{ left: Math.max(0, left - ghostInPx), width: Math.min(left, ghostInPx) }}
        />
      )}

      {/* Label-Colored Duration Bar */}
      <div
        className={`noir-clip noir-clip--${clip.type} ${isSelected ? 'is-selected' : ''} ${locked ? 'is-locked' : ''}`}
        style={{
          left,
          width,
          opacity: muted && clip.type === 'audio' ? 0.45 : 1,
          ...(barTint
            ? {
                background: `linear-gradient(90deg, ${barTint}cc, ${barTint}77)`,
                borderColor: barTint,
              }
            : {}),
        }}
        title={`${clip.name} · In ${clip.startFrame}f · Out ${clip.startFrame + clip.durationFrames}f (${clip.durationFrames}f)`}
        onPointerDown={(e) => {
          e.stopPropagation();
          onSelect();
          if (!locked) {
            onBarPointerDown(e, 'move');
          }
        }}
      >
        {!locked && (
          <div
            className="ae-clip-in"
            title="Drag to trim In Point"
            onPointerDown={(e) => {
              e.stopPropagation();
              onSelect();
              onBarPointerDown(e, 'trim-in');
            }}
          />
        )}

        {/* Lightweight inline waveform bars for audio clips */}
        {clip.type === 'audio' && (
          <div className="ae-clip-wave" aria-hidden="true">
            {Array.from({ length: 28 }).map((_, i) => (
              <span
                key={i}
                style={{ height: `${28 + Math.round(58 * Math.abs(Math.sin(i * 0.72)))}%` }}
              />
            ))}
          </div>
        )}

        <span className="ae-clip-label">{clip.name}</span>

        {/* Collapsed keyframe summary dots */}
        {allKfFrames.map((f) => (
          <span
            key={f}
            className="ae-kf-summary-dot"
            style={{ left: (f - clip.startFrame) * pxPerFrame }}
          />
        ))}

        {!locked && (
          <div
            className="ae-clip-out"
            title="Drag to trim Out Point"
            onPointerDown={(e) => {
              e.stopPropagation();
              onSelect();
              onBarPointerDown(e, 'trim-out');
            }}
          />
        )}
      </div>
    </div>
  );
});

interface LayerSubLaneProps {
  clip: Clip;
  timelineWidth: number;
  pxPerFrame: number;
  prop?: TransformPropSpec;
  kind: string;
  selectedKeyframe: SelectedKeyframeRef | null;
  onSelectKeyframe: (ref: SelectedKeyframeRef) => void;
  onKeyframePointerDown: (e: React.PointerEvent, propKey: string, kf: Keyframe<number>) => void;
  onKeyframeDelete: (propKey: string, kfId: string) => void;
}

export const LayerSubLane: React.FC<LayerSubLaneProps> = React.memo(({
  clip,
  timelineWidth,
  pxPerFrame,
  prop,
  kind,
  selectedKeyframe,
  onSelectKeyframe,
  onKeyframePointerDown,
  onKeyframeDelete,
}) => {
  const kfs = prop ? getKeyframesSorted(clip, prop.key) : [];
  const barLeft = clip.startFrame * pxPerFrame;
  const barWidth = Math.max(14, clip.durationFrames * pxPerFrame);

  return (
    <div
      className={`ae-lane-cell ae-lane-sub ae-lane-sub--${kind}`}
      style={{ width: timelineWidth }}
    >
      {/* Subtle span indicator inside sub-rows so layer duration remains legible */}
      <div className="ae-lane-span-guide" style={{ left: barLeft, width: barWidth }} />

      {prop &&
        kfs.map((kf) => {
          const isKfSelected =
            selectedKeyframe?.clipId === clip.id &&
            selectedKeyframe?.propKey === prop.key &&
            selectedKeyframe?.keyframeId === kf.id;
          const shapeClass =
            kf.easing === 'hold'
              ? 'is-hold'
              : kf.easing === 'linear'
                ? 'is-linear'
                : 'is-ease';

          return (
            <button
              key={kf.id}
              type="button"
              className={`ae-kf-diamond ${shapeClass} ${isKfSelected ? 'is-selected' : ''}`}
              style={{
                left: kf.frame * pxPerFrame,
                color: prop.color,
              }}
              title={`${prop.label}: ${kf.value} @ F${kf.frame} (${kf.easing}) — Drag to move · Right-click to delete`}
              onPointerDown={(e) => {
                e.stopPropagation();
                onSelectKeyframe({ clipId: clip.id, propKey: prop.key, keyframeId: kf.id });
                onKeyframePointerDown(e, prop.key, kf);
              }}
              onContextMenu={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onKeyframeDelete(prop.key, kf.id);
              }}
            />
          );
        })}
    </div>
  );
});
