import React, { useCallback, useRef } from 'react';

/* ── Splitter ─────────────────────────────────────────────────────────
   Drag handle that resizes a grid track by writing a CSS variable
   directly on the grid element (no React re-render while dragging).
   The final size is reported once on pointer-up via onCommit.
   Double-click resets (onReset).
   ────────────────────────────────────────────────────────────────── */

interface SplitterProps {
  orientation: 'vertical' | 'horizontal'; // vertical = resizes width
  targetRef: React.RefObject<HTMLElement>; // grid element holding the variable
  cssVar: string;                          // e.g. '--left-w'
  getStartSize: () => number;              // current px size of the panel
  direction: 1 | -1;                       // +1: dragging right/down grows; -1 inverse
  min: number;
  max: () => number;
  onCommit: (size: number) => void;
  onReset: () => void;
  gridArea: string;
  label: string;
}

export const Splitter: React.FC<SplitterProps> = ({
  orientation, targetRef, cssVar, getStartSize, direction, min, max, onCommit, onReset, gridArea, label,
}) => {
  const dragging = useRef(false);

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      const grid = targetRef.current;
      if (!grid) return;
      e.preventDefault();
      dragging.current = true;
      (e.target as HTMLElement).setPointerCapture(e.pointerId);
      const start = orientation === 'vertical' ? e.clientX : e.clientY;
      const startSize = getStartSize();
      let size = startSize;
      document.body.style.cursor = orientation === 'vertical' ? 'col-resize' : 'row-resize';
      document.body.style.userSelect = 'none';
      grid.classList.add('is-resizing');
      const move = (ev: PointerEvent) => {
        const pos = orientation === 'vertical' ? ev.clientX : ev.clientY;
        size = Math.round(Math.min(max(), Math.max(min, startSize + (pos - start) * direction)));
        grid.style.setProperty(cssVar, `${size}px`);
      };
      const up = () => {
        dragging.current = false;
        grid.classList.remove('is-resizing');
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        onCommit(size);
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
    },
    [targetRef, orientation, getStartSize, direction, min, max, cssVar, onCommit],
  );

  return (
    <div
      role="separator"
      aria-orientation={orientation}
      aria-label={label}
      title={`${label} – drag to resize, double-click to reset`}
      className={`ast-splitter ast-splitter--${orientation}`}
      style={{ gridArea }}
      onPointerDown={onPointerDown}
      onDoubleClick={onReset}
    />
  );
};
