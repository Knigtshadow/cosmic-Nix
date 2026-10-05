import React, { useState } from 'react';
import { Icon } from '@/components/Icon.tsx';

/* ── Main Composition Node ─────────────────────────────────────────────
   Merges video + audio into a single comp output.
   Inputs: video (from Lumetri), audio (from Media)
   Output: data (to Preview)
   ────────────────────────────────────────────────────────────────── */

const COMP_SHOTS = ['Shot 1', 'Shot 2', 'Shot 3', 'Shot 4', 'Shot 5'];

export const CompNode: React.FC = () => {
  const [selectedShot, setSelectedShot] = useState(COMP_SHOTS[0]);

  return (
    <div className="node" style={{ left: '1000px', top: '360px', width: '300px' }}>
      <div className="node-glow-top glow-red" />
      <div className="node-header">
        <div className="flex items-center gap-2">
          <Icon name="layers" size={14} className="text-red-400" />
          Main Comp
        </div>
        <div className="node-dot dot-red" />
      </div>

      <div className="px-1.5 pb-1.5">
        {/* Input ports */}
        <div className="bg-[#1C1C1C] border-y border-[#282828] px-3 py-2.5 relative">
          <div className="flex justify-between">
            <div className="flex items-center gap-2">
              <div className="node-dot dot-blue" />
              <span className="text-[10px] text-[#888]">video in</span>
            </div>
            <div className="flex items-center gap-2">
              <div className="node-dot dot-green" />
              <span className="text-[10px] text-[#888]">audio in</span>
            </div>
          </div>
          <div id="port-in-comp-v1" className="port port-in dot-blue" style={{ top: '12px' }} />
          <div id="port-in-comp-a" className="port port-in dot-green" style={{ top: '12px' }} />
        </div>

        {/* Output port */}
        <div className="border-b border-[#282828] px-3 py-2.5 relative">
          <div className="flex items-center justify-end gap-2">
            <span className="text-[10px] text-[#888]">stream out</span>
            <div className="node-dot dot-white" />
          </div>
          <div id="port-out-comp" className="port port-out dot-white" style={{ top: '50%' }} />
        </div>

        {/* Content */}
        <div className="p-3 space-y-2">
          <div>
            <span className="text-[9px] text-[#777] block mb-1">Active Shot</span>
            <select
              className="pro-input text-[10px] text-[#CCC] w-full"
              value={selectedShot}
              onChange={(e) => setSelectedShot(e.target.value)}
            >
              {COMP_SHOTS.map((shot) => (
                <option key={shot} value={shot}>{shot}</option>
              ))}
            </select>
          </div>

          <div className="grid grid-cols-3 gap-1">
            {COMP_SHOTS.map((shot) => (
              <button
                key={shot}
                className={`text-[8px] py-1 rounded ${
                  selectedShot === shot
                    ? 'bg-red-500/20 text-red-400 border border-red-500/50'
                    : 'bg-[#1C1C1C] text-[#777] border border-[#282828] hover:bg-[#252525]'
                }`}
                onClick={() => setSelectedShot(shot)}
              >
                {shot}
              </button>
            ))}
          </div>

          <div className="flex justify-between items-center text-[9px]">
            <span className="text-[#777]">Resolution</span>
            <span className="text-[#AAA]">3840×2160</span>
          </div>
          <div className="flex justify-between items-center text-[9px]">
            <span className="text-[#777]">Frame Rate</span>
            <span className="text-[#AAA]">24 fps</span>
          </div>
          <div className="flex justify-between items-center text-[9px]">
            <span className="text-[#777]">Duration</span>
            <span className="text-[#AAA]">00:02:30</span>
          </div>
        </div>
      </div>
    </div>
  );
};
