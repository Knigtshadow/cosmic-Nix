import React, { useState, useEffect, useCallback } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { CosmicWorkspace } from '@/components/cosmic/CosmicWorkspace.tsx';
import { CrimsonWorkspace } from '@/components/crimson/CrimsonWorkspace.tsx';
import { RecoveryPrompt } from '@/components/RecoveryPrompt.tsx';
import { loadFromBackend, getBackendProjectId } from '@/engines/projectEngine.ts';
import { apiClient } from '@/api/api-client.ts';

/* ── Phoenix Cosmic App ──────────────────────────────────────────────
   Main application shell with Phoenix theme.
   Cosmos workspace: 5 node types with property ports, gradient wires.
   Crimson workspace: NLE panel-based layout with resize handles.
   ────────────────────────────────────────────────────────────────── */

const CosmicApp: React.FC = () => {
  const { activeWorkspace, layersList, selectedLayerId } = useWorkspaceStore();
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [showRecovery, setShowRecovery] = useState(false);
  const [isDirty, setIsDirty] = useState(false);
  const selectedLayer = layersList.find((l) => l.id === selectedLayerId) || layersList[0] || null;

  // Check for recovery candidates on mount
  useEffect(() => {
    const checkRecovery = async () => {
      try {
        const result = await apiClient.getRecoveryCandidates();
        if (result.candidates && result.candidates.length > 0) {
          setShowRecovery(true);
        }
      } catch {
        // Silently fail — recovery check is non-critical
      }
    };
    checkRecovery();
  }, []);

  // Poll dirty state every 5 seconds
  useEffect(() => {
    const pollDirty = async () => {
      const backendId = getBackendProjectId();
      if (!backendId) return;
      try {
        const result = await apiClient.getProjectDirty(backendId);
        setIsDirty(result.dirty);
      } catch {
        // Ignore polling errors
      }
    };
    const interval = setInterval(pollDirty, 5000);
    pollDirty();
    return () => clearInterval(interval);
  }, []);

  const handleWorkspaceChange = (newTarget: 'cosmic' | 'crimson') => {
    const state = useWorkspaceStore.getState();
    if (newTarget === state.activeWorkspace || isTransitioning) return;
    setIsTransitioning(true);
    setTimeout(() => {
      state.setActiveWorkspace(newTarget);
      setTimeout(() => setIsTransitioning(false), 50);
    }, 300);
  };

  const handleRecover = useCallback(async (projectId: number) => {
    await loadFromBackend(projectId);
    setShowRecovery(false);
  }, []);

  return (
    <div className={`relative w-full h-screen overflow-hidden flex flex-col bg-[#0d0f12] text-[#f1f5f9] transition-opacity duration-300 ${isTransitioning ? 'opacity-0 scale-[0.99]' : 'opacity-100 scale-100'}`}>
      <header className="h-14 phoenix-panel rounded-none border-x-0 border-t-0 flex items-center justify-between px-6 z-50">
        <div className="flex items-center gap-6">
          <div className="flex items-center gap-2.5 text-[#38bdf8] font-bold text-sm tracking-wide">
            <i className="fa-solid fa-meteor text-indigo-400"></i>
            <span>CREATIVE STUDIO <span className="text-xs text-[#94a3b8] font-normal">PHOENIX v4.5</span></span>
          </div>
        </div>

        <div className="flex bg-[#0d0f12] rounded-lg p-1 border border-[#242933]">
          <button onClick={() => handleWorkspaceChange('cosmic')} className={`px-5 py-1.5 rounded-md text-xs font-semibold transition-all duration-300 flex items-center gap-2 ${activeWorkspace === 'cosmic' ? 'bg-[#6366f1] text-white shadow-lg shadow-indigo-500/25 scale-[1.02]' : 'text-[#94a3b8] hover:text-white'}`}>
            <i className="fa-solid fa-galaxy"></i> Cosmos
          </button>
          <button onClick={() => handleWorkspaceChange('crimson')} className={`px-5 py-1.5 rounded-md text-xs font-semibold transition-all duration-300 flex items-center gap-2 ${activeWorkspace === 'crimson' ? 'bg-[#6366f1] text-white shadow-lg shadow-indigo-500/25 scale-[1.02]' : 'text-[#94a3b8] hover:text-white'}`}>
            <i className="fa-solid fa-film"></i> Crimson
          </button>
        </div>

        <div className="flex items-center gap-4 text-xs">
          {isDirty && (
            <span className="flex items-center gap-1.5 text-amber-400">
              <span className="w-1.5 h-1.5 rounded-full bg-amber-400 animate-pulse" />
              Unsaved
            </span>
          )}
          <span className="bg-[#15181e] px-3 py-1.5 rounded-md border border-[#242933] text-[#94a3b8] font-mono">
            <i className="fa-solid fa-bolt text-yellow-400 mr-1.5"></i> Layer: <strong className="text-white">{selectedLayer?.name ?? 'None'}</strong>
          </span>
          <button className="bg-[#38bdf8] text-black font-semibold px-4 py-1.5 rounded-md hover:bg-sky-400 transition-colors shadow-lg">
            <i className="fa-solid fa-play mr-1.5"></i> Render Suite
          </button>
        </div>
      </header>

      <div className="flex-1 flex flex-col relative overflow-hidden">
        {activeWorkspace === 'cosmic' ? (
          <CosmicWorkspace />
        ) : (
          <CrimsonWorkspace />
        )}
      </div>

      {showRecovery && (
        <RecoveryPrompt
          onRecover={handleRecover}
          onDismiss={() => setShowRecovery(false)}
        />
      )}
    </div>
  );
};

export default CosmicApp;
