import React from 'react';
import { useStudioStore, StudioWorkspaceMode, AspectRatioPreset } from '@/store/useStudioStore.ts';

/* ── Global Header Bar (Ultra-Compact 34px Studio Shell) ─────────────────
   Refined Pro Desktop Proportions:
   - 34px height with crisp 10px typography and micro-icons
   - Left: Sleek Cosmic Nix emblem & Studio branding
   - Center: Dedicated Dual-Workspace Toggle [ Crimson Timeline ] | [ Cosmos Nodes ]
   - Right: Aspect Ratio Switcher, Settings (⚙), Tutorial (?), Export CTA, Window controls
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
    setShowSettingsModal,
    setShowPrototypeTester,
    prototypes,
  } = useStudioStore();

  const routedCount = prototypes.filter((p) => p.status === 'routed').length;

  const modes: { id: StudioWorkspaceMode; label: string; icon: string }[] = [
    { id: 'crimson', label: 'Crimson Timeline', icon: 'fa-solid fa-film' },
    { id: 'cosmos', label: 'Cosmos Nodes', icon: 'fa-solid fa-atom' },
  ];

  const handleMinimize = () => {
    (window as unknown as { electronAPI?: { minimize: () => void } }).electronAPI?.minimize();
  };
  const handleMaximize = () => {
    (window as unknown as { electronAPI?: { maximize: () => void } }).electronAPI?.maximize();
  };
  const handleClose = () => {
    (window as unknown as { electronAPI?: { close: () => void } }).electronAPI?.close();
  };

  const aspects: { id: AspectRatioPreset; label: string }[] = [
    { id: '16:9', label: '16:9' },
    { id: '9:16', label: '9:16' },
    { id: '1:1', label: '1:1' },
  ];

  return (
    <header
      data-tauri-drag-region
      className="h-[34px] bg-[#0b0d13]/95 backdrop-blur-md border-b border-white/[0.07] flex items-center justify-between px-2.5 z-50 shrink-0 select-none"
    >
      {/* Left Zone: Compact Studio Identity */}
      <div className="flex items-center gap-2 shrink-0">
        <div className="w-5 h-5 rounded bg-gradient-to-br from-indigo-500/25 to-sky-500/25 border border-indigo-400/30 flex items-center justify-center text-sky-400">
          <i className="fa-solid fa-meteor text-[10px]"></i>
        </div>
        <div className="flex items-center gap-1.5 leading-none">
          <span className="text-white font-bold tracking-wider text-[11px] font-sans">
            COSMIC NIX
          </span>
          <span className="text-[8px] font-mono font-bold px-1 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
            v5.0
          </span>
        </div>
      </div>

      {/* Center Zone: Compact Dual/Triple Workspace Switcher */}
      <div className="flex items-center justify-center flex-1 max-w-sm mx-3">
        <div
          data-tour="workspace-toggle"
          className="flex items-center bg-[#06080c] p-0.5 rounded-md border border-white/10 w-full max-w-[270px] justify-between"
        >
          {modes.map((m) => {
            const active = workspaceMode === m.id;
            return (
              <button
                key={m.id}
                onClick={() => setWorkspaceMode(m.id)}
                className={`flex-1 py-0.5 px-2 rounded text-[10px] font-semibold transition-all duration-150 flex items-center justify-center gap-1 cursor-pointer ${
                  active
                    ? 'bg-gradient-to-r from-indigo-500 to-sky-500 text-white shadow-[0_0_8px_rgba(99,102,241,0.35)] font-bold'
                    : 'text-slate-400 hover:text-white hover:bg-white/5'
                }`}
              >
                <i className={`${m.icon} text-[9px]`}></i>
                <span className="truncate">{m.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {/* Right Zone: Aspect Controls, Settings, Help, Export CTA & Window Controls */}
      <div className="flex items-center gap-1.5 shrink-0">
        <div className="hidden sm:flex items-center bg-[#06080c] p-0.5 rounded border border-white/10">
          {aspects.map((asp) => {
            const active = activeAspect === asp.id;
            return (
              <button
                key={asp.id}
                onClick={() => setActiveAspect(asp.id)}
                className={`px-1.5 py-0.5 text-[8px] font-mono font-bold rounded transition-all cursor-pointer ${
                  active
                    ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40'
                    : 'text-slate-400 hover:text-white'
                }`}
              >
                {asp.label}
              </button>
            );
          })}
        </div>

        <button
          onClick={() => setShowPrototypeTester(true)}
          title="Open Prototype Tester Lab & Auto-Router to Main Project"
          aria-label="Open Prototype Tester Lab"
          className="px-2 h-6 rounded bg-emerald-500/15 border border-emerald-400/40 hover:bg-emerald-500/25 text-emerald-300 hover:text-white font-semibold text-[10px] flex items-center gap-1 cursor-pointer transition-all"
        >
          <i className="fa-solid fa-flask-vial text-[9px] text-emerald-400"></i>
          <span className="hidden sm:inline">Prototype Lab</span>
          <span className="px-1 rounded bg-emerald-500/25 text-[8px] font-mono text-emerald-200">
            {routedCount}/{prototypes.length}
          </span>
        </button>

        <button
          onClick={() => setShowSettingsModal(true)}
          title="Studio & Layout Settings (⚙)"
          aria-label="Open Studio Settings"
          className="w-6 h-6 rounded bg-white/5 border border-white/10 hover:border-indigo-400/50 text-slate-300 hover:text-white text-[10px] flex items-center justify-center cursor-pointer"
        >
          <i className="fa-solid fa-gear text-[10px]"></i>
        </button>

        <button
          onClick={() => {
            setTutorialStep(0);
            setShowTutorial(true);
          }}
          title="Interactive Onboarding Tutorial (?)"
          aria-label="Open Guided Tutorial"
          className="w-6 h-6 rounded bg-white/5 border border-white/10 hover:border-sky-400/50 text-sky-300 hover:text-white font-bold text-[10px] flex items-center justify-center cursor-pointer"
        >
          <span>?</span>
        </button>

        <button
          onClick={() => setShowRenderModal(true)}
          className="bg-gradient-to-r from-[#38bdf8] to-[#818cf8] text-slate-950 font-bold px-2 py-0.5 rounded hover:brightness-110 transition-all flex items-center gap-1 cursor-pointer text-[10px]"
        >
          <i className="fa-solid fa-bolt text-[9px]"></i>
          <span className="hidden md:inline">Export</span>
        </button>

        <div className="flex items-center gap-0.5 pl-1 border-l border-white/10 text-slate-400">
          <button
            onClick={handleMinimize}
            title="Minimize"
            aria-label="Minimize"
            className="w-5 h-5 rounded hover:bg-white/10 hover:text-white flex items-center justify-center text-[9px] cursor-pointer"
          >
            ─
          </button>
          <button
            onClick={handleMaximize}
            title="Maximize"
            aria-label="Maximize"
            className="w-5 h-5 rounded hover:bg-white/10 hover:text-white flex items-center justify-center text-[9px] cursor-pointer"
          >
            □
          </button>
          <button
            onClick={handleClose}
            title="Close"
            aria-label="Close"
            className="w-5 h-5 rounded hover:bg-red-500/80 hover:text-white flex items-center justify-center text-[9px] cursor-pointer"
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
