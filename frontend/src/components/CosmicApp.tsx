import React, { useMemo, useEffect, useState, useRef } from 'react';
import { useAppStore } from '@/stores/appStore';
import { useUndoRedoStore, useUndoRedoShortcuts } from '@/stores/undoStore';
import { useEditorStore } from '@/stores/editor-store';
import { useWorkspaceStore } from '@/stores/workspaceStore';
import { TopBar } from '@/components/TopBar';
import { CosmicWorkspace } from '@/components/cosmic/CosmicWorkspace';
import { CrimsonWorkspace } from '@/components/crimson/CrimsonWorkspace';
import AIPanel from './AIPanel';
import ExportModal from './ExportModal';
import StabilizePanel from './Stabilize';
import { newProject, saveProject, saveProjectAs, loadFromFile, startAutoSave, stopAutoSave, hasUnsavedChanges, markDirty } from '@/engines/projectEngine';
import { showToast } from '@/utils/toast';

// ── Icon helper — lazy-load Lucide from window ──────────────────────
const Icon = ({ name, size = 14, className = '' }: { name: string; size?: number; className?: string }) => {
  const [Cmp, setCmp] = useState<React.ComponentType<{ size?: number; className?: string }> | null>(null);
  useEffect(() => {
    const lucide = (window as any)?.lucide;
    if (lucide?.icons[name]) setCmp(() => lucide.icons[name]);
  }, [name]);
  return Cmp ? <Cmp size={size} className={className} /> : null;
};

/* ── Main App Shell — Cosmic Nix ──────────────────────────────────────
   Renders the active workspace (Cosmic Node Graph / Crimson Panel Layout)
   controlled by the TopBar workspace toggle.
   Existing stores, engine, and floating panels are preserved.
   ────────────────────────────────────────────────────────────────── */
const CosmicApp: React.FC = () => {
  const store = useAppStore();
  const editorStore = useEditorStore();
  const undoStore = useUndoRedoStore();
  const { activeWorkspace } = useWorkspaceStore();

  useUndoRedoShortcuts();

  useEffect(() => {
    startAutoSave(5 * 60 * 1000);
    return () => stopAutoSave();
  }, []);

  const prevPlaying = useRef(store.playback.isPlaying);
  useEffect(() => {
    if (prevPlaying.current !== store.playback.isPlaying) {
      markDirty();
      prevPlaying.current = store.playback.isPlaying;
    }
  }, [store.playback.isPlaying]);

  const [unsaved, setUnsaved] = useState(hasUnsavedChanges());
  useEffect(() => {
    const check = () => setUnsaved(hasUnsavedChanges());
    const interval = setInterval(check, 2000);
    return () => clearInterval(interval);
  }, []);

  const [showAIPanel, setShowAIPanel] = useState(true);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showStabilize, setShowStabilize] = useState(false);

  const actions = useMemo(() => ({
    setProject: store.setProject,
    setComposition: store.setComposition,
    addLayer: store.addLayer,
    setCurrentTime: store.setCurrentTime,
    togglePlay: store.togglePlay,
    setTool: store.setTool,
    togglePanel: store.togglePanel,
    setSelectedLayer: store.setSelectedLayer,
    setPreference: store.setPreference,
    setZoomLevel: store.setZoomLevel,
    toggleSnap: store.toggleSnap,
    addTrack: store.addTrack,
  }), [store]);

  return (
    <div className="flex flex-col h-screen bg-[var(--bg-base)] text-[var(--text-primary)] overflow-hidden">
      <TopBar />
      <div className="flex-1 flex overflow-hidden relative">
        {activeWorkspace === 'cosmic' ? (
          <CosmicWorkspace />
        ) : (
          <CrimsonWorkspace />
        )}
        {showAIPanel && <AIPanel />}
        {showExportModal && <ExportModal />}
        {showStabilize && <StabilizePanel />}
      </div>
    </div>
  );
};

export default CosmicApp;

