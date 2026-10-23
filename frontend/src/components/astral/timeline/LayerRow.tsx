import React from 'react';
import { useWorkspaceStore, type LayerInfo } from '@/stores/workspaceStore.ts';
import { useAnimationStore, type LayerSwitches } from '@/stores/animationStore.ts';

interface LayerRowProps {
  layer: LayerInfo;
  index: number;
  isSelected: boolean;
  isExpanded: boolean;
  onToggleExpand: () => void;
  onSelect: () => void;
}

const LAYER_TYPE_ICONS: Record<string, string> = {
  camera: 'fa-solid fa-camera',
  light: 'fa-solid fa-lightbulb',
  text: 'fa-solid fa-font',
  shape: 'fa-solid fa-shapes',
  adjustment: 'fa-solid fa-sliders',
  video: 'fa-solid fa-film',
  audio: 'fa-solid fa-volume-high',
  null: 'fa-solid fa-crosshairs',
};

const BLEND_MODES = ['Normal', 'Dissolve', 'Multiply', 'Screen', 'Overlay', 'Add', 'Darken', 'Lighten'];

export const LayerRow: React.FC<LayerRowProps> = ({
  layer,
  index,
  isSelected,
  isExpanded,
  onToggleExpand,
  onSelect,
}) => {
  const { layersList } = useWorkspaceStore();
  const { switches, setLayerSwitch, properties } = useAnimationStore();

  const sw: LayerSwitches = switches[layer.id] || {
    visible: true,
    solo: false,
    locked: false,
    shy: false,
    is3D: false,
    motionBlur: false,
    blendMode: 'Normal',
    parentId: null,
    labelColor: '#38bdf8',
  };

  const layerAnimatedProps = properties[layer.id] || {};
  const animatedPropKeys = Object.keys(layerAnimatedProps);
  const icon = LAYER_TYPE_ICONS[layer.type] || 'fa-solid fa-layer-group';

  return (
    <div className="ast-layer-group">
      {/* ── Main Layer Switch Row ──────────────────────────────────── */}
      <div
        className={`ast-layer-row ${isSelected ? 'is-selected' : ''}`}
        onClick={onSelect}
      >
        {/* Visibility (Eye) */}
        <button
          className={`ast-sw-btn ${sw.visible ? 'is-active' : 'is-off'}`}
          onClick={(e) => {
            e.stopPropagation();
            setLayerSwitch(layer.id, { visible: !sw.visible });
          }}
          title={sw.visible ? 'Hide layer' : 'Show layer'}
        >
          <i className={`fa-solid ${sw.visible ? 'fa-eye' : 'fa-eye-slash'}`} />
        </button>

        {/* Solo (S) */}
        <button
          className={`ast-sw-btn ast-solo-btn ${sw.solo ? 'is-soloed' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            setLayerSwitch(layer.id, { solo: !sw.solo });
          }}
          title="Solo layer"
        >
          S
        </button>

        {/* Lock */}
        <button
          className={`ast-sw-btn ${sw.locked ? 'is-locked' : 'is-off'}`}
          onClick={(e) => {
            e.stopPropagation();
            setLayerSwitch(layer.id, { locked: !sw.locked });
          }}
          title={sw.locked ? 'Unlock layer' : 'Lock layer'}
        >
          <i className={`fa-solid ${sw.locked ? 'fa-lock' : 'fa-lock-open'}`} />
        </button>

        {/* Layer Color Label */}
        <span
          className="ast-label-pill"
          style={{ backgroundColor: sw.labelColor }}
          title="Layer label color"
        />

        {/* Layer Number & Hierarchy Arrow */}
        <span className="ast-col-num">{index + 1}</span>

        <button
          className="ast-expand-btn"
          onClick={(e) => {
            e.stopPropagation();
            onToggleExpand();
          }}
          title="Show / hide animated properties"
        >
          <i className={`fa-solid fa-chevron-${isExpanded ? 'down' : 'right'}`} />
        </button>

        {/* Layer Icon & Name */}
        <div className="ast-layer-identity" title={layer.name}>
          <i className={`${icon} ast-type-icon`} />
          <span className="ast-name-text">{layer.name}</span>
        </div>

        {/* 3D Layer Cube Switch */}
        <button
          className={`ast-sw-btn ast-3d-btn ${sw.is3D ? 'is-3d-active' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            setLayerSwitch(layer.id, { is3D: !sw.is3D });
          }}
          title="Toggle 3D Layer"
        >
          <i className="fa-solid fa-cube" />
        </button>

        {/* Motion Blur Switch */}
        <button
          className={`ast-sw-btn ast-mb-btn ${sw.motionBlur ? 'is-mb-active' : ''}`}
          onClick={(e) => {
            e.stopPropagation();
            setLayerSwitch(layer.id, { motionBlur: !sw.motionBlur });
          }}
          title="Toggle Motion Blur"
        >
          <i className="fa-solid fa-wind" />
        </button>

        {/* Blend Mode Dropdown */}
        <select
          className="ast-sw-select ast-blend-select"
          value={sw.blendMode}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => setLayerSwitch(layer.id, { blendMode: e.target.value })}
          title="Blend Mode"
        >
          {BLEND_MODES.map((bm) => (
            <option key={bm} value={bm}>
              {bm}
            </option>
          ))}
        </select>

        {/* Parent & Link Pickwhip Dropdown */}
        <select
          className="ast-sw-select ast-parent-select"
          value={sw.parentId ?? ''}
          onClick={(e) => e.stopPropagation()}
          onChange={(e) => {
            const val = e.target.value ? Number(e.target.value) : null;
            setLayerSwitch(layer.id, { parentId: val });
          }}
          title="Parent & Link Pickwhip"
        >
          <option value="">None</option>
          {layersList
            .filter((l) => l.id !== layer.id)
            .map((other, idx) => (
              <option key={other.id} value={other.id}>
                {idx + 1}. {other.name.slice(0, 16)}
              </option>
            ))}
        </select>
      </div>

      {/* ── Sub-rows: Animated Properties ─────────────────────────── */}
      {isExpanded && animatedPropKeys.length > 0 && (
        <div className="ast-subprops-list">
          {animatedPropKeys.map((propPath) => {
            const prop = layerAnimatedProps[propPath];
            return (
              <div key={propPath} className="ast-subprop-row">
                <span className="ast-subprop-indent" />
                <i className="fa-regular fa-clock ast-subprop-clock is-armed" />
                <span className="ast-subprop-name">{prop.name}</span>
                <span className="ast-subprop-count">({prop.keyframes.length} keys)</span>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
};
