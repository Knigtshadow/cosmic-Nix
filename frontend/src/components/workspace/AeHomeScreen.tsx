import React, { useEffect, useState } from 'react';
import { useStudioStore } from '@/store/useStudioStore';
import { usePlayheadStore } from '@/store/usePlayheadStore';
import { AepProjectImporter } from '@/engine/AepProjectImporter';
import { BrandEmblem } from './AppLogo';
import HorizontalBarrelWheelPicker from './ui/HorizontalBarrelWheelPicker';

export interface AeHomeScreenProps {
  initialTab?: 'home' | 'new-comp';
  onClose: () => void;
}

interface CompPreset {
  id: string;
  label: string;
  width: number;
  height: number;
  fps: number;
  durationFrames: number;
}

const COMP_PRESETS: ReadonlyArray<CompPreset> = [
  { id: '1080p', label: 'HDTV 1080p', width: 1920, height: 1080, fps: 30, durationFrames: 900 },
  { id: '4k', label: 'UHD 4K 2160p', width: 3840, height: 2160, fps: 30, durationFrames: 900 },
  { id: 'cinema', label: 'Cinema 24p', width: 4096, height: 2160, fps: 24, durationFrames: 720 },
  { id: 'vertical', label: 'Vertical 9:16', width: 1080, height: 1920, fps: 60, durationFrames: 900 },
  { id: 'square', label: 'Square 1:1', width: 1080, height: 1080, fps: 30, durationFrames: 450 },
  { id: '720p', label: '720p Draft', width: 1280, height: 720, fps: 30, durationFrames: 900 },
];

const STARTER_PROJECTS = [
  {
    id: 'kinetic',
    name: 'Kinetic Title Sequence 1080p',
    width: 1920,
    height: 1080,
    fps: 30,
    durationFrames: 900,
    desc: 'Text + Solid backdrop · 30 fps',
  },
  {
    id: 'vfx-roto',
    name: '4K VFX Tracking & Roto Comp',
    width: 3840,
    height: 2160,
    fps: 24,
    durationFrames: 720,
    desc: 'Adjustment + Null Tracker rig · 24 fps',
  },
  {
    id: 'reels',
    name: 'Vertical 9:16 Motion Graphics',
    width: 1080,
    height: 1920,
    fps: 60,
    durationFrames: 600,
    desc: 'Shape + Title vertical social · 60 fps',
  },
] as const;

