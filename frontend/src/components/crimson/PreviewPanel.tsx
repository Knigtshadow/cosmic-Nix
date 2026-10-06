import React from 'react';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import { Icon } from '@/components/Icon.tsx';
import { useLayerPropertyStore } from '@/stores/layerPropertyStore.ts';

/* ── Preview Panel ─────────────────────────────────────────────────────
   Center of Crimson/Premiere workspace.
   Program Monitor with live text rendering, transport controls.
   Matches the design file's #crimson-workspace Program Monitor exactly.
   ────────────────────────────────────────────────────────────────── */

const TIME_FORMAT = (frame: number, fps: number): string => {
  const totalFrames = Math.floor(frame);
  const f = Math.max(0, totalFrames % fps);
  const totalSeconds = Math.floor(totalFrames / fps);
  const minutes = Math.floor((totalSeconds % 3600) / 60);
  const seconds = totalSeconds % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}:${String(f).padStart(2, '0')}`;
};

export const PreviewPanel: React.FC = () => {
  const {
    currentFrame,
    isPlaying,
    playbackRate,
    setIsPlaying,
    selectedLayerId,
    layersList,
  } = useWorkspaceStore();

  const { layerProperties } = useLayerPropertyStore();
  const selectedLayer = layersList.find((l) => l.id === selectedLayerId) || layersList[0];
  const isTextLayer = selectedLayer?.type === 'text' || selectedLayer?.type === 'text-layer';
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

  const formatTimecode = (frame: number): string => TIME_FORMAT(frame, playbackRate || 30);

  return (
    <div className="preview-panel flex-1 flex flex-col relative overflow-hidden">
        {/* Program Monitor header */}
        <div className="px-4 py-2.5 border-b border-phoenix-border text-xs font-bold flex justify-between items-center bg-phoenix-bg">
          <span className="flex items-center gap-2">
            <Icon name="display" size={12} className="text-sky-400" />
            Program Monitor
          </span>
          <span className="text-[10px] text-phoenix-muted font-mono">1920x1080 • 30fps</span>
        </div>

        {/* Preview area */}
        <div className="preview-area flex-1 relative bg-black flex items-center justify-center overflow-hidden min-h-0">
        {/* Background gradient */}
        <div className="absolute inset-0 bg-gradient-to-tr from-indigo-950 via-purple-950 to-black opacity-70" />
        <div className="w-72 h-72 bg-purple-600 rounded-full blur-3xl opacity-30 animate-pulse" />

        {/* Content */}
        <div className="z-10 text-center px-4" style={{ perspective: '1200px' }}>
          {isTextLayer ? (
            <div style={{
              transform: `translate(${textProps.positionX}px, ${textProps.positionY + textProps.baselineShift}px)`,
              transformStyle: 'preserve-3d',
            }}>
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
              <span className="mr-2">◆</span> {selectedLayer?.name || 'No layer selected'} Active View
            </div>
          )}
        </div>

        {/* Playback overlay */}
        {isPlaying && (
          <div className="absolute top-2 left-2 bg-red-500/90 text-white text-[9px] font-bold px-2 py-0.5 rounded flex items-center gap-1">
            <div className="w-1.5 h-1.5 bg-white rounded-full animate-pulse" />
            RECORDING
          </div>
        )}

        {/* Time indicator */}
        <div className="absolute bottom-2 right-2 bg-[#1C1C1C]/80 border border-[#333] px-2 py-0.5 rounded text-[9px] font-mono text-blue-400">
          {`${currentFrame} / 3600`}
        </div>
      </div>

      {/* Transport controls — matches design file exactly */}
      <div className="h-10 bg-phoenix-bg border-t border-phoenix-border flex items-center justify-between px-4 text-xs">
        <span className="font-mono text-sky-400">{formatTimecode(currentFrame)}</span>
        <div className="flex gap-4 items-center text-phoenix-muted">
          <button
            onClick={() => useWorkspaceStore.getState().setCurrentFrame(Math.max(0, currentFrame - playbackRate))}
            className="hover:text-white"
          >
            <Icon name="skip-back" size={12} />
          </button>
          <button
            onClick={() => setIsPlaying(!isPlaying)}
            className="w-8 h-8 rounded-full bg-phoenix-panel border border-phoenix-border text-white flex items-center justify-center hover:bg-phoenix-accent transition-colors"
          >
            <Icon name={isPlaying ? 'pause' : 'play'} size={12} />
          </button>
          <button
            onClick={() => useWorkspaceStore.getState().setCurrentFrame(currentFrame + playbackRate)}
            className="hover:text-white"
          >
            <Icon name="skip-forward" size={12} />
          </button>
        </div>
        <span className="text-[10px] text-phoenix-muted">RAM Ready</span>
      </div>
    </div>
  );
};
