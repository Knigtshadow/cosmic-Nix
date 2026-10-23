import React from 'react';
import { useWorkspaceStore, formatTimecode } from '@/stores/workspaceStore.ts';
import { useLayerPropertyStore } from '@/stores/layerPropertyStore.ts';

/* ── Preview Panel (Program Monitor) ──────────────────────────────────
   Center of Crimson workspace matching Cosmic_Nix_Alpha.html.
   Program Monitor with live text rendering and transport controls.
   ────────────────────────────────────────────────────────────────── */

export const PreviewPanel: React.FC = () => {
  const {
    currentTime,
    duration,
    setCurrentTime,
    isPlaying,
    setIsPlaying,
    selectedLayerId,
    layersList,
  } = useWorkspaceStore();

  const { layerProperties } = useLayerPropertyStore();
  const selectedLayer = layersList.find((l) => l.id === selectedLayerId) || layersList[0];
  const isTextLayer = selectedLayer?.type === 'text';
  const textProps = layerProperties.text;

  const getAnimatorClass = (animator: string) => {
    switch (animator) {
      case 'Z-Space Fly-In': return 'anim-3d-z-space';
      case '3D Kinetic Wave': return 'anim-3d-kinetic';
      case 'Flip & Spin 3D': return 'anim-3d-flip';
      case 'Matrix Depth Drop': return 'anim-3d-matrix';
      default: return '';
    }
  };

  return (
    <div className="preview-panel flex-1 flex flex-col relative overflow-hidden h-full min-w-0">
      {/* Program Monitor header */}
      <div className="px-4 py-2.5 border-b border-phoenix-border text-xs font-bold flex justify-between items-center bg-phoenix-bg">
        <span className="flex items-center">
          <i className="fa-solid fa-display mr-2 text-sky-400"></i>
          Program Monitor
        </span>
        <span className="text-[10px] text-phoenix-muted font-mono">1920x1080 • 30fps</span>
      </div>

      {/* Preview area */}
      <div className="preview-area flex-1 relative bg-black flex items-center justify-center overflow-hidden min-h-0">
        {/* Background gradient */}
        <div className="absolute inset-0 bg-gradient-to-tr from-indigo-950 via-purple-950 to-black opacity-70 pointer-events-none" />
        <div className="w-72 h-72 bg-purple-600 rounded-full blur-3xl opacity-30 animate-pulse pointer-events-none" />

        {/* Content */}
        <div className="z-10 text-center px-4" style={{ perspective: '1200px' }}>
          {isTextLayer ? (
            <div
              style={{
                transform: `translate(${textProps.positionX}px, ${textProps.positionY + textProps.baselineShift}px)`,
                transformStyle: 'preserve-3d',
              }}
            >
              <div
                className={`font-black tracking-widest text-white drop-shadow-lg transition-all duration-150 ${getAnimatorClass(textProps.animator3D)}`}
                style={{
                  fontFamily: textProps.fontFamily,
                  fontSize: `${textProps.fontSize * 0.45}px`,
                  letterSpacing: `${textProps.tracking / 20}em`,
                  color: textProps.fillColor,
                  WebkitTextStroke: `${textProps.strokeWidth}px ${textProps.strokeColor}`,
                  opacity: textProps.opacity / 100,
                  transform: `scale(${textProps.scale / 100}) rotate(${textProps.rotation}deg) skew(${textProps.skew}deg)`,
                }}
              >
                {textProps.textContent}
              </div>
            </div>
          ) : (
            <div className="text-teal-300 font-mono text-sm border border-teal-500/40 px-6 py-3 rounded-xl bg-black/50 backdrop-blur">
              <i className="fa-solid fa-cube mr-2"></i> {selectedLayer?.name || 'Active View'} Active View
            </div>
          )}
        </div>
      </div>

      {/* Transport controls */}
      <div className="h-10 bg-phoenix-bg border-t border-phoenix-border flex items-center justify-between px-4 text-xs">
        <span className="font-mono text-sky-400">{formatTimecode(currentTime)}</span>
        <div className="flex gap-4 items-center text-phoenix-muted">
          <button
            onClick={() => setCurrentTime(Math.max(0, currentTime - 0.033))}
            className="hover:text-white transition-colors"
            title="Step Back"
          >
            <i className="fa-solid fa-step-backward"></i>
          </button>
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            className="w-8 h-8 rounded-full bg-phoenix-panel border border-phoenix-border text-white flex items-center justify-center hover:bg-phoenix-accent transition-colors"
            title={isPlaying ? 'Pause' : 'Play'}
          >
            <i className={`fa-solid ${isPlaying ? 'fa-pause' : 'fa-play ml-0.5'}`}></i>
          </button>
          <button
            onClick={() => setCurrentTime(Math.min(duration, currentTime + 0.033))}
            className="hover:text-white transition-colors"
            title="Step Forward"
          >
            <i className="fa-solid fa-step-forward"></i>
          </button>
        </div>
        <span className="text-[10px] text-phoenix-muted">RAM Ready</span>
      </div>
    </div>
  );
};

export default PreviewPanel;
