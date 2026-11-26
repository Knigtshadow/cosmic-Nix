import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

export interface BarrelOption<T extends string | number = string> {
  value: T;
  label: string;
  disabled?: boolean;
}

export interface HorizontalBarrelWheelPickerProps<T extends string | number = string> {
  items: ReadonlyArray<string | BarrelOption<T>>;
  selectedIndex?: number;
  value?: T;
  itemWidth?: number;
  height?: number;
  ariaLabel?: string;
  className?: string;
  disabled?: boolean;
  onChange?: (index: number, value: T, label: string) => void;
}

function normalizeItems<T extends string | number>(
  items: ReadonlyArray<string | BarrelOption<T>>
): Array<BarrelOption<T>> {
  return items.map((item) =>
    typeof item === 'string'
      ? { value: item as unknown as T, label: item, disabled: false }
      : item
  );
}

function findNearestEnabled<T extends string | number>(
  options: Array<BarrelOption<T>>,
  targetIdx: number,
  directionHint: -1 | 0 | 1 = 0
): number {
  if (options.length === 0) return 0;
  const clamped = Math.max(0, Math.min(options.length - 1, targetIdx));
  if (!options[clamped]?.disabled) return clamped;

  if (directionHint !== 0) {
    for (let step = 1; step < options.length; step++) {
      const next = clamped + directionHint * step;
      if (next >= 0 && next < options.length && !options[next].disabled) return next;
    }
  }
  for (let delta = 1; delta < options.length; delta++) {
    const right = clamped + delta;
    if (right < options.length && !options[right].disabled) return right;
    const left = clamped - delta;
    if (left >= 0 && !options[left].disabled) return left;
  }
  return clamped;
}

