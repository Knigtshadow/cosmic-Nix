import React, { useState, useRef, useCallback } from 'react';

/* ── ScrubInput ────────────────────────────────────────────────────────
   Numeric input field with click-and-drag horizontal scrubbing
   (After Effects / Blender standard).
   Shift = 10x speed, Alt / Ctrl = 0.1x precision.
   Double-click to type exact value.
   ────────────────────────────────────────────────────────────────── */

interface ScrubInputProps {
  value: number;
  onChange: (val: number) => void;
  label?: string;
  min?: number;
  max?: number;
  step?: number;
  precision?: number;
  unit?: string;
  className?: string;
}

export const ScrubInput: React.FC<ScrubInputProps> = ({
  value,
  onChange,
  label,
  min = -Infinity,
  max = Infinity,
  step = 1,
  precision = 1,
  unit = '',
  className = '',
}) => {
  const [isEditing, setIsEditing] = useState(false);
  const [editString, setEditString] = useState('');
  const isDraggingRef = useRef(false);
  const startXRef = useRef(0);
  const startValRef = useRef(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const formatDisplay = (val: number) => {
    if (precision === 0) return String(Math.round(val));
    return val.toFixed(precision);
  };

  const handlePointerDown = (e: React.PointerEvent<HTMLSpanElement>) => {
    if (isEditing) return;
    isDraggingRef.current = true;
    startXRef.current = e.clientX;
    startValRef.current = value;
    (e.target as HTMLElement).setPointerCapture(e.pointerId);
    document.body.style.cursor = 'ew-resize';
    document.body.style.userSelect = 'none';

    const onPointerMove = (ev: PointerEvent) => {
      if (!isDraggingRef.current) return;
      const dx = ev.clientX - startXRef.current;
      const multiplier = ev.shiftKey ? 10 : ev.altKey || ev.ctrlKey ? 0.1 : 1;
      const delta = dx * step * multiplier * 0.5;
      const nextVal = Math.min(max, Math.max(min, startValRef.current + delta));
      const rounded = precision === 0 ? Math.round(nextVal) : parseFloat(nextVal.toFixed(precision));
      onChange(rounded);
    };

    const onPointerUp = () => {
      isDraggingRef.current = false;
      document.body.style.cursor = '';
      document.body.style.userSelect = '';
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
  };

  const handleDoubleClick = () => {
    setIsEditing(true);
    setEditString(String(value));
    setTimeout(() => inputRef.current?.select(), 10);
  };

  const handleCommitEdit = () => {
    setIsEditing(false);
    const parsed = parseFloat(editString);
    if (!isNaN(parsed)) {
      const clamped = Math.min(max, Math.max(min, parsed));
      onChange(precision === 0 ? Math.round(clamped) : parseFloat(clamped.toFixed(precision)));
    }
  };

  return (
    <div className={`ast-scrub-field ${className}`}>
      {label && <span className="ast-scrub-label">{label}</span>}
      {isEditing ? (
        <input
          ref={inputRef}
          type="text"
          className="ast-scrub-input-text font-mono"
          value={editString}
          onChange={(e) => setEditString(e.target.value)}
          onBlur={handleCommitEdit}
          onKeyDown={(e) => {
            if (e.key === 'Enter') handleCommitEdit();
            if (e.key === 'Escape') setIsEditing(false);
          }}
          autoFocus
        />
      ) : (
        <span
          className="ast-scrub-val font-mono"
          onPointerDown={handlePointerDown}
          onDoubleClick={handleDoubleClick}
          title="Drag to adjust, double-click to type"
        >
          {formatDisplay(value)}
          {unit}
        </span>
      )}
    </div>
  );
};
