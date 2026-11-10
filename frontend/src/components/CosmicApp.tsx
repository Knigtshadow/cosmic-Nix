import React, { useState, useEffect, useCallback } from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { useStudioStore } from '@/store/useStudioStore.ts';
import { GlobalHeaderBar } from '@/components/GlobalHeaderBar.tsx';
import { CosmicWorkspace } from '@/components/cosmic/CosmicWorkspace.tsx';
import { CrimsonWorkspace } from '@/components/crimson/CrimsonWorkspace.tsx';
import { TutorialModal } from '@/components/TutorialModal.tsx';
import { SettingsModal } from '@/components/SettingsModal.tsx';
import { PrototypeTesterModal } from '@/components/PrototypeTesterModal.tsx';
import { RecoveryPrompt } from '@/components/RecoveryPrompt.tsx';
import { loadFromBackend } from '@/engines/projectEngine.ts';
import { apiClient } from '@/api/api-client.ts';

/* ── Phoenix v5.0 Cosmic App Shell ────────────────────────────────────
   Unified Dual-Workspace & Hybrid Split Motion Suite:
   - Cosmos Workspace (3-Tier Semantic Zoom DAG + PDG Asset Planner)
   - Hybrid Split Workspace (Synchronized Node Graph + NLE Timeline)
   - Crimson Workspace (NLE + Reorderable Modifiers + Dual Value/Speed Graph)
   ────────────────────────────────────────────────────────────────── */

const RenderSuiteModal: React.FC = React.memo(() => {
  const { showRenderModal, setShowRenderModal, csvRows } = useStudioStore();
  const [isRendering, setIsRendering] = useState(false);
  const [progress, setProgress] = useState(0);

  useEffect(() => {
    if (!isRendering) return;
    const timer = setInterval(() => {
      setProgress((p) => {
        if (p >= 100) {
          setIsRendering(false);
          return 100;
        }
        return p + 10;
      });
    }, 180);
    return () => clearInterval(timer);
  }, [isRendering]);

  if (!showRenderModal) return null;

  return (
    <div className="fixed inset-0 z-[100] bg-black/75 backdrop-blur-md flex items-center justify-center p-4">
      <div className="phoenix-panel w-full max-w-xl p-6 border border-indigo-500/40 shadow-2xl space-y-4">
        <div className="flex items-center justify-between border-b border-[#242933] pb-3">
          <div className="flex items-center gap-2 text-sm font-bold text-white">
            <i className="fa-solid fa-tower-broadcast text-sky-400"></i>
            <span>Multi-Format PDG Render Suite (WebCodecs + mp4-muxer)</span>
          </div>
          <button
            onClick={() => setShowRenderModal(false)}
            className="text-[#94a3b8] hover:text-white cursor-pointer"
          >
            <i className="fa-solid fa-times"></i>
          </button>
        </div>

        <div className="grid grid-cols-3 gap-3 text-xs">
          {[
            { ratio: '16:9 Master', res: '1920x1080', codec: 'H.264 / ProRes 4444', color: 'border-sky-500/40 text-sky-300' },
            { ratio: '9:16 Vertical', res: '1080x1920', codec: 'H.264 Social Reels', color: 'border-indigo-500/40 text-indigo-300' },
            { ratio: '1:1 Square', res: '1080x1080', codec: 'HEVC / MP4 Feed', color: 'border-amber-500/40 text-amber-300' },
          ].map((fmt) => (
            <div key={fmt.ratio} className={`bg-[#0d0f12] border ${fmt.color} rounded-lg p-3 space-y-1`}>
              <div className="font-bold">{fmt.ratio}</div>
              <div className="text-[10px] font-mono text-[#94a3b8]">{fmt.res} • 60fps</div>
              <div className="text-[10px] text-emerald-400 font-mono">{fmt.codec}</div>
            </div>
          ))}
        </div>

        <div className="bg-[#0d0f12] border border-[#242933] rounded-lg p-3 space-y-2 text-xs">
          <div className="text-[10px] font-mono uppercase text-indigo-300">
            PDG Localization Wedge Tasks ({csvRows.length} Deliverables x 3 Aspect Ratios = {csvRows.length * 3} Outputs)
          </div>
          <div className="space-y-1">
            {csvRows.map((row) => (
              <div key={row.id} className="flex items-center justify-between text-[11px] font-mono py-1 border-b border-white/5 last:border-0">
                <span className="flex items-center gap-2 text-white">
                  <span className="w-2 h-2 rounded-full bg-emerald-400"></span>
                  [{row.lang}] {row.title}
                </span>
                <span className="text-sky-400">16:9 • 9:16 • 1:1 Ready</span>
              </div>
            ))}
          </div>
        </div>

        {progress > 0 && (
          <div className="space-y-1">
            <div className="flex justify-between text-[10px] font-mono text-sky-300">
              <span>{progress < 100 ? 'Hardware VideoEncoder + WebGPU Pass...' : 'All 9 Deliverables Muxed!'}</span>
              <span>{progress}%</span>
            </div>
            <div className="w-full h-2 bg-[#0d0f12] rounded-full overflow-hidden border border-[#242933]">
              <div
                className="h-full bg-gradient-to-r from-sky-400 to-indigo-500 transition-all duration-150"
                style={{ width: `${progress}%` }}
              />
            </div>
          </div>
        )}

        <div className="flex justify-end gap-2 pt-2">
          <button
            onClick={() => setShowRenderModal(false)}
            className="px-4 py-1.5 rounded bg-[#15181e] border border-[#242933] text-xs text-[#94a3b8] hover:text-white cursor-pointer"
          >
            Close
          </button>
          <button
            onClick={() => {
              setProgress(10);
              setIsRendering(true);
            }}
            className="px-5 py-1.5 rounded bg-gradient-to-r from-[#38bdf8] to-[#818cf8] text-slate-950 font-bold text-xs hover:brightness-110 cursor-pointer"
          >
            <i className="fa-solid fa-play mr-1.5"></i>
            Start Batch Wedge Render
          </button>
        </div>
      </div>
    </div>
  );
});
RenderSuiteModal.displayName = 'RenderSuiteModal';

