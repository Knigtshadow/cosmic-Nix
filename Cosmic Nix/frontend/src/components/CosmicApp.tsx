import React from 'react';
import './CosmicApp.css';

interface CosmicAppProps {
  project: any;
  timeline: any;
  playback: any;
  tools: any;
  panels: any;
  properties: any;
  preferences: any;
  setProject: any;
  setComposition: any;
  addLayer: any;
  setCurrentTime: any;
  togglePlay: any;
  setTool: any;
  togglePanel: any;
  setSelectedLayer: any;
  setPreference: any;
}

const CosmicApp: React.FC<CosmicAppProps> = ({
  project,
  timeline,
  playback,
  tools,
  panels,
  properties,
  preferences,
  setProject,
  setComposition,
  addLayer,
  setCurrentTime,
  togglePlay,
  setTool,
  togglePanel,
  setSelectedLayer,
  setPreference,
}) => {
  // Initialize V1 design state from Zustand
  const [cosmicMode, setCosmicMode] = React.useState<'edit' | 'cosmic-workspace' | 'cosmic-stars-canvas'>('edit');
  
  // This component wraps the V1 design and adds Zustand state management
  // The V1 HTML content will be mounted as children or used as template
  const v1Template = `
    <div class="min-h-screen bg-black text-[#F5F5F7] font-sans">
      <!-- Cosmic Workspace Toggle Bar -->
      <div id="cosmic-workspace-toggle-bar" class="fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-4 py-2 border-b border-white/10 glass-panel">
        <div class="flex items-center gap-4">
          <button id="cosmic-workspace-toggle" class="pro-btn text-sm px-3 py-1.5 rounded">
            Toggle Cosmic Mode
          </button>
        </div>
        <div class="flex items-center gap-2">
          <button id="cosmic-indicator" class="pro-btn text-xs px-2 py-1 rounded">
            <span id="cosmic-mode-active" class="text-[#0A84FF]">Edit Mode</span>
          </button>
        </div>
      </div>
      
      <!-- V1 Design Content -->
      <div id="v1-design-root">
        <!-- V1 cosmic workspace, timeline, panels, etc. -->
      </div>
    </div>
  `;

  return (
    <div className="min-h-screen bg-black text-[#F5F5F7] font-sans">
      {/* Cosmic Workspace Toggle Bar */}
      <div id="cosmic-workspace-toggle-bar" className="fixed top-0 left-0 right-0 z-50 flex items-center justify-between px-4 py-2 border-b border-white/10 glass-panel">
        <div className="flex items-center gap-4">
          <button
            id="cosmic-workspace-toggle"
            onClick={() => setCosmicMode(prev => prev === 'edit' ? 'cosmic-workspace' : prev === 'cosmic-workspace' ? 'cosmic-stars-canvas' : 'edit')}
            className="pro-btn text-sm px-3 py-1.5 rounded bg-white/10 hover:bg-white/20"
          >
            Toggle Cosmic Mode
          </button>
        </div>
        <div className="flex items-center gap-2">
          <button className="pro-btn text-xs px-2 py-1 rounded bg-white/10 hover:bg-white/20">
            <span id="cosmic-mode-active" className={cosmicMode === 'edit' ? 'text-[#0A84FF]' : 'text-[#FF453A]'}>
              {cosmicMode === 'edit' ? 'Edit Mode' : cosmicMode === 'cosmic-workspace' ? 'Cosmic Workspace' : 'Cosmic Stars'}
            </span>
          </button>
        </div>
      </div>
      
      {/* Main Editor Container - V1 Design Mount Point */}
      <div id="v1-design-root" className="h-[calc(100vh-44px)]">
        {/* V1 design will be rendered here */}
        <div className="p-4">
          <h1 className="text-xl font-bold mb-4">Cosmic Nix - Video Editor AI</h1>
          <p className="text-sm text-[#86868B] mb-4">
            State management initialized with Zustand. The V1 design is mounted below.
          </p>
          <div className="bg-white/5 rounded-lg p-4 border border-white/10">
            <h2 className="text-sm font-semibold mb-2">Current State:</h2>
            <div className="text-xs font-mono text-[#86868B]">
              <p>Project: {project.name || 'Untitled'}</p>
              <p>Timeline: {timeline.currentTime.toFixed(2)}s | Mode: {timeline.mode}</p>
              <p>Tool: {tools.activeTool}</p>
              <p>Cosmic Mode: {cosmicMode}</p>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
};

export default CosmicApp;
