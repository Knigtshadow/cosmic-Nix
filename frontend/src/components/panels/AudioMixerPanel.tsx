import React, { useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore';

type Channel = 'voice' | 'music' | 'sfx' | 'master';

const CHANNELS: Array<{ id: Channel; label: string; color: string }> = [
  { id: 'voice', label: 'Voice', color: '#F97316' },
  { id: 'music', label: 'Music', color: '#22D3EE' },
  { id: 'sfx', label: 'SFX', color: '#A855F7' },
  { id: 'master', label: 'Master', color: '#EC4899' },
];

/** A single vertical fader with dB readout and segmented meter. */
const Fader: React.FC<{
  label: string;
  value: number;
  color: string;
  onChange: (db: number) => void;
}> = ({ label, value, color, onChange }) => {
  const pct = ((value + 60) / 66) * 100; // -60..+6 dB -> 0..100
  const segments = 14;
  const lit = Math.round((pct / 100) * segments);
  return (
    <div className="flex flex-col items-center gap-2">
      <span className="text-[11px] font-medium text-cx-text">{label}</span>
      <div className="relative flex flex-col items-center">
        {/* Segmented meter */}
        <div className="absolute left-0 top-0 bottom-0 flex flex-col-reverse gap-[3px]">
          {Array.from({ length: segments }).map((_, i) => (
            <span
              key={i}
              className="w-1.5 h-2 rounded-[2px]"
              style={{ background: i < lit ? color : 'rgba(255,255,255,0.08)' }}
            />
          ))}
        </div>
        {/* Vertical range input */}
        <input
          type="range"
          min={-60}
          max={6}
          step={1}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-label={`${label} gain`}
          className="cx-fader h-40 w-6"
          style={{ accentColor: color }}
        />
      </div>
      <span className="text-[11px] font-mono" style={{ color }}>
        {value > 0 ? '+' : ''}{value} dB
      </span>
    </div>
  );
};

/** Decorative waveform with a noise → clean sweep. */
const Waveform: React.FC = () => {
  const bars = 48;
  return (
    <div className="cx-card p-3 mb-5 overflow-hidden">
      <div className="flex items-center justify-between mb-2">
        <span className="px-2 py-0.5 rounded-full bg-orange-500/20 text-orange-300 text-[10px] font-medium">noise</span>
        <span className="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 text-[10px] font-medium">clean voice</span>
      </div>
      <div className="flex items-center justify-between gap-[2px] h-12">
        {Array.from({ length: bars }).map((_, i) => {
          const noisy = i < bars * 0.32;
          const h = noisy
            ? 12 + ((i * 37) % 22)
            : 20 + Math.abs(Math.sin(i * 0.55)) * 34 + ((i * 13) % 8);
          return (
            <span
              key={i}
              className="flex-1 rounded-full transition-all"
              style={{
                height: `${h}%`,
                background: noisy ? 'rgba(255,255,255,0.18)' : '#F97316',
                opacity: noisy ? 0.5 : 0.9,
              }}
            />
          );
        })}
      </div>
    </div>
  );
};

const CHECKS = [
  'Reduce background noise',
  'Balance voice & music',
  'Add subtle sound effects',
];

const AudioMixerPanel: React.FC = () => {
  const audioMix = useStudioStore((s) => s.audioMix);
  const setAudioGain = useStudioStore((s) => s.setAudioGain);
  const resetAudioMix = useStudioStore((s) => s.resetAudioMix);
  const [checked, setChecked] = useState<boolean[]>([true, true, false]);

  return (
    <div className="flex flex-col h-full w-full overflow-y-auto bg-cx-base p-4">
      <div className="flex items-center gap-2 mb-4">
        <span className="text-cx-orange text-xl leading-none">◫</span>
        <div>
          <h2 className="text-sm font-semibold text-cx-text">Audio Mixer</h2>
          <p className="text-[10px] text-cx-muted">TIP 02 · Fix your audio first</p>
        </div>
        <button
          type="button"
          onClick={resetAudioMix}
          className="ml-auto px-2 py-1 rounded text-[10px] border border-cx-border bg-cx-elevated text-cx-muted hover:text-cx-text"
        >
          Reset
        </button>
      </div>

      <Waveform />

      <div className="cx-card cx-glow-orange p-4 mb-5">
        <div className="grid grid-cols-4 gap-2">
          {CHANNELS.map((ch) => (
            <Fader
              key={ch.id}
              label={ch.label}
              value={audioMix[ch.id]}
              color={ch.color}
              onChange={(db) => setAudioGain(ch.id, db)}
            />
          ))}
        </div>
      </div>

      <div className="space-y-2">
        {CHECKS.map((label, i) => (
          <label
            key={label}
            className="flex items-center gap-3 px-3 py-2.5 rounded-lg border border-cx-border bg-cx-elevated cursor-pointer hover:border-orange-400/40"
          >
            <input
              type="checkbox"
              checked={checked[i]}
              onChange={(e) => {
                const next = [...checked];
                next[i] = e.target.checked;
                setChecked(next);
              }}
              className="accent-orange-500 w-4 h-4"
            />
            <span className="text-xs text-cx-text">{label}</span>
          </label>
        ))}
      </div>

      <div className="mt-4 flex items-center gap-2 px-3 py-2.5 rounded-lg border border-orange-400/30 bg-orange-500/10">
        <span className="text-orange-300">✦</span>
        <span className="text-[11px] text-orange-200/90">
          Clear sound keeps people watching.
        </span>
      </div>
    </div>
  );
};

export default AudioMixerPanel;