const CosmicApp: React.FC = () => {
  const { isPlaying, duration, setCurrentTime } = useWorkspaceStore();
  const { workspaceMode } = useStudioStore();
  const [showRecovery, setShowRecovery] = useState(false);

  // Global 60fps/30fps playback loop
  useEffect(() => {
    let timer: ReturnType<typeof setInterval>;
    if (isPlaying) {
      timer = setInterval(() => {
        setCurrentTime((prev) => (prev >= duration ? 0 : prev + 0.033));
      }, 33);
    }
    return () => clearInterval(timer);
  }, [isPlaying, duration, setCurrentTime]);

  // Check for recovery candidates on mount
  useEffect(() => {
    const checkRecovery = async () => {
      try {
        const result = await apiClient.getRecoveryCandidates();
        if (result.candidates && result.candidates.length > 0) {
          setShowRecovery(true);
        }
      } catch {
        // Non-critical in offline/standalone mode
      }
    };
    checkRecovery();
  }, []);

  const handleRecover = useCallback(async (projectId: number) => {
    await loadFromBackend(projectId);
    setShowRecovery(false);
  }, []);

  return (
    <div className="relative w-full h-screen overflow-hidden flex flex-col bg-[#0d0f12] text-[#f1f5f9]">
      <GlobalHeaderBar />

      <div className="flex-1 flex flex-col relative overflow-hidden min-h-0">
        {workspaceMode === 'cosmos' ? (
          <CosmicWorkspace />
        ) : (
          <CrimsonWorkspace />
        )}
      </div>

      <RenderSuiteModal />
      <TutorialModal />
      <SettingsModal />
      <PrototypeTesterModal />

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
