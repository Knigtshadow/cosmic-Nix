import React from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { Icon } from '@/components/Icon';

/* ── Inspector Panel ───────────────────────────────────────────────────
   Right sidebar in Crimson workspace with 6 tabs:
   Properties | Effects | Controls | Masks | Compositing | Animation
   Matches the design file's #inspector structure exactly.
   ────────────────────────────────────────────────────────────────── */

export type InspectorTab = 'properties' | 'effects' | 'controls' | 'masks' | 'compositing' | 'animation';

const INSPECTOR_TABS: { id: InspectorTab; label: string; icon: string }[] = [
  { id: 'properties', label: 'Properties', icon: 'sliders' },
  { id: 'effects', label: 'Effects', icon: 'wand-2' },
  { id: 'controls', label: 'Controls', icon: 'mouse-pointer-click' },
  { id: 'masks', label: 'Masks', icon: 'square-dashed' },
  { id: 'compositing', label: 'Compositing', icon: 'layers' },
  { id: 'animation', label: 'Animation', icon: 'keyframes' },
];

const PROPERTY_ROWS = [
  { name: 'Position', value: '[480, 270]', editable: true },
  { name: 'Scale', value: '100%', editable: true },
  { name: 'Rotation', value: '0°', editable: true },
  { name: 'Opacity', value: '100%', editable: true },
];

const EFFECTS = [
  { name: 'Lumetri Color', active: true, icon: 'droplet' },
  { name: 'Gaussian Blur', active: true, icon: 'wind' },
  { name: 'Sharpen', active: false, icon: 'zap' },
  { name: 'Add', active: true, icon: 'plus' },
];

const KEYFRAMES = [{ percent: 0, value: 0 }, { percent: 100, value: 100 }];

export const InspectorPanel: React.FC = () => {
  const { activeInspectorTab, setActiveInspectorTab } = useWorkspaceStore();

  return (
    <div className="inspector-panel" style={{ width: '320px' }}>
      {/* Tab header */}
      <div className="panel-header flex" style={{ height: '32px' }}>
        {INSPECTOR_TABS.map((tab) => (
          <button
            key={tab.id}
            className={`inspector-view ${activeInspectorTab === tab.id ? 'active' : ''}`}
            onClick={() => setActiveInspectorTab(tab.id)}
            title={tab.label}
          >
            <Icon name={tab.icon} size={12} className="mb-0.5" />
            <span className="text-[8px] leading-tight">{tab.label}</span>
          </button>
        ))}
      </div>

      {/* Tab content — scrollable */}
      <div className="inspector-scroll flex-1 overflow-y-auto">
        {activeInspectorTab === 'properties' && (
          <div className="property-groups">
            <div className="property-group">
              <div className="property-heading">
                <span className="text-[9px] font-bold text-[#777] uppercase">TRANSFORM</span>
              </div>
              {PROPERTY_ROWS.map((prop) => (
                <div key={prop.name} className="property-row">
                  <span className="prop-label text-[10px] text-[#888]">{prop.name}</span>
                  <input
                    type={prop.editable ? 'text' : 'text'}
                    readOnly
                    value={prop.value}
                    className="prop-input text-[9px] text-right text-[#CCC]"
                  />
                </div>
              ))}
            </div>

            <div className="property-group">
              <div className="property-heading">
                <span className="text-[9px] font-bold text-[#777] uppercase">SOURCE</span>
              </div>
              <div className="property-row">
                <span className="prop-label text-[10px] text-[#888]">Resolution</span>
                <span className="prop-value text-[10px] text-[#CCC]">3840×2160</span>
              </div>
              <div className="property-row">
                <span className="prop-label text-[10px] text-[#888]">Duration</span>
                <span className="prop-value text-[10px] text-[#CCC]">00:00:15:00</span>
              </div>
              <div className="property-row">
                <span className="prop-label text-[10px] text-[#888]">FPS</span>
                <span className="prop-value text-[10px] text-[#CCC]">24</span>
              </div>
            </div>
          </div>
        )}

        {activeInspectorTab === 'effects' && (
          <div className="effect-list">
            {EFFECTS.map((effect) => (
              <div key={effect.name} className="effect-item flex items-center justify-between px-2 py-1.5 cursor-pointer hover:bg-[#222222] rounded-sm">
                <div className="flex items-center gap-2">
                  <Icon name={effect.icon} size={11} className={effect.active ? 'text-blue-400' : 'text-[#666]'} />
                  <span className="text-[10px] text-[#AAA]">{effect.name}</span>
                </div>
                <div
                  className={`effect-toggle w-3 h-3 rounded-full ${effect.active ? 'bg-blue-500' : 'bg-[#444]'}`}
                />
              </div>
            ))}
            <div className="px-2 pt-2 border-t border-[#222]">
              <button className="btn btn-accent w-full text-[9px]">
                <Icon name="plus" size={10} /> Add Effect
              </button>
            </div>
          </div>
        )}

        {activeInspectorTab === 'controls' && (
          <div className="controls-view">
            <div className="px-2 py-2 space-y-3">
              <div>
                <span className="text-[9px] text-[#777] block mb-1">Master</span>
                <input type="range" className="w-full accent-blue-500" min="0" max="100" defaultValue="80" />
              </div>
              <div>
                <span className="text-[9px] text-[#777] block mb-1">Motion Blur</span>
                <div className="flex gap-1">
                  <button className="btn btn-sm flex-1 text-[8px]">On</button>
                  <button className="btn btn-sm flex-1 text-[8px]">Off</button>
                </div>
              </div>
              <div>
                <span className="text-[9px] text-[#777] block mb-1">Quality</span>
                <div className="flex gap-1">
                  <button className="btn btn-sm flex-1 text-[8px]">Draft</button>
                  <button className="btn btn-sm flex-1 text-[8px]">Best</button>
                </div>
              </div>
            </div>
          </div>
        )}

        {activeInspectorTab === 'masks' && (
          <div className="masks-view p-2">
            <div className="text-[9px] text-[#777] mb-2">No masks on selected layer</div>
            <button className="btn btn-sm">
              <Icon name="plus" size={10} /> New Mask
            </button>
          </div>
        )}

        {activeInspectorTab === 'compositing' && (
          <div className="compositing-view p-2 space-y-3">
            <div className="flex gap-1">
              <button className="btn btn-sm flex-1 text-[8px]">Add</button>
              <button className="btn btn-sm flex-1 text-[8px]">Alpha</button>
              <button className="btn btn-sm flex-1 text-[8px]">Luma</button>
            </div>
            <div className="flex gap-1">
              <button className="btn btn-sm flex-1 text-[8px]">Normal</button>
              <button className="btn btn-sm flex-1 text-[8px]">Multiply</button>
              <button className="btn btn-sm flex-1 text-[8px]">Screen</button>
            </div>
          </div>
        )}

        {activeInspectorTab === 'animation' && (
          <div className="animation-view p-2">
            <div className="space-y-2">
              {KEYFRAMES.map((kf, i) => (
                <div key={i} className="key-row flex items-center justify-between px-1">
                  <div className="flex items-center gap-1">
                    <div className="kf-diamond w-2 h-2 bg-blue-500 rounded-sm relative" />
                    <span className="text-[9px] text-[#888]">{kf.percent}%</span>
                  </div>
                  <span className="text-[9px] text-[#AAA]">{kf.value}</span>
                  <button className="btn btn-sm text-[7px]">
                    <Icon name="trash-2" size={8} />
                  </button>
                </div>
              ))}
              <button className="btn btn-sm w-full text-[8px]">
                <Icon name="plus" size={10} /> Add Keyframe
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
};
