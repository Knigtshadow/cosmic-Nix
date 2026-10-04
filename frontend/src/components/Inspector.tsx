// Inspector panel — Properties / Effects / Controls / Masks / Compositing / Animation tabs
import React, { useCallback } from 'react';
import { useAppStore } from '@/stores/appStore.ts';

const Inspector: React.FC = () => {
  const {
    timeline,
    frameRate,
    durationFrames,
    properties,
    setCurrentTime,
  } = useAppStore();

  const duration = (durationFrames / frameRate);
  const tc = frameRate;
  const time = timeline.currentTime;
  const hh = String(Math.floor(time / 3600)).padStart(2, '0');
  const mm = String(Math.floor((time % 3600) / 60)).padStart(2, '0');
  const ss = String(Math.floor(time % 60)).padStart(2, '0');
  const ff = String(Math.round((time % 1) * tc)).padStart(2, '0');
  const timecode = `${hh}:${mm}:${ss}:${ff}`;
  const playheadPx = duration > 0 ? (timeline.currentTime / duration) * 100 : 0;

  const handleRulerClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const seconds = (x / rect.width) * duration;
    setCurrentTime(Math.max(0, Math.min(duration, seconds)));
  }, [duration, setCurrentTime]);

  const stages = [
    { id: 'timeline',  label: 'Timeline',    icon: 'clock' },
    { id: 'graph',     label: 'Graph Editor', icon: 'chart' },
    { id: 'keys',      label: 'Property Keys', icon: 'key' },
    { id: 'markers',   label: 'Markers',      icon: 'flag' },
  ];

  return (
    <div className="inspector-dock shrink-0" style={{ height: '100%', display: 'flex', flexDirection: 'column' }}>
      {/* Inspector header */}
      <div className="flex items-center justify-between px-3 py-1.5 border-b border-[var(--border)] bg-[var(--bg-2)] shrink-0" style={{ height: 32 }}>
        <span className="text-[10px] font-semibold text-[var(--text-dim)] uppercase tracking-wider">Inspector</span>
        <div className="flex items-center gap-2">
          {/* Stage mode tabs */}
          {stages.map(s => (
            <button key={s.id} className={`text-[10px] px-2 py-0.5 rounded ${timeline.mode === s.id ? 'bg-[var(--accent)]/20 text-[var(--accent)]' : 'text-[var(--text-dim)] hover:text-[var(--text)]'}`}
              onClick={() => { }}>
              {s.label}
            </button>
          ))}
        </div>
      </div>

      {/* Properties tab */}
      <div className="flex-1 overflow-y-auto" style={{ background: 'var(--bg-1)' }}>
        <div className="p-2 space-y-1.5">
          {/* Transform section */}
          <div className="text-[9px] font-semibold text-[var(--accent)] uppercase tracking-wider px-1 pb-1">Transform</div>
          {['Position', 'Scale', 'Rotation', 'Opacity', 'Anchor Point'].map(prop => (
            <div key={prop} className="flex items-center gap-2 text-[11px] text-[var(--text-dim)]">
              <span className="w-2 h-2 rounded-full bg-purple-500 shrink-0" />
              <span className="flex-1">{prop}</span>
              <span className="text-[10px] text-[var(--text-muted)] font-mono">—</span>
            </div>
          ))}

          <div className="h-px bg-[var(--border)] my-2" />

          {/* Effects section */}
          <div className="text-[9px] font-semibold text-[var(--accent)] uppercase tracking-wider px-1 pb-1">Effects</div>
          <div className="flex items-center gap-1.5 text-[11px] text-[var(--text)] bg-[var(--bg-2)] rounded px-1.5 py-0.5 border border-[var(--border)]">
            <span className="text-[10px] text-[var(--text-dim)]">V</span>
            <span className="flex-1">Lumetri Grade</span>
            <span className="text-[10px] text-[var(--text-dim)]">fx</span>
          </div>

          <div className="h-px bg-[var(--border)] my-2" />

          {/* No selection */}
          <div className="text-[10px] text-[var(--text-dim)] text-center py-4 italic">
            Select a layer to inspect properties
          </div>
        </div>
      </div>
    </div>
  );
};

export default Inspector;
