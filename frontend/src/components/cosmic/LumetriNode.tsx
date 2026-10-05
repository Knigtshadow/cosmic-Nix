import React, { useState } from 'react';
import { Icon } from '@/components/Icon.tsx';

/* ── Lumetri Color Grade Node ─────────────────────────────────────────
   Color correction effect node with preset buttons.
   Input (blue) → Output (blue).
   ────────────────────────────────────────────────────────────────── */

const PRESETS = [
  { name: 'None', color: '#444' },
  { name: 'Teal & Orange', color: '#0EA5E9' },
  { name: 'Tungsten', color: '#F97316' },
  { name: 'Daylight', color: '#38BDF8' },
  { name: 'Deep Space', color: '#A78BFA' },
  { name: 'Noir', color: '#000' },
];

export const LumetriNode: React.FC = () => {
  const [activePreset, setActivePreset] = useState(PRESETS[4].name);

  return (
    <div className="node" style={{ left: '760px', top: '240px', width: '280px' }}>
      <div className="node-glow-top glow-purple" />
      <div className="node-header">
        <div className="flex items-center gap-2">
          <Icon name="droplet" size={14} className="text-purple-400" />
          Lumetri Grade
        </div>
      </div>
      <div className="px-1.5 pb-1.5">
        {/* In/Out bar */}
        <div className="bg-[#1C1C1C] border-y border-[#282828] px-3 py-2.5 flex items-center justify-between relative">
          <div className="flex items-center gap-2">
            <div className="node-dot dot-purple" />
            <span className="text-[10px] text-[#888]">in</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-[#888]">out</span>
            <div className="node-dot dot-purple" />
          </div>
          <div id="port-in-fx" className="port port-in dot-purple" style={{ top: '50%' }} />
          <div id="port-out-fx" className="port port-out dot-purple" style={{ top: '50%' }} />
        </div>

        {/* Color wheels */}
        <div className="p-3">
          <div className="flex gap-2 mb-2">
            <div className="flex-1 flex flex-col items-center">
              <div className="w-4 h-4 rounded-full bg-[#A78BFA] shadow-[0_0_8px_rgba(167,139,250,0.5)]" />
              <span className="text-[8px] text-[#777] mt-0.5">Shadows</span>
            </div>
            <div className="flex-1 flex flex-col items-center">
              <div className="w-4 h-4 rounded-full bg-[#0EA5E9]" />
              <span className="text-[8px] text-[#777] mt-0.5">Midtones</span>
            </div>
            <div className="flex-1 flex flex-col items-center">
              <div className="w-4 h-4 rounded-full bg-[#F97316] rounded-sm" />
              <span className="text-[8px] text-[#777] mt-0.5">Highlights</span>
            </div>
          </div>

          {/* Preset buttons */}
          <div className="grid grid-cols-3 gap-1">
            {PRESETS.map((preset) => (
              <button
                key={preset.name}
                className={`preset-btn ${activePreset === preset.name ? 'active' : ''}`}
                onClick={() => setActivePreset(preset.name)}
              >
                <span
                  className="w-1.5 h-1.5 rounded-full inline-block mr-1"
                  style={{ backgroundColor: preset.color }}
                />
                <span className="text-[8px]">{preset.name}</span>
              </button>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};
