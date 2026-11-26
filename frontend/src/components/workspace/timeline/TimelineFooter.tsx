import React from 'react';
import HorizontalBarrelWheelPicker from '../ui/HorizontalBarrelWheelPicker';
import { TIMELINE_AUX_DECKS, TimelineAuxDeck } from './types';

interface TimelineFooterProps {
  auxDeck: TimelineAuxDeck;
  lastRenderMs: number;
  online: boolean;
  message: string;
  zoom: number;
  onChangeAuxDeck: (deck: TimelineAuxDeck) => void;
  onToggleSwitchesModes: () => void;
  onZoomChange: (zoom: number) => void;
  onFitComp: () => void;
}

const TimelineFooter: React.FC<TimelineFooterProps> = React.memo(({
  auxDeck,
  lastRenderMs,
  online,
  message,
  zoom,
  onChangeAuxDeck,
  onToggleSwitchesModes,
  onZoomChange,
  onFitComp,
}) => (
  <div className="ae-tl-footer">
    {/* Zone 7 Left: Compact Noir Barrel Wheel Column Deck Switcher + Quick F4 Flip */}
    <div className="ae-tl-footer-left">
      <div className="ae-tl-deck-wheel">
        <HorizontalBarrelWheelPicker<TimelineAuxDeck>
          ariaLabel="Timeline Column Deck"
          items={TIMELINE_AUX_DECKS}
          value={auxDeck}
          height={22}
          itemWidth={62}
          onChange={(_idx, val) => onChangeAuxDeck(val)}
        />
      </div>

      <button
        type="button"
        className="ae-tl-f4-btn"
        title="Quick Flip Switches / Modes (F4)"
        onClick={onToggleSwitchesModes}
      >
        ⇄ F4
      </button>
    </div>

    {/* Zone 7 Center: Live Render Time & Sync Status */}
    <div className="ae-tl-footer-mid">
      <span>
        Frame Render Time: <b>{lastRenderMs}ms</b>
      </span>
      <span className="ae-tl-divider" />
      <span className={online ? 'ae-sync-ok' : 'ae-sync-local'}>
        {message}
      </span>
    </div>

    {/* Zone 7 Right: Mountain Zoom Out — Slider — Mountain Zoom In — Fit */}
    <div className="ae-tl-zoom">
      <button
        type="button"
        className="ae-tl-icon-btn"
        title="Zoom Out (-)"
        onClick={() => onZoomChange(Math.max(0.5, Number((zoom - 0.25).toFixed(2))))}
      >
        ▴
      </button>
      <input
        type="range"
        min={0.5}
        max={6}
        step={0.25}
        value={zoom}
        onChange={(e) => onZoomChange(parseFloat(e.target.value))}
        className="ae-tl-zoom-range"
        title={`Timeline Zoom ${Math.round(zoom * 100)}%`}
      />
      <button
        type="button"
        className="ae-tl-icon-btn"
        title="Zoom In (=)"
        onClick={() => onZoomChange(Math.min(6, Number((zoom + 0.25).toFixed(2))))}
      >
        ▲
      </button>
      <button
        type="button"
        className="ae-tl-fit-btn"
        title="Fit Comp to View (Shift+/)"
        onClick={onFitComp}
      >
        Fit
      </button>
    </div>
  </div>
));

export default TimelineFooter;
