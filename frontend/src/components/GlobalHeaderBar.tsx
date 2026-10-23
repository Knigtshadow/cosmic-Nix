import React from 'react';
import { useStudioStore, StudioWorkspaceMode, AspectRatioPreset } from '@/store/useStudioStore.ts';

/* ── Global Header Bar (Clean, Uncluttered, Spaced Studio Shell) ──────────
   Clean UI/UX:
   - Left: Sleek Cosmic Nix emblem & Studio branding
   - Center: Dedicated Dual-Workspace Toggle [ Crimson Timeline ] | [ Cosmos Nodes ]
   - Right: Compact Aspect Ratio Switcher, Tutorial Help (?), Render CTA, Window controls
   - Unsandwiched: Comfortable 58px height with clean breathing room and zero overlapping.
   ────────────────────────────────────────────────────────────────────────── */

export const GlobalHeaderBar: React.FC = React.memo(() => {
  const {
    workspaceMode,
    setWorkspaceMode,
    activeAspect,
    setActiveAspect,
    setShowRenderModal,
    setShowTutorial,
    setTutorialStep,
  } = useStudioStore();

  const modes: { id: StudioWorkspaceMode; label: string; icon: string }[] = [
    { id: 'crimson', label: 'Crimson Timeline', icon: 'fa-solid fa-film' },
    { id: 'cosmos', label: 'Cosmos Nodes', icon: 'fa-solid fa-atom' },
  ];

  const aspects: { id: AspectRatioPreset; label: string }[] = [
    { id: '16:9', label: '16:9' },
    { id: '9:16', label: '9:16' },
    { id: '1:1', label: '1:1' },
  ];

  return (
    <header
      data-tauri-drag-region
      className="h-[58px] bg-[#0d0f15]/95 backdrop-blur-md border-b border-white/[0.08] flex items-center justify-between px-4 z-50 shrink-0 select-none shadow-sm"
    >
      {/* Left Zone: Sleek Studio Identity */}
      <div className="flex items-center gap-3 shrink-0">
        <div className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500/20 to-sky-500/20 border border-indigo-400/30 flex items-center justify-center text-sky-400 shadow-[0_0_12px_rgba(56,189,248,0.3)]">
            <i className="fa-solid fa-meteor text-sm"></i>
          </div>
          <div className="flex flex-col">
            <div className="flex items-center gap-1.5 leading-none">
              <span className="text-white font-black tracking-wider text-sm font-sans">
                COSMIC NIX
              </span>
              <span className="text-[9px] font-mono font-bold px-1.5 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                v5.0
              </span>
            </div>
            <span className="text-[9px] font-mono text-slate-400 tracking-wider">
              STUDIO EDITION
            </span>
          </div>
        </div>
      </div>

      {/* Center Zone: Clean Dual Workspace Switcher (Never Sandwiched) */}
      <div className="flex items-center justify-center flex-1 max-w-md mx-4">
        <div
          data-tour="workspace-toggle"
          className="flex items-center bg-[#07090e] p-1 rounded-xl border border-white/10 shadow-inner w-full max-w-xs justify-between"
        >
          {modes.map((m) => {
            const active = workspaceMode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => setWorkspaceMode(m.id)}
                className={`flex-1 py-1.5 px-3 rounded-lg text-xs font-semibold transition-all duration-200 flex items-center justify-center gap-2 cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-indigo-500 to-sky-500 text-white shadow-[0_0_15px_rgba(99,102,241,0.45)] font-bold'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <i className={`${m.icon} text-xs`}></i>
                <span className="truncate">{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Zone: Clean Aspect Controls, Help, Render CTA & Window Controls */}
      <div className="flex items-center gap-2.5 shrink-0">
        {/* Aspect Ratio Switcher */}
        <div className="hidden sm:flex items-center bg-[#07090e] p-0.5 rounded-lg border border-white/10">
          {aspects.map((asp) => {
            const active = activeAspect === asp.id;
            return (
              <button
                key={asp.id}
                onClick={() => setActiveAspect(asp.id)}
                className={`px-2 py-1 text-[10px] font-mono font-bold rounded transition-all cursor-pointer ${
                  active
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40 shadow-sm'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {asp.label}
              </button>
            );
          })}
        </div>

        {/* Persistent Help Button (?) */}
        <button
          onClick={() => {
            setTutorialStep(0);
            setShowTutorial(true);
          }}
          title="Interactive Onboarding Tutorial (?)"
          aria-label="Open Guided Tutorial"
          className="w-8 h-8 rounded-lg bg-white/5 border border-white/10 hover:border-sky-400/60 hover:bg-sky-500/10 text-sky-300 hover:text-white font-bold text-xs shadow-sm transition-all flex items-center justify-center cursor-pointer"
        >
          <span>?</span>
        </button>

        {/* Render Suite Modal CTA */}
        <button
          onClick={() => setShowRenderModal(true)}
          className="bg-gradient-to-r from-[#38bdf8] to-[#818cf8] text-slate-950 font-bold px-3 py-1.5 rounded-lg hover:brightness-110 transition-all shadow-[0_0_12px_rgba(56,189,248,0.3)] flex items-center gap-1.5 cursor-pointer text-xs"
        >
          <i className="fa-solid fa-bolt text-xs"></i>
          <span className="hidden md:inline">Export</span>
        </button>

        {/* Frameless Desktop Window Controls */}
        <div className="flex items-center gap-1 pl-1.5 border-l border-white/10 text-slate-400">
          <button
            title="Minimize"
            aria-label="Minimize"
            className="w-7 h-7 rounded hover:bg-white/10 hover:text-white flex items-center justify-center text-xs transition-colors"
          >
            ─
          </button>
          <button
            title="Maximize"
            aria-label="Maximize"
            className="w-7 h-7 rounded hover:bg-white/10 hover:text-white flex items-center justify-center text-xs transition-colors"
          >
            □
          </button>
          <button
            title="Close"
            aria-label="Close"
            className="w-7 h-7 rounded hover:bg-red-500/80 hover:text-white flex items-center justify-center text-xs transition-colors"
          >
            ✕
          </button>
        </div>
      </div>
    </header>
  );
});

GlobalHeaderBar.displayName = 'GlobalHeaderBar';
export default GlobalHeaderBar;
