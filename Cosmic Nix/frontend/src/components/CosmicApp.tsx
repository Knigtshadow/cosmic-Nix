import React, { useMemo, useEffect, useState, useRef, useCallback } from 'react';
import { useAppStore } from '@/stores/appStore.ts';
import ProjectPanel from './ProjectPanel';
import { useUndoRedoStore, useUndoRedoShortcuts } from '@/stores/undoStore.ts';
import { useEditorStore } from '@/stores/editor-store.ts';
import { newProject, saveProject, saveProjectAs, loadFromFile, startAutoSave, stopAutoSave, hasUnsavedChanges, markDirty, getProjectData } from '@/engines/projectEngine.ts';
import { addKeyframe, getValueAtTime, Keyframe, KeyframeTrack } from '@/engines/keyframeEngine.ts';
import { showToast } from '@/utils/toast.ts';
import { buildScene, renderFrame, cleanupScene, disposeScene } from '@/rendering/compositor.ts';
import { initThreeScene, renderThree, cleanupThree } from '@/rendering/three-3d.ts';

// ── Icon helper — lazy-load Lucide from window ──────────────────────
const Icon = ({ name, size = 14, className = '' }: { name: string; size?: number; className?: string }) => {
  const [Cmp, setCmp] = useState<React.ComponentType<{ size?: number; className?: string }> | null>(null);
  useEffect(() => {
    const lucide = (window as any)?.lucide;
    if (lucide?.icons[name]) setCmp(() => lucide.icons[name]);
  }, [name]);
  return Cmp ? <Cmp size={size} className={className} /> : null;
};

