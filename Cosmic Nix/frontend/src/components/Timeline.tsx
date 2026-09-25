// Timeline component - displays tracks, clips, playhead, ruler, markers
// Uses dnd-kit for dragging clips (Architecture §13)
// Uses GSAP for timeline animations (Architecture §11)

import React from 'react';
import { useAppStore } from '@/stores/appStore';

const Timeline: React.FC = () => {
  const { timeline, playback, setCurrentTime, togglePlay } = useAppStore();
  
  // Timeline tracks
  const tracks = [
    { id: 'video1', name: 'Video 1', type: 'video' },
    { id: 'video2', name: 'Video 2', type: 'video' },
    { id: 'audio1', name: 'Audio 1', type: 'audio' },
    { id: 'audio2', name: 'Audio 2', type: 'audio' },
  ];

  return (
    <div className="flex flex-col h-full bg-[#0a0a0c]">
      {/* Timeline Header */}
      <div className="flex items-center justify-between p-2 border-b border-white/10">
        <div className="flex items-center gap-2">
          <button
            onClick={togglePlay}
            className="pro-btn px-3 py-1.5 rounded bg-[#0A84FF]/20 hover:bg-[#0A84FF]/40 text-[#0A84FF]"
          >
            {playback.isPlaying ? '⏸ Pause' : '▶ Play'}
          </button>
          
          <input
            type="range"
            min="0"
            max="100"
            defaultValue="0"
            className="flex-1 h-2 bg-white/10 rounded-lg appearance-none cursor-pointer"
            onChange={(e) => setCurrentTime(Number(e.target.value))}
          />
        </div>
        
        <div className="flex items-center gap-4 text-xs font-mono text-[#86868B]">
          <span>{timeline.currentTime.toFixed(2)}s</span>
          <span>Mode: {timeline.mode}</span>
          <span>Zoom: {timeline.zoom.toFixed(2)}x</span>
        </div>
      </div>
      
      {/* Timeline Tracks */}
      <div className="flex-1 overflow-y-auto">
        {tracks.map((track) => (
          <div key={track.id} className="h-24 border-b border-white/5 relative">
            {/* Track Header */}
            <div className="absolute top-0 left-0 right-0 h-6 bg-white/5 flex items-center px-2 border-b border-white/5">
              <span className="text-xs text-[#86868B]">{track.name}</span>
            </div>
            
            {/* Track Content */}
            <div className="absolute top-6 left-0 right-0 h-16 p-2">
              {/* Clips would go here */}
              <div className="h-full w-full bg-white/5 rounded border border-white/5" />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
};

export default Timeline;
