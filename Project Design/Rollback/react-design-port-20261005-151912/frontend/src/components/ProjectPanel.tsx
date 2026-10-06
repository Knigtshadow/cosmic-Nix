// Project panel — media bin / layers / composition browser
import React from 'react';
import { useAppStore } from '@/stores/appStore.ts';

const ProjectPanel: React.FC = () => {
  const {
    timeline,
    frameRate,
    durationFrames,
    projectName,
  } = useAppStore();

  const tc = frameRate;
  const time = timeline.currentTime;
  const hh = String(Math.floor(time / 3600)).padStart(2, '0');
  const mm = String(Math.floor((time % 3600) / 60)).padStart(2, '0');
  const ss = String(Math.floor(time % 60)).padStart(2, '0');
  const ff = String(Math.round((time % 1) * tc)).padStart(2, '0');
  const timecode = `${hh}:${mm}:${ss}:${ff}`;

  const duration = (durationFrames / frameRate);
  const playheadPx = duration > 0 ? (timeline.currentTime / duration) * 100 : 0;

  const sampleMedia = [
    { id: 'm1', name: 'intro_cut.mp4', type: 'video', thumb: 'https://i.pravatar.cc/100?img=12', duration: 12.4, size: '48 MB' },
    { id: 'm2', name: 'bg_space.mov', type: 'video', thumb: 'https://i.pravatar.cc/100?img=47', duration: 8.2, size: '124 MB' },
    { id: 'm3', name: 'voiceover.wav', type: 'audio', thumb: '', duration: 34.1, size: '6 MB' },
    { id: 'm4', name: 'logo_ai.png', type: 'image', thumb: 'https://i.pravatar.cc/100?img=33', duration: 0, size: '2 MB' },
  ];

  const sampleLayers = [
    { id: 'l1', name: 'Video 1', type: 'video', visible: true, locked: false, in: 0, out: 120 },
    { id: 'l2', name: 'Lumetri Grade', type: 'fx', visible: true, locked: false, in: 0, out: 120 },
    { id: 'l3', name: 'Text - Title', type: 'text', visible: true, locked: false, in: 10, out: 60 },
    { id: 'l4', name: 'Audio 1', type: 'audio', visible: true, locked: false, in: 0, out: 120 },
    { id: 'l5', name: 'Solid - Black', type: 'solid', visible: false, locked: true, in: 0, out: 120 },
  ];

  return (
    <div className="project-dock shrink-0" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Panel header */}
      <div className="flex items-center justify-between px-2 py-1 border-b border-[var(--border)] bg-[var(--bg-2)] shrink-0" style={{ height: 28 }}>
        <span className="text-[10px] font-semibold text-[var(--text-dim)] uppercase tracking-wider">Project</span>
        <div className="flex items-center gap-1">
          <span className="text-[8px] text-[var(--text-muted)]">{projectName || 'Untitled Project'}</span>
        </div>
      </div>

      {/* Tabs */}
      <div className="flex border-b border-[var(--border)] bg-[var(--bg-2)] shrink-0" style={{ height: 28 }}>
        {['Media', 'Layers'].map(tab => (
          <button key={tab} className={`flex-1 text-[10px] py-0 active:scale-95 transition-all ${tab === 'Media' ? 'text-[var(--accent)] border-b-2 border-[var(--accent)]' : 'text-[var(--text-dim)] hover:text-[var(--text)]'}`}
            onClick={() => {}}>
            {tab}
          </button>
        ))}
      </div>

      {/* Media tab content */}
      <div className="flex-1 overflow-y-auto" style={{ background: 'var(--bg-1)' }}>
        <div className="p-2 space-y-1.5 text-[11px]">
          {sampleMedia.map(m => (
            <div key={m.id} className="flex items-center gap-2 rounded cursor-pointer hover:bg-[var(--hover)] px-1.5 py-1 transition group"
              onClick={() => {/* select media */ }}>
              {m.thumb ? (
                <img src={m.thumb} alt="" className="w-8 h-8 rounded object-cover shrink-0 bg-black/40" />
              ) : (
                <div className="w-8 h-8 rounded bg-[var(--bg-3)] flex items-center justify-center shrink-0 text-[var(--text-dim)] text-xs">
                  {m.type === 'audio' ? '♪' : m.type === 'image' ? '🖼' : '▶'}
                </div>
              )}
              <div className="flex-1 min-w-0">
                <div className="truncate text-[11px] text-[var(--text)]">{m.name}</div>
                <div className="text-[9px] text-[var(--text-muted)] font-mono">{m.duration.toFixed(1)}s · {m.size}</div>
              </div>
              <div className="opacity-0 group-hover:opacity-100 transition text-[9px] text-[var(--text-dim)]">
                +
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
};

export default ProjectPanel;
