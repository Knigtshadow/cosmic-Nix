import React, { useState } from 'react';
import { useAtelierStore } from '../stores/atelierStore.ts';

interface ResponsivePreviewModalProps {
  isOpen: boolean;
  onClose: () => void;
}

export const ResponsivePreviewModal: React.FC<ResponsivePreviewModalProps> = ({ isOpen, onClose }) => {
  const { elements } = useAtelierStore();
  const [activeDevice, setActiveDevice] = useState<'desktop' | 'mobile' | 'square'>('desktop');

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex items-center justify-center p-4">
      <div className="w-full max-w-5xl h-[85vh] bg-[#0b0e15] border border-white/20 rounded-xl flex flex-col shadow-2xl overflow-hidden text-xs">
        {/* Modal Top Bar */}
        <div className="h-12 bg-[#07090e] border-b border-white/10 px-4 flex items-center justify-between shrink-0">
          <div className="flex items-center gap-2">
            <i className="fa-solid fa-mobile-screen-button text-sky-400"></i>
            <span className="font-bold text-white text-sm">Responsive Build &amp; Device Simulator</span>
            <span className="text-[10px] text-slate-400 font-mono">
              Live simulation of saved layout tokens across form factors
            </span>
          </div>

          <div className="flex items-center gap-2">
            {/* Device Switcher */}
            <div className="flex items-center bg-[#0d1017] p-0.5 rounded border border-white/10 font-mono text-[10px]">
              {[
                { id: 'desktop', label: '16:9 Desktop (1920x1080)', icon: 'fa-desktop' },
                { id: 'mobile', label: '9:16 Mobile (390x844)', icon: 'fa-mobile-screen' },
                { id: 'square', label: '1:1 Square (1080x1080)', icon: 'fa-square' },
              ].map((d) => (
                <button
                  key={d.id}
                  onClick={() => setActiveDevice(d.id as any)}
                  className={`px-3 py-1 rounded flex items-center gap-1.5 transition-all cursor-pointer ${
                    activeDevice === d.id
                      ? 'bg-sky-500/20 text-sky-300 border border-sky-400/40 font-bold'
                      : 'text-slate-400 hover:text-white'
                  }`}
                >
                  <i className={`fa-solid ${d.icon} text-[9px]`}></i>
                  <span>{d.label}</span>
                </button>
              ))}
            </div>

            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white cursor-pointer px-2 text-sm"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Viewport Simulation Area */}
        <div className="flex-1 bg-[#05070a] p-6 flex items-center justify-center overflow-auto">
          {activeDevice === 'desktop' && (
            <div
              style={{ width: '880px', height: '495px' }}
              className="bg-[#0b0d13] border border-white/20 rounded-lg shadow-2xl relative overflow-hidden flex flex-col"
            >
              {/* Header simulation */}
              <div className="h-6 bg-[#07090e] border-b border-white/10 px-3 flex items-center justify-between">
                <span className="text-[9px] font-bold text-white tracking-wider">COSMIC NIX DESKTOP</span>
                <span className="text-[8px] text-indigo-400 font-mono">16:9 4K SUITE</span>
              </div>
              {/* Main 3-column body */}
              <div className="flex-1 flex min-h-0">
                <div className="w-36 bg-[#0e121a] border-r border-white/10 p-2 text-[8px] text-slate-400 font-mono">
                  Bin (Assets)
                </div>
                <div className="flex-1 bg-[#05070a] flex items-center justify-center text-slate-500 font-mono text-[9px]">
                  4K Program Monitor (Scaled)
                </div>
                <div className="w-44 bg-[#0e121a] border-l border-white/10 p-2 text-[8px] text-slate-400 font-mono">
                  Inspector (Modifiers)
                </div>
              </div>
              {/* Timeline simulation */}
              <div className="h-28 bg-[#0a0d14] border-t border-white/10 p-2 text-[8px] text-slate-400 font-mono flex flex-col justify-between">
                <span>Crimson Timeline &amp; C++ Bezier Stream</span>
                <div className="h-3 bg-sky-500/20 rounded border border-sky-400/30 flex items-center px-1">
                  <div className="w-12 h-1 bg-sky-400 rounded-full" />
                </div>
              </div>
            </div>
          )}

          {activeDevice === 'mobile' && (
            <div
              style={{ width: '320px', height: '580px' }}
              className="bg-[#080a0f] border-2 border-slate-700 rounded-[32px] shadow-2xl relative overflow-hidden flex flex-col p-2"
            >
              <div className="h-5 flex items-center justify-center">
                <div className="w-20 h-3 bg-slate-800 rounded-full" />
              </div>
              <div className="flex-1 bg-[#0d111a] rounded-2xl p-3 flex flex-col justify-between mt-1 text-[9px] text-slate-300 font-mono">
                <div className="space-y-1">
                  <div className="font-bold text-sky-400 text-[10px]">COSMIC REMOTE</div>
                  <div className="text-[8px] text-slate-400">Scrubbing &amp; Color Control</div>
                </div>
                <div className="w-36 h-36 mx-auto rounded-full border-4 border-indigo-500/40 flex items-center justify-center text-slate-400 text-[10px]">
                  JOG WHEEL
                </div>
                <div className="h-9 bg-indigo-600 rounded-xl flex items-center justify-center font-bold text-white">
                  PLAY / PAUSE
                </div>
              </div>
            </div>
          )}

          {activeDevice === 'square' && (
            <div
              style={{ width: '480px', height: '480px' }}
              className="bg-[#0b0d13] border border-white/20 rounded-lg shadow-2xl relative overflow-hidden flex flex-col"
            >
              <div className="h-6 bg-[#07090e] border-b border-white/10 px-3 flex items-center justify-between">
                <span className="text-[9px] font-bold text-white">1:1 SQUARE CAROUSEL</span>
                <span className="text-[8px] text-emerald-400 font-mono">1080×1080</span>
              </div>
              <div className="flex-1 bg-[#05070a] flex items-center justify-center text-slate-500 font-mono text-[9px]">
                Square Feed Preview
              </div>
              <div className="h-20 bg-[#0a0d14] border-t border-white/10 p-2 text-[8px] text-slate-400 font-mono">
                Compact Transport &amp; Markers
              </div>
            </div>
          )}
        </div>

        {/* Footer info */}
        <div className="h-10 bg-[#07090e] border-t border-white/10 px-4 flex items-center justify-between font-mono text-[10px] text-slate-400 shrink-0">
          <span>Target Elements in Canvas: {elements.length}</span>
          <button
            onClick={onClose}
            className="px-4 py-1 rounded bg-white/10 text-white hover:bg-white/20 cursor-pointer font-sans"
          >
            Close Simulator
          </button>
        </div>
      </div>
    </div>
  );
};
