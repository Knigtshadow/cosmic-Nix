import React, { useState } from 'react';
import { useAtelierStore, AtelierElement } from '../stores/atelierStore.ts';

export const ComponentPalette: React.FC = () => {
  const {
    elements,
    selectedElementId,
    selectElement,
    addElement,
    duplicateElement,
    deleteElement,
    reorderElement,
    clearCanvas,
  } = useAtelierStore();

  const [activeTab, setActiveTab] = useState<'layers' | 'components' | 'frames'>('layers');

  // Preset component factories
  const handleInsertPreset = (name: string, type: AtelierElement['type'], w: number, h: number, fill: string) => {
    const id = addElement(type);
    useAtelierStore.getState().updateElement(id, {
      name,
      width: w,
      height: h,
      fill,
    });
  };

  return (
    <aside className="w-60 bg-[#090c12] border-r border-white/[0.08] flex flex-col shrink-0 min-h-0 text-xs select-none">
      {/* Tab Switcher */}
      <div className="h-8 border-b border-white/[0.08] flex items-center bg-[#06080d] shrink-0 text-[10px] font-semibold">
        <button
          onClick={() => setActiveTab('layers')}
          className={`flex-1 h-full border-b-2 flex items-center justify-center gap-1 cursor-pointer transition-all ${
            activeTab === 'layers'
              ? 'border-sky-400 text-white font-bold bg-white/5'
              : 'border-transparent text-slate-400 hover:text-white'
          }`}
        >
          <i className="fa-solid fa-layer-group text-[9px]"></i>
          <span>Layers ({elements.length})</span>
        </button>

        <button
          onClick={() => setActiveTab('components')}
          className={`flex-1 h-full border-b-2 flex items-center justify-center gap-1 cursor-pointer transition-all ${
            activeTab === 'components'
              ? 'border-indigo-400 text-white font-bold bg-white/5'
              : 'border-transparent text-slate-400 hover:text-white'
          }`}
        >
          <i className="fa-solid fa-cubes text-[9px]"></i>
          <span>Library</span>
        </button>

        <button
          onClick={() => setActiveTab('frames')}
          className={`flex-1 h-full border-b-2 flex items-center justify-center gap-1 cursor-pointer transition-all ${
            activeTab === 'frames'
              ? 'border-emerald-400 text-white font-bold bg-white/5'
              : 'border-transparent text-slate-400 hover:text-white'
          }`}
        >
          <i className="fa-solid fa-crop-simple text-[9px]"></i>
          <span>Frames</span>
        </button>
      </div>

      {/* Tab 1: Layers Hierarchy */}
      {activeTab === 'layers' && (
        <div className="flex-1 flex flex-col min-h-0">
          <div className="px-3 py-1.5 border-b border-white/5 flex items-center justify-between text-[9px] font-mono uppercase text-slate-500">
            <span>Element Tree</span>
            <button
              onClick={clearCanvas}
              title="Clear Canvas"
              className="hover:text-rose-400 text-slate-600 transition-colors cursor-pointer"
            >
              <i className="fa-solid fa-trash-can mr-1"></i>Clear
            </button>
          </div>

          <div className="flex-1 overflow-y-auto divide-y divide-white/[0.04] font-mono text-[10px]">
            {elements.length === 0 ? (
              <div className="p-4 text-center text-slate-500 text-[10px]">
                Canvas is empty. Add a frame or select a template to start designing.
              </div>
            ) : (
              elements.map((el) => {
                const isSelected = el.id === selectedElementId;
                return (
                  <div
                    key={el.id}
                    onClick={() => selectElement(el.id)}
                    className={`px-3 py-1.5 flex items-center justify-between transition-all cursor-pointer ${
                      isSelected
                        ? 'bg-sky-500/20 text-white border-l-2 border-sky-400'
                        : 'text-slate-400 hover:bg-white/5 hover:text-slate-200'
                    }`}
                  >
                    <div className="flex items-center gap-2 truncate">
                      <span className="text-[9px] text-indigo-400 w-3 text-center">
                        {el.type === 'frame'
                          ? '▢'
                          : el.type === 'button'
                          ? '🔘'
                          : el.type === 'text'
                          ? 'T'
                          : el.type === 'waveform'
                          ? '〰'
                          : '❖'}
                      </span>
                      <span className="truncate">{el.name}</span>
                    </div>

                    <div className="flex items-center gap-1.5 text-[9px] text-slate-500">
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          reorderElement(el.id, 'up');
                        }}
                        title="Bring Forward"
                        className="hover:text-white cursor-pointer"
                      >
                        <i className="fa-solid fa-chevron-up text-[7px]"></i>
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          reorderElement(el.id, 'down');
                        }}
                        title="Send Backward"
                        className="hover:text-white cursor-pointer"
                      >
                        <i className="fa-solid fa-chevron-down text-[7px]"></i>
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          duplicateElement(el.id);
                        }}
                        title="Duplicate"
                        className="hover:text-white cursor-pointer"
                      >
                        <i className="fa-solid fa-clone text-[8px]"></i>
                      </button>
                      <button
                        onClick={(e) => {
                          e.stopPropagation();
                          deleteElement(el.id);
                        }}
                        title="Delete"
                        className="hover:text-rose-400 cursor-pointer"
                      >
                        <i className="fa-solid fa-xmark text-[8px]"></i>
                      </button>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        </div>
      )}

      {/* Tab 2: Cosmic UI Component Library */}
      {activeTab === 'components' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3 font-mono text-[10px]">
          <span className="text-slate-500 uppercase tracking-wider text-[9px] font-bold block">
            Cosmic Nix Primitives
          </span>

          <div className="space-y-1.5">
            {[
              { name: '4K Monitor Canvas', type: 'frame', w: 800, h: 450, fill: '#05070a', icon: 'fa-tv' },
              { name: 'Layer Row Track (22px)', type: 'waveform', w: 600, h: 22, fill: '#141a26', icon: 'fa-bars' },
              { name: 'Timeline Ruler Header (28px)', type: 'frame', w: 800, h: 28, fill: '#0c0f17', icon: 'fa-ruler-horizontal' },
              { name: 'Inspector Card Section', type: 'card', w: 265, h: 220, fill: '#10141e', icon: 'fa-table-columns' },
              { name: 'Audio Spectrum Band', type: 'waveform', w: 320, h: 36, fill: '#0d131f', icon: 'fa-water' },
              { name: 'Primary Action CTA', type: 'button', w: 120, h: 32, fill: '#6366f1', icon: 'fa-square-check' },
              { name: 'Parametric Scrub Field', type: 'input', w: 140, h: 26, fill: '#0a0d14', icon: 'fa-i-cursor' },
            ].map((comp) => (
              <button
                key={comp.name}
                onClick={() => handleInsertPreset(comp.name, comp.type as any, comp.w, comp.h, comp.fill)}
                className="w-full p-2 rounded bg-[#0d1017] hover:bg-white/5 border border-white/5 hover:border-white/20 flex items-center justify-between text-left text-slate-300 hover:text-white transition-all cursor-pointer group"
              >
                <div className="flex items-center gap-2">
                  <i className={`fa-solid ${comp.icon} text-sky-400 text-[10px]`}></i>
                  <span className="text-[10px] font-sans">{comp.name}</span>
                </div>
                <span className="text-[8px] text-slate-500 font-mono">
                  {comp.w}x{comp.h}
                </span>
              </button>
            ))}
          </div>
        </div>
      )}

      {/* Tab 3: Device Frame Templates */}
      {activeTab === 'frames' && (
        <div className="flex-1 overflow-y-auto p-3 space-y-3 font-mono text-[10px]">
          <span className="text-slate-500 uppercase tracking-wider text-[9px] font-bold block">
            Figma Artboard Frames
          </span>

          <div className="space-y-1.5">
            {[
              { name: 'Studio Desktop 1080p', w: 1920, h: 1080, fill: '#0b0d13' },
              { name: 'Compact Laptop 900p', w: 1440, h: 900, fill: '#0b0d13' },
              { name: 'Ultrawide Cinema 21:9', w: 2560, h: 1080, fill: '#090b10' },
              { name: 'iPhone 15 Pro (Remote)', w: 390, h: 844, fill: '#080a0f' },
              { name: 'iPad Pro Landscape', w: 1194, h: 834, fill: '#0c0f16' },
              { name: 'Modal Dialog Overlay', w: 640, h: 420, fill: '#121622' },
            ].map((f) => (
              <button
                key={f.name}
                onClick={() => handleInsertPreset(f.name, 'frame', f.w, f.h, f.fill)}
                className="w-full p-2 rounded bg-[#0d1017] hover:bg-white/5 border border-white/5 hover:border-white/20 flex items-center justify-between text-left text-slate-300 hover:text-white transition-all cursor-pointer"
              >
                <div className="flex flex-col">
                  <span className="text-[10px] font-sans font-medium">{f.name}</span>
                  <span className="text-[8px] text-slate-500 font-mono">
                    {f.w} × {f.h} px
                  </span>
                </div>
                <i className="fa-solid fa-plus text-[9px] text-slate-500 group-hover:text-emerald-400"></i>
              </button>
            ))}
          </div>
        </div>
      )}
    </aside>
  );
};
