import React from 'react';
import { Icon } from '@/components/Icon.tsx';

/* ── Media Input Node ────────────────────────────────────────────────
   Source node — video + audio outputs.
   ────────────────────────────────────────────────────────────────── */

const MEDIA_FILE = '1_DeepSpace_Main.mov';

export const MediaNode: React.FC = () => {
  return (
    <div className="node" style={{ left: '120px', top: '380px', width: '220px' }}>
      <div className="node-glow-top glow-blue" />
      <div className="node-header">
        <div className="flex items-center gap-2">
          <Icon name="video" size={14} className="text-blue-400" />
          Media Input
        </div>
        <div className="node-dot dot-blue" />
      </div>
      <div className="p-3 pb-4">
        {/* Output ports */}
        <div className="flex flex-col items-end gap-[14px] mb-4 relative mt-2">
          <div className="flex items-center gap-2 text-[10px] text-[#888]">
            video out
            <div className="node-dot dot-blue" />
          </div>
          <div id="port-out-media-v" className="port port-out dot-blue" style={{ top: '8px' }} />

          <div className="flex items-center gap-2 text-[10px] text-[#888]">
            audio out
            <div className="node-dot dot-green" />
          </div>
          <div id="port-out-media-a" className="port port-out dot-green" style={{ top: '32px' }} />
        </div>

        {/* File display */}
        <div className="relative bg-[#111] border border-[#2A2A2A] rounded-lg px-3 py-2 flex items-center justify-between cursor-pointer hover:border-[#444] transition-colors">
          <span className="text-[11px] text-[#CCC] font-mono truncate">{MEDIA_FILE}</span>
          <Icon name="chevron-down" size={12} className="text-[#666]" />
        </div>
      </div>
    </div>
  );
};
