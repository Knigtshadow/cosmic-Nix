import React, { useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import type { TextAnimatorConfig } from '@/types/core';
import HorizontalBarrelWheelPicker from '../ui/HorizontalBarrelWheelPicker';

const FONTS = [
  'Inter, system-ui, sans-serif',
  '"Space Grotesk", sans-serif',
  '"JetBrains Mono", monospace',
  'Georgia, serif',
  '"Cairo", sans-serif',
  'Impact, sans-serif',
];

const DEFAULT_TEXT: TextAnimatorConfig = {
  content: 'COSMIC NIX TEXT',
  fontFamily: 'Inter, system-ui, sans-serif',
  fontSize: 54,
  fontWeight: 700,
  color: '#ffffff',
  tracking: 2,
  leading: 1.15,
  extrude3D: false,
  direction: 'ltr',
  rangeStartPct: 0,
  rangeEndPct: 100,
  rangeOffsetPct: 0,
  offsetY: 0,
};

const AeCharacterPanelInner: React.FC = () => {
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const updateClip = useStudioStore((s) => s.updateClip);
  const addGeneratedLayer = useStudioStore((s) => s.addGeneratedLayer);

  const selected = clips.find((c) => c.id === selectedClipId) ?? null;
  const textLayer = selected?.type === 'text' ? selected : clips.find((c) => c.type === 'text') ?? null;
  const tc = textLayer?.textConfig ?? DEFAULT_TEXT;

  const patchText = (patch: Partial<TextAnimatorConfig>) => {
    if (!textLayer) return;
    updateClip(textLayer.id, { textConfig: { ...tc, ...patch } });
  };

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Character · {textLayer ? textLayer.name : 'No Text Layer'}</div>

      {!textLayer ? (
        <div className="ae-fx-card">
          <div className="noir-empty-hint">No text layer in composition yet.</div>
          <button type="button" className="ae-mini-btn is-primary" style={{ width: '100%' }} onClick={() => addGeneratedLayer('text', usePlayheadStore.getState().currentFrame)}>
            + New Text Layer
          </button>
        </div>
      ) : (
        <>
          <div className="ae-fx-card">
            <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Typeface &amp; Text</div>
            <input className="noir-input" value={tc.content} onChange={(e) => patchText({ content: e.target.value })} placeholder="Layer text…" />
            <div className="ae-panel-field" style={{ marginTop: 8 }}>
              <span>Font Family</span>
              <HorizontalBarrelWheelPicker
                ariaLabel="Font Family"
                items={FONTS.map((f) => ({ value: f, label: f.split(',')[0].replace(/"/g, '') }))}
                value={tc.fontFamily}
                height={26}
                itemWidth={88}
                onChange={(_idx, val) => patchText({ fontFamily: val })}
              />
            </div>
            <div className="ae-panel-field" style={{ marginTop: 8 }}>
              <span>Weight</span>
              <HorizontalBarrelWheelPicker<number>
                ariaLabel="Font Weight"
                items={[300, 400, 500, 600, 700, 800, 900].map((w) => ({ value: w, label: String(w) }))}
                value={tc.fontWeight}
                height={26}
                itemWidth={68}
                onChange={(_idx, val) => patchText({ fontWeight: val })}
              />
            </div>
            <label className="ae-panel-field" style={{ marginTop: 8 }}>
              <span>Fill Color</span>
              <input type="color" className="ae-color-wide" value={tc.color} onChange={(e) => patchText({ color: e.target.value })} />
            </label>
          </div>

          <div className="ae-fx-card">
            <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Metrics</div>
            <label className="ae-panel-field">
              <span>Font Size ({tc.fontSize}px)</span>
              <input type="range" className="noir-slider" min={12} max={220} value={tc.fontSize} onChange={(e) => patchText({ fontSize: Number(e.target.value) })} />
            </label>
            <label className="ae-panel-field">
              <span>Tracking ({tc.tracking})</span>
              <input type="range" className="noir-slider" min={-20} max={80} value={tc.tracking} onChange={(e) => patchText({ tracking: Number(e.target.value) })} />
            </label>
            <label className="ae-panel-field">
              <span>Leading ({tc.leading.toFixed(2)})</span>
              <input type="range" className="noir-slider" min={0.7} max={2.5} step={0.05} value={tc.leading} onChange={(e) => patchText({ leading: Number(e.target.value) })} />
            </label>
            <div className="ae-check-row">
              <label><input type="checkbox" checked={tc.extrude3D} onChange={(e) => patchText({ extrude3D: e.target.checked })} /> 3D Extrude</label>
            </div>
          </div>
        </>
      )}
    </div>
  );
};

export const AeCharacterPanel = React.memo(AeCharacterPanelInner);

export const AeParagraphPanel: React.FC = () => {
  const clips = useStudioStore((s) => s.clips);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const updateClip = useStudioStore((s) => s.updateClip);
  const selected = clips.find((c) => c.id === selectedClipId) ?? clips.find((c) => c.type === 'text') ?? null;

  const justify = selected?.textConfig?.textAlign ?? 'center';
  const indentLeft = selected?.textConfig?.indentLeft ?? 0;
  const spaceBefore = selected?.textConfig?.spaceBefore ?? 0;
  const dir = selected?.textConfig?.direction ?? 'ltr';

  const patchParagraph = (patch: Partial<NonNullable<NonNullable<typeof selected>['textConfig']>>) => {
    if (!selected?.textConfig) return;
    updateClip(selected.id, { textConfig: { ...selected.textConfig, ...patch } });
  };

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Paragraph</div>
      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Alignment &amp; Direction</div>
        <div className="ae-grid-4">
          {(['left', 'center', 'right', 'full'] as const).map((a) => (
            <button key={a} type="button" className={`ae-mini-btn ${justify === a ? 'is-active' : ''}`} onClick={() => patchParagraph({ textAlign: a })}>
              {a.toUpperCase()}
            </button>
          ))}
        </div>
        <div className="ae-grid-2" style={{ marginTop: 8 }}>
          {(['ltr', 'rtl'] as const).map((d) => (
            <button
              key={d}
              type="button"
              className={`ae-mini-btn ${dir === d ? 'is-active' : ''}`}
              onClick={() => patchParagraph({ direction: d })}
            >
              {d.toUpperCase()}
            </button>
          ))}
        </div>
        <label className="ae-panel-field" style={{ marginTop: 10 }}>
          <span>Left Margin ({indentLeft}px)</span>
          <input type="range" className="noir-slider" min={0} max={240} value={indentLeft} onChange={(e) => patchParagraph({ indentLeft: Number(e.target.value) })} />
        </label>
        <label className="ae-panel-field">
          <span>Space Before ({spaceBefore}px)</span>
          <input type="range" className="noir-slider" min={0} max={120} value={spaceBefore} onChange={(e) => patchParagraph({ spaceBefore: Number(e.target.value) })} />
        </label>
      </div>
    </div>
  );
};

export const AeAlignPanel: React.FC = () => {
  const clips = useStudioStore((s) => s.clips);
  const composition = useStudioStore((s) => s.composition);
  const selectedClipId = useStudioStore((s) => s.selectedClipId);
  const updateClipTransform = useStudioStore((s) => s.updateClipTransform);
  const selected = clips.find((c) => c.id === selectedClipId) ?? null;

  const [alignTo, setAlignTo] = useState<'Composition' | 'Selection'>('Composition');
  const [status, setStatus] = useState('Align or distribute layers cleanly.');

  const alignSelected = (axis: 'left' | 'cx' | 'right' | 'top' | 'cy' | 'bottom') => {
    if (!selected) return;
    /* Align target: composition center/edges, or the bounds of all visual layers. */
    let left = -composition.width * 0.35;
    let right = composition.width * 0.35;
    let top = -composition.height * 0.35;
    let bottom = composition.height * 0.35;
    if (alignTo === 'Selection') {
      const visual = clips.filter((c) => c.type !== 'audio');
      if (visual.length) {
        left = Math.min(...visual.map((c) => c.transform.position[0]));
        right = Math.max(...visual.map((c) => c.transform.position[0]));
        top = Math.min(...visual.map((c) => c.transform.position[1]));
        bottom = Math.max(...visual.map((c) => c.transform.position[1]));
      }
    }
    const cx = (left + right) / 2;
    const cy = (top + bottom) / 2;
    const cur = selected.transform.position;
    let next: [number, number, number] = [cur[0], cur[1], cur[2]];
    if (axis === 'left') next = [left, cur[1], cur[2]];
    if (axis === 'cx') next = [cx, cur[1], cur[2]];
    if (axis === 'right') next = [right, cur[1], cur[2]];
    if (axis === 'top') next = [cur[0], top, cur[2]];
    if (axis === 'cy') next = [cur[0], cy, cur[2]];
    if (axis === 'bottom') next = [cur[0], bottom, cur[2]];
    updateClipTransform(selected.id, { position: next });
    setStatus(`Aligned ${selected.name} (${axis.toUpperCase()} to ${alignTo}).`);
  };

  const distributeAll = (dir: 'h' | 'v') => {
    const visual = clips.filter((c) => c.type !== 'audio');
    if (visual.length < 2) return;
    visual.forEach((c, idx) => {
      const frac = idx / Math.max(1, visual.length - 1) - 0.5;
      const cur = c.transform.position;
      const next: [number, number, number] =
        dir === 'h'
          ? [Math.round(frac * composition.width * 0.6), cur[1], cur[2]]
          : [cur[0], Math.round(frac * composition.height * 0.6), cur[2]];
      updateClipTransform(c.id, { position: next });
    });
    setStatus(`Distributed ${visual.length} layers ${dir === 'h' ? 'horizontally' : 'vertically'}.`);
  };

  return (
    <div className="noir-side-scroll">
      <div className="noir-side-title">Align &amp; Distribute</div>
      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Align Layers To</div>
        <HorizontalBarrelWheelPicker
          ariaLabel="Align Layers To"
          items={['Composition', 'Selection']}
          value={alignTo}
          height={26}
          itemWidth={94}
          onChange={(_idx, val) => setAlignTo(val as 'Composition' | 'Selection')}
        />
        <div className="ae-align-grid" style={{ marginTop: 10 }}>
          <button type="button" disabled={!selected} className="ae-mini-btn" onClick={() => alignSelected('left')}>◧ Left</button>
          <button type="button" disabled={!selected} className="ae-mini-btn" onClick={() => alignSelected('cx')}>◫ Center X</button>
          <button type="button" disabled={!selected} className="ae-mini-btn" onClick={() => alignSelected('right')}>◨ Right</button>
          <button type="button" disabled={!selected} className="ae-mini-btn" onClick={() => alignSelected('top')}>⊤ Top</button>
          <button type="button" disabled={!selected} className="ae-mini-btn" onClick={() => alignSelected('cy')}>⊟ Center Y</button>
          <button type="button" disabled={!selected} className="ae-mini-btn" onClick={() => alignSelected('bottom')}>⊥ Bottom</button>
        </div>
      </div>

      <div className="ae-fx-card">
        <div className="ae-fx-card-head"><span className="ae-fx-card-dot" />Distribute</div>
        <div className="ae-grid-2">
          <button type="button" className="ae-mini-btn" onClick={() => distributeAll('h')}>Distribute Horiz</button>
          <button type="button" className="ae-mini-btn" onClick={() => distributeAll('v')}>Distribute Vert</button>
        </div>
      </div>
      <div className="ae-panel-status">{status}</div>
    </div>
  );
};
