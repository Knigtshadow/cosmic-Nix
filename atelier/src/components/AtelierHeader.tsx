import React, { useState } from 'react';
import { useAtelierStore, AtelierTool, ATELIER_PRESET_TEMPLATES } from '../stores/atelierStore.ts';

interface AtelierHeaderProps {
  onOpenApiTester: () => void;
  onOpenResponsivePreview: () => void;
  onOpenJsonExport: () => void;
}

export const AtelierHeader: React.FC<AtelierHeaderProps> = ({
  onOpenApiTester,
  onOpenResponsivePreview,
  onOpenJsonExport,
}) => {
  const {
    activeTool,
    setActiveTool,
    addElement,
    snapToGrid,
    setSnapToGrid,
    gridSize,
    setGridSize,
    canvasZoom,
    setCanvasZoom,
    resetCanvasView,
    previewMode,
    setPreviewMode,
    loadTemplate,
    saveDesignToMainApp,
  } = useAtelierStore();

  const [saveStatus, setSaveStatus] = useState<string | null>(null);
  const [isSaving, setIsSaving] = useState(false);

  const handleSave = async () => {
    setIsSaving(true);
    setSaveStatus(null);
    try {
      const res = await saveDesignToMainApp();
      setSaveStatus(res.success ? 'Saved!' : 'Error');
      setTimeout(() => setSaveStatus(null), 3000);
    } catch {
      setSaveStatus('Error');
      setTimeout(() => setSaveStatus(null), 3000);
    } finally {
      setIsSaving(false);
    }
  };

  const handleMinimize = () => {
    (window as unknown as { atelierAPI?: { minimize: () => void } }).atelierAPI?.minimize();
  };
  const handleMaximize = () => {
    (window as unknown as { atelierAPI?: { maximize: () => void } }).atelierAPI?.maximize();
  };
  const handleClose = () => {
    (window as unknown as { atelierAPI?: { close: () => void } }).atelierAPI?.close();
  };

  return (
    <header className="h-10 bg-[#07090e] border-b border-white/[0.08] px-3 flex items-center justify-between shrink-0 select-none z-50">
      {/* Left: Atelier Identity & Quick Tool Bar */}
      <div className="flex items-center gap-3">
        <div className="flex items-center gap-2">
          <div className="w-6 h-6 rounded bg-gradient-to-tr from-indigo-500 to-sky-400 flex items-center justify-center text-slate-950 font-bold text-xs shadow-md">
            <i className="fa-solid fa-pen-ruler text-[11px] text-white"></i>
          </div>
          <div className="flex flex-col leading-none">
            <div className="flex items-center gap-1.5">
              <span className="font-bold text-xs tracking-wider text-white">ATELIER</span>
              <span className="text-[8px] font-mono font-bold px-1 py-0.5 rounded bg-indigo-500/20 text-indigo-300 border border-indigo-500/30">
                UI STUDIO
              </span>
            </div>
            <span className="text-[8px] text-slate-500 font-mono">Separate Design Node</span>
          </div>
        </div>

        <div className="h-4 w-[1px] bg-white/10" />

        {/* Figma Quick Tool Palette */}
        <div className="flex items-center bg-[#0d1017] p-0.5 rounded border border-white/10">
          {[
            { id: 'select', icon: 'fa-solid fa-arrow-pointer', label: 'Select (V)' },
            { id: 'frame', icon: 'fa-solid fa-vector-square', label: 'Frame (F)' },
            { id: 'button', icon: 'fa-solid fa-toggle-on', label: 'Button (B)' },
            { id: 'text', icon: 'fa-solid fa-font', label: 'Text (T)' },
            { id: 'input', icon: 'fa-solid fa-i-cursor', label: 'Input (I)' },
            { id: 'slider', icon: 'fa-solid fa-sliders', label: 'Slider (S)' },
            { id: 'waveform', icon: 'fa-solid fa-water', label: 'Waveform' },
            { id: 'card', icon: 'fa-solid fa-window-maximize', label: 'Card' },
          ].map((t) => (
            <button
              key={t.id}
              onClick={() => {
                setActiveTool(t.id as AtelierTool);
                if (t.id !== 'select') {
                  addElement(t.id as any);
                  setActiveTool('select');
                }
              }}
              title={t.label}
              className={`w-6 h-6 rounded flex items-center justify-center text-[10px] transition-all cursor-pointer ${
                activeTool === t.id
                  ? 'bg-sky-500/20 text-sky-300 border border-sky-400/50 font-bold'
                  : 'text-slate-400 hover:text-white hover:bg-white/5'
              }`}
            >
              <i className={t.icon}></i>
            </button>
          ))}
        </div>

        {/* Template Selector */}
        <select
          onChange={(e) => {
            if (e.target.value) loadTemplate(e.target.value);
          }}
          className="bg-[#0d1017] border border-white/10 text-slate-300 text-[10px] rounded px-2 py-1 outline-none font-mono cursor-pointer"
          defaultValue=""
        >
          <option value="" disabled>
            Templates...
          </option>
          {ATELIER_PRESET_TEMPLATES.map((tmpl) => (
            <option key={tmpl.id} value={tmpl.id}>
              {tmpl.name}
            </option>
          ))}
        </select>
      </div>

      {/* Center: Canvas Zoom & Grid Snap HUD */}
      <div className="flex items-center gap-2">
        <button
          onClick={() => setSnapToGrid(!snapToGrid)}
          title="Toggle Grid Snapping"
          className={`px-2 py-0.5 rounded text-[10px] font-mono flex items-center gap-1 cursor-pointer border ${
            snapToGrid
              ? 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40'
              : 'bg-white/5 text-slate-400 border-white/10'
          }`}
        >
          <i className="fa-solid fa-border-all text-[9px]"></i>
          <span>Snap {gridSize}px</span>
        </button>

        <select
          value={gridSize}
          onChange={(e) => setGridSize(Number(e.target.value))}
          className="bg-[#0d1017] border border-white/10 text-slate-400 text-[9px] rounded px-1 py-0.5 outline-none font-mono cursor-pointer"
        >
          <option value={5}>5px</option>
          <option value={8}>8px</option>
          <option value={10}>10px</option>
          <option value={16}>16px</option>
        </select>

        <div className="flex items-center bg-[#0d1017] p-0.5 rounded border border-white/10 text-[10px] font-mono">
          <button
            onClick={() => setCanvasZoom((z) => z * 0.85)}
            className="w-5 h-5 rounded hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            -
          </button>
          <span className="w-11 text-center text-sky-400 font-bold">
            {Math.round(canvasZoom * 100)}%
          </span>
          <button
            onClick={() => setCanvasZoom((z) => z * 1.15)}
            className="w-5 h-5 rounded hover:bg-white/10 text-slate-400 hover:text-white flex items-center justify-center cursor-pointer"
          >
            +
          </button>
          <button
            onClick={resetCanvasView}
            title="Reset View"
            className="px-1.5 h-5 rounded hover:bg-white/10 text-slate-400 hover:text-white text-[9px] cursor-pointer"
          >
            Fit
          </button>
        </div>
      </div>

      {/* Right: Actions, Save CTA, and Window Controls */}
      <div className="flex items-center gap-2">
        {/* Responsive Simulator */}
        <button
          onClick={onOpenResponsivePreview}
          title="Preview Responsive Devices (16:9 / 9:16 / 1:1)"
          className="px-2 py-1 rounded bg-[#0d1017] hover:bg-white/5 border border-white/10 text-slate-300 text-[10px] font-medium flex items-center gap-1 cursor-pointer"
        >
          <i className="fa-solid fa-mobile-screen text-[9px] text-sky-400"></i>
          <span>Responsive</span>
        </button>

        {/* REST API Mock Tester */}
        <button
          onClick={onOpenApiTester}
          title="Live Flask REST API Mock Tester"
          className="px-2 py-1 rounded bg-[#0d1017] hover:bg-white/5 border border-white/10 text-slate-300 text-[10px] font-medium flex items-center gap-1 cursor-pointer"
        >
          <i className="fa-solid fa-network-wired text-[9px] text-indigo-400"></i>
          <span>API Tester</span>
        </button>

        {/* Edit / Prototype Toggle */}
        <button
          onClick={() => setPreviewMode(!previewMode)}
          className={`px-2.5 py-1 rounded text-[10px] font-semibold flex items-center gap-1 cursor-pointer transition-all border ${
            previewMode
              ? 'bg-emerald-500 text-slate-950 border-emerald-400 font-bold shadow-[0_0_10px_rgba(16,185,129,0.5)]'
              : 'bg-[#0d1017] text-slate-300 border-white/10 hover:text-white'
          }`}
        >
          <i className={`fa-solid ${previewMode ? 'fa-pen' : 'fa-play'} text-[9px]`}></i>
          <span>{previewMode ? 'Edit Mode' : 'Prototype'}</span>
        </button>

        {/* Export JSON / TSX */}
        <button
          onClick={onOpenJsonExport}
          title="View & Copy JSON Blueprint"
          className="px-2 py-1 rounded bg-[#0d1017] hover:bg-white/5 border border-white/10 text-slate-300 text-[10px] font-medium flex items-center gap-1 cursor-pointer"
        >
          <i className="fa-solid fa-code text-[9px]"></i>
          <span>Export</span>
        </button>

        {/* PRIMARY SAVE CTA: Applies Design to Main App */}
        <button
          onClick={handleSave}
          disabled={isSaving}
          title="Save Layout Tokens & Bridge to Cosmic Nix Main App"
          className={`px-3 py-1 rounded text-[10px] font-bold flex items-center gap-1.5 cursor-pointer transition-all shadow-md ${
            saveStatus === 'Saved!'
              ? 'bg-emerald-500 text-slate-950 shadow-[0_0_12px_rgba(16,185,129,0.6)]'
              : 'bg-gradient-to-r from-emerald-500 to-teal-400 hover:from-emerald-400 hover:to-teal-300 text-slate-950'
          }`}
        >
          <i className={`fa-solid ${saveStatus === 'Saved!' ? 'fa-check' : 'fa-floppy-disk'} text-[10px]`}></i>
          <span>{isSaving ? 'Saving...' : saveStatus ? 'Saved to App!' : 'Save Design'}</span>
        </button>

        {/* Native Window Controls */}
        <div className="flex items-center ml-2 border-l border-white/10 pl-2 gap-1">
          <button
            onClick={handleMinimize}
            className="w-4 h-4 rounded text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center text-[8px] cursor-pointer"
          >
            <i className="fa-solid fa-minus"></i>
          </button>
          <button
            onClick={handleMaximize}
            className="w-4 h-4 rounded text-slate-400 hover:text-white hover:bg-white/10 flex items-center justify-center text-[8px] cursor-pointer"
          >
            <i className="fa-regular fa-square"></i>
          </button>
          <button
            onClick={handleClose}
            className="w-4 h-4 rounded text-slate-400 hover:text-rose-400 hover:bg-rose-500/20 flex items-center justify-center text-[8px] cursor-pointer"
          >
            <i className="fa-solid fa-xmark"></i>
          </button>
        </div>
      </div>
    </header>
  );
};
