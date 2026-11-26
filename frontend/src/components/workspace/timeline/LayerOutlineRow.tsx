import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import type { Clip, TrackFlags } from '@/types/core';
import { TimeDatabaseEngine } from '@/engine/TimeDatabaseEngine';
import {
  AE_LABEL_COLORS,
  BLEND_MODES,
  LayerExpandState,
  MATTE_MODES,
  TimelineAuxDeck,
  TRANSFORM_PROPS,
  TransformPropSpec,
} from './types';
import { BarrelSelectPopover } from '../ui/HorizontalBarrelWheelPicker';

export interface VisibleSubRow {
  kind: 'transform-group' | 'prop' | 'expr' | 'effects' | 'masks' | 'text' | 'audio' | 'timing';
  prop?: TransformPropSpec;
  label: string;
}

export function buildSubRowsForLayer(
  clip: Clip,
  expand: LayerExpandState | undefined,
  searchQuery: string,
  editingExprKey: string | null = null
): VisibleSubRow[] {
  const q = searchQuery.trim().toLowerCase();
  const forceBySearch = q.length > 0;
  if (!expand?.open && !forceBySearch) return [];

  const onlyKeys = expand?.onlyKeys;
  const rows: VisibleSubRow[] = [];

  const matchingProps = TRANSFORM_PROPS.filter((p) => {
    if (onlyKeys && onlyKeys.length > 0 && !onlyKeys.includes(p.key)) return false;
    if (q && !p.label.toLowerCase().includes(q) && !clip.name.toLowerCase().includes(q)) {
      if (q === 'keyframes') return Boolean(clip.keyframes?.[p.key]?.length);
      return false;
    }
    return true;
  });

  if (matchingProps.length > 0) {
    if (!onlyKeys || onlyKeys.length === 0) {
      rows.push({ kind: 'transform-group', label: 'Transform' });
    }
    if (expand?.transform !== false || (onlyKeys && onlyKeys.length > 0) || forceBySearch) {
      for (const prop of matchingProps) {
        rows.push({ kind: 'prop', prop, label: prop.label });
        if (editingExprKey === `${clip.id}:${prop.key}`) {
          rows.push({ kind: 'expr', prop, label: 'Expression' });
        }
      }
    }
  }

  if (!onlyKeys || onlyKeys.length === 0) {
    if (!q || 'effects'.includes(q)) {
      rows.push({ kind: 'effects', label: 'Effects' });
    }
    if (clip.masks && clip.masks.length > 0 && (!q || 'masks'.includes(q))) {
      rows.push({ kind: 'masks', label: `Masks (${clip.masks.length})` });
    }
    if (clip.type === 'text' && (!q || 'text'.includes(q))) {
      rows.push({ kind: 'text', label: 'Text' });
    }
    if (clip.type === 'audio' && (!q || 'audio'.includes(q))) {
      rows.push({ kind: 'audio', label: 'Audio Levels' });
    }
  }

  return rows;
}