export function HorizontalBarrelWheelPicker<T extends string | number = string>({
  items,
  selectedIndex,
  value,
  itemWidth = 88,
  height = 28,
  ariaLabel = 'Horizontal barrel wheel picker',
  className = '',
  disabled = false,
  onChange,
}: HorizontalBarrelWheelPickerProps<T>): React.ReactElement {
  const options = useMemo(() => normalizeItems(items), [items]);
  const maxIndex = Math.max(0, options.length - 1);

  const externalIndex = useMemo(() => {
    if (options.length === 0) return 0;
    if (typeof selectedIndex === 'number' && Number.isFinite(selectedIndex)) {
      return Math.max(0, Math.min(maxIndex, Math.round(selectedIndex)));
    }
    if (value !== undefined) {
      const idx = options.findIndex((o) => o.value === value);
      if (idx >= 0) return idx;
    }
    return 0;
  }, [options, maxIndex, selectedIndex, value]);

  const [activeIdx, setActiveIdx] = useState<number>(externalIndex);

  const wrapRef = useRef<HTMLDivElement | null>(null);
  const itemRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const halfWidthRef = useRef<number>(Math.max(itemWidth, 140));
  const scrollXRef = useRef<number>(externalIndex * itemWidth);
  const targetXRef = useRef<number>(externalIndex * itemWidth);
  const rafRef = useRef<number | null>(null);
  const draggingRef = useRef<boolean>(false);
  const movedRef = useRef<boolean>(false);
  const pointerDownClientXRef = useRef<number>(0);
  const lastClientXRef = useRef<number>(0);
  const velocityRef = useRef<number>(0);
  const wheelAccumRef = useRef<number>(0);
  const wheelResetTimerRef = useRef<number | null>(null);

  const lastCommittedIdxRef = useRef<number>(externalIndex);
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const activeIdxRef = useRef(activeIdx);
  activeIdxRef.current = activeIdx;

  const applyProjection = useCallback(
    (scrollX: number, centerHighlightIdx: number) => {
      const halfW = Math.max(itemWidth, halfWidthRef.current);
      const count = optionsRef.current.length;
      for (let i = 0; i < count; i++) {
        const node = itemRefs.current[i];
        if (!node) continue;
        const offsetX = i * itemWidth - scrollX;
        const norm = Math.max(-1, Math.min(1, offsetX / halfW));
        const absNorm = Math.abs(norm);
        const scale = 1.08 - 0.30 * absNorm;
        const rotY = -32 * norm;
        const opacity = optionsRef.current[i]?.disabled
          ? 0.2
          : Math.max(0.24, 1 - 0.68 * absNorm);

        node.style.transform = `translate3d(${offsetX.toFixed(1)}px, -50%, 0) perspective(420px) rotateY(${rotY.toFixed(1)}deg) scale(${scale.toFixed(3)})`;
        node.style.opacity = opacity.toFixed(3);
        node.style.pointerEvents = absNorm > 0.96 ? 'none' : 'auto';
        node.classList.toggle('is-active', i === centerHighlightIdx);
      }
    },
    [itemWidth]
  );

  const stopAnimation = useCallback(() => {
    if (rafRef.current !== null) {
      cancelAnimationFrame(rafRef.current);
      rafRef.current = null;
    }
  }, []);

  const ensureSpringRunning = useCallback(() => {
    if (rafRef.current !== null) return;
    const step = () => {
      rafRef.current = null;
      if (draggingRef.current) {
        applyProjection(scrollXRef.current, activeIdxRef.current);
        return;
      }
      const diff = targetXRef.current - scrollXRef.current;
      if (Math.abs(diff) <= 0.35) {
        scrollXRef.current = targetXRef.current;
        applyProjection(scrollXRef.current, activeIdxRef.current);
        return;
      }
      scrollXRef.current += diff * 0.22;
      applyProjection(scrollXRef.current, activeIdxRef.current);
      rafRef.current = requestAnimationFrame(step);
    };
    rafRef.current = requestAnimationFrame(step);
  }, [applyProjection]);

  const commitIndex = useCallback(
    (nextRawIdx: number, dirHint: -1 | 0 | 1 = 0, snapTarget = true) => {
      const opts = optionsRef.current;
      if (opts.length === 0) return;
      const resolved = findNearestEnabled(opts, nextRawIdx, dirHint);
      if (snapTarget) {
        targetXRef.current = resolved * itemWidth;
        ensureSpringRunning();
      }
      if (resolved !== activeIdxRef.current) {
        activeIdxRef.current = resolved;
        setActiveIdx(resolved);
      }
      if (resolved !== lastCommittedIdxRef.current) {
        lastCommittedIdxRef.current = resolved;
        const opt = opts[resolved];
        if (opt && !opt.disabled) {
          onChangeRef.current?.(resolved, opt.value, opt.label);
        }
      }
    },
    [ensureSpringRunning, itemWidth]
  );

  // Two-way sync when external selectedIndex / value changes (never triggers onChange loop)
  useEffect(() => {
    lastCommittedIdxRef.current = externalIndex;
    activeIdxRef.current = externalIndex;
    setActiveIdx(externalIndex);
    targetXRef.current = externalIndex * itemWidth;
    if (!draggingRef.current) {
      ensureSpringRunning();
    }
  }, [externalIndex, itemWidth, ensureSpringRunning]);

  // Initial projection + ResizeObserver for accurate capsule half-width curvature
  useEffect(() => {
    const wrap = wrapRef.current;
    if (!wrap) return;
    const syncWidth = () => {
      const w = wrap.clientWidth;
      if (w > 0) halfWidthRef.current = Math.max(itemWidth, w / 2);
      applyProjection(scrollXRef.current, activeIdxRef.current);
    };
    syncWidth();
    const ro = new ResizeObserver(syncWidth);
    ro.observe(wrap);
    return () => ro.disconnect();
  }, [applyProjection, itemWidth, options.length]);

  useEffect(() => () => stopAnimation(), [stopAnimation]);

  // Non-passive wheel listener so horizontal & vertical scrubbing never scrolls outer panes
  useEffect(() => {
    const el = wrapRef.current;
    if (!el || disabled) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const rawDelta = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (rawDelta === 0) return;
      wheelAccumRef.current += rawDelta;
      if (wheelResetTimerRef.current !== null) {
        window.clearTimeout(wheelResetTimerRef.current);
      }
      wheelResetTimerRef.current = window.setTimeout(() => {
        wheelAccumRef.current = 0;
      }, 140);

      if (Math.abs(wheelAccumRef.current) >= 22) {
        const dir: -1 | 1 = wheelAccumRef.current > 0 ? 1 : -1;
        wheelAccumRef.current = 0;
        commitIndex(lastCommittedIdxRef.current + dir, dir, true);
      }
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      el.removeEventListener('wheel', onWheel);
      if (wheelResetTimerRef.current !== null) {
        window.clearTimeout(wheelResetTimerRef.current);
      }
    };
  }, [commitIndex, disabled]);

  const clampScroll = (x: number) => Math.max(0, Math.min(maxIndex * itemWidth, x));

  const onPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    if (disabled || options.length === 0) return;
    draggingRef.current = true;
    movedRef.current = false;
    pointerDownClientXRef.current = e.clientX;
    lastClientXRef.current = e.clientX;
    velocityRef.current = 0;
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      /* ignore capture failure on synthetic events */
    }
  };

  const onPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    if (!draggingRef.current || disabled) return;
    const dx = e.clientX - lastClientXRef.current;
    lastClientXRef.current = e.clientX;
    if (Math.abs(e.clientX - pointerDownClientXRef.current) > 4) {
      movedRef.current = true;
    }
    if (!movedRef.current) return;

    scrollXRef.current = clampScroll(scrollXRef.current - dx);
    targetXRef.current = scrollXRef.current;
    velocityRef.current = -dx;

    const nearest = Math.round(scrollXRef.current / itemWidth);
    const dir: -1 | 0 | 1 = dx < 0 ? 1 : dx > 0 ? -1 : 0;
    applyProjection(scrollXRef.current, nearest);
    commitIndex(nearest, dir, false);
  };

  const endDrag = (e: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    if (!draggingRef.current) return;
    draggingRef.current = false;
    try {
      if (e.currentTarget.hasPointerCapture(e.pointerId)) {
        e.currentTarget.releasePointerCapture(e.pointerId);
      }
    } catch {
      /* ignore */
    }

    if (cancelled || disabled) {
      targetXRef.current = lastCommittedIdxRef.current * itemWidth;
      ensureSpringRunning();
      return;
    }

    if (movedRef.current) {
      const projected = clampScroll(scrollXRef.current + velocityRef.current * 4.5);
      const targetIdx = Math.round(projected / itemWidth);
      const dir: -1 | 0 | 1 = velocityRef.current > 0 ? 1 : velocityRef.current < 0 ? -1 : 0;
      commitIndex(targetIdx, dir, true);
      return;
    }

    // Direct click-to-center (resolve index under click coordinates safely)
    const hitEl =
      typeof document.elementFromPoint === 'function'
        ? (document.elementFromPoint(e.clientX, e.clientY)?.closest('[data-barrel-index]') as HTMLElement | null)
        : null;
    if (hitEl?.dataset.barrelIndex !== undefined) {
      const clickedIdx = Number(hitEl.dataset.barrelIndex);
      if (Number.isFinite(clickedIdx) && !options[clickedIdx]?.disabled) {
        commitIndex(clickedIdx, 0, true);
        return;
      }
    }

    const rect = wrapRef.current?.getBoundingClientRect();
    if (rect) {
      const centerX = rect.left + rect.width / 2;
      const estimatedIdx = Math.round((e.clientX - centerX + scrollXRef.current) / itemWidth);
      const clamped = Math.max(0, Math.min(maxIndex, estimatedIdx));
      if (!options[clamped]?.disabled) {
        commitIndex(clamped, 0, true);
      }
    }
  };

  const onKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (disabled || options.length === 0) return;
    if (e.key === 'ArrowLeft') {
      e.preventDefault();
      commitIndex(lastCommittedIdxRef.current - 1, -1, true);
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      commitIndex(lastCommittedIdxRef.current + 1, 1, true);
    } else if (e.key === 'Home') {
      e.preventDefault();
      commitIndex(0, 1, true);
    } else if (e.key === 'End') {
      e.preventDefault();
      commitIndex(maxIndex, -1, true);
    }
  };

  const lensHeight = Math.max(18, height - 6);

  return (
    <div
      ref={wrapRef}
      role="listbox"
      aria-label={ariaLabel}
      aria-disabled={disabled}
      tabIndex={disabled ? -1 : 0}
      className={`ios-barrel-wrap ${disabled ? 'is-disabled' : ''} ${className}`}
      style={{ height }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={(e) => endDrag(e, false)}
      onPointerCancel={(e) => endDrag(e, true)}
      onKeyDown={onKeyDown}
    >
      <div
        className="ios-barrel-lens"
        style={{ width: itemWidth, height: lensHeight }}
        aria-hidden="true"
      />
      <div className="ios-barrel-stage">
        {options.map((opt, idx) => (
          <button
            key={`${String(opt.value)}-${idx}`}
            ref={(el) => {
              itemRefs.current[idx] = el;
            }}
            type="button"
            tabIndex={-1}
            role="option"
            aria-selected={idx === activeIdx}
            aria-disabled={opt.disabled}
            data-barrel-index={idx}
            className={`ios-barrel-item ${idx === activeIdx ? 'is-active' : ''} ${opt.disabled ? 'is-disabled' : ''}`}
            style={{ width: itemWidth, marginLeft: -itemWidth / 2, height: lensHeight }}
          >
            <span>{opt.label}</span>
          </button>
        ))}
      </div>
    </div>
  );
}

