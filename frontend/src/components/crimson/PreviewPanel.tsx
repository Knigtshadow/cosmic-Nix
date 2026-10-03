import React from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { Icon } from '@/components/Icon.tsx';

/* ── Preview Panel ─────────────────────────────────────────────────────
   Center of Crimson workspace.
   Video preview with transport overlay.
   ────────────────────────────────────────────────────────────────── */

const PREVIEW_IMAGE = 'https://images.unsplash.com/photo-1543722530-d2c3201371e7?q=80&w=1400&auto=format&fit=crop';

export const PreviewPanel: React.FC = () => {
  const { currentFrame, isPlaying, playbackRate, setIsPlaying } = useWorkspaceStore();

  return (
    <div className="preview-panel flex-1 flex flex-col relative overflow-hidden">
      {/* Preview area */}
      <div className="preview-area flex-1 relative bg-[#000] flex items-center justify-center overflow-hidden">
        <img
          src={PREVIEW_IMAGE}
          alt="Preview output"
          className="max-w-full max-h-full object-contain opacity-95"
          style={{ filter: 'contrast(1.1) saturate(1.2)' }}
        />

        {/* Playback overlay */}
        {isPlaying && (
          <div className="absolute top-2 left-2 bg-red-500/90 text-white text-[9px] font-bold px-2 py-0.5 rounded flex items-center gap-1">
            <div className="w-1.5 h-1.5 bg-white rounded-full animate-pulse" />
            RECORDING
          </div>
        )}

        {/* Center play button if not playing */}
        {!isPlaying && (
          <button
            className="absolute inset-0 m-auto w-12 h-12 bg-[#1C1C1C]/80 border border-[#333] rounded-xl flex items-center justify-center hover:bg-[#252525] transition-all hover:scale-105"
            onClick={() => setIsPlaying(true)}
          >
            <Icon name="play" size={18} className="text-white" />
          </button>
        )}

        {/* Time indicator */}
        <div className="absolute bottom-2 right-2 bg-[#1C1C1C]/80 border border-[#333] px-2 py-0.5 rounded text-[9px] font-mono text-blue-400">
          {`${currentFrame} / 3600`}
        </div>
      </div>

      {/* Transport controls at bottom of preview */}
      <div className="transport-bar flex items-center justify-between" style={{ height: '48px' }}>
        <div className="flex gap-1">
          <button className="btn btn-sm">
            <Icon name="skip-back" size={12} />
          </button>
          <button
            className="btn btn-primary w-8 h-8 rounded-full flex items-center justify-center p-0"
            onClick={() => setIsPlaying(!isPlaying)}
          >
            <Icon name={isPlaying ? 'pause' : 'play'} size={14} />
          </button>
          <button className="btn btn-sm">
            <Icon name="skip-forward" size={12} />
          </button>
          <button className="btn btn-sm ml-2">
            <Icon name="rotate-ccw" size={12} />
          </button>
        </div>

        <div className="flex gap-2 items-center">
          <span className="text-[9px] font-mono text-[#777]">
            {currentFrame > 0 ? `${currentFrame * playbackRate} / 86400` : '0 / 86400'}
          </span>
          <button className="btn btn-sm">
            <Icon name={isPlaying ? 'volume-2' : 'volume-x'} size={12} />
          </button>
          <button className="btn btn-sm">
            <Icon name="maximize-2" size={12} />
          </button>
        </div>
      </div>
    </div>
  );
};