const AvIcon: React.FC<{ kind: 'eye' | 'audio' | 'solo' | 'lock' }> = ({ kind }) => {
  if (kind === 'eye') {
    return (
      <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" aria-hidden="true">
        <path d="M1.5 8s2.4-4 6.5-4 6.5 4 6.5 4-2.4 4-6.5 4-6.5-4-6.5-4Z" />
        <circle cx="8" cy="8" r="1.8" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  if (kind === 'audio') {
    return (
      <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" aria-hidden="true">
        <path d="M2.5 6.2H5l3.5-2.8v9.2L5 9.8H2.5V6.2Z" fill="currentColor" fillOpacity="0.3" />
        <path d="M11 5.3a3.6 3.6 0 0 1 0 5.4M13 3.6a6 6 0 0 1 0 8.8" strokeLinecap="round" />
      </svg>
    );
  }
  if (kind === 'solo') {
    return (
      <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <circle cx="8" cy="8" r="4.2" />
        <circle cx="8" cy="8" r="2" fill="currentColor" stroke="none" />
      </svg>
    );
  }
  return (
    <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.45" aria-hidden="true">
      <rect x="3.5" y="7" width="9" height="6.2" rx="1.4" />
      <path d="M5.5 7V5a2.5 2.5 0 0 1 5 0v2" />
    </svg>
  );
};

const LayerTypeIcon: React.FC<{ type: Clip['type'] }> = ({ type }) => {
  if (type === 'text') {
    return (
      <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden="true">
        <path d="M3.2 3.6h9.6M8 3.6v8.8M5.8 12.4h4.4" strokeLinecap="round" />
      </svg>
    );
  }
  if (type === 'audio') {
    return (
      <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.4" aria-hidden="true">
        <path d="M3 9.5v-3M6 12V4M9 13.2V2.8M12 11V5" strokeLinecap="round" />
      </svg>
    );
  }
  if (type === 'solid' || type === 'shape' || type === 'null' || type === 'adjustment' || type === 'camera' || type === 'light') {
    return (
      <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.35" aria-hidden="true">
        {type === 'camera' ? (
          <><rect x="2" y="4.5" width="8.5" height="7" rx="1.2" /><path d="M10.5 7l3.5-2v6l-3.5-2Z" /></>
        ) : type === 'light' ? (
          <><circle cx="8" cy="8" r="3" /><path d="M8 2v2M8 12v2M2 8h2M12 8h2" /></>
        ) : (
          <rect x="3" y="3" width="10" height="10" rx="1.5" fill="currentColor" fillOpacity="0.22" />
        )}
      </svg>
    );
  }
  return (
    <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.3" aria-hidden="true">
      <rect x="2" y="3" width="12" height="10" rx="1.5" />
      <path d="M4.8 3v10M11.2 3v10" strokeOpacity="0.7" />
    </svg>
  );
};

interface LayerOutlineHeadProps {
  outlineWidth: number;
  auxDeck: TimelineAuxDeck;
  sourceNameMode: boolean;
  onToggleSourceNameMode: () => void;
  onCycleAuxDeck: (dir: -1 | 1) => void;
  onResizeOutlineStart: (e: React.PointerEvent) => void;
  onResetOutlineWidth: () => void;
}

export const LayerOutlineHead: React.FC<LayerOutlineHeadProps> = React.memo(({
  outlineWidth,
  auxDeck,
  sourceNameMode,
  onToggleSourceNameMode,
  onCycleAuxDeck,
  onResizeOutlineStart,
  onResetOutlineWidth,
}) => {
  const auxHeadRef = useRef<HTMLDivElement | null>(null);
  const cycleRef = useRef(onCycleAuxDeck);
  cycleRef.current = onCycleAuxDeck;

  useEffect(() => {
    const el = auxHeadRef.current;
    if (!el) return;
    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      e.stopPropagation();
      const raw = Math.abs(e.deltaX) > Math.abs(e.deltaY) ? e.deltaX : e.deltaY;
      if (raw !== 0) cycleRef.current(raw > 0 ? 1 : -1);
    };
    el.addEventListener('wheel', onWheel, { passive: false });
    return () => el.removeEventListener('wheel', onWheel);
  }, [auxDeck]);

  return (
    <div
      className={`ae-outline-head ae-outline-grid ${auxDeck === 'clean' ? 'is-clean' : ''}`}
      style={{ width: outlineWidth }}
    >
      {/* 1. 48px Micro-Vector A/V Features Header */}
      <div className="ae-av-col" title="A/V Features (Video, Audio, Solo, Lock)">
        <span title="Video"><AvIcon kind="eye" /></span>
        <span title="Audio"><AvIcon kind="audio" /></span>
        <span title="Solo"><AvIcon kind="solo" /></span>
        <span title="Lock"><AvIcon kind="lock" /></span>
      </div>

      {/* 2. Layer Index # */}
      <span className="ae-layer-index">#</span>

      {/* 3. Label Swatch Column */}
      <span className="ae-label-head" title="Label Color">▪</span>

      {/* 4. Layer / Source Name Toggle Header */}
      <div className="ae-name-col-head">
        <button
          type="button"
          className="ae-head-name-btn"
          onClick={onToggleSourceNameMode}
          title="Click to toggle Layer Name / Source Name"
        >
          {sourceNameMode ? 'Source Name' : 'Layer Name'}
        </button>
      </div>

      {/* 5. Single Crisp 124px Auxiliary Deck Header (Scroll wheel cycles Switches/Modes/Parent/In-Out/Clean) */}
      {auxDeck !== 'clean' && (
        <div
          ref={auxHeadRef}
          className="ae-aux-head"
          title="Scroll wheel here or use bottom barrel wheel to switch column decks (F4)"
          onClick={() => onCycleAuxDeck(1)}
        >
          {auxDeck === 'switches' && (
            <div className="ae-aux-switches">
              <span title="Shy Layer">◌</span>
              <span title="Continuously Rasterize">☀</span>
              <span title="Quality / Sampling">/</span>
              <span title="Effects Active">fx</span>
              <span title="Frame Blending">FB</span>
              <span title="Motion Blur">MB</span>
              <span title="Adjustment Layer">◐</span>
              <span title="3D Layer">3D</span>
            </div>
          )}
          {auxDeck === 'modes' && (
            <div className="ae-aux-modes">
              <span>Mode</span>
              <span className="ae-aux-c" title="Preserve Transparency">T</span>
              <span>Matte</span>
            </div>
          )}
          {auxDeck === 'parent' && (
            <div className="ae-aux-parent">
              <span title="Pick-Whip">@</span>
              <span>Parent &amp; Link</span>
            </div>
          )}
          {auxDeck === 'timing' && (
            <div className="ae-aux-timing">
              <span>In</span>
              <span>Out</span>
              <span>Dur</span>
              <span>%</span>
            </div>
          )}
        </div>
      )}

      <div
        className="ae-outline-splitter"
        title="Drag to resize outline width (Double-click for 25% auto)"
        onPointerDown={onResizeOutlineStart}
        onDoubleClick={onResetOutlineWidth}
      />
    </div>
  );
});

interface LayerOutlineMainProps {
  clip: Clip;
  index: number;
  allClips: Clip[];
  flags: TrackFlags | undefined;
  outlineWidth: number;
  auxDeck: TimelineAuxDeck;
  sourceNameMode: boolean;
  isSelected: boolean;
  isExpanded: boolean;
  isPickWhipTarget?: boolean;
  parentIndexLabel?: string | null;
  onSelect: () => void;
  onToggleExpand: () => void;
  onToggleVisibility: () => void;
  onToggleMute: () => void;
  onToggleSolo: () => void;
  onToggleLock: () => void;
  onUpdateClip: (patch: Partial<Clip>) => void;
  onToggleSwitch: (key: keyof NonNullable<Clip['switches']>) => void;
  onSetParent: (parentId: string | null) => void;
  onPickWhipStart?: (e: React.PointerEvent) => void;
  onSetTrackMatte: (mode: NonNullable<Clip['trackMatteMode']>, matteLayerId: string | null) => void;
  onReorderLayer?: (direction: 'front' | 'back' | 'up' | 'down') => void;
  onDuplicateLayer?: () => void;
  onDeleteLayer?: () => void;
  onSplitLayer?: () => void;
}

export const LayerOutlineMain: React.FC<LayerOutlineMainProps> = React.memo(({
  clip,
  index,
  allClips,
  flags,
  outlineWidth,
  auxDeck,
  sourceNameMode,
  isSelected,
  isExpanded,
  isPickWhipTarget,
  parentIndexLabel,
  onSelect,
  onToggleExpand,
  onToggleVisibility,
  onToggleMute,
  onToggleSolo,
  onToggleLock,
  onUpdateClip,
  onToggleSwitch,
  onSetParent,
  onPickWhipStart,
  onSetTrackMatte,
  onReorderLayer,
  onDuplicateLayer,
  onDeleteLayer,
  onSplitLayer,
}) => {
  const [palettePos, setPalettePos] = useState<{ left: number; top: number } | null>(null);
  const [ctxMenuPos, setCtxMenuPos] = useState<{ left: number; top: number } | null>(null);
  const [isRenaming, setIsRenaming] = useState(false);
  const [renameDraft, setRenameDraft] = useState(clip.name);
  const swatchBtnRef = useRef<HTMLButtonElement | null>(null);
  const palettePopRef = useRef<HTMLDivElement | null>(null);
  const ctxMenuRef = useRef<HTMLDivElement | null>(null);
  const nameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!isRenaming) {
      setRenameDraft(clip.name);
    }
  }, [clip.name, isRenaming]);

  useEffect(() => {
    if (isRenaming) {
      window.setTimeout(() => {
        nameInputRef.current?.focus();
        nameInputRef.current?.select();
      }, 0);
    }
  }, [isRenaming]);

  useEffect(() => {
    if (!isSelected || isRenaming) return;
    const onKey = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement | null;
      const tag = el?.tagName?.toLowerCase();
      if (tag === 'input' || tag === 'textarea' || tag === 'select' || el?.isContentEditable) return;
      if (e.key === 'Enter' || e.key === 'F2') {
        e.preventDefault();
        setRenameDraft(clip.name);
        setIsRenaming(true);
      }
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [clip.name, isRenaming, isSelected]);

  const commitRename = () => {
    setIsRenaming(false);
    const trimmed = renameDraft.trim();
    if (trimmed && trimmed !== clip.name) {
      onUpdateClip({ name: trimmed });
    } else {
      setRenameDraft(clip.name);
    }
  };

  useEffect(() => {
    if (!ctxMenuPos) return;
    const onDocDown = (ev: PointerEvent) => {
      if (ctxMenuRef.current?.contains(ev.target as Node | null)) return;
      setCtxMenuPos(null);
    };
    window.addEventListener('pointerdown', onDocDown);
    return () => window.removeEventListener('pointerdown', onDocDown);
  }, [ctxMenuPos]);

  useEffect(() => {
    if (!palettePos) return;
    const onDocDown = (ev: PointerEvent) => {
      const target = ev.target as Node | null;
      if (
        target &&
        (swatchBtnRef.current?.contains(target) || palettePopRef.current?.contains(target))
      ) {
        return;
      }
      setPalettePos(null);
    };
    window.addEventListener('pointerdown', onDocDown);
    return () => window.removeEventListener('pointerdown', onDocDown);
  }, [palettePos]);

  const togglePalette = () => {
    if (palettePos) {
      setPalettePos(null);
      return;
    }
    const rect = swatchBtnRef.current?.getBoundingClientRect();
    if (!rect) return;
    const estH = 128;
    const top =
      rect.bottom + estH > window.innerHeight - 8
        ? Math.max(8, rect.top - estH - 4)
        : rect.bottom + 4;
    const left = Math.min(rect.left, Math.max(8, window.innerWidth - 156));
    setPalettePos({ left, top });
  };

  const visibleOn = flags?.visible !== false;
  const audioOn = flags?.muted !== true;
  const soloOn = Boolean(flags?.solo);
  const lockedOn = Boolean(flags?.locked);
  const sw = clip.switches;
  const displayName = sourceNameMode && clip.sourceUrl
    ? clip.sourceUrl.split(/[\\/]/).pop() || clip.name
    : clip.name;

        const onRowPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
          if (e.button !== 0 || isRenaming) return;
          const target = e.target as HTMLElement | null;
          if (
            target &&
            (target.tagName === 'BUTTON' ||
              target.tagName === 'INPUT' ||
              target.tagName === 'SELECT' ||
              target.closest('.ae-av-col') ||
              target.closest('.ae-label-wrap') ||
              target.closest('.ae-aux-cell') ||
              target.closest('.ae-layer-caret') ||
              target.closest('.ae-pickwhip-mini'))
          ) {
            return;
          }
          onSelect();
          if (!onReorderLayer) return;
          let lastY = e.clientY;
          const onMove = (ev: PointerEvent) => {
            const dy = ev.clientY - lastY;
            if (dy <= -24) {
              lastY = ev.clientY;
              onReorderLayer('up');
            } else if (dy >= 24) {
              lastY = ev.clientY;
              onReorderLayer('down');
            }
          };
          const onUp = () => {
            window.removeEventListener('pointermove', onMove);
            window.removeEventListener('pointerup', onUp);
            window.removeEventListener('pointercancel', onUp);
          };
          window.addEventListener('pointermove', onMove);
          window.addEventListener('pointerup', onUp);
          window.addEventListener('pointercancel', onUp);
        };

  return (
    <div
      data-layer-id={clip.id}
      className={`ae-outline-cell ae-outline-grid ae-layer-row ${auxDeck === 'clean' ? 'is-clean' : ''} ${isSelected ? 'is-selected' : ''} ${isPickWhipTarget ? 'is-pickwhip-target' : ''}`}
      style={{ width: outlineWidth }}
      onPointerDown={onRowPointerDown}
      onClick={onSelect}
      onContextMenu={(e) => {
        e.preventDefault();
        e.stopPropagation();
        onSelect();
        setCtxMenuPos({
          left: Math.min(e.clientX, window.innerWidth - 190),
          top: Math.min(e.clientY, window.innerHeight - 230),
        });
      }}
    >
      {ctxMenuPos &&
        createPortal(
          <div
            ref={ctxMenuRef}
            className="ae-label-palette ae-label-palette--portal"
            style={{ position: 'fixed', left: ctxMenuPos.left, top: ctxMenuPos.top, minWidth: 175, gap: 2 }}
            onClick={(e) => e.stopPropagation()}
          >
            <button
              type="button"
              className="ae-mb-dropdown-item"
              onClick={() => {
                setCtxMenuPos(null);
                setRenameDraft(clip.name);
                setIsRenaming(true);
              }}
            >
              <span>Rename Layer (Enter / F2)</span>
            </button>
            <button
              type="button"
              className="ae-mb-dropdown-item"
              onClick={() => {
                setCtxMenuPos(null);
                onReorderLayer?.('up');
              }}
            >
              <span>Move Layer Up</span>
            </button>
            <button
              type="button"
              className="ae-mb-dropdown-item"
              onClick={() => {
                setCtxMenuPos(null);
                onReorderLayer?.('down');
              }}
            >
              <span>Move Layer Down</span>
            </button>
            <button
              type="button"
              className="ae-mb-dropdown-item"
              onClick={() => {
                setCtxMenuPos(null);
                onReorderLayer?.('front');
              }}
            >
              <span>Bring Layer to Front</span>
            </button>
            <button
              type="button"
              className="ae-mb-dropdown-item"
              onClick={() => {
                setCtxMenuPos(null);
                onReorderLayer?.('back');
              }}
            >
              <span>Send Layer to Back</span>
            </button>
            <div className="ae-mb-sep" />
            <button
              type="button"
              className="ae-mb-dropdown-item"
              onClick={() => {
                setCtxMenuPos(null);
                onDuplicateLayer?.();
              }}
            >
              <span>Duplicate Layer (Ctrl+D)</span>
            </button>
            <button
              type="button"
              className="ae-mb-dropdown-item"
              onClick={() => {
                setCtxMenuPos(null);
                onSplitLayer?.();
              }}
            >
              <span>Split Layer at Playhead</span>
            </button>
            <button
              type="button"
              className="ae-mb-dropdown-item"
              style={{ color: '#fca5a5' }}
              onClick={() => {
                setCtxMenuPos(null);
                onDeleteLayer?.();
              }}
            >
              <span>Delete Layer</span>
            </button>
          </div>,
          document.body
        )}
      {/* 1. 48px Micro-Vector A/V Features Column */}
      <div className="ae-av-col" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className={`ae-av-btn ${visibleOn ? 'is-on is-eye' : ''}`}
          title="Video Switch"
          onClick={onToggleVisibility}
        >
          <AvIcon kind="eye" />
        </button>
        <button
          type="button"
          className={`ae-av-btn ${audioOn ? 'is-on is-audio' : ''}`}
          title="Audio Switch"
          onClick={onToggleMute}
        >
          <AvIcon kind="audio" />
        </button>
        <button
          type="button"
          className={`ae-av-btn ${soloOn ? 'is-on is-solo' : ''}`}
          title="Solo Switch"
          onClick={onToggleSolo}
        >
          <AvIcon kind="solo" />
        </button>
        <button
          type="button"
          className={`ae-av-btn ${lockedOn ? 'is-on is-lock' : ''}`}
          title="Lock Switch"
          onClick={onToggleLock}
        >
          <AvIcon kind="lock" />
        </button>
      </div>

      {/* 2. Layer Index */}
      <span className="ae-layer-index">{index + 1}</span>

      {/* 3. Label Swatch + Portal Palette */}
      <div className="ae-label-wrap" onClick={(e) => e.stopPropagation()}>
        <button
          ref={swatchBtnRef}
          type="button"
          className="ae-layer-swatch"
          style={{ backgroundColor: clip.labelColor || '#a855f7' }}
          title="Click to choose Layer Color (16 AE presets + Custom)"
          onClick={togglePalette}
        />
        {palettePos &&
          createPortal(
            <div
              ref={palettePopRef}
              className="ae-label-palette ae-label-palette--portal"
              style={{ position: 'fixed', left: palettePos.left, top: palettePos.top }}
              onClick={(e) => e.stopPropagation()}
            >
              <div className="ae-label-grid">
                {AE_LABEL_COLORS.map((c) => (
                  <button
                    key={c.hex}
                    type="button"
                    title={`${c.name} (${c.hex})`}
                    className={`ae-label-dot ${(clip.labelColor || '').toLowerCase() === c.hex ? 'is-active' : ''}`}
                    style={{ backgroundColor: c.hex }}
                    onClick={() => {
                      onUpdateClip({ labelColor: c.hex });
                      setPalettePos(null);
                    }}
                  />
                ))}
              </div>
              <label className="ae-label-custom-row" title="Pick any custom hex color">
                <input
                  type="color"
                  className="ae-label-custom-input"
                  value={clip.labelColor || '#a855f7'}
                  onChange={(e) => onUpdateClip({ labelColor: e.target.value })}
                />
                <span>Custom</span>
                <code>{(clip.labelColor || '#a855f7').toUpperCase()}</code>
                <button
                  type="button"
                  className="ae-label-done"
                  onClick={() => setPalettePos(null)}
                >OK</button>
              </label>
            </div>,
            document.body
          )}
      </div>

      {/* 4. Layer Name Cell (Caret + Tiny Vector Icon + Input) */}
      <div className="ae-name-col">
        <button
          type="button"
          className="ae-layer-caret"
          title="Expand / Collapse Layer Properties"
          onClick={(e) => {
            e.stopPropagation();
            onToggleExpand();
          }}
        >
          {isExpanded ? '▾' : '▸'}
        </button>

        <span className="ae-layer-type" title={clip.type}>
          <LayerTypeIcon type={clip.type} />
        </span>

        {isRenaming && !sourceNameMode ? (
          <input
            ref={nameInputRef}
            className="ae-layer-name is-editing"
            value={renameDraft}
            title={displayName}
            onClick={(e) => e.stopPropagation()}
            onChange={(e) => setRenameDraft(e.target.value)}
            onBlur={commitRename}
            onKeyDown={(e) => {
              e.stopPropagation();
              if (e.key === 'Enter') {
                e.preventDefault();
                commitRename();
              } else if (e.key === 'Escape') {
                e.preventDefault();
                setRenameDraft(clip.name);
                setIsRenaming(false);
              }
            }}
          />
        ) : (
          <span
            className="ae-layer-name"
            title={`${displayName} (Click to select · Double-click, Right-click, or Enter/F2 to rename)`}
            onDoubleClick={(e) => {
              e.stopPropagation();
              if (!sourceNameMode) {
                setRenameDraft(clip.name);
                setIsRenaming(true);
              }
            }}
          >
            {displayName}
          </span>
        )}

        <button
          type="button"
          className={`ae-pickwhip-mini ${clip.parentId ? 'is-linked' : ''}`}
          title={
            parentIndexLabel
              ? `Parented to Layer #${parentIndexLabel} — Drag Pick-Whip to re-link or drop outside to clear`
              : 'Drag Parent Pick-Whip onto another layer to link transform'
          }
          onPointerDown={(e) => {
            e.stopPropagation();
            onPickWhipStart?.(e);
          }}
        >
          <svg width="10" height="10" viewBox="0 0 16 16" fill="none" stroke="currentColor" strokeWidth="1.5" aria-hidden="true">
            <path d="M8 8c.6 0 1.2.5 1.2 1.2 0 1.2-1.1 2-2.2 2-1.8 0-3-1.4-3-3.2 0-2.5 2-4.2 4.3-4.2 3 0 5 2.2 5 5.1" strokeLinecap="round" />
            <circle cx="8" cy="8" r="1" fill="currentColor" stroke="none" />
          </svg>
          {parentIndexLabel && <span className="ae-parent-tag">{parentIndexLabel}</span>}
        </button>
      </div>

      {/* 5. Single Crisp 124px Auxiliary Deck Cell (1:1 pixel-locked to header) */}
      {auxDeck !== 'clean' && (
        <div className="ae-aux-cell" onClick={(e) => e.stopPropagation()}>
          {auxDeck === 'switches' && (
            <div className="ae-aux-switches">
              <button type="button" className={`ae-layer-switch ${sw?.shy ? 'is-on' : ''}`} title="Shy Layer" onClick={() => onToggleSwitch('shy')}>◌</button>
              <button type="button" className={`ae-layer-switch ${sw?.continuouslyRasterize ? 'is-on' : ''}`} title="Continuously Rasterize" onClick={() => onToggleSwitch('continuouslyRasterize')}>☀</button>
              <button type="button" className={`ae-layer-switch ${sw?.qualityBest !== false ? 'is-on' : ''}`} title="Quality & Sampling" onClick={() => onToggleSwitch('qualityBest')}>/</button>
              <button type="button" className={`ae-layer-switch ${sw?.effectsEnabled !== false ? 'is-on' : ''}`} title="FX Active" onClick={() => onToggleSwitch('effectsEnabled')}>fx</button>
              <button type="button" className={`ae-layer-switch ${sw?.frameBlending ? 'is-on' : ''}`} title="Frame Blending" onClick={() => onToggleSwitch('frameBlending')}>F</button>
              <button type="button" className={`ae-layer-switch ${sw?.motionBlur ? 'is-on' : ''}`} title="Motion Blur" onClick={() => onToggleSwitch('motionBlur')}>◍</button>
              <button type="button" className={`ae-layer-switch ${sw?.adjustmentLayer ? 'is-on' : ''}`} title="Adjustment Layer" onClick={() => onToggleSwitch('adjustmentLayer')}>◐</button>
              <button type="button" className={`ae-layer-switch ${sw?.is3D ? 'is-on' : ''}`} title="3D Layer" onClick={() => onToggleSwitch('is3D')}>3D</button>
            </div>
          )}

          {auxDeck === 'modes' && (
            <div className="ae-aux-modes">
              <BarrelSelectPopover
                compact
                title={`Blending Mode · ${clip.name}`}
                itemWidth={88}
                items={BLEND_MODES.map((m) => ({ value: m.value, label: m.label }))}
                value={clip.blendMode || 'source-over'}
                onChange={(val) => onUpdateClip({ blendMode: val as Clip['blendMode'] })}
              />
              <button
                type="button"
                className={`ae-layer-switch ${sw?.preserveTransparency ? 'is-on' : ''}`}
                title="Preserve Underlying Transparency (T)"
                onClick={() => onToggleSwitch('preserveTransparency')}
              >T</button>
              <BarrelSelectPopover
                compact
                title={`Track Matte · ${clip.name}`}
                itemWidth={88}
                items={MATTE_MODES.map((m) => ({ value: m.value, label: m.label }))}
                value={clip.trackMatteMode || 'none'}
                onChange={(val) => {
                  const mode = val as NonNullable<Clip['trackMatteMode']>;
                  const fallbackTarget = allClips.find((x) => x.id !== clip.id)?.id ?? null;
                  onSetTrackMatte(mode, clip.trackMatteLayerId ?? fallbackTarget);
                }}
              />
            </div>
          )}

          {auxDeck === 'parent' && (
            <div className="ae-aux-parent">
              <button
                type="button"
                className={`ae-pickwhip ${clip.parentId ? 'is-linked' : ''}`}
                title="Drag Pick-Whip onto any parent layer"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  onPickWhipStart?.(e);
                }}
              >@</button>
              <BarrelSelectPopover
                compact
                title={`Parent Layer Link · ${clip.name}`}
                itemWidth={94}
                items={[
                  { value: '', label: 'None' },
                  ...allClips
                    .filter((other) => other.id !== clip.id)
                    .map((other, idx) => ({
                      value: other.id,
                      label: `${idx + 1}. ${other.name}`,
                    })),
                ]}
                value={clip.parentId || ''}
                onChange={(val) => onSetParent(val || null)}
              />
            </div>
          )}

          {auxDeck === 'timing' && (
            <div className="ae-aux-timing">
              <span title="In Frame">{clip.startFrame}f</span>
              <span title="Out Frame">{clip.startFrame + clip.durationFrames}f</span>
              <span title="Duration Frames">{clip.durationFrames}f</span>
              <button
                type="button"
                className="ae-stretch-btn"
                title="Click to cycle Time Stretch % (100% -> 50% Fast -> 200% Slow -> -100% Reverse)"
                onClick={() => {
                  const order = [100, 50, 200, -100];
                  const cur = clip.timeStretch ?? 100;
                  const idx = order.indexOf(cur);
                  onUpdateClip({ timeStretch: order[(idx + 1) % order.length] });
                }}
              >
                {clip.timeStretch ?? 100}
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
});

interface LayerOutlineSubRowProps {
  clip: Clip;
  sub: VisibleSubRow;
  outlineWidth: number;
  fps: number;
  isSelected: boolean;
  isTransformOpen: boolean;
  isGraphed: boolean;
  editingExpr: boolean;
  exprDraft: string;
  onSelect: () => void;
  onToggleTransformOpen: () => void;
  onResetTransform: () => void;
  onToggleStopwatch: (propKey: string, currentVal: number, altKey: boolean) => void;
  onToggleKeyframeAtCurrent: (propKey: string, currentVal: number) => void;
  onStepPropKeyframe: (propKey: string, dir: -1 | 1) => void;
  onToggleGraphed: (propKey: string) => void;
  onScrubStart: (e: React.PointerEvent, prop: TransformPropSpec, startVal: number) => void;
  onToggleExpr: (propKey: string, existingExpr: string) => void;
  onExprDraftChange: (val: string) => void;
  onExprSubmit: (propKey: string) => void;
}

const LayerOutlinePropSubRow: React.FC<{
  clip: Clip;
  prop: TransformPropSpec;
  outlineWidth: number;
  fps: number;
  isSelected: boolean;
  isGraphed: boolean;
  editingExpr: boolean;
  onSelect: () => void;
  onToggleStopwatch: (propKey: string, currentVal: number, altKey: boolean) => void;
  onToggleKeyframeAtCurrent: (propKey: string, currentVal: number) => void;
  onStepPropKeyframe: (propKey: string, dir: -1 | 1) => void;
  onToggleGraphed: (propKey: string) => void;
  onScrubStart: (e: React.PointerEvent, prop: TransformPropSpec, startVal: number) => void;
  onToggleExpr: (propKey: string, existingExpr: string) => void;
}> = React.memo(({
  clip,
  prop,
  outlineWidth,
  fps,
  isSelected,
  isGraphed,
  editingExpr,
  onSelect,
  onToggleStopwatch,
  onToggleKeyframeAtCurrent,
  onStepPropKeyframe,
  onToggleGraphed,
  onScrubStart,
  onToggleExpr,
}) => {
  const currentFrame = usePlayheadStore((s) => s.currentFrame);
  const kfs = getKeyframesSortedLocal(clip, prop.key);
  const hasStopwatch = kfs.length > 0;
  const atCurrentFrame = kfs.some((k) => k.frame === currentFrame);
  const baseVal = prop.getValue(clip.transform);
  const currentVal = hasStopwatch
    ? TimeDatabaseEngine.evaluateKeyframes(kfs, currentFrame, baseVal, fps)
    : baseVal;
  const expr = clip.expressions?.[prop.key];

  return (
    <div
      className={`ae-outline-cell ae-layer-sub ae-layer-sub--prop ${isSelected ? 'is-selected-sub' : ''} ${editingExpr ? 'is-editing-expr' : ''}`}
      style={{ width: outlineWidth }}
      onClick={onSelect}
    >
      <div className="ae-prop-nav" onClick={(e) => e.stopPropagation()}>
        <button
          type="button"
          className="ae-prop-nav-btn"
          title="Previous Keyframe"
          onClick={() => onStepPropKeyframe(prop.key, -1)}
        >◀</button>
        <button
          type="button"
          className={`ae-prop-nav-btn ${atCurrentFrame ? 'is-kf-here' : ''}`}
          title="Add / Remove Keyframe at Current Time"
          onClick={() => onToggleKeyframeAtCurrent(prop.key, currentVal)}
        >{atCurrentFrame ? '◆' : '◇'}</button>
        <button
          type="button"
          className="ae-prop-nav-btn"
          title="Next Keyframe"
          onClick={() => onStepPropKeyframe(prop.key, 1)}
        >▶</button>
      </div>

      <button
        type="button"
        className={`ae-stopwatch ${hasStopwatch ? 'is-on' : ''}`}
        title="Time-Vary Stopwatch (Click: toggle keyframes · Alt+Click: expression)"
        onClick={(e) => {
          e.stopPropagation();
          onToggleStopwatch(prop.key, currentVal, e.altKey);
        }}
      >⏱</button>

      <button
        type="button"
        className={`ae-graph-inc ${isGraphed ? 'is-on' : ''}`}
        title="Include this property in the Graph Editor set"
        onClick={(e) => {
          e.stopPropagation();
          onToggleGraphed(prop.key);
        }}
      >📈</button>

      <span className="ae-layer-sub-name">{prop.label}</span>

      <button
        type="button"
        className="ae-scrub-val"
        style={{ color: expr ? '#f87171' : undefined }}
        title="Drag horizontally to scrub property value"
        onPointerDown={(e) => {
          e.stopPropagation();
          onScrubStart(e, prop, currentVal);
        }}
      >
        {prop.key === 'scale' && <span className="ae-chain-ico" aria-hidden="true">🔗</span>}
        {prop.formatText(clip.transform, currentVal)}
      </button>

      <button
        type="button"
        className={`ae-expr-btn ${expr ? 'is-on' : ''}`}
        title="Expression Pick-Whip / Edit Expression (=)"
        onClick={(e) => {
          e.stopPropagation();
          onToggleExpr(prop.key, expr || '');
        }}
      >
        @
      </button>
    </div>
  );
});

export const LayerOutlineSubRow: React.FC<LayerOutlineSubRowProps> = React.memo(({
  clip,
  sub,
  outlineWidth,
  fps,
  isSelected,
  isTransformOpen,
  isGraphed,
  editingExpr,
  exprDraft,
  onSelect,
  onToggleTransformOpen,
  onResetTransform,
  onToggleStopwatch,
  onToggleKeyframeAtCurrent,
  onStepPropKeyframe,
  onToggleGraphed,
  onScrubStart,
  onToggleExpr,
  onExprDraftChange,
  onExprSubmit,
}) => {
  if (sub.kind === 'transform-group') {
    return (
      <div
        className={`ae-outline-cell ae-layer-sub ae-layer-sub--group ${isSelected ? 'is-selected-sub' : ''}`}
        style={{ width: outlineWidth }}
        onClick={onSelect}
      >
        <button
          type="button"
          className="ae-layer-caret"
          onClick={(e) => {
            e.stopPropagation();
            onToggleTransformOpen();
          }}
        >
          {isTransformOpen ? '▾' : '▸'}
        </button>
        <span className="ae-layer-sub-name">Transform</span>
        <button
          type="button"
          className="ae-reset-link"
          title="Reset Transform properties"
          onClick={(e) => {
            e.stopPropagation();
            onResetTransform();
          }}
        >
          Reset
        </button>
      </div>
    );
  }

  if (sub.kind === 'expr' && sub.prop) {
    const prop = sub.prop;
    return (
      <form
        className="ae-outline-cell ae-layer-expr-row"
        style={{ width: outlineWidth }}
        onClick={(e) => e.stopPropagation()}
        onSubmit={(e) => {
          e.preventDefault();
          onExprSubmit(prop.key);
        }}
      >
        <input
          type="text"
          className="ae-expr-input"
          value={exprDraft}
          placeholder="e.g. wiggle(2, 18) or Math.sin(time * 2) * 50"
          onChange={(e) => onExprDraftChange(e.target.value)}
        />
        <button type="submit" className="ae-expr-apply">Apply</button>
      </form>
    );
  }

  if (sub.kind === 'prop' && sub.prop) {
    return (
      <LayerOutlinePropSubRow
        clip={clip}
        prop={sub.prop}
        outlineWidth={outlineWidth}
        fps={fps}
        isSelected={isSelected}
        isGraphed={isGraphed}
        editingExpr={editingExpr}
        onSelect={onSelect}
        onToggleStopwatch={onToggleStopwatch}
        onToggleKeyframeAtCurrent={onToggleKeyframeAtCurrent}
        onStepPropKeyframe={onStepPropKeyframe}
        onToggleGraphed={onToggleGraphed}
        onScrubStart={onScrubStart}
        onToggleExpr={onToggleExpr}
      />
    );
  }

  return (
    <div
      className={`ae-outline-cell ae-layer-sub ae-layer-sub--read ${isSelected ? 'is-selected-sub' : ''}`}
      style={{ width: outlineWidth }}
      onClick={onSelect}
    >
      <span className="ae-layer-sub-name">{sub.label}</span>
      <b>
        {sub.kind === 'audio'
          ? `${Math.round((clip.gain ?? 1) * 100)}%`
          : sub.kind === 'text'
            ? (clip.textConfig?.content || '').slice(0, 18)
            : sub.kind === 'effects'
              ? (clip.switches?.effectsEnabled !== false ? 'Active' : 'Muted')
              : ''}
      </b>
    </div>
  );
});

function getKeyframesSortedLocal(clip: Clip, propKey: string) {
  const raw = clip.keyframes?.[propKey];
  if (!raw || raw.length === 0) return [];
  return raw.length > 1 ? [...raw].sort((a, b) => a.frame - b.frame) : raw;
}
