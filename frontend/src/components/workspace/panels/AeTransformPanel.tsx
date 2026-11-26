import React, { useRef, useState } from 'react';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { useStudioStore } from '@/store/useStudioStore';
import { TimeDatabaseEngine } from '@/engine/TimeDatabaseEngine';
import type { Clip, ClipTransform } from '@/types/core';

/* ═══════════════════════════════════════════════════════════════════════
   AE TRANSFORM PANEL — the four Layer Transform groups (Position, Scale,
   Rotation, Opacity) as scrubbable value boxes. Based on Adobe's Properties
   panel / layer-property docs: values are "hot text" you drag left-right,
   Shift-drag = 10x, Ctrl-drag = 1/10x, double-click to type an exact value.
   ═══════════════════════════════════════════════════════════════════════ */

interface ScrubChipProps {
  label?: string;
  value: number;
  suffix?: string;
  precision?: number;
  onCommit: (v: number) => void;
}

const ScrubChip: React.FC<ScrubChipProps> = ({ label, value, suffix = '', precision = 1, onCommit }) => {
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState('');
  const drag = useRef<{ x: number; v: number; active: boolean } | null>(null);

  const commit = (raw: number) => {
    const p = precision;
    onCommit(Math.round(raw / p) * p);
  };

  if (editing) {
    return (
      <input
        className="ae-scrub-input"
        autoFocus
        value={draft}
        onChange={(e) => setDraft(e.target.value)}
        onBlur={() => { const v = Number(draft); if (Number.isFinite(v)) commit(v); setEditing(false); }}
        onKeyDown={(e) => {
          if (e.key === 'Enter') { const v = Number(draft); if (Number.isFinite(v)) commit(v); setEditing(false); }
          if (e.key === 'Escape') setEditing(false);
        }}
      />
    );
  }

  return (
    <span
      className="ae-scrub-chip"
      title="Drag to change · Shift ×10 · Ctrl ÷10 · Double-click to type"
      onPointerDown={(e) => {
        if (e.button !== 0) return;
        e.preventDefault();
        (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
        drag.current = { x: e.clientX, v: value, active: true };
      }}
      onPointerMove={(e) => {
        const d = drag.current;
        if (!d?.active) return;
        const mult = e.shiftKey ? 10 : e.ctrlKey ? 0.1 : 1;
        const p = e.ctrlKey ? 0.1 : precision;
        const raw = d.v + (e.clientX - d.x) * mult;
        onCommit(Math.round(raw / p) * p);
      }}
      onPointerUp={(e) => {
        drag.current = null;
        const el = e.currentTarget as HTMLElement;
        if (el.hasPointerCapture(e.pointerId)) el.releasePointerCapture(e.pointerId);
      }}
      onDoubleClick={() => { setDraft(String(value)); setEditing(true); }}
    >
      {label && <em>{label}</em>}
      <b>{Number(value.toFixed(precision === 0.1 ? 1 : 0))}</b><i>{suffix}</i>
    </span>
  );
};

interface TransformPanelProps {
  clip: Clip;
  t?: ClipTransform;
  onChange: (patch: Partial<ClipTransform>) => void;
  hasKey?: (prop: string) => boolean;
  toggleKey: (prop: string, value: number) => void;
}

const TransformPanel: React.FC<TransformPanelProps> = ({ clip, t, onChange, hasKey, toggleKey }) => {
  const currentFrame = usePlayheadStore((s) => s.currentFrame);
  const setCurrentFrame = usePlayheadStore((s) => s.setCurrentFrame);
  const fps = useStudioStore((s) => s.composition.fps);

  const nav = (keys: string[], dir: -1 | 1) => {
    const frames = [...new Set(keys.flatMap((k) => (clip.keyframes?.[k] ?? []).map((kf) => kf.frame)))].sort((a, b) => a - b);
    const target = dir === 1 ? frames.find((f) => f > currentFrame) : [...frames].reverse().find((f) => f < currentFrame);
    if (target !== undefined) setCurrentFrame(target);
  };

  const isKeyedAtPlayhead = (k: string) =>
    hasKey ? hasKey(k) : !!clip.keyframes?.[k]?.some((kf) => kf.frame === currentFrame);

  const header = (label: string, keys: string[], value: number) => (
    <div className="ae-transform-head">
      <span>{label}</span>
      <div className="ae-transform-head-actions">
        <button className="ae-kf-nav" title="Previous keyframe" onClick={() => nav(keys, -1)}>◀</button>
        <button className={`ae-kf-btn ${keys.some(isKeyedAtPlayhead) ? 'is-on' : ''}`} title="Toggle keyframe at playhead" onClick={() => toggleKey(keys[0], value)}>◆</button>
        <button className="ae-kf-nav" title="Next keyframe" onClick={() => nav(keys, 1)}>▶</button>
      </div>
    </div>
  );

  const evalProp = (key: string, fallback: number) =>
    TimeDatabaseEngine.evaluateKeyframes(clip.keyframes?.[key], currentFrame, fallback, fps);

  const px = evalProp('position.x', t?.position[0] ?? 0);
  const py = evalProp('position.y', t?.position[1] ?? 0);
  const rz = evalProp('rotation', t?.rotation[2] ?? 0);
  const scaleEvaluated = evalProp('scale', t?.scale[0] ?? 1);
  const sx = scaleEvaluated * 100;
  const sy = ((t?.scale[1] ?? 1) * (scaleEvaluated / Math.max(1e-4, t?.scale[0] ?? 1))) * 100;
  const op = evalProp('opacity', t?.opacity ?? 1) * 100;

  return (
    <div className="ae-transform-grid">
      <div className="ae-transform-card">
        {header('Position', ['position.x', 'position.y'], px)}
        <div className="ae-transform-values">
          <ScrubChip label="X" value={px} suffix=" px" onCommit={(v) => onChange({ position: [v, py, t?.position[2] ?? 0] })} />
          <ScrubChip label="Y" value={py} suffix=" px" onCommit={(v) => onChange({ position: [px, v, t?.position[2] ?? 0] })} />
        </div>
      </div>

      <div className="ae-transform-card">
        {header('Scale', ['scale'], sx / 100)}
        <div className="ae-transform-values">
          <ScrubChip label="X" value={sx} suffix="%" onCommit={(v) => onChange({ scale: [v / 100, t?.scale[1] ?? 1, t?.scale[2] ?? 1] })} />
          <ScrubChip label="Y" value={sy} suffix="%" onCommit={(v) => onChange({ scale: [t?.scale[0] ?? 1, v / 100, t?.scale[2] ?? 1] })} />
        </div>
      </div>

      <div className="ae-transform-card">
        {header('Rotation', ['rotation'], rz)}
        <div className="ae-transform-values">
          <ScrubChip value={rz} suffix="°" onCommit={(v) => onChange({ rotation: [t?.rotation[0] ?? 0, t?.rotation[1] ?? 0, v] })} />
        </div>
      </div>

      <div className="ae-transform-card">
        {header('Opacity', ['opacity'], op / 100)}
        <div className="ae-transform-values">
          <ScrubChip value={op} suffix="%" onCommit={(v) => onChange({ opacity: Math.max(0, Math.min(1, v / 100)) })} />
        </div>
      </div>
    </div>
  );
};

export default React.memo(TransformPanel);