// ── Main App Shell ──────────────────────────────────────────────────
const CosmicApp: React.FC = () => {
  const store = useAppStore();
  const editorStore = useEditorStore();
  const undoStore = useUndoRedoStore();

  // Wire undo/redo keyboard shortcuts
  useUndoRedoShortcuts();

  // Start auto-save
  useEffect(() => {
    startAutoSave(5 * 60 * 1000);
    return () => stopAutoSave();
  }, []);

  // Mark dirty on state changes (simple approach — hook into togglePlay as example)
  const prevPlaying = useRef(store.playback.isPlaying);
  useEffect(() => {
    if (prevPlaying.current !== store.playback.isPlaying) {
      markDirty();
      prevPlaying.current = store.playback.isPlaying;
    }
  }, [store.playback.isPlaying]);

  const actions = useMemo(() => ({
    setProject: store.setProject,
    setComposition: store.setComposition,
    addLayer: store.addLayer,
    setCurrentTime: store.setCurrentTime,
    togglePlay: store.togglePlay,
    setTool: store.setTool,
    togglePanel: store.togglePanel,
    setSelectedLayer: store.setSelectedLayer,
    setPreference: store.setPreference,
    setZoomLevel: store.setZoomLevel,
    toggleSnap: store.toggleSnap,
    addTrack: store.addTrack,
  }), [store]);

  // Auto-save reminder
  const [unsaved, setUnsaved] = useState(hasUnsavedChanges());
  useEffect(() => {
    const check = () => setUnsaved(hasUnsavedChanges());
    const interval = setInterval(check, 2000);
    return () => clearInterval(interval);
  }, []);

  // Floating panel visibility (responsive session can reposition these)
  const [showAIPanel, setShowAIPanel] = useState(true);
  const [showExportModal, setShowExportModal] = useState(false);
  const [showStabilize, setShowStabilize] = useState(false);

  return (
    <div className="flex flex-col h-screen bg-[#111111] text-[#ECECEC] overflow-hidden">
      <Toolbar store={store} actions={actions} undoActions={undoStore} />
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left: Project Panel */}
        <aside className="w-[280px] glass-panel border-r border-[#282828] flex flex-col z-30 shrink-0 relative">
          <div className="resize-handle-right absolute right-0 top-0 bottom-0 w-1.5 z-50 cursor-col-resize hover:bg-white/20 active:bg-white/30" />
          <ProjectBin store={store} />
        </aside>

        {/* Center: Preview + Timeline */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <Preview store={store} actions={actions} />
          <div className="h-[200px] bg-[#050505] border-t border-[#282828] shrink-0">
            <Timeline store={store} actions={actions} />
          </div>
        </div>

        {/* Right: Inspector + Graph Editor tabs */}
        <div className="w-[280px] bg-[#111111] border-l border-[#282828] flex flex-col z-30 shrink-0 relative">
          <div className="resize-handle-left absolute left-0 top-0 bottom-0 w-1.5 z-50 cursor-col-resize hover:bg-white/20 active:bg-white/30" />
          <div className="flex border-b border-[#252525] shrink-0">
            {['Inspector', 'Graph Editor', '3D Viewport', 'Property Keys'].map((tab) => (
              <button key={tab} onClick={() => {}}
                className={`flex-1 text-[10px] py-1.5 border-b-2 transition ${tab === 'Inspector' ? 'text-white border-[#0A84FF] bg-[#0A84FF]/5' : 'text-[#777] border-transparent hover:text-white'}`}>
                {tab}
              </button>
            ))}
          </div>
          <Inspector store={store} />
        </div>

        {/* Floating panels — responsive session owns positioning */}
        {showAIPanel && <AIPanel />}
        {showExportModal && <ExportModal />}
        {showStabilize && <StabilizePanel />}
        <TabSelector activeTab="scopes" onTabChange={() => {}} />
      </div>
    </div>
  );
};

export default CosmicApp;
