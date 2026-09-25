// ============================================================
// AppShell.tsx — Main layout shell mirroring V1 HTML structure
// Phase 5: React UI Architecture
// ============================================================

import React, { useState } from 'react';
import { useAppStore } from '@/stores/appStore';
import Timeline from './Timeline';
import './AppShell.css';

const backendUrl = 'http://127.0.0.1:5000/';

// --- Inline sub-components (self-contained, no external deps) ---

interface AppShellProps {
  store: ReturnType<typeof useAppStore>;
}

export const AppShell: React.FC<AppShellProps> = ({ store }) => {
  const {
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
  } = store;

  // Panel visibility state from V1 design
  const [panelStates, setPanelStates] = useState({
    scopes: false,
    effects: false,
    ai: false,
    color: false,
    audio: false,
    deliver: false,
    captions: false,
    project: true,
    effectControls: true,
  });

  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTimeState] = useState(0);
  const [timelineMode, setTimelineMode] = useState<'ae' | 'premiere' | 'resolve'>('premiere');
  const [cosmicMode, setCosmicMode] = useState(false);

  // Handle timeline mode changes
  const handleTimelineModeChange = (mode: 'ae' | 'premiere' | 'resolve') => {
    setTimelineMode(mode);
  };

  // Toggle panels
  const togglePanelState = (panel: string) => {
    setPanelStates(prev => ({ ...prev, [panel]: !prev[panel as keyof typeof prev] }));
  };

  // Toggle cosmic mode
  const toggleCosmic = () => {
    setCosmicMode(!cosmicMode);
    document.body.classList.toggle('cosmic-mode-active', cosmicMode);
  };

  // Handle export
  const handleExport = () => {
    // Would open export modal — placeholder for now
  };

  return (
    <div className="app-shell">
      {/* Navigation Bar */}
      <nav className="app-nav">
        <div className="nav-menu">
          {['File', 'Edit', 'Composition', 'Layer', 'Effect', 'Tools', 'View', 'Window', 'Preferences', 'Help'].map(item => (
            <div key={item} className="nav-item">{item}</div>
          ))}
        </div>
        <div className="nav-status">
          <div className="local-ai-status">
            <span className="ai-dot"></span>
            <span className="ai-text">Local AI Engine Active</span>
          </div>
          <span className="workspace-label">Workspace: Default</span>
        </div>
      </nav>

      {/* Cosmic Workspace Toggle */}
      <div className={`cosmic-toggle ${cosmicMode ? 'cosmic-active' : ''}`} onClick={toggleCosmic}>
        <div className="cosmic-indicator"></div>
        <span className="cosmic-label">{cosmicMode ? 'COSMOS ACTIVE' : 'COSMOS INACTIVE'}</span>
      </div>

      {/* Top Toolbar */}
      <header className="app-toolbar">
        <div className="playback-controls">
          <button className="play-btn" onClick={() => {
            togglePlay();
            setIsPlaying(!isPlaying);
          }}>
            <svg viewBox="0 0 24 24" className="play-icon"><polygon points="5,3 19,12 5,21" fill="currentColor"/></svg>
          </button>
          <div className="timecode-display">
            <span className="main-tc">00:00:14:12</span>
            <span className="total-tc">/ 00:01:30:00</span>
          </div>
        </div>
        <div className="toolbar-actions">
          <button className="safe-margins-btn">Safe Margins</button>
          <button className="export-btn" onClick={handleExport}>Export</button>
        </div>
      </header>

      {/* Workspace Strip */}
      <div className="workspace-strip">
        <div className="workspace-tabs">
          <button className="workspace-tab active">Edit</button>
          <button className="workspace-tab">Color</button>
          <button className="workspace-tab">Fusion</button>
          <button className="workspace-tab">Audio</button>
          <button className="workspace-tab">Motion</button>
        </div>

        {/* Tool Dropdowns */}
        <div className="tool-dropdowns">
          <div className="tool-dropdown">
            <button className="tool-btn">Panels <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M6 9l6 6 6-6"/></svg></button>
            <div className="dropdown-menu">
              <button onClick={() => togglePanelState('project')}>Project Bin</button>
              <button onClick={() => togglePanelState('effectControls')}>Effect Controls</button>
              <button onClick={() => togglePanelState('effects')}>Effects Library</button>
            </div>
          </div>

          <div className="tool-dropdown">
            <button className="tool-btn">Scopes <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M6 9l6 6 6-6"/></svg></button>
            <div className="dropdown-menu">
              <button onClick={() => togglePanelState('scopes')}>Open Scopes</button>
              <button onClick={() => togglePanelState('scopes')}>Close Scopes</button>
            </div>
          </div>

          <div className="tool-dropdown ai-dropdown">
            <button className="tool-btn ai-btn">AI Tools <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor"><path d="M6 9l6 6 6-6"/></svg></button>
            <div className="dropdown-menu ai-menu">
              <button onClick={() => togglePanelState('ai')}>AI Copilot</button>
              <button onClick={() => {}}>Auto-Cut Silence</button>
              <button onClick={() => {}}>Auto-Captions</button>
            </div>
          </div>
        </div>

        {/* Canvas Tools */}
        <div className="canvas-tools">
          {['selection', 'razor', 'text', 'shape', 'transition', 'camera', 'hand', 'zoom', 'pen'].map(tool => (
            <button
              key={tool}
              className={`canvas-tool-btn ${tools.activeTool === tool ? 'active' : ''}`}
              onClick={() => setTool(tool)}
              title={tool.charAt(0).toUpperCase() + tool.slice(1)}
            >
              <ToolIcon tool={tool} />
            </button>
          ))}
        </div>
      </div>

      {/* Main Content Area */}
      <div className="main-content">
        {/* Project Panel (inline) */}
        {panelStates.project && (
          <div className="panel project-panel">
            <PanelHeader title="PROJECT PANEL" onCollapse={() => togglePanelState('project')} />
            <div className="panel-content" style={{ padding: '8px' }}>
              <div style={{ fontSize: '9px', color: '#86868B', marginBottom: '8px' }}>Media</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ width: '14px', height: '14px', color: '#0A84FF' }}><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
                <span style={{ fontSize: '10px', color: '#F5F5F7' }}>intro_shot.mp4</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ width: '14px', height: '14px', color: '#FF453A' }}><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
                <span style={{ fontSize: '10px', color: '#F5F5F7' }}>broll_02.mov</span>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '4px' }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ width: '14px', height: '14px', color: '#28BC4E' }}><polygon points="23 7 16 12 23 17 23 7"/><rect x="1" y="5" width="15" height="14" rx="2" ry="2"/></svg>
                <span style={{ fontSize: '10px', color: '#F5F5F7' }}>sync_audio.wav</span>
              </div>
              <div style={{ fontSize: '9px', color: '#86868B', marginTop: '12px', marginBottom: '8px' }}>Sequences</div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" style={{ width: '14px', height: '14px', color: '#BF5AF2' }}><rect x="3" y="3" width="18" height="18" rx="2" ry="2"/><circle cx="8.5" cy="8.5" r="1.5"/><polyline points="21 15 16 10 5 21"/></svg>
                <span style={{ fontSize: '10px', color: '#F5F5F7' }}>Main_Composition</span>
              </div>
            </div>
          </div>
        )}

        {/* Canvas + Preview (inline placeholder — Phase 8 will add Three.js viewport) */}
        <div className="canvas-area" style={{
          width: '100%',
          height: '100%',
          background: 'radial-gradient(circle at 50% 50%, rgba(255,255,255,0.03) 0%, transparent 60%), repeating-linear-gradient(0deg, transparent 0 30px, rgba(255,255,255,0.02) 30px 31px), repeating-linear-gradient(90deg, transparent 0 30px, rgba(255,255,255,0.02) 30px 31px)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
        }}>
          <div style={{ textAlign: 'center', color: 'rgba(255,255,255,0.3)', fontFamily: 'JetBrains Mono, monospace', fontSize: '12px' }}>
            <div>Composition: 1920 × 1080</div>
            <div>30 fps · 100 frames</div>
            <div style={{ marginTop: '16px', fontSize: '24px', fontWeight: 700, color: 'rgba(255,255,255,0.15)' }}>MAIN TITLE</div>
            <div style={{ fontSize: '11px', marginTop: '8px' }}>Placeholder for Three.js viewport · Phase 8</div>
          </div>
        </div>

        {/* Right Panels */}
        <div className="right-panels">
          {panelStates.effectControls && (
            <div className="panel effect-controls-panel">
              <PanelHeader title="EFFECT CONTROLS" onCollapse={() => togglePanelState('effectControls')} />
              <div className="panel-content">
                <TransformSection />
                <TextPropertiesSection />
                <CameraSection />
              </div>
            </div>
          )}

          {panelStates.effects && (
            <div className="panel effects-panel">
              <PanelHeader title="EFFECTS & PRESETS" onCollapse={() => togglePanelState('effects')} />
              <div className="panel-content">
                <EffectsSearch />
                <EffectsList />
              </div>
            </div>
          )}

          {panelStates.ai && (
            <div className="panel ai-panel" style={{ position: 'absolute', right: '16px', top: '74px', width: '320px', height: '300px', zIndex: 60 }}>
              <PanelHeader title="AI" onCollapse={() => togglePanelState('ai')} />
              <div className="panel-content" style={{ padding: '8px' }}>
                <div style={{ fontSize: '9px', color: '#86868B', marginBottom: '8px' }}>AI tools powered by local LLaMA 3.2 3B.</div>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '8px' }}>
                  {['✨ Text to Video', 'Generate Video from Text', 'AI Color Match', 'Scene Detection', 'Auto Reframe', 'Speech to Text', 'AI Upscale', 'AI Suggestions'].map((label, i) => (
                    <button key={i} className="ai-action-btn" style={{ padding: '4px 8px', height: '24px', border: '1px solid rgba(10,132,255,0.3)', background: 'rgba(10,132,255,0.08)', borderRadius: '4px', fontSize: '9px', color: '#0A84FF', cursor: 'pointer', whiteSpace: 'nowrap' }}>{label}</button>
                  ))}
                </div>
                <textarea placeholder="Ask AI to analyze or suggest edits..." style={{ width: '100%', height: '50px', padding: '6px 8px', background: 'rgba(255,255,255,0.05)', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '4px', fontSize: '10px', color: '#F5F5F7', outline: 'none', resize: 'none' }} />
                <button style={{ marginTop: '8px', padding: '6px 12px', background: '#0A84FF', border: 'none', borderRadius: '4px', color: 'white', fontSize: '10px', fontWeight: 700, cursor: 'pointer' }}>Run AI Analysis</button>
              </div>
            </div>
          )}

          {panelStates.color && (
            <div className="panel color-panel" style={{ position: 'absolute', left: '304px', bottom: '320px', width: '680px', height: '240px', zIndex: 60 }}>
              <PanelHeader title="COLOR" onCollapse={() => togglePanelState('color')} />
              <div style={{ display: 'grid', gridTemplateColumns: '240px 1fr', height: 'calc(100% - 32px)', padding: '8px', gap: '8px' }}>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-around', alignItems: 'center' }}>
                    {[0, 60, 120, 180, 240, 300].map(hue => (
                      <div key={hue} style={{ position: 'relative' }}>
                        <div style={{ width: '40px', height: '40px', borderRadius: '50%', background: `hsl(${hue}, 80%, 50%)`, boxShadow: 'inset 0 0 0 6px #0b0c10, 0 0 0 1px rgba(255,255,255,0.08)', cursor: 'pointer' }} />
                        <span style={{ position: 'absolute', bottom: '-12px', left: '50%', transform: 'translateX(-50%)', fontSize: '8px', color: '#86868B' }}>{hue}°</span>
                      </div>
                    ))}
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ width: '72px', fontSize: '9px', color: '#86868B' }}>Hue</span>
                      <input type="range" style={{ flex: 1, height: '4px' }} min="0" max="360" value="0" />
                      <span style={{ width: '32px', textAlign: 'right', fontSize: '9px', fontFamily: 'JetBrains Mono, monospace' }}>0°</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span style={{ width: '72px', fontSize: '9px', color: '#86868B' }}>Saturation</span>
                      <input type="range" style={{ flex: 1, height: '4px' }} min="0" max="100" value="80" />
                      <span style={{ width: '32px', textAlign: 'right', fontSize: '9px', fontFamily: 'JetBrains Mono, monospace' }}>80%</span>
                    </div>
                  </div>
                </div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <div style={{ fontSize: '9px', fontWeight: 700, color: '#86868B', marginBottom: '4px' }}>WHITE BALANCE</div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span style={{ width: '72px', fontSize: '9px', color: '#86868B' }}>Temp</span>
                    <input type="range" style={{ flex: 1, height: '4px' }} min="0" max="100" value="50" />
                    <span style={{ width: '32px', textAlign: 'right', fontSize: '9px', fontFamily: 'JetBrains Mono, monospace' }}>5000K</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {panelStates.audio && (
            <div className="panel audio-panel" style={{ position: 'absolute', right: '16px', bottom: '80px', width: '320px', height: '200px', zIndex: 60 }}>
              <PanelHeader title="AUDIO" onCollapse={() => togglePanelState('audio')} />
              <div style={{ display: 'flex', flexDirection: 'column', padding: '8px', gap: '8px', flex: 1 }}>
                <div style={{ display: 'flex', justifyContent: 'space-around' }}>
                  {[1, 2].map(ch => (
                    <div key={ch} style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', flex: 1 }}>
                      <span style={{ fontSize: '9px', fontWeight: 700, color: '#86868B' }}>A{ch}</span>
                      <div style={{ width: '8px', flex: 1, background: '#0b0c10', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '3px', position: 'relative', overflow: 'hidden' }}>
                        <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '68%', background: 'linear-gradient(to top, #28BC4E 0 55%, #FF9F1C 70%, #FF453A 100%)' }} />
                      </div>
                      <span style={{ fontSize: '8px', color: '#28BC4E', fontFamily: 'JetBrains Mono, monospace' }}>-12dB</span>
                    </div>
                  ))}
                  <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '4px', flex: 1 }}>
                    <span style={{ fontSize: '9px', fontWeight: 700, color: '#86868B' }}>MASTER</span>
                    <div style={{ width: '8px', flex: 1, background: '#0b0c10', border: '1px solid rgba(255,255,255,0.1)', borderRadius: '3px', position: 'relative', overflow: 'hidden' }}>
                      <div style={{ position: 'absolute', bottom: 0, left: 0, right: 0, height: '70%', background: 'linear-gradient(to top, #28BC4E 0 55%, #FF9F1C 70%, #FF453A 100%)' }} />
                    </div>
                    <span style={{ fontSize: '8px', color: '#28BC4E', fontFamily: 'JetBrains Mono, monospace' }}>-10dB</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {panelStates.deliver && (
            <div className="panel deliver-panel" style={{ position: 'absolute', left: '50%', top: '74px', transform: 'translateX(-50%)', width: '600px', height: '280px', zIndex: 60 }}>
              <PanelHeader title="DELIVER" onCollapse={() => togglePanelState('deliver')} />
              <div style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px', height: 'calc(100% - 32px)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ width: '80px', fontSize: '9px', color: '#86868B' }}>Format</span>
                  <select className="pro-input" style={{ flex: 1, height: '24px' }} defaultValue="ProRes 422 HQ">
                    <option>ProRes 422 HQ</option><option>H.264</option><option>H.265</option>
                  </select>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ width: '80px', fontSize: '9px', color: '#86868B' }}>Resolution</span>
                  <select className="pro-input" style={{ flex: 1, height: '24px' }} defaultValue="1920 × 1080">
                    <option>1920 × 1080</option><option>3840 × 2160</option>
                  </select>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ width: '80px', fontSize: '9px', color: '#86868B' }}>Frame Rate</span>
                  <select className="pro-input" style={{ flex: 1, height: '24px' }} defaultValue="30">
                    <option>23.976</option><option>24</option><option>25</option><option>29.97</option><option>30</option>
                  </select>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ width: '80px', fontSize: '9px', color: '#86868B' }}>Quality</span>
                  <select className="pro-input" style={{ flex: 1, height: '24px' }} defaultValue="High">
                    <option>High</option><option>Medium</option><option>Low</option>
                  </select>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ width: '80px', fontSize: '9px', color: '#86868B' }}>Audio</span>
                  <select className="pro-input" style={{ flex: 1, height: '24px' }} defaultValue="AAC 320 kbps">
                    <option>AAC 320 kbps</option><option>AAC 192 kbps</option><option>PCM</option>
                  </select>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                  <span style={{ width: '80px', fontSize: '9px', color: '#86868B' }}>Render File</span>
                  <input className="pro-input" style={{ flex: 1, height: '24px' }} defaultValue="C:\\Users\\User\\Desktop\\render.mov" />
                </div>
                <div style={{ marginTop: 'auto' }}>
                  <div style={{ height: '4px', background: '#0b0c10', borderRadius: '2px', overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: '35%', background: '#0A84FF', borderRadius: '2px' }} />
                  </div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '8px', color: '#86868B', fontFamily: 'JetBrains Mono, monospace', marginTop: '4px' }}>
                    <span style={{ color: '#28BC4E' }}>Ready</span>
                    <span>~ 2.4 GB estimated</span>
                  </div>
                </div>
              </div>
            </div>
          )}

          {panelStates.captions && (
            <div className="panel captions-panel" style={{ position: 'absolute', left: '336px', bottom: '80px', width: '380px', height: '320px', zIndex: 60 }}>
              <PanelHeader title="CAPTIONS" onCollapse={() => togglePanelState('captions')} />
              <div style={{ padding: '8px', display: 'flex', flexDirection: 'column', gap: '6px', height: 'calc(100% - 32px)' }}>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button className="captions-tab active">All Captions</button>
                  <button className="captions-tab">Inactive</button>
                </div>
                <div style={{ flex: 1, overflow: 'auto', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  {[
                    { text: 'Welcome to our presentation.', active: true, time: '00:00:02:00' },
                    { text: 'Today we will explore the future of creative technology.', active: true, time: '00:00:04:00' },
                    { text: 'Our platform combines After Effects, Premiere Pro, and DaVinci Resolve.', active: true, time: '00:00:07:00' },
                    { text: 'With AI-powered tools, your workflow becomes faster and more intuitive.', active: false, time: '00:00:10:00' },
                    { text: 'Let us show you what is possible.', active: false, time: '00:00:13:00' },
                    { text: 'Thank you for watching.', active: false, time: '00:00:16:00' },
                  ].map((cap, i) => (
                    <div key={i} className={`caption-item ${cap.active ? 'active' : 'inactive'}`} style={{ padding: '6px 8px', borderRadius: '4px', fontSize: '9px', lineHeight: 1.4 }}>
                      <div style={{ fontSize: '8px', color: '#86868B', fontFamily: 'JetBrains Mono, monospace', marginBottom: '2px' }}>{cap.time}</div>
                      <div style={{ color: '#F5F5F7' }}>{cap.text}</div>
                    </div>
                  ))}
                </div>
                <div style={{ display: 'flex', gap: '4px' }}>
                  <button className="ai-action-btn" style={{ flex: 1, height: '24px' }}>Auto-Generate from Audio</button>
                  <button className="ai-action-btn" style={{ flex: 1, height: '24px' }}>Export SRT</button>
                </div>
              </div>
            </div>
          ))}
        </div>

        {/* Scopes Panel (floating) */}
        {panelStates.scopes && (
          <div className="panel scopes-panel floating">
            <PanelHeader title="VIDEO SCOPES" onCollapse={() => togglePanelState('scopes')} />
            <div className="scope-grid">
              <div className="scope">Waveform</div>
              <div className="scope">Parade</div>
              <div className="scope">Vectorscope</div>
            </div>
          </div>
        )}
      </div>

      {/* Timeline */}
      <Timeline
        xts={project.composition}
        currentTime={currentTime}
        setCurrentTime={setCurrentTimeState}
        duration={playback.duration || 100}
        clips={[]}
        visibleTracks={['video1', 'video2', 'audio1']}
        onSlice={(id, t) => {}}
        onSlide={(id, t) => {}}
        onAddKeyframe={(id, prop, t, v) => {}}
        timelineMode={timelineMode}
        onTimelineModeChange={handleTimelineModeChange}
        showPlayhead={true}
      />

      {/* Status Bar (inline) */}
      <div className="status-bar">
        <div className="status-left">
          <span>{backendUrl}</span>
          <span>|</span>
          <span>localhost</span>
          <span>|</span>
          <span>Adobe After Effects 2026</span>
          <span>|</span>
          <span>Cosmic Nix v1.0</span>
        </div>
        <div className="status-right">
          <span>Ln 1, Col 1</span>
          <span>|</span>
          <span>UTF-8</span>
          <span>|</span>
          <span>Internal</span>
        </div>
      </div>

      {/* Keyboard Shortcuts Overlay (inline) */}
      <div className="shortcuts-overlay" id="shortcutsOverlay">
        <div className="shortcuts-window">
          <div className="shortcuts-header">
            <span className="shortcuts-title">Keyboard Shortcuts</span>
            <button className="preview-btn close-btn" onClick={() => document.getElementById('shortcutsOverlay')?.classList.remove('show')}>
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>
          <div className="shortcuts-body">
            <div className="shortcut-category">Playback</div>
            {[
              ['Space', 'Play / Stop'],
              ['J', 'Previous frame'],
              ['K', 'Pause'],
              ['L', 'Next frame'],
              ['Shift + L', 'Play forward'],
              ['Shift + J', 'Play in reverse'],
            ].map(([key, desc]) => (
              <div key={key} className="shortcut-row">
                <span className="shortcut-cmd">{desc}</span>
                <span className="shortcut-keys">
                  <span className="shortcut-key">{key}</span>
                </span>
              </div>
            ))}

            <div className="shortcut-category">Navigation</div>
            {[
              ['Home', 'Go to start'],
              ['End', 'Go to end'],
              ['←', 'Go to previous keyframe'],
              ['→', 'Go to next keyframe'],
              ['↑', 'Scroll up'],
              ['↓', 'Scroll down'],
            ].map(([key, desc]) => (
              <div key={key} className="shortcut-row">
                <span className="shortcut-cmd">{desc}</span>
                <span className="shortcut-keys">
                  <span className="shortcut-key">{key}</span>
                </span>
              </div>
            ))}

            <div className="shortcut-category">Tools</div>
            {[
              ['V', 'Selection tool'],
              ['R', 'Razor tool'],
              ['T', 'Text tool'],
              ['Y', 'Transform tool'],
              ['H', 'Hand tool'],
              ['Z', 'Zoom tool'],
            ].map(([key, desc]) => (
              <div key={key} className="shortcut-row">
                <span className="shortcut-cmd">{desc}</span>
                <span className="shortcut-keys">
                  <span className="shortcut-key">{key}</span>
                </span>
              </div>
            ))}

            <div className="shortcut-category">Edit</div>
            {[
              ['Ctrl + Z', 'Undo'],
              ['Ctrl + Shift + Z', 'Redo'],
              ['Ctrl + C', 'Copy'],
              ['Ctrl + V', 'Paste'],
              ['Ctrl + X', 'Cut'],
              ['Delete', 'Delete selected'],
            ].map(([key, desc]) => (
              <div key={key} className="shortcut-row">
                <span className="shortcut-cmd">{desc}</span>
                <span className="shortcut-keys">
                  <span className="shortcut-key">{key.split(' + ')[0]}</span>
                  {key.includes('+') && <span className="shortcut-key">+</span>}
                  {key.includes('+') && <span className="shortcut-key">{key.split(' + ')[1]}</span>}
                </span>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Export Modal (inline) */}
      <div className="export-modal" id="exportModal">
        <div className="export-window">
          <div className="export-header">
            <h2 className="export-title">Export Media</h2>
            <button className="preview-btn close-btn" onClick={() => document.getElementById('exportModal')?.classList.remove('show')}>
              <svg viewBox="0 0 24 24" fill="currentColor" className="w-4 h-4"><path d="M18 6L6 18M6 6l12 12"/></svg>
            </button>
          </div>
          <div className="export-body">
            <div className="export-settings">
              <div className="export-field two-col">
                <div className="export-field">
                  <label className="export-label">Format</label>
                  <select className="pro-input" defaultValue="H.264">
                    <option>H.264</option>
                    <option>H.265</option>
                    <option>ProRes 422</option>
                    <option>ProRes 4444</option>
                    <option>DNxHR</option>
                    <option>Animation</option>
                  </select>
                </div>
                <div className="export-field">
                  <label className="export-label">Preset</label>
                  <select className="pro-input" defaultValue="Match Source - High Bitrate">
                    <option>Match Source - High Bitrate</option>
                    <option>Match Source - Medium Bitrate</option>
                    <option>Premium Decoding</option>
                    <option>Wifi 720p</option>
                    <option>Wifi 1080p</option>
                    <option>YouTube 720p</option>
                    <option>YouTube 1080p</option>
                    <option>YouTube 4K</option>
                    <option>Vimeo 720p</option>
                    <option>Vimeo 1080p</option>
                  </select>
                </div>
              </div>
              <div className="export-field two-col">
                <div className="export-field">
                  <label className="export-label">Output Name</label>
                  <input className="pro-input" defaultValue="render.mov" />
                </div>
                <div className="export-field">
                  <label className="export-label">Output Folder</label>
                  <input className="pro-input" defaultValue="C:\\Users\\User\\Desktop" />
                </div>
              </div>
              <div className="export-field two-col">
                <div className="export-field">
                  <label className="export-label">Resolution</label>
                  <select className="pro-input" defaultValue="1920 × 1080">
                    <option>1920 × 1080</option>
                    <option>3840 × 2160</option>
                    <option>7680 × 4320</option>
                  </select>
                </div>
                <div className="export-field">
                  <label className="export-label">Frame Rate</label>
                  <select className="pro-input" defaultValue="30">
                    <option>23.976</option>
                    <option>24</option>
                    <option>25</option>
                    <option>29.97</option>
                    <option>30</option>
                    <option>50</option>
                    <option>59.94</option>
                    <option>60</option>
                  </select>
                </div>
              </div>
              <div className="export-field two-col">
                <div className="export-field">
                  <label className="export-label">Render Quality</label>
                  <select className="pro-input" defaultValue="Full">
                    <option>Full</option>
                    <option>Draft</option>
                    <option>Best Settings</option>
                  </select>
                </div>
                <div className="export-field">
                  <label className="export-label">Use Maximum Render Quality</label>
                  <input type="checkbox" className="pro-input" defaultChecked />
                </div>
              </div>
              <div className="export-field">
                <label className="export-label">Video Output</label>
                <select className="pro-input" defaultValue="QuickTime">
                  <option>QuickTime</option>
                  <option>AVI</option>
                  <option>MPEG</option>
                </select>
              </div>
            </div>
            <div className="export-preview">
              <div className="preview-thumb">
                <img src="https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=300&auto=format&fit=crop" alt="Preview" />
                <span className="preview-res">1920 × 1080</span>
              </div>
              <div className="deliver-progress">
                <div className="deliver-progress-fill" style={{ width: '0%' }}></div>
              </div>
              <div className="deliver-info">
                <span className="deliver-status-ready">Ready</span>
                <span>0.0 MB estimated</span>
              </div>
            </div>
          </div>
          <div className="export-footer">
            <button className="cancel-btn" onClick={() => document.getElementById('exportModal')?.classList.remove('show')}>Cancel</button>
            <button className="export-action-btn">Export</button>
          </div>
        </div>
      </div>
    </div>
  );
};

// --- Sub-components ---

function ToolIcon({ tool }: { tool: string }) {
  const icons: Record<string, JSX.Element> = {
    selection: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M3 3l7.07 17 10-10L5.36 3z"/></svg>,
    razor: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M14.11 12.25l-2.79-2.79a1 1 0 00-1.41 0L2 14.57V18h2v-3.09l5.66-5.66a1 1 0 000-1.41l-2.79-2.79a1 1 0 00-1.41 1.41l2.79 2.79a1 1 0 001.41 0L16 5.43V9h2v3.57l-5.66 5.66a1 1 0 000 1.41l2.79 2.79a1 1 0 001.41-1.41z"/></svg>,
    text: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M4 7V4h16v3M9 20h6M12 4v16"/></svg>,
    shape: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><rect x="3" y="3" width="18" height="18" rx="2"/></svg>,
    transition: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>,
    camera: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M23 19a2 2 0 01-2 2H3a2 2 0 01-2-2V8a2 2 0 012-2h4l2-3h6l2 3h4a2 2 0 012 2z"/><circle cx="12" cy="13" r="4"/></svg>,
    hand: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 11V6a2 2 0 00-2-2H8a2 2 0 00-2 2v5M18 11a2 2 0 00-2 2v1a2 2 0 002 2h1a2 2 0 002-2M1 11h20"/></svg>,
    zoom: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><circle cx="11" cy="11" r="8"/><path d="M21 21l-4.35-4.35M11 8v6M8 11h6"/></svg>,
    pen: <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M12 19l7-7 3 3-7 7-3-3z"/><path d="M18 13l-1.5-7.5L2 2l3.5 14.5L12 18z"/><path d="M2 2l7.586 7.586"/><circle cx="11" cy="11" r="2"/></svg>,
  };
  return icons[tool] || null;
}

function PanelHeader({ title, onCollapse }: { title: string; onCollapse: () => void }) {
  return (
    <div className="panel-header">
      <span className="panel-title">{title}</span>
      <button className="panel-collapse-btn" onClick={onCollapse}>
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2"><path d="M18 15l-6-6-6 6"/></svg>
      </button>
    </div>
  );
}

function TransformSection() {
  return (
    <div className="transform-section">
      <div className="section-header">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="chevron"><path d="M18 15l-6-6-6 6"/></svg>
        <span className="section-title">Transform</span>
      </div>
      <div className="section-content">
        <div className="props-row">
          <div className="kf-diamond active"></div>
          <span className="prop-label">Position</span>
          <input type="number" className="pro-input" value="960" />
          <input type="number" className="pro-input" value="540" />
        </div>
        <div className="props-row">
          <div className="kf-diamond"></div>
          <span className="prop-label">Scale</span>
          <input type="number" className="pro-input" value="100" style={{ width: '60px' }} />
          <span className="prop-unit">%</span>
        </div>
        <div className="props-row">
          <div className="kf-diamond"></div>
          <span className="prop-label">Rotation</span>
          <input type="number" className="pro-input" value="0" style={{ width: '60px' }} />
          <span className="prop-unit">°</span>
        </div>
        <div className="props-row">
          <div className="kf-diamond active"></div>
          <span className="prop-label">Opacity</span>
          <input type="range" className="pro-slider" min="0" max="100" value="100" />
          <span className="prop-value">100%</span>
        </div>
      </div>
    </div>
  );
}

function TextPropertiesSection() {
  return (
    <div className="section">
      <div className="section-header">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="chevron"><path d="M18 15l-6-6-6 6"/></svg>
        <span className="section-title">Text Properties</span>
      </div>
      <div className="section-content">
        <div className="prop-row">
          <span className="prop-label">Font Family</span>
          <select className="pro-input">
            <option>Inter</option>
            <option>Helvetica Neue</option>
            <option>Bebas Neue</option>
          </select>
        </div>
        <div className="prop-row two-col">
          <div className="prop-col">
            <span className="prop-label">Size</span>
            <input type="number" className="pro-input" value="72" />
          </div>
          <div className="prop-col">
            <span className="prop-label">Tracking</span>
            <input type="number" className="pro-input" value="50" />
          </div>
        </div>
      </div>
    </div>
  );
}

function CameraSection() {
  return (
    <div className="section">
      <div className="section-header">
        <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" className="chevron"><path d="M18 15l-6-6-6 6"/></svg>
        <span className="section-title">3D Camera</span>
      </div>
      <div className="section-content">
        <div className="props-row">
          <div className="kf-diamond active"></div>
          <span className="prop-label">Z-Position</span>
          <input type="number" className="pro-input" value="-1500" />
        </div>
        <div className="props-row">
          <div className="kf-diamond"></div>
          <span className="prop-label">Depth of Field</span>
          <input type="checkbox" defaultChecked />
        </div>
      </div>
    </div>
  );
}

function EffectsSearch() {
  return (
    <div className="effects-search">
      <input type="text" className="pro-input" placeholder="Search effects, transitions, presets..." />
    </div>
  );
}

function EffectsList() {
  const categories = [
    { name: 'Video Effects', items: ['Gaussian Blur', 'Glow', 'Chromatic Aberration', 'Directional Blur'] },
    { name: 'Transitions', items: ['Cross Dissolve', 'Film Burn', 'Morph / Flow'] },
    { name: 'Presets', items: ['Cinematic Grade', 'Social Punch', 'Film Emulation'] },
  ];
  return (
    <div className="effects-list">
      {categories.map(cat => (
        <div key={cat.name}>
          <div className="cat-title">{cat.name}</div>
          {cat.items.map(item => (
            <div key={item} className="effect-item">{item}</div>
          ))}
        </div>
      ))}
    </div>
  );
}

function KeyboardShortcutsOverlay() {
  const shortcuts = [
    { cat: 'Application', items: [
      { cmd: 'Play / Pause', keys: ['Space'] },
      { cmd: 'Save Project', keys: ['Ctrl+S'] },
      { cmd: 'Undo', keys: ['Ctrl+Z'] },
      { cmd: 'Redo', keys: ['Ctrl+Shift+Z'] },
    ]},
    { cat: 'Tools', items: [
      { cmd: 'Selection / Move', keys: ['V'] },
      { cmd: 'Hand / Pan', keys: ['H'] },
      { cmd: 'Razor / Cut', keys: ['C'] },
      { cmd: 'Text Tool', keys: ['T'] },
      { cmd: 'Shape Tool', keys: ['S'] },
    ]},
    { cat: 'Timeline', items: [
      { cmd: 'Add Marker', keys: ['M'] },
      { cmd: 'Split at Playhead', keys: ['Ctrl+K'] },
      { cmd: 'Ripple Delete', keys: ['Shift+Delete'] },
      { cmd: 'Toggle Snapping', keys: ['N'] },
    ]},
    { cat: 'Panels', items: [
      { cmd: 'Effects & Presets', keys: ['F3'] },
      { cmd: 'AI Editor', keys: ['F4'] },
      { cmd: 'Scopes', keys: ['F5'] },
      { cmd: 'Color Workspace', keys: ['F6'] },
      { cmd: 'Audio Workspace', keys: ['F7'] },
      { cmd: 'Deliver Workspace', keys: ['F8'] },
    ]},
  ];

  return (
    <div className="shortcuts-overlay">
      <div className="shortcuts-window">
        <div className="shortcuts-header">
          <span className="shortcuts-title">Keyboard Shortcuts</span>
          <button className="close-btn">×</button>
        </div>
        <div className="shortcuts-body">
          {shortcuts.map(section => (
            <div key={section.cat}>
              <div className="shortcut-category">{section.cat}</div>
              {section.items.map(item => (
                <div key={item.cmd} className="shortcut-row">
                  <span className="shortcut-cmd">{item.cmd}</span>
                  <div className="shortcut-keys">
                    {item.keys.map((k, i) => (
                      <span key={i} className="shortcut-key">{k}</span>
                    ))}
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function ExportModal() {
  return (
    <div className="export-modal">
      <div className="export-window">
        <div className="export-header">
          <h2 className="export-title">Export Sequence</h2>
          <button className="close-btn">×</button>
        </div>
        <div className="export-body">
          <div className="export-settings">
            <div className="export-field">
              <span className="export-label">Format</span>
              <select className="pro-input">
                <option>H.264 (.mp4)</option>
                <option>HEVC (.mp4)</option>
                <option>Apple ProRes 422</option>
              </select>
            </div>
            <div className="export-field">
              <span className="export-label">Resolution</span>
              <select className="pro-input">
                <option>4K UHD (3840x2160)</option>
                <option>1080p HD</option>
                <option>Vertical 9:16</option>
              </select>
            </div>
            <div className="export-field two-col">
              <div className="export-col">
                <span className="export-label">Frame Rate</span>
                <select className="pro-input">
                  <option>23.976 fps</option>
                  <option>30 fps</option>
                  <option>60 fps</option>
                </select>
              </div>
              <div className="export-col">
                <span className="export-label">Quality</span>
                <select className="pro-input">
                  <option>High</option>
                  <option>Medium</option>
                  <option>Low</option>
                </select>
              </div>
            </div>
            <div className="export-field">
              <span className="export-label">Estimated File Size</span>
              <span className="export-value">142 MB</span>
            </div>
          </div>
          <div className="export-preview">
            <span className="export-label">Preview</span>
            <div className="preview-thumb">
              <img src="https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe?q=80&w=300&auto=format&fit=crop" alt="Preview" />
              <span className="preview-res">3840x2160</span>
            </div>
          </div>
        </div>
        <div className="export-footer">
          <button className="cancel-btn">Cancel</button>
          <button className="export-action-btn">Export Video</button>
        </div>
      </div>
    </div>
  );
}

export default AppShell;