export interface BarrelSelectPopoverProps<T extends string | number = string> {
  items: ReadonlyArray<string | BarrelOption<T>>;
  value: T;
  onChange: (value: T, label: string, index: number) => void;
  title?: string;
  compact?: boolean;
  disabled?: boolean;
  itemWidth?: number;
  className?: string;
}

export function BarrelSelectPopover<T extends string | number = string>({
  items,
  value,
  onChange,
  title = 'Select',
  compact = false,
  disabled = false,
  itemWidth = 104,
  className = '',
}: BarrelSelectPopoverProps<T>): React.ReactElement {
  const options = useMemo(() => normalizeItems(items), [items]);
  const currentIdx = Math.max(0, options.findIndex((o) => o.value === value));
  const currentOpt = options[currentIdx];

  const [popPos, setPopPos] = useState<{ left: number; top: number } | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popRef = useRef<HTMLDivElement | null>(null);
  const onChangeRef = useRef(onChange);
  onChangeRef.current = onChange;
  const optionsRef = useRef(options);
  optionsRef.current = options;
  const currentIdxRef = useRef(currentIdx);
  currentIdxRef.current = currentIdx;

  // Allow wheel scrubbing directly over the compact capsule pill
  useEffect(() => {
    const btn = triggerRef.current;
    if (!btn || disabled) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (raw === 0) return;
      const dir: -1 | 1 = raw > 0 ? 1 : -1;
      const opts = optionsRef.current;
      const next = findNearestEnabled(opts, currentIdxRef.current + dir, dir);
      const opt = opts[next];
      if (opt && next !== currentIdxRef.current && !opt.disabled) {
        onChangeRef.current(opt.value, opt.label, next);
      }
    };
    btn.addEventListener('wheel', onWheel, { passive: false });
    return () => btn.removeEventListener('wheel', onWheel);
  }, [disabled]);

  useEffect(() => {
    if (!popPos) return;
    const onDocDown = (ev: PointerEvent) => {
      const t = ev.target as Node | null;
      if (t && (triggerRef.current?.contains(t) || popRef.current?.contains(t))) return;
      setPopPos(null);
    };
    const onKey = (ev: KeyboardEvent) => {
      if (ev.key === 'Escape') setPopPos(null);
    };
    window.addEventListener('pointerdown', onDocDown);
    window.addEventListener('keydown', onKey);
    return () => {
      window.removeEventListener('pointerdown', onDocDown);
      window.removeEventListener('keydown', onKey);
    };
  }, [popPos]);

  const toggle = (e: React.MouseEvent) => {
    e.stopPropagation();
    if (disabled) return;
    if (popPos) {
      setPopPos(null);
      return;
    }
    const rect = triggerRef.current?.getBoundingClientRect();
    if (!rect) return;
    const popW = 248;
    const popH = 68;
    const top =
      rect.bottom + popH > window.innerHeight - 8
        ? Math.max(8, rect.top - popH - 6)
        : rect.bottom + 6;
    const left = Math.max(8, Math.min(window.innerWidth - popW - 8, rect.left));
    setPopPos({ left, top });
  };

  return (
    <>
      <button
        ref={triggerRef}
        type="button"
        disabled={disabled}
        title={`${title} · Click for barrel wheel or scroll`}
        className={`ios-barrel-pill ${compact ? 'is-compact' : ''} ${popPos ? 'is-open' : ''} ${className}`}
        onClick={toggle}
      >
        <span className="ios-barrel-pill-label">{currentOpt?.label ?? String(value)}</span>
        <span className="ios-barrel-pill-ico" aria-hidden="true">⇄</span>
      </button>

      {popPos &&
        createPortal(
          <div
            ref={popRef}
            className="ios-barrel-popover"
            style={{ position: 'fixed', left: popPos.left, top: popPos.top }}
            onClick={(e) => e.stopPropagation()}
          >
            <div className="ios-barrel-popover-head">
              <span>{title}</span>
              <span className="ios-barrel-popover-hint">Drag · Scroll · Keys</span>
            </div>
            <HorizontalBarrelWheelPicker
              items={options}
              selectedIndex={currentIdx}
              itemWidth={Math.min(itemWidth, 94)}
              height={30}
              ariaLabel={title}
              onChange={(idx, val, lbl) => onChange(val, lbl, idx)}
            />
          </div>,
          document.body
        )}
    </>
  );
}

export default HorizontalBarrelWheelPicker;
