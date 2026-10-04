import React, { useState } from 'react';
import { useWorkspaceStore, frameToTimecode } from '@/stores/workspaceStore.ts';
import { Icon } from '@/components/Icon.tsx';

/* ── Preview Node ───────────────────────────────────────────────────
   The final output node in the Cosmic workspace.
   Shows a video/image preview with transport overlay.
   ────────────────────────────────────────────────────────────────── */

const PREVIEW_IMAGE = 'https://images.unsplash.com/photo-1462331940025-496dfbfc7564?q=80&w=1000&auto=format&fit=crop';

export const PreviewNode: React.FC = () => {
  const { currentFrame, isPlaying, playbackRate, setIsPlaying } = useWorkspaceStore();
  const tc = frameToTimecode(currentFrame, playbackRate);
  const fps = playbackRate;

  return (
    <div className="node" style={{ left: '1140px', top: '220px', width: '340px' }}>
      <div className="node-glow-top glow-white" />
      <div className="node-header" style={{ borderBottom: '1px solid #222' }}>
        <div className="flex items-center gap-2">
          <Icon name="monitor-play" size={14} className="text-white" />
          Output Preview
        </div>
        <div className="flex gap-2">
          <Icon name="maximize-2" size={12} className="text-[#666] hover:text-white cursor-pointer" />
        </div>
      </div>

      <div className="p-3">
        {/* Port */}
        <div className="flex items-center gap-2 text-[10px] text-[#888] mb-3 relative ml-2">
          <div className="node-dot dot-white" />
          stream
          <div id="port-in-preview" className="port port-in dot-white" style={{ top: '50%' }} />
        </div>

        {/* Preview image */}
        <div className="bg-[#000] rounded-xl overflow-hidden aspect-video relative mb-1 border border-[#222] shadow-[0_0_30px_rgba(255,255,255,0.05)]">
          <img src={PREVIEW_IMAGE} className="w-full h-full object-cover opacity-80" alt="Preview" />
          <div className="absolute bottom-0 left-0 right-0 p-4 bg-gradient-to-t from-black/90 to-transparent">
            <div className="text-xl font-bold text-white tracking-widest drop-shadow-md">DEEP SPACE SUITE</div>
            <div className="text-[10px] font-mono text-blue-300 mt-1" id="preview-subtitle">
              {isPlaying ? 'Playing...' : 'Ready'}
            </div>
          </div>
        </div>

        {/* Playback toolbar */}
        <div className="border-t border-[#222] p-2 bg-[#141414] rounded-b-2xl flex justify-between items-center">
          <span className="font-mono text-[9px] text-[#666]">Fit 100%</span>
          <div className="flex gap-4">
            <button className="hover:text-white transition" onClick={() => {}}>
              <Icon name="skip-back" size={14} className="text-[#888]" />
            </button>
            <button
              className="hover:text-blue-400 transition fill-current"
              onClick={() => setIsPlaying(!isPlaying)}
            >
              <Icon name={isPlaying ? 'pause' : 'play'} size={14} className="text-white" />
            </button>
            <button className="hover:text-white transition" onClick={() => {}}>
              <Icon name="skip-forward" size={14} className="text-[#888]" />
            </button>
          </div>
          <span className="font-mono text-[10px] text-blue-400">{tc}</span>
        </div>
      </div>
    </div>
  );
};