export const AeHomeScreen: React.FC<AeHomeScreenProps> = ({ initialTab = 'home', onClose }) => {
  const composition = useStudioStore((s) => s.composition);
  const clips = useStudioStore((s) => s.clips);
  const setComposition = useStudioStore((s) => s.setComposition);
  const setClips = useStudioStore((s) => s.setClips);
  const addGeneratedLayer = useStudioStore((s) => s.addGeneratedLayer);
  const loadImportedProject = useStudioStore((s) => s.loadImportedProject);
  const setShowRenderQueue = useStudioStore((s) => s.setShowRenderQueue);

  const [tab, setTab] = useState<'home' | 'new-comp' | 'templates'>(initialTab);
  const [compName, setCompName] = useState(composition.name);
  const [presetId, setPresetId] = useState('1080p');
  const [width, setWidth] = useState(composition.width);
  const [height, setHeight] = useState(composition.height);
  const [fps, setFps] = useState(composition.fps);
  const [durationFrames, setDurationFrames] = useState(composition.durationFrames);
  const [bgColor, setBgColor] = useState(() => {
    try {
      return window.localStorage.getItem('cosmicnex.compBg') || '#05060b';
    } catch {
      return '#05060b';
    }
  });
  const [autosaves, setAutosaves] = useState<Array<{ name: string; path: string; sizeBytes: number; modifiedAt: number }>>([]);

  useEffect(() => {
    setTab(initialTab);
  }, [initialTab]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  useEffect(() => {
    window.electronAPI?.listCnixAutosaves?.()
      .then((res) => {
        if (res.status === 'success' && Array.isArray(res.files)) {
          setAutosaves(res.files.slice(0, 4));
        }
      })
      .catch(() => {});
  }, []);

  const applyPreset = (id: string) => {
    setPresetId(id);
    const p = COMP_PRESETS.find((x) => x.id === id);
    if (!p) return;
    setWidth(p.width);
    setHeight(p.height);
    setFps(p.fps);
    setDurationFrames(p.durationFrames);
  };

  const applyComposition = () => {
    const w = Math.max(64, Math.min(7680, Math.round(width) || 1920));
    const h = Math.max(64, Math.min(4320, Math.round(height) || 1080));
    const f = Math.max(1, Math.min(240, Math.round(fps) || 30));
    const dur = Math.max(30, Math.min(36000, Math.round(durationFrames) || 900));
    setComposition({
      name: compName.trim() || 'Main Comp',
      width: w,
      height: h,
      fps: f,
      durationFrames: dur,
    });
    try {
      window.localStorage.setItem('cosmicnex.compBg', bgColor);
    } catch {
      /* ignore */
    }
    window.dispatchEvent(new CustomEvent('cx:comp-bg', { detail: bgColor }));
    usePlayheadStore.setState({ fps: f, totalFrames: dur, workArea: [0, dur], currentFrame: 0 });
    onClose();
  };

  const startBlankProject = () => {
    setClips([]);
    setComposition({ name: 'Untitled Comp 1', width: 1920, height: 1080, fps: 30, durationFrames: 900 });
    usePlayheadStore.setState({ fps: 30, totalFrames: 900, workArea: [0, 900], currentFrame: 0 });
    onClose();
  };

  const launchStarter = (tpl: (typeof STARTER_PROJECTS)[number]) => {
    setClips([]);
    setComposition({
      name: tpl.name,
      width: tpl.width,
      height: tpl.height,
      fps: tpl.fps,
      durationFrames: tpl.durationFrames,
    });
    usePlayheadStore.setState({
      fps: tpl.fps,
      totalFrames: tpl.durationFrames,
      workArea: [0, tpl.durationFrames],
      currentFrame: 0,
    });
    addGeneratedLayer('solid', 0);
    addGeneratedLayer(tpl.id === 'vfx-roto' ? 'adjustment' : 'text', 0);
    if (tpl.id === 'vfx-roto') addGeneratedLayer('null', 0);
    onClose();
  };

  /* Load a real .cnix autosave via native Electron bridge or backend fallback */
  const loadAutosave = async (asv: { path: string; name: string }) => {
    try {
      const api = window.electronAPI;
      if (api?.parseAepProject) {
        const res = await api.parseAepProject(asv.path);
        if (res.status === 'success' && res.text) {
          loadImportedProject(AepProjectImporter.parseCnix(res.text, asv.name));
          onClose();
          return;
        }
      }
      const r = await fetch('/api/project/load', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ cnix_path: asv.path }),
      });
      if (r.ok) {
        const d = await r.json();
        if (d.success) {
          onClose();
        }
      }
    } catch {
      /* keep current project if the file is unreadable */
    }
  };

  const openNativeProjectDialog = async () => {
    try {
      const api = window.electronAPI;
      if (api?.openMediaOrProject) {
        const res = await api.openMediaOrProject();
        if (res.status === 'success' && Array.isArray(res.files) && res.files.length > 0) {
          const f = res.files[0];
          if (api.parseAepProject && (f.ext === '.cnix' || f.ext === '.aep' || f.ext === '.aepx')) {
            const parsed = await api.parseAepProject(f.path);
            if (parsed.status === 'success') {
              if (parsed.format === 'aep' && parsed.bytes) {
                loadImportedProject(AepProjectImporter.parseAepBinary(parsed.bytes, f.name));
              } else if (parsed.format === 'aepx' && parsed.text) {
                loadImportedProject(AepProjectImporter.parseAepxXml(parsed.text, f.name));
              } else if (parsed.text) {
                loadImportedProject(AepProjectImporter.parseCnix(parsed.text, f.name));
              }
              onClose();
              return;
            }
          }
        }
      }
      window.dispatchEvent(new CustomEvent('cx:panel', { detail: 'projects' }));
      onClose();
    } catch {
      onClose();
    }
  };

  return (
    <div
      className="ae-home-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label="Cosmic Nix Home Screen"
      onClick={onClose}
    >
      <div className="ae-home-shell" onClick={(e) => e.stopPropagation()}>
        {/* Left Navigation Rail */}
        <aside className="ae-home-rail">
          <div className="ae-home-brand">
            <BrandEmblem size={28} gradientId="cxHomeLogoGrad" />
            <div>
              <div className="ae-home-brand-title">COSMIC NIX</div>
              <div className="ae-home-brand-sub">After Effects Noir Edition</div>
            </div>
          </div>

          <button type="button" className="ae-home-cta" onClick={() => setTab('new-comp')}>
            + New Composition…
          </button>

          <button
            type="button"
            className={`ae-home-nav-btn ${tab === 'home' ? 'is-active' : ''}`}
            onClick={() => setTab('home')}
          >
            ⌂ Home &amp; Recent
          </button>
          <button
            type="button"
            className={`ae-home-nav-btn ${tab === 'new-comp' ? 'is-active' : ''}`}
            onClick={() => setTab('new-comp')}
          >
            ◫ Composition Settings
          </button>
          <button
            type="button"
            className={`ae-home-nav-btn ${tab === 'templates' ? 'is-active' : ''}`}
            onClick={() => setTab('templates')}
          >
            ✦ Starter Templates
          </button>
          <button type="button" className="ae-home-nav-btn" onClick={startBlankProject}>
            ▤ Blank New Project
          </button>
          <button type="button" className="ae-home-nav-btn" onClick={() => void openNativeProjectDialog()}>
            📂 Open Project (.cnix / .aep)
          </button>

          <div style={{ marginTop: 'auto', fontSize: 10, color: 'rgba(255,255,255,0.38)', lineHeight: 1.45 }}>
            Press <b style={{ color: '#e2e8f0' }}>Esc</b> anytime to enter workspace, or click <b style={{ color: '#38bdf8' }}>⌂</b> in the top menu bar.
          </div>
        </aside>

        {/* Main Panel Content */}
        <section className="ae-home-main">
          <div className="ae-home-head">
            <h2>
              {tab === 'home'
                ? 'Welcome to Cosmic Nix Studio'
                : tab === 'new-comp'
                  ? 'Composition Settings (Ctrl+K)'
                  : 'Starter Comp Templates'}
            </h2>
            <button type="button" className="ae-home-close" onClick={onClose}>
              Continue to Workspace →
            </button>
          </div>

          {tab === 'home' && (
            <>
              <div className="ae-home-actions-grid">
                <button type="button" className="ae-home-card" onClick={() => setTab('new-comp')}>
                  <div className="ae-home-card-title">New Composition</div>
                  <div className="ae-home-card-sub">Configure 4K, 1080p, Vertical or Cinema 24p</div>
                </button>
                <button
                  type="button"
                  className="ae-home-card"
                  onClick={() => {
                    window.dispatchEvent(new CustomEvent('cx:panel', { detail: 'media-browser' }));
                    onClose();
                  }}
                >
                  <div className="ae-home-card-title">From Footage</div>
                  <div className="ae-home-card-sub">Open Media Browser to ingest media</div>
                </button>
                <button type="button" className="ae-home-card" onClick={startBlankProject}>
                  <div className="ae-home-card-title">Blank Project</div>
                  <div className="ae-home-card-sub">Clear timeline with clean solid canvas</div>
                </button>
                <button
                  type="button"
                  className="ae-home-card"
                  onClick={() => {
                    setShowRenderQueue(true);
                    onClose();
                  }}
                >
                  <div className="ae-home-card-title">Render Queue</div>
                  <div className="ae-home-card-sub">NVENC H.264, ProRes 4444 &amp; PNG Seq</div>
                </button>
              </div>

              <div>
                <div className="noir-side-title">Active Session &amp; Recent Projects</div>
                <div className="ae-home-list">
                  <button type="button" className="ae-home-row" onClick={onClose}>
                    <div>
                      <b>{composition.name} (Active Session)</b>
                      <div className="ae-home-card-sub">{clips.length} layers loaded in timeline</div>
                    </div>
                    <span>{composition.width}×{composition.height} · {composition.fps}fps</span>
                  </button>

                  {STARTER_PROJECTS.map((tpl) => (
                    <button key={tpl.id} type="button" className="ae-home-row" onClick={() => launchStarter(tpl)}>
                      <div>
                        <b>{tpl.name}</b>
                        <div className="ae-home-card-sub">{tpl.desc}</div>
                      </div>
                      <span>{tpl.width}×{tpl.height} · {tpl.fps}fps</span>
                    </button>
                  ))}

                  {autosaves.length > 0 ? (
                    autosaves.map((asv) => (
                      <button key={asv.path} type="button" className="ae-home-row" onClick={() => loadAutosave(asv)}>
                        <div>
                          <b>{asv.name} (Autosave)</b>
                          <div className="ae-home-card-sub">{(asv.sizeBytes / 1024).toFixed(1)} KB</div>
                        </div>
                        <span>{new Date(asv.modifiedAt).toLocaleTimeString()}</span>
                      </button>
                    ))
                  ) : (
                    <div className="ae-home-empty-hint">
                      No saved <code>.cnix</code> autosaves found yet — start a new composition or launch a template above.
                    </div>
                  )}
                </div>
              </div>
            </>
          )}

          {tab === 'new-comp' && (
            <div className="ae-fx-card" style={{ marginBottom: 0 }}>
              <label className="ae-panel-field">
                <span>Composition Name</span>
                <input
                  className="noir-input"
                  value={compName}
                  onChange={(e) => setCompName(e.target.value)}
                  placeholder="Main Comp"
                />
              </label>

              <div className="ae-panel-field" style={{ marginTop: 12 }}>
                <span>Composition Preset</span>
                <HorizontalBarrelWheelPicker
                  ariaLabel="Composition Preset"
                  items={COMP_PRESETS.map((p) => ({ value: p.id, label: p.label }))}
                  value={presetId}
                  height={28}
                  itemWidth={104}
                  onChange={(_idx, val) => applyPreset(val)}
                />
              </div>

              <div className="ae-grid-2" style={{ marginTop: 12, gap: 10 }}>
                <label className="ae-panel-field">
                  <span>Width (px)</span>
                  <input
                    type="number"
                    className="noir-input"
                    value={width}
                    min={64}
                    max={7680}
                    onChange={(e) => setWidth(Number(e.target.value))}
                  />
                </label>
                <label className="ae-panel-field">
                  <span>Height (px)</span>
                  <input
                    type="number"
                    className="noir-input"
                    value={height}
                    min={64}
                    max={4320}
                    onChange={(e) => setHeight(Number(e.target.value))}
                  />
                </label>
              </div>

              <div className="ae-panel-field" style={{ marginTop: 12 }}>
                <span>Frame Rate</span>
                <HorizontalBarrelWheelPicker<number>
                  ariaLabel="Composition Frame Rate"
                  items={[24, 25, 30, 60, 120].map((v) => ({ value: v, label: `${v} fps` }))}
                  value={fps}
                  height={28}
                  itemWidth={82}
                  onChange={(_idx, val) => setFps(val)}
                />
              </div>

              <div className="ae-grid-2" style={{ marginTop: 12, gap: 10 }}>
                <label className="ae-panel-field">
                  <span>Duration ({(durationFrames / Math.max(1, fps)).toFixed(1)}s)</span>
                  <input
                    type="number"
                    className="noir-input"
                    value={durationFrames}
                    min={30}
                    max={36000}
                    onChange={(e) => setDurationFrames(Number(e.target.value))}
                  />
                </label>
                <label className="ae-panel-field">
                  <span>Background Color</span>
                  <input
                    type="color"
                    className="ae-color-wide"
                    style={{ height: 34 }}
                    value={bgColor}
                    onChange={(e) => setBgColor(e.target.value)}
                  />
                </label>
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8, marginTop: 16 }}>
                <button type="button" className="ae-mini-btn" onClick={onClose}>Cancel</button>
                <button type="button" className="ae-mini-btn is-primary" onClick={applyComposition}>
                  Apply Composition Settings
                </button>
              </div>
            </div>
          )}

          {tab === 'templates' && (
            <div className="ae-home-list">
              {STARTER_PROJECTS.map((tpl) => (
                <button key={tpl.id} type="button" className="ae-home-row" onClick={() => launchStarter(tpl)}>
                  <div>
                    <b>{tpl.name}</b>
                    <div className="ae-home-card-sub">{tpl.desc}</div>
                  </div>
                  <span>Launch Template →</span>
                </button>
              ))}
            </div>
          )}
        </section>
      </div>
    </div>
  );
};

export default AeHomeScreen;
