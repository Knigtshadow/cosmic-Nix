import React, { useCallback } from 'react';
import { useWorkspaceStore, frameToTimecode } from '@/stores/workspaceStore';
import { Icon } from './Icon';

/* ── Icon helper ────────────────────────────────────────────────────
   Lazy-loads Lucide icons from the CDN'd window.lucide.
   Only renders once the icon is available.
   ────────────────────────────────────────────────────────────────── */

export function Icon({ name, size = 14, className = '' }: { name: string; size?: number; className?: string }) {
  const [Cmp, setCmp] = React.useState<React.ComponentType<{ size?: number; className?: string }> | null>(null);
  React.useEffect(() => {
    const lucide = (window as any)?.lucide;
    if (lucide?.icons[name]) setCmp(() => lucide.icons[name]);
  }, [name]);
  return Cmp ? <Cmp size={size} className={className} /> : null;
}

/* ── TopBar ──────────────────────────────────────────────────────────
   Fixed top bar: logo | menu pills | render dropdown | workspace
   toggle (Cosmic/Crimson) | Gemini Copilot button.
   Matches the design file's top bar exactly.
   ────────────────────────────────────────────────────────────────── */

const WORKSPACE_LABELS = {
  cosmic: { title: 'Cosmic Nodes', dot: 'bg-blue-400 shadow-[0_0_8px_#60A5FA]', activeClass: 'bg-[#2A2A2A] text-white font-bold' },
  crimson: { title: 'Crimson Panels', dot: 'bg-[#444]', activeClass: 'text-[#888] hover:text-white font-medium' },
};

export const TopBar: React.FC = () => {
  const {
    activeWorkspace,
    setActiveWorkspace,
    setActiveModal,
    timelineMode,
    setTimelineMode,
    currentFrame,
    playbackRate,
    frameToTimecode,
  } = useWorkspaceStore();

  const tc = frameToTimecode(useWorkspaceStore.getState().currentFrame, playbackRate);

  return (
    <div className="fixed top-0 left-0 right-0 h-16 flex items-center justify-between px-4 z-[100] pointer-events-none">
      {/* Left: logo + menu pills */}
      <div className="flex items-center gap-4 pointer-events-auto">
        {/* App Logo */}
        <div className="w-8 h-8 rounded-full flex items-center justify-center cursor-pointer hover:opacity-80 transition"
          onClick={() => setActiveModal && setActiveModal('storyboard')}>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none">
            <path d="M12 2L2 22H22L12 2Z" stroke="#FFF" strokeWidth="2" strokeLinejoin="round"/>
            <circle cx="12" cy="14" r="3" fill="#60A5FA"/>
          </svg>
        </div>

        {/* Menu pills: File / Edit / Composition / AI */}
        <div className="flex bg-[#161616] rounded-xl border border-[#282828] p-1 shadow-lg">
          {['File', 'Edit', 'Composition', 'AI'].map(item => (
            <button key={item} className="px-3 py-1.5 rounded-lg text-[11px] font-medium text-[#BBB] hover:text-white hover:bg-[#222] transition-colors">
              {item}
            </button>
          ))}
        </div>

        {/* Render button + resolution dropdown */}
        <div className="flex items-center gap-3 pointer-events-auto">
          <div className="flex items-center bg-[#161616] rounded-xl border border-[#282828] overflow-hidden shadow-lg">
            <button className="px-3 py-1.5 hover:bg-[#222] border-r border-[#282828] text-[#4ADE80] flex items-center gap-1 text-[11px] font-bold"
              onClick={() => setActiveModal('export')}>
              <Icon name="play-circle" size={14} /> Render
            </button>
            <button className="px-3 py-1.5 text-[11px] font-medium hover:bg-[#222] flex items-center gap-1.5 text-[#BBB]">
              1080p <Icon name="chevron-down" size={12} />
            </button>
          </div>

          {/* Workspace Toggle: Cosmic Nodes ↔ Crimson Panels */}
          <div className="flex items-center bg-[#161616] rounded-xl border border-[#282828] overflow-hidden shadow-lg">
            <button
              className={`px-4 py-1.5 rounded-lg text-[11px] flex items-center gap-2 transition-all ${activeWorkspace === 'cosmic' ? WORKSPACE_LABELS.cosmic.activeClass : ''}`}
              onClick={() => setActiveWorkspace('cosmic')}
            >
              <div className={`w-2 h-2 rounded-full ${WORKSPACE_LABELS.cosmic.dot}`}></div>
              Cosmic Nodes
            </button>
            <button
              className={`px-4 py-1.5 rounded-lg text-[11px] flex items-center gap-2 transition-all ${activeWorkspace === 'crimson' ? WORKSPACE_LABELS.crimson.activeClass : ''}`}
              onClick={() => setActiveWorkspace('crimson')}
            >
              <div className={`w-2 h-2 rounded-full ${WORKSPACE_LABELS.crimson.dot}`}></div>
              Crimson Panels
            </button>
          </div>

          {/* Gemini Copilot button */}
          <button className="btn btn-primary px-4 font-semibold shadow-lg"
            onClick={() => setActiveModal('storyboard')}>
            <Icon name="sparkles" size={14} /> Gemini Copilot
          </button>
        </div>
      </div>

      {/* Right: timeline mode + timecode */}
      <div className="flex items-center gap-3 pointer-events-auto">
        {/* Timeline mode selector (AE / Premiere / Resolve) */}
        <div className="flex bg-[#161616] rounded-lg border border-[#282828] p-0.5 shadow-lg">
          {(['ae', 'premiere', 'resolve'] as const).map(mode => (
            <button key={mode}
              className={`px-3 py-1 rounded text-[10px] font-medium transition ${timelineMode === mode ? 'text-white bg-[#2A2A2A]' : 'text-[#777] hover:text-white'}`}
              onClick={() => setTimelineMode(mode)}>
              {mode === 'ae' ? 'AE' : mode === 'premiere' ? 'PR' : 'DR'}
            </button>
          ))}
        </div>

        {/* Timecode display */}
        <div className="font-mono text-[11px] text-[#60A5FA] bg-[#111] border border-[#2A2A2A] rounded-lg px-3 py-1.5 font-medium tracking-wider">
          {tc}
        </div>
      </div>
    </div>
  );
};
