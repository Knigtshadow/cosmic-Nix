import React from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';

/* ── Project Panel / Project Bin ────────────────────────────────────────
   Left sidebar in Crimson workspace matching Cosmic_Nix_Alpha.html.
   ────────────────────────────────────────────────────────────────── */

export const ProjectPanel: React.FC = () => {
  const { activeProject } = useWorkspaceStore();

  return (
    <div className="h-full flex flex-col min-h-0">
      <div className="px-4 py-2.5 border-b border-phoenix-border text-xs font-bold flex justify-between items-center bg-phoenix-bg">
        <span className="flex items-center">
          <i className="fa-solid fa-folder-tree mr-2 text-indigo-400"></i>
          Project Bin
        </span>
      </div>
      <div className="p-2 space-y-1 text-xs overflow-y-auto flex-1 custom-scrollbar">
        <div className="p-2 bg-phoenix-hover rounded text-white flex items-center gap-2 cursor-pointer transition-colors">
          <i className="fa-solid fa-film text-purple-400"></i>
          <span>{activeProject?.name || 'Deep_Space_Sequence'}</span>
        </div>
        <div className="p-2 hover:bg-phoenix-hover rounded text-phoenix-muted flex items-center gap-2 cursor-pointer transition-colors hover:text-white">
          <i className="fa-solid fa-video text-sky-400"></i>
          <span>1_DeepSpace_Main.mov</span>
        </div>
        <div className="p-2 hover:bg-phoenix-hover rounded text-phoenix-muted flex items-center gap-2 cursor-pointer transition-colors hover:text-white">
          <i className="fa-solid fa-music text-green-400"></i>
          <span>ambient_space.wav</span>
        </div>
      </div>
    </div>
  );
};

export default ProjectPanel;
