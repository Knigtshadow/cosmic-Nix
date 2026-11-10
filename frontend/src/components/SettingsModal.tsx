import React, { useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore.ts';

/* ── Cosmic Nix Studio Settings & Layout Controls Modal ───────────────────
   Zero React Error #300: Standalone React.memo component
   ────────────────────────────────────────────────────────────────────────── */

export const SettingsModal: React.FC = React.memo(() => {
  const {
    showSettingsModal,
    setShowSettingsModal,
    cosmosZoom,
    setCosmosZoom,
    resetCosmosView,
    showMicroLodBadges,
    setShowMicroLodBadges,
    starfieldDensity,
    setStarfieldDensity,
    snapToGrid,
    setSnapToGrid,
  } = useStudioStore();

  const [activeTab, setActiveTab] = useState<'canvas' | 'shortcuts'>('canvas');

  if (!showSettingsModal) return null;

  return (
    <div className="fixed inset-0 z-[120] bg-black/75 backdrop-blur-md flex items-center justify-center p-4 select-none">
      <div className="phoenix-panel w-full max-w-lg bg-[#0d0f15]/95 border border-indigo-500/40 rounded-2xl shadow-2xl overflow-hidden flex flex-col">
        {/* Header */}
        <div className="flex items-center justify-between px-5 py-3.5 border-b border-white/[0.08] bg-[#07090e]/60">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-lg bg-indigo-500/20 border border-indigo-400/30 flex items-center justify-center text-indigo-300">
              <i className="fa-solid fa-gear text-xs"></i>
            </div>
            <div>
              <h3 className="text-white font-bold text-xs">Studio Layout &amp; Preferences</h3>
              <p className="text-[10px] text-slate-400 font-mono">Cosmic Nix Phoenix v5.0 Engine</p>
            </div>
          </div>
          <button
            onClick={() => setShowSettingsModal(false)}
            className="w-7 h-7 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center text-xs transition-colors cursor-pointer"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-white/[0.08] bg-black/20 px-5 pt-2 gap-2 text-xs">
          <button
            onClick={() => setActiveTab('canvas')}
            className={`pb-2 px-2 font-semibold text-xs transition-colors cursor-pointer border-b-2 ${
              activeTab === 'canvas'
                ? 'border-indigo-400 text-indigo-300 font-bold'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <i className="fa-solid fa-desktop mr-1.5 text-[11px]"></i>
            Canvas &amp; Viewport
          </button>
          <button
            onClick={() => setActiveTab('shortcuts')}
            className={`pb-2 px-2 font-semibold text-xs transition-colors cursor-pointer border-b-2 ${
              activeTab === 'shortcuts'
                ? 'border-indigo-400 text-indigo-300 font-bold'
                : 'border-transparent text-slate-400 hover:text-white'
            }`}
          >
            <i className="fa-solid fa-keyboard mr-1.5 text-[11px]"></i>
            Shortcuts &amp; Controls
          </button>
        </div>

        {/* Tab Body */}
        <div className="p-5 space-y-4 max-h-[440px] overflow-y-auto custom-scrollbar text-xs">
          {activeTab === 'canvas' ? (
            <div className="space-y-4">
              {/* Zoom Setting */}
              <div className="bg-[#121622]/60 border border-white/[0.06] rounded-xl p-3.5 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-white">Cosmos Canvas Zoom</span>
                  <span className="font-mono text-sky-400 font-bold">
                    {Math.round(cosmosZoom * 100)}%
                  </span>
                </div>
                <div className="flex items-center gap-3">
                  <span className="text-[10px] text-slate-400 font-mono">25%</span>
                  <input
                    type="range"
                    min="25"
                    max="200"
                    value={Math.round(cosmosZoom * 100)}
                    onChange={(e) => setCosmosZoom(Number(e.target.value) / 100)}
                    className="flex-1 accent-indigo-400 cursor-pointer"
                  />
                  <span className="text-[10px] text-slate-400 font-mono">200%</span>
                  <button
                    onClick={resetCosmosView}
                    className="px-2.5 py-1 rounded bg-white/5 border border-white/10 text-[10px] font-mono text-slate-300 hover:text-white hover:bg-white/10 cursor-pointer"
                  >
                    Reset (85%)
                  </button>
                </div>
              </div>

              {/* Node Micro-LOD Badges Toggle */}
              <div className="bg-[#121622]/60 border border-white/[0.06] rounded-xl p-3.5 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-white">Show Micro-LOD Stage Chains</div>
                  <div className="text-[10px] text-slate-400">
                    Displays reorderable modifier stage pills inside every node card.
                  </div>
                </div>
                <button
                  onClick={() => setShowMicroLodBadges(!showMicroLodBadges)}
                  className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                    showMicroLodBadges ? 'bg-indigo-500' : 'bg-slate-700'
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white absolute top-1 transition-transform ${
                      showMicroLodBadges ? 'left-6' : 'left-1'
                    }`}
                  />
                </button>
              </div>

              {/* Starfield Particle Density */}
              <div className="bg-[#121622]/60 border border-white/[0.06] rounded-xl p-3.5 space-y-2">
                <div className="flex justify-between items-center">
                  <span className="font-semibold text-white">Starfield Particle Density</span>
                  <span className="text-[10px] text-indigo-300 font-mono uppercase">
                    {starfieldDensity}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {[
                    { id: 'high', label: '15,000 Stars (Default)' },
                    { id: 'low', label: '5,000 Stars (Eco)' },
                    { id: 'off', label: 'Disabled (Clean)' },
                  ].map((d) => (
                    <button
                      key={d.id}
                      onClick={() => setStarfieldDensity(d.id as any)}
                      className={`py-1.5 px-2 rounded-lg text-[10px] font-mono border transition-all cursor-pointer ${
                        starfieldDensity === d.id
                          ? 'bg-indigo-500/20 border-indigo-400 text-indigo-300 font-bold'
                          : 'bg-black/30 border-white/5 text-slate-400 hover:text-white'
                      }`}
                    >
                      {d.label}
                    </button>
                  ))}
                </div>
              </div>

              {/* Snap to Grid */}
              <div className="bg-[#121622]/60 border border-white/[0.06] rounded-xl p-3.5 flex items-center justify-between">
                <div>
                  <div className="font-semibold text-white">Snap Nodes to Grid</div>
                  <div className="text-[10px] text-slate-400">
                    Snaps node positions to clean 20px grid intervals when dragging.
                  </div>
                </div>
                <button
                  onClick={() => setSnapToGrid(!snapToGrid)}
                  className={`w-11 h-6 rounded-full transition-colors relative cursor-pointer ${
                    snapToGrid ? 'bg-indigo-500' : 'bg-slate-700'
                  }`}
                >
                  <div
                    className={`w-4 h-4 rounded-full bg-white absolute top-1 transition-transform ${
                      snapToGrid ? 'left-6' : 'left-1'
                    }`}
                  />
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="text-[10px] font-mono uppercase text-indigo-300 tracking-wider">
                Cosmos Canvas &amp; Timeline Shortcuts
              </div>
              <div className="divide-y divide-white/[0.06] bg-[#121622]/60 border border-white/[0.06] rounded-xl overflow-hidden">
                {[
                  { key: 'Middle Mouse Drag', desc: 'Pan canvas freely in any direction' },
                  { key: 'Space + Left Drag', desc: 'Pan canvas (DCC standard)' },
                  { key: 'Mouse Wheel', desc: 'Zoom canvas centered on mouse pointer' },
                  { key: '+ / -', desc: 'Zoom in / out incrementally' },
                  { key: '0', desc: 'Reset zoom to 85% and center canvas' },
                  { key: 'Shift + Space', desc: 'Open fuzzy node search command palette' },
                  { key: 'V', desc: 'Timeline Selection tool' },
                  { key: 'B', desc: 'Timeline Razor / Split clip tool' },
                  { key: 'R', desc: 'Ripple Trim tool' },
                  { key: 'Del / Backspace', desc: 'Delete active clip' },
                  { key: 'Esc', desc: 'Dismiss active dialog or drawer' },
                ].map((item) => (
                  <div key={item.key} className="flex items-center justify-between px-3.5 py-2">
                    <span className="text-slate-300 text-[11px]">{item.desc}</span>
                    <kbd className="px-2 py-0.5 rounded bg-black/50 border border-white/10 text-[10px] font-mono text-sky-300 shadow-sm">
                      {item.key}
                    </kbd>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="flex justify-end items-center px-5 py-3 border-t border-white/[0.08] bg-[#07090e]/60">
          <button
            onClick={() => setShowSettingsModal(false)}
            className="px-4 py-1.5 rounded-lg bg-indigo-500 hover:bg-indigo-400 text-white font-bold text-xs transition-colors cursor-pointer shadow-sm"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
});
SettingsModal.displayName = 'SettingsModal';
