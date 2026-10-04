import React from 'react';
import { Icon } from '@/components/Icon.tsx';

/* ── Transform Node ──────────────────────────────────────────────────
   Transform operations: scale, position, rotation.
   Input + output ports (blue).
   ────────────────────────────────────────────────────────────────── */

export const TransformNode: React.FC = () => {
  return (
    <div className="node" style={{ left: '420px', top: '260px', width: '240px' }}>
      <div className="node-header">
        <div className="flex items-center gap-2">
          <Icon name="move" size={14} className="text-white" />
          Transform
        </div>
      </div>
      <div className="px-1.5 pb-1.5">
        {/* In/Out bar with ports */}
        <div className="bg-[#1C1C1C] border-y border-[#282828] px-3 py-2.5 flex items-center justify-between relative">
          <div className="flex items-center gap-2">
            <div className="node-dot dot-blue" />
            <span className="text-[10px] text-[#888]">in</span>
          </div>
          <div className="flex items-center gap-2">
            <span className="text-[10px] text-[#888]">out</span>
            <div className="node-dot dot-blue" />
          </div>
          <div id="port-in-trans" className="port port-in dot-blue" style={{ top: '50%' }} />
          <div id="port-out-trans" className="port port-out dot-blue" style={{ top: '50%' }} />
        </div>

        {/* Transform controls */}
        <div className="p-3 space-y-3">
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-[#888]">Scale</span>
            <div className="flex items-center gap-2">
              <input type="range" className="w-16 accent-blue-500" value="100" min="0" max="200" />
              <span className="text-[10px] font-mono text-[#CCC] w-8">100%</span>
            </div>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-[#888]">Position</span>
            <span className="text-[10px] font-mono text-[#CCC]">960, 540</span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-[10px] text-[#888]">Rotation</span>
            <span className="text-[10px] font-mono text-[#CCC]">0°</span>
          </div>
        </div>
      </div>
    </div>
  );
};