// ── Toolbar ──────────────────────────────────────────────────────────
const Toolbar: React.FC<{ store: any; actions: any }> = ({ store, actions }) => {
  const tc = store.frameRate;
  const time = store.timeline.currentTime;
  const hh = String(Math.floor(time / 3600)).padStart(2, '0');
  const mm = String(Math.floor((time % 3600) / 60)).padStart(2, '0');
  const ss = String(Math.floor(time % 60)).padStart(2, '0');
  const ff = String(Math.round((time % 1) * tc)).padStart(2, '0');
  const timecode = `${hh}:${mm}:${ss}:${ff}`;

  return (
    <div className="flex flex-col h-full">
      {/* Menu bar */}
      <nav className="h-6 bg-[#050505] border-b border-white/5 flex items-center px-2 text-[11px] text-[#777] z-50 shrink-0 w-full">
        <div className="flex items-center gap-0.5">
          {['File', 'Edit', 'Composition', 'Layer', 'Effect', 'Tools', 'View', 'Window', 'Help'].map((item) => (
            <button key={item} className="px-2.5 py-1 hover:bg-white/10 hover:text-white rounded cursor-pointer transition"
              style={{ color: item === 'File' ? '#FFF' : undefined }}>
              {item}
            </button>
          ))}
        </div>
        <div className="ml-auto flex items-center gap-3 pr-2">
          <div className="flex items-center gap-1.5 px-2 py-0.5 rounded text-[9px] text-[#4ADE80] bg-[#050505]">
            <div className="w-1.5 h-1.5 rounded-full bg-green-500 shadow-[0_0_5px_#28BC4E]" />
            <span>AI Engine</span>
          </div>
          <div className="w-px h-3 bg-white/10" />
          <div className="flex items-center gap-2 text-[10px]">
            <span className="text-[#777]">Workspace:</span>
            <span className="text-white font-medium">Default</span>
          </div>
        </div>
      </nav>

      {/* Playback toolbar */}
      <header className="h-10 glass-panel border-b-0 flex items-center justify-between px-3 z-40 shrink-0">
        <div className="flex items-center gap-2">
          <button onClick={() => actions.togglePlay()}
            className="p-1.5 hover:bg-white/10 rounded transition text-white" title="Play/Pause (Space)">
            <Icon name={store.playback.isPlaying ? 'pause' : 'play'} size={14} className="fill-current" />
          </button>
          <button onClick={() => actions.setCurrentTime(Math.max(0, time - 1 / tc))}
            className="p-1.5 hover:bg-white/10 rounded transition text-white/70" title="Previous Frame">
            <Icon name="skip-back" size={14} />
          </button>
          <button onClick={() => actions.setCurrentTime(time + 1 / tc)}
            className="p-1.5 hover:bg-white/10 rounded transition text-white/70" title="Next Frame">
            <Icon name="skip-forward" size={14} />
          </button>
          <button className="p-1.5 hover:bg-white/10 rounded transition text-white/70" title="Loop">
            <Icon name="repeat" size={14} />
          </button>
          <div className="w-px h-4 bg-white/10 mx-1" />
          <div className="flex items-center gap-1 bg-black/40 rounded px-2 py-0.5">
            <span className="font-mono text-[11px] tracking-wider text-[#0A84FF]">{timecode}</span>
            <span className="font-mono text-[10px] text-[#777]">/ 00:01:30:00</span>
          </div>
        </div>

        <div className="flex items-center gap-1 bg-black/40 rounded-lg p-1 border border-white/5">
          {[
            { icon: 'mouse-pointer-2', label: 'Move (V)', active: true },
            { icon: 'scissors', label: 'Razor (C)', active: false },
            { icon: 'type', label: 'Text (T)', active: false },
            { icon: 'hexagon', label: 'Shape (S)', active: false },
            { icon: 'split', label: 'Transition', active: false },
            { icon: 'video', label: '3D Camera', active: false },
            { icon: 'hand', label: 'Hand (H)', active: false },
          ].map((tool, i) => (
            <button key={i} title={tool.label}
              className={`p-1.5 rounded transition ${tool.active ? 'text-[#0A84FF]' : 'text-[#777] hover:text-white'}`}>
              <Icon name={tool.icon} size={14} />
            </button>
          ))}
          <div className="w-px h-4 bg-white/10 mx-1" />
          <button className="p-1.5 rounded text-[#0A84FF]" title="Safe Margins">
            <Icon name="maximize" size={11} />
            <span className="text-[8px] ml-1">SAFETY</span>
          </button>
        </div>

        <div className="flex items-center gap-2">
          <button className="text-xs text-[#777] hover:text-white transition px-2 py-1 rounded">
            <Icon name="sliders-horizontal" size={10} className="mr-1" />
            Scopes
          </button>
          <div className="w-px h-4 bg-white/10" />
          <button className="px-3 py-1 bg-[#0A84FF] hover:bg-[#1C6FFF] text-white text-xs font-semibold rounded transition shadow-[0_0_10px_rgba(10,132,255,0.3)]">
            <Icon name="download" size={12} className="mr-1" />
            Export
          </button>
        </div>
      </header>

      {/* Workspace strip */}
      <div className="flex items-center gap-2 px-3 py-1 bg-[#050505] border-b border-white/5 overflow-x-auto no-scrollbar">
        <span className="text-[9px] text-[#777] mr-2 shrink-0">WORKSPACE</span>
        {([
          { id: 'edit', label: 'Edit', icon: 'scissors' },
          { id: 'color', label: 'Color', icon: 'palette' },
          { id: 'fusion', label: 'Fusion', icon: 'nodes' },
          { id: 'audio', label: 'Fairlight', icon: 'audio-lines' },
          { id: 'motion', label: 'Motion', icon: 'key-round' },
        ] as const).map((w) => (
          <button key={w.id} className={`flex-shrink-0 flex items-center gap-1.5 px-2.5 py-0.5 rounded text-[10px] transition ${w.id === 'edit' ? 'text-white bg-white/10' : 'text-[#777] hover:text-white'}`}
            onClick={() => {}}>
            <Icon name={w.icon} size={10} />
            {w.label}
          </button>
        ))}

        <div className="ml-4 flex items-center gap-1 shrink-0">
          <div className="relative group">
            <button className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] text-[#777] hover:text-white transition border border-white/5">
              <Icon name="layout-panel-left" size={10} />
              Panels
              <Icon name="chevron-down" size={8} className="opacity-50" />
            </button>
            <div className="absolute left-0 top-full mt-1 w-32 bg-[#121214] border border-white/10 rounded-md shadow-xl py-1 hidden group-hover:block transition-all">
              {['Project Bin', 'Effect Controls', 'Effects Library'].map((label) => (
                <button key={label} className="w-full text-left px-3 py-1.5 text-[10px] text-white hover:bg-white/10 flex items-center gap-2">
                  <Icon name={label === 'Project Bin' ? 'folder' : label === 'Effect Controls' ? 'sliders-horizontal' : 'wand-2'} size={10} />
                  {label}
                </button>
              ))}
            </div>
          </div>

          <div className="relative group">
            <button className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] text-[#777] hover:text-white transition border border-white/5">
              <Icon name="activity" size={10} />
              Scopes
              <Icon name="chevron-down" size={8} className="opacity-50" />
            </button>
            <div className="absolute left-0 top-full mt-1 w-28 bg-[#121214] border border-white/10 rounded-md shadow-xl py-1 hidden group-hover:block transition-all">
              <button className="w-full text-left px-3 py-1.5 text-[10px] text-white hover:bg-white/10 flex items-center gap-2">
                <Icon name="bar-chart-2" size={10} /> Open Scopes
              </button>
            </div>
          </div>

          <div className="relative group">
            <button className="flex items-center gap-1 px-2 py-0.5 rounded text-[10px] text-[#0A84FF] border border-[#0A84FF]/30 bg-[#0A84FF]/10 hover:bg-[#0A84FF]/20 transition">
              <Icon name="bot" size={10} />
              AI Tools
              <Icon name="chevron-down" size={8} className="opacity-50" />
            </button>
            <div className="absolute left-0 top-full mt-1 w-36 bg-[#121214] border border-[#0A84FF]/30 rounded-md shadow-[0_0_15px_rgba(10,132,255,0.15)] py-1 hidden group-hover:block transition-all">
              {[
                { label: 'AI Copilot', icon: 'sparkles', color: true },
                { label: 'Auto-Cut Silence', icon: 'scissors', color: false },
                { label: 'Auto-Captions', icon: 'type', color: false },
              ].map((item) => (
                <button key={item.label}
                  className={`w-full text-left px-3 py-1.5 text-[10px] flex items-center gap-2 ${item.color ? 'text-[#0A84FF] hover:bg-[#0A84FF]/20' : 'text-white hover:bg-white/10'}`}>
                  <Icon name={item.icon} size={10} />
                  {item.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        {/* Tool strip */}
        <div className="ml-auto flex items-center gap-1 bg-gradient-to-r from-[#0A84FF]/5 via-white/5 to-[#0A84FF]/5 rounded-lg px-2 py-1 border border-white/10 shadow-[0_0_15px_rgba(255,255,255,0.05)] max-w-[320px]">
          {([
            { icon: 'mouse-pointer-2', label: 'Move', shortcut: 'V', active: true },
            { icon: 'scissors', label: 'Razor', shortcut: 'C', active: false },
            { icon: 'type', label: 'Text', shortcut: 'T', active: false },
            { icon: 'hexagon', label: 'Shape', shortcut: 'S', active: false },
            { icon: 'split', label: 'Transition', shortcut: 'D', active: false },
          ] as const).map((t) => (
            <button key={t.label} className={`flex-shrink-0 p-1 rounded transition ${t.active ? 'text-[#0A84FF]' : 'text-[#777] hover:text-white'}`}
              title={`${t.label} (${t.shortcut})`}>
              <Icon name={t.icon} size={11} />
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

// ── Project Bin ──────────────────────────────────────────────────────
const ProjectBin: React.FC = () => {
  const folders = [
    { id: 'f1', name: 'Project', children: [
      { id: 'comp1', name: 'Deep_Space_Sequence', type: 'comp' },
    ]},
    { id: 'f2', name: 'Assets', children: [
      { id: 'a1', name: '1_DeepSpace_Main.mov', type: 'video' },
      { id: 'a2', name: 'AI_Voiceover.wav', type: 'audio' },
      { id: 'a3', name: 'Gemini Storyboard', type: 'ai' },
    ]},
  ];

  return (
    <div className="flex-1 flex flex-col h-full">
      <div className="flex-1 overflow-auto p-2 space-y-1 text-[10px]">
        <div className="text-[#777] uppercase tracking-wider text-[9px] px-2 py-2 border-b border-[#252525] mb-2">Compositions</div>
        {folders[0].children.map((item) => (
          <div key={item.id} className="flex items-center gap-2 p-2 rounded bg-[#202633] border border-[#314158] text-white hover:bg-[#252d42] cursor-pointer transition">
            <Icon name="film" size={12} className="text-[#0A84FF]" />
            <span>{item.name}</span>
          </div>
        ))}
        <div className="text-[#777] uppercase tracking-wider text-[9px] px-2 py-2 border-b border-[#252525] mt-2 mb-2">Assets</div>
        {folders[1].children.map((item) => (
          <div key={item.id}
            className="flex items-center gap-2 p-2 rounded hover:bg-[#1c1c1c] cursor-pointer transition"
            style={{ color: item.type === 'video' ? '#b6ddff' : item.type === 'audio' ? '#b8f4ce' : '#fbbf24' }}>
            <Icon name={item.type === 'video' ? 'video' : item.type === 'audio' ? 'mic' : 'sparkles'} size={12} />
            <span className="truncate">{item.name}</span>
          </div>
        ))}
      </div>
      <div className="h-8 bg-[#151515] border-t border-[#252525] flex items-center justify-between px-3">
        <span className="text-[9px] text-[#777]">Project</span>
        <button className="text-[9px] text-[#0A84FF] hover:underline">+ New Composition</button>
      </div>
    </div>
  );
};

// ── Preview ──────────────────────────────────────────────────────────
const Preview: React.FC<{ store: any }> = ({ store }) => {
  const tc = store.frameRate;
  const time = store.timeline.currentTime;
  const hh = String(Math.floor(time / 3600)).padStart(2, '0');
  const mm = String(Math.floor((time % 3600) / 60)).padStart(2, '0');
  const ss = String(Math.floor(time % 60)).padStart(2, '0');
  const ff = String(Math.round((time % 1) * tc)).padStart(2, '0');
  const timecode = `${hh}:${mm}:${ss}:${ff}`;

  return (
    <div className="flex-1 flex flex-col min-h-0 bg-black relative overflow-hidden">
      <div className="flex-1 bg-black relative flex items-center justify-center overflow-hidden">
        <img src="https://images.unsplash.com/photo-1462331940025-496dfbfc7564?q=80&w=1000&auto=format&fit=crop"
          className="w-full h-full object-cover opacity-80" alt="Preview" />
        <div className="absolute inset-0 bg-gradient-to-t from-black/60 via-transparent to-black/20 pointer-events-none" />
        <div className="absolute bottom-12 text-2xl font-bold text-white tracking-[.22em] drop-shadow-md">
          DEEP SPACE SUITE
        </div>
        <div className="absolute top-4 left-4 glass-panel px-2 py-1 rounded text-[9px] text-[#777] font-mono">
          1920 × 1080 · 24 fps · Full
        </div>
      </div>
      <div className="h-8 bg-[#151515] flex items-center justify-between px-3 border-t border-[#252525]">
        <span className="font-mono text-[10px] text-[#0A84FF]">{timecode}</span>
        <div className="flex gap-4">
          <button className="text-[#777] hover:text-white transition"><Icon name="skip-back" size={14} /></button>
          <button className="text-white hover:text-[#0A84FF] transition fill-current" onClick={() => store.togglePlay()}>
            <Icon name={store.playback.isPlaying ? 'pause' : 'play'} size={14} />
          </button>
          <button className="text-[#777] hover:text-white transition" onClick={() => store.setCurrentTime(Math.min(90, store.timeline.currentTime + 1 / tc))}>
            <Icon name="skip-forward" size={14} />
          </button>
        </div>
        <span className="text-[9px] text-[#777]">Fit · Full</span>
      </div>
    </div>
  );
};

// ── Inspector ────────────────────────────────────────────────────────
const Inspector: React.FC<{ store: any }> = ({ store }) => {
  const tabs = ['Properties', 'Effect Controls', 'Effects', 'Masks', 'Compositing', 'Animation'];
  const [activeTab, setActiveTab] = useState('Properties');
  const sel = store.properties.selectedLayer;

  return (
    <div className="flex flex-col h-full w-[280px] glass-panel border-l border-[#282828] shrink-0">
      <div className="flex items-center border-b border-[#252525] overflow-x-auto no-scrollbar">
        {tabs.map((tab) => (
          <button key={tab} onClick={() => setActiveTab(tab)}
            className={`flex-shrink-0 px-3 py-1.5 text-[10px] border-b-2 transition ${activeTab === tab ? 'text-white border-[#0A84FF] bg-[#0A84FF]/5' : 'text-[#777] border-transparent hover:text-white'}`}>
            {tab}
          </button>
        ))}
      </div>

      <div className="flex-1 overflow-auto p-3 text-[10px]">
        {activeTab === 'Properties' && (
          <div className="space-y-3">
            <div className="text-[9px] font-bold text-[#888] uppercase tracking-widest mb-2">Transform</div>
            {([
              { label: 'Position', value: '960, 540', icon: 'move' as const },
              { label: 'Scale', value: '100%', icon: 'search' as const },
              { label: 'Rotation', value: '0°', icon: 'rotate-cw' as const },
              { label: 'Opacity', value: '100%', icon: 'eye' as const },
              { label: 'Anchor Point', value: '960, 540', icon: 'anchor' as const },
            ] as const).map((prop) => (
              <div key={prop.label} className="flex items-center justify-between py-1 border-b border-[#252525]">
                <div className="flex items-center gap-2">
                  <Icon name={prop.icon} size={10} className="text-[#777]" />
                  <span className="text-[#CCC]">{prop.label}</span>
                </div>
                <input type="text" className="pro-input text-center w-20 text-[9px]" value={prop.value} readOnly />
              </div>
            ))}
            <div className="flex items-center gap-2 pt-2">
              <input type="checkbox" className="accent-[#0A84FF]" defaultChecked />
              <span className="text-[#CCC]">Enable Motion Blur</span>
            </div>
          </div>
        )}

        {activeTab === 'Effect Controls' && (
          <div className="space-y-3">
            <div className="text-[9px] font-bold text-[#888] uppercase tracking-widest mb-2">Lumetri Color</div>
            {([
              { label: 'Temperature', val: -15, min: -100, max: 100 },
              { label: 'Contrast', val: 20, min: -100, max: 100 },
              { label: 'Saturation', val: 110, min: 0, max: 200 },
              { label: 'Exposure', val: 0, min: -100, max: 100 },
            ] as const).map((p) => (
              <div key={p.label} className="space-y-1">
                <div className="flex justify-between text-[#CCC]">
                  <span>{p.label}</span>
                  <span className="font-mono text-[9px] text-[#777]">{p.val}</span>
                </div>
                <input type="range" className="w-full accent-[#0A84FF]" value={p.val} min={p.min} max={p.max} />
              </div>
            ))}
          </div>
        )}

        {activeTab === 'Effects' && (
          <div className="space-y-2">
            <div className="flex items-center gap-2 mb-2">
              <input type="text" className="pro-input flex-1 text-[9px]" placeholder="Search effects..." />
              <Icon name="search" size={10} className="text-[#777]" />
            </div>
            {['Gaussian Blur', 'Glow', 'Film Grain', 'Light Sweep', 'Deep Glow'].map((fx) => (
              <label key={fx} className="flex items-center gap-2 p-1.5 rounded hover:bg-[#252525] cursor-pointer border border-transparent hover:border-[#0A84FF]/30">
                <input type="checkbox" className="accent-[#0A84FF]" />
                <span className="text-[#CCC]">{fx}</span>
                <span className="ml-auto text-[8px] text-[#777] bg-[#1c1c1c] px-1 rounded">FX</span>
              </label>
            ))}
          </div>
        )}

        {activeTab === 'Masks' && (
          <div className="space-y-2">
            <button className="w-full btn justify-center text-[9px]"><Icon name="plus" size={10} /> New Mask</button>
            <div className="text-[9px] text-[#777] py-1">No masks applied</div>
          </div>
        )}

        {activeTab === 'Compositing' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <span className="text-[#CCC]">Blend Mode</span>
              <select className="pro-input text-[9px] w-28" defaultValue="Normal">
                <option>Normal</option><option>Multiply</option><option>Screen</option><option>Add</option>
              </select>
            </div>
            <div className="flex items-center justify-between">
              <span className="text-[#CCC]">Opacity</span>
              <input type="text" className="pro-input text-center w-16 text-[9px]" value="100%" readOnly />
            </div>
          </div>
        )}

        {activeTab === 'Animation' && (
          <div className="space-y-2 text-[#777]">
            <div className="text-[9px] text-[#888] font-bold uppercase mb-1">No animated properties</div>
            <div>Select a layer with keyframes to view animation data.</div>
          </div>
        )}
      </div>
    </div>
  );
};

// ── Timeline ─────────────────────────────────────────────────────────
const Timeline: React.FC<{ store: any; actions: any }> = ({ store, actions }) => {
  const { timelineClips, timelineTracks, markers, snapEnabled, zoomLevel, timeline } = store;
  const fps = store.frameRate || 24;
  const duration = store.durationFrames || 2160;
  const pPf = 2; // pixels per frame
  const scale = zoomLevel / 100;
  const totalW = duration * pPf * scale;
  const [scrollX, setScrollX] = useState(0);

  return (
    <div className="timeline-dock flex flex-col h-full">
      {/* Toolbar */}
      <div className="h-7 bg-[#050505] border-b border-white/5 flex items-center px-3 justify-between shrink-0">
        <div className="flex items-center gap-3 text-[10px]">
          <span className="text-white bg-white/10 px-2 py-0.5 rounded font-medium">Sequence 01</span>
          <span className="text-[#777] hover:text-white cursor-pointer">AI Draft Cut</span>
          <div className="flex items-center gap-1 ml-2">
            <div className="w-1.5 h-1.5 rounded-full bg-green-500" />
            <span className="text-[8px] text-[#777]">Auto-saved</span>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <span className="text-[8px] text-[#777]">{zoomLevel}%</span>
          <button onClick={() => actions.setZoomLevel(Math.max(10, zoomLevel - 10))} className="text-[#777] hover:text-white p-0.5">
            <Icon name="minus" size={10} />
          </button>
          <input type="range" min="10" max="100" value={zoomLevel}
            onChange={(e) => actions.setZoomLevel(parseInt(e.target.value))}
            className="w-16 accent-[#777]" />
          <button onClick={() => actions.setZoomLevel(Math.min(100, zoomLevel + 10))} className="text-[#777] hover:text-white p-0.5">
            <Icon name="plus" size={10} />
          </button>
          <div className="w-px h-3 bg-white/10" />
          <button onClick={() => actions.addTrack({ id: `V${timelineTracks.length + 1}`, name: `V${timelineTracks.length + 1}`, type: 'video' as const, index: 0, muted: false, locked: false, clips: [] })}
            className="tool-btn text-[8px] flex items-center gap-0.5">
            <Icon name="plus" size={8} /> Track
          </button>
          <div className="w-px h-3 bg-white/10" />
          <button onClick={() => actions.toggleSnap()}
            className={`tool-btn text-[8px] ${snapEnabled ? 'text-[#0A84FF]' : ''}`}>
            <Icon name="grid-3x3" size={8} />
          </button>
        </div>
      </div>

      {/* Body */}
      <div className="flex-1 flex overflow-hidden relative">
        {/* Track headers */}
        <div className="w-20 bg-[#121214] border-r border-white/5 flex flex-col shrink-0 z-20">
          <div className="h-6 bg-black/50 border-b border-white/5 flex items-center px-2 text-[9px] text-[#777]">
            TRACKS <span className="ml-1 text-[7px]">{timelineTracks.length}</span>
          </div>
          {timelineTracks.map((track) => (
            <div key={track.id}
              className="h-[32px] flex items-center justify-between px-2 border-b border-white/5 text-[10px] font-mono"
              style={{ color: track.type === 'video' ? '#FFF' : track.type === 'audio' ? '#4ADE80' : '#FACC15' }}>
              <span className="font-bold">{track.name}</span>
              <div className="flex gap-1">
                <button className="p-0.5 hover:bg-white/10 rounded" title="Toggle visibility">
                  <Icon name={track.visible !== false ? 'eye' : 'eye-off'} size={9} />
                </button>
                <button className="p-0.5 hover:bg-white/10 rounded" title="Toggle lock">
                  <Icon name={track.locked ? 'lock' : 'unlock'} size={9} />
                </button>
              </div>
            </div>
          ))}
        </div>

        {/* Timeline canvas */}
        <div className="flex-1 overflow-x-auto relative" id="timeline-area">
          {/* Ruler */}
          <div className="h-6 bg-black/50 border-b border-white/5 relative overflow-hidden" style={{ width: totalW }}>
            <div className="absolute inset-0" style={{
              backgroundImage: `repeating-linear-gradient(to right, rgba(255,255,255,0.1) 0px, transparent 1px, transparent 100px)`,
              backgroundSize: `${100 * scale}px 6px`,
            }} />
            {Array.from({ length: Math.ceil(duration / 24) + 1 }, (_, i) => (
              <div key={i} className="absolute top-1 px-1 text-[9px] font-mono text-[#777]"
                style={{ left: i * 24 * pPf * scale }}>
                {String(i).padStart(2, '0')}:00
              </div>
            ))}
            {markers.map((m) => (
              <div key={m.id} className="absolute top-0" style={{ left: m.frame * pPf * scale }}>
                <Icon name="flag" size={10} className="text-[#FACC15]" />
              </div>
            ))}
            {/* CTI */}
            <div className="absolute top-0 bottom-6 w-px bg-[#0A84FA]" style={{ left: timeline.currentTime * pPf * scale }} />
            <input type="range" min={0} max={duration} value={timeline.currentTime}
              onChange={(e) => actions.setCurrentTime(parseInt(e.target.value))}
              className="absolute bottom-0 left-0 right-0 h-1 opacity-0 cursor-pointer" />
          </div>

          {/* Lanes */}
          <div className="relative" style={{ width: totalW }}>
            {timelineTracks.filter((t) => t.type === 'video' && t.visible !== false).map((track) => (
              <div key={track.id} className="track-lane">
                {track.clips.map((clip) => (
                  <div key={clip.id}
                    className="tl-clip video"
                    style={{ left: clip.startFrame * pPf * scale, width: clip.durationFrames * pPf * scale }}>
                    <span className="clip-label">{clip.name}</span>
                  </div>
                ))}
              </div>
            ))}
            {timelineTracks.filter((t) => t.type === 'audio' && t.visible !== false).map((track) => (
              <div key={track.id} className="track-lane has-waveform-audio">
                {track.clips.map((clip) => (
                  <div key={clip.id}
                    className="tl-clip audio"
                    style={{ left: clip.startFrame * pPf * scale, width: clip.durationFrames * pPf * scale }}>
                    <span className="absolute top-0.5 left-1 z-10 text-[8px] text-white/70 font-mono">{clip.name}</span>
                    <canvas className="tl-waveform-canvas" style={{ width: '100%', height: '100%' }} />
                  </div>
                ))}
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
};

// ── Main App Shell ──────────────────────────────────────────────────
const CosmicApp: React.FC = () => {
  const store = useAppStore();
  const actions = useMemo(() => ({
    setProject: store.setProject,
    setComposition: store.setComposition,
    addLayer: store.addLayer,
    setCurrentTime: store.setCurrentTime,
    togglePlay: store.togglePlay,
    setTool: store.setTool,
    togglePanel: store.togglePanel,
    setSelectedLayer: store.setSelectedLayer,
    setPreference: store.setPreference,
    setZoomLevel: store.setZoomLevel,
    toggleSnap: store.toggleSnap,
    addTrack: store.addTrack,
  }), [store]);

  useEffect(() => {
    const handleKey = (e: KeyboardEvent) => {
      if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
      if (e.code === 'Space') { e.preventDefault(); actions.togglePlay(); }
      if (e.code === 'KeyN') { actions.toggleSnap(); }
    };
    window.addEventListener('keydown', handleKey);
    return () => window.removeEventListener('keydown', handleKey);
  }, [actions]);

  return (
    <div className="flex flex-col h-screen bg-[#111111] text-[#ECECEC] overflow-hidden">
      <Toolbar store={store} actions={actions} />
      <div className="flex-1 flex overflow-hidden relative">
        {/* Left: Project Panel */}
        <aside className="w-[280px] glass-panel border-r border-[#282828] flex flex-col z-30 shrink-0 relative">
          <div className="resize-handle-right absolute right-0 top-0 bottom-0 w-1.5 z-50 cursor-col-resize hover:bg-white/20 active:bg-white/30" />
          <ProjectPanel />
        </aside>

        {/* Center: Preview + Timeline */}
        <div className="flex-1 flex flex-col overflow-hidden">
          <Preview store={store} />
          <div className="h-[200px] bg-[#050505] border-t border-[#282828] shrink-0">
            <Timeline store={store} actions={actions} />
          </div>
        </div>

        {/* Right: Inspector */}
        <Inspector store={store} />
      </div>
    </div>
  );
};

export default CosmicApp;
