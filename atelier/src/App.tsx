import React, { useState } from 'react';
import { AtelierHeader } from './components/AtelierHeader.tsx';
import { ComponentPalette } from './components/ComponentPalette.tsx';
import { CanvasArea } from './components/CanvasArea.tsx';
import { DesignInspector } from './components/DesignInspector.tsx';
import { RestApiTesterModal } from './components/RestApiTesterModal.tsx';
import { ResponsivePreviewModal } from './components/ResponsivePreviewModal.tsx';
import { useAtelierStore } from './stores/atelierStore.ts';

export const App: React.FC = () => {
  const { exportDesignJson } = useAtelierStore();

  const [showApiTester, setShowApiTester] = useState(false);
  const [showResponsivePreview, setShowResponsivePreview] = useState(false);
  const [showJsonModal, setShowJsonModal] = useState(false);
  const [jsonContent, setJsonContent] = useState('');

  const handleOpenJsonExport = () => {
    setJsonContent(exportDesignJson());
    setShowJsonModal(true);
  };

  return (
    <div className="w-screen h-screen overflow-hidden flex flex-col bg-[#07090e] text-[#f1f5f9] select-none">
      {/* Top Standalone Header */}
      <AtelierHeader
        onOpenApiTester={() => setShowApiTester(true)}
        onOpenResponsivePreview={() => setShowResponsivePreview(true)}
        onOpenJsonExport={handleOpenJsonExport}
      />

      {/* Main Figma-like 3-Column Studio Workstation */}
      <main className="flex-1 flex min-h-0 relative overflow-hidden">
        {/* Left: Layers & Components Palette */}
        <ComponentPalette />

        {/* Center: Infinite Pan/Zoom Canvas */}
        <CanvasArea />

        {/* Right: Design & Backend Vision Inspector */}
        <DesignInspector />
      </main>

      {/* Live REST API Mock Tester Modal */}
      <RestApiTesterModal
        isOpen={showApiTester}
        onClose={() => setShowApiTester(false)}
      />

      {/* Responsive Form-Factor Simulator Modal */}
      <ResponsivePreviewModal
        isOpen={showResponsivePreview}
        onClose={() => setShowResponsivePreview(false)}
      />

      {/* JSON Schema Export Modal */}
      {showJsonModal && (
        <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="w-full max-w-2xl bg-[#0b0e15] border border-white/20 rounded-xl p-5 space-y-4 shadow-2xl text-xs">
            <div className="flex items-center justify-between border-b border-white/10 pb-2">
              <span className="font-bold text-white text-sm">
                Atelier Design Blueprint &amp; Architecture Schema (JSON)
              </span>
              <button
                onClick={() => setShowJsonModal(false)}
                className="text-slate-400 hover:text-white cursor-pointer"
              >
                ✕
              </button>
            </div>
            <textarea
              readOnly
              value={jsonContent}
              rows={16}
              className="w-full bg-[#05070a] border border-white/15 rounded p-3 font-mono text-[10px] text-emerald-300 outline-none select-text"
            />
            <div className="flex justify-end gap-2">
              <button
                onClick={() => {
                  navigator.clipboard.writeText(jsonContent);
                  alert('Design schema JSON copied to clipboard!');
                }}
                className="px-4 py-1.5 rounded bg-sky-500 text-slate-950 font-bold cursor-pointer hover:brightness-110"
              >
                Copy JSON
              </button>
              <button
                onClick={() => setShowJsonModal(false)}
                className="px-4 py-1.5 rounded bg-white/10 text-white cursor-pointer hover:bg-white/20"
              >
                Close
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};

export default App;
