import React, { useRef, useState, useEffect, useCallback } from 'react';
import { useWorkspaceStore, formatTimecode } from '@/stores/workspaceStore.ts';

/* ── Timeline Shell ────────────────────────────────────────────────────
   Bottom panel of Crimson workspace matching Cosmic_Nix_Alpha.html.
   Split: left = 360px layer list with type color dots
          right = time ruler + layer clip bars + scrubbing playhead
   ────────────────────────────────────────────────────────────────── */

export const TimelineShell: React.FC = () => {
  const {
    activeProject,
    layersList,
    selectedLayerId,
    setSelectedLayerId,
    currentTime,
    setCurrentTime,
    duration,
    zoom,
  } = useWorkspaceStore();

  const timelineTrackRef = useRef<HTMLDivElement>(null);
  const [isScrubbing, setIsScrubbing] = useState(false);

  const getLayerDotColor = (type: string) => {
    switch (type) {
      case 'text': return 'bg-purple-400';
      case 'camera': return 'bg-teal-400';
      case 'shape': return 'bg-yellow-400';
      case 'audio': return 'bg-green-400';
      case 'light': return 'bg-yellow-300';
      case 'adjustment': return 'bg-red-400';
      case 'video': return 'bg-sky-400';
      default: return 'bg-indigo-400';
    }
  };

  const handleTimelineScrub = useCallback((clientX: number) => {
    if (!timelineTrackRef.current) return;
    const rect = timelineTrackRef.current.getBoundingClientRect();
    const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / rect.width));
    setCurrentTime(ratio * duration);
  }, [duration, setCurrentTime]);

  const handleMouseDown = (e: React.MouseEvent) => {
    setIsScrubbing(true);
    handleTimelineScrub(e.clientX);
  };

  useEffect(() => {
    const onMouseMove = (e: MouseEvent) => {
      if (isScrubbing) {
        handleTimelineScrub(e.clientX);
      }
    };
    const onMouseUp = () => {
      if (isScrubbing) {
        setIsScrubbing(false);
      }
    };
    if (isScrubbing) {
      window.addEventListener('mousemove', onMouseMove);
      window.addEventListener('mouseup', onMouseUp);
      return () => {
        window.removeEventListener('mousemove', onMouseMove);
        window.removeEventListener('mouseup', onMouseUp);
      };
    }
  }, [isScrubbing, handleTimelineScrub]);

  return (
    <div className="timeline-shell h-full flex flex-col min-h-0 select-none">
      {/* Header bar */}
      <div className="h-8 bg-phoenix-bg border-b border-phoenix-border flex items-center px-4 justify-between text-xs">
        <div className="flex items-center gap-4">
          <span className="font-bold text-white flex items-center gap-2">
            <i className="fa-solid fa-layer-group text-sky-400"></i>
            <span>Timeline: {activeProject?.name || 'Deep_Space_Sequence'}</span>
          </span>
          <span className="font-mono text-sky-400 bg-black/40 px-2 py-0.5 rounded border border-phoenix-border">
            {formatTimecode(currentTime)}
          </span>
        </div>
      </div>

      {/* Main timeline body */}
      <div className="flex flex-1 overflow-hidden min-h-0">
        {/* Layer list (Left column) */}
        <div className="w-[360px] bg-phoenix-bg border-r border-phoenix-border flex flex-col text-xs text-phoenix-muted select-none overflow-y-auto custom-scrollbar">
          <div className="h-7 border-b border-phoenix-border px-3 flex items-center justify-between font-bold text-white text-[10px]">
            <span>Layer Name & Type</span>
          </div>
          {layersList.map((layer) => (
            <div
              key={layer.id}
              onClick={() => setSelectedLayerId(layer.id)}
              className={`ae-track-row px-3 justify-between font-medium text-white cursor-pointer ${
                selectedLayerId === layer.id ? 'selected' : ''
              }`}
            >
              <span className="flex items-center gap-2">
                <span className={`w-2 h-2 rounded-full ${getLayerDotColor(layer.type)}`}></span>
                <span>{layer.id}. {layer.name}</span>
              </span>
            </div>
          ))}
        </div>

        {/* Timeline Tracks & Ruler (Right column) */}
        <div className="flex-1 relative bg-phoenix-bg overflow-x-auto flex flex-col custom-scrollbar min-w-0">
          {/* Time ruler */}
          <div className="h-7 border-b border-phoenix-border relative flex text-[10px] text-phoenix-muted font-mono select-none bg-[#0e1116]">
            <div className="absolute left-[5%]">0:00:00</div>
            <div className="absolute left-[25%]">0:00:02</div>
            <div className="absolute left-[45%]">0:00:04</div>
            <div className="absolute left-[65%]">0:00:06</div>
            <div className="absolute left-[85%]">0:00:08</div>
          </div>

          {/* Track lanes and playhead */}
          <div
            ref={timelineTrackRef}
            className="relative flex-1 cursor-pointer overflow-hidden"
            style={{ width: `${100 * zoom}%` }}
            onMouseDown={handleMouseDown}
          >
            {layersList.map((layer, idx) => (
              <div
                key={layer.id}
                className="ae-track-row relative"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedLayerId(layer.id);
                }}
              >
                <div
                  className={`ae-clip-bar ${layer.type}`}
                  style={{ left: `${5 + idx * 1.5}%`, width: '75%' }}
                >
                  {layer.name}
                </div>
              </div>
            ))}

            {/* Playhead */}
            <div
              className="ae-playhead"
              style={{ left: `${Math.min(100, Math.max(0, (currentTime / duration) * 100))}%` }}
            />
          </div>
        </div>
      </div>
    </div>
  );
};

export default TimelineShell;
