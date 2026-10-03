import './styles.css';
import { Compositor, CompositorLayer } from './rendering/compositor.ts';
import { NodeType } from './rendering/types.ts';
import { ThreeDSceneManager } from './rendering/three-3d.ts';
import { CompositionEngine } from './rendering/3d-viewport.ts';
import { useEditorStore, Tool } from './stores/editor-store.ts';
import interactionManager from './interaction/interact-manager.ts';
import { initPanelResizing } from './interaction/panel-resize.ts';
import { PreviewPlayer, registerPlayer, getPlayer, syncAllPlayersToTime } from './media/media-engine.ts';
import gsap from 'gsap';
import { initAiPanel } from './ai/ai-panel.ts';

// ========================================
// WEBGL COMPOSITOR (Phase 4)
// ========================================
let compositor: Compositor | null = null;

function initCompositor(): void {
  const canvas = document.createElement('canvas');
  canvas.id = 'webgl-compositor';
  canvas.style.position = 'absolute';
  canvas.style.top = '0';
  canvas.style.left = '0';
  canvas.style.width = '100%';
  canvas.style.height = '100%';
  canvas.style.pointerEvents = 'none';
  canvas.style.zIndex = '5';

  const viewport = document.getElementById('canvas-viewport');
  if (viewport) {
    viewport.style.position = 'relative';
    viewport.appendChild(canvas);
  }

  compositor = new Compositor(canvas);

  const ok = compositor.initialize();
  if (!ok) {
    console.warn('WebGL compositor unavailable — rendering in fallback mode');
  }

  // Register all existing workflow nodes as compositor layers
  document.querySelectorAll('.workflow-node').forEach((node) => {
    const n = node as HTMLElement;
    const id = n.id;
    const type = n.dataset.type ?? 'media';

    const layer: CompositorLayer = {
      id,
      type: type as NodeType,
      x: parseFloat(n.style.left || '0'),
      y: parseFloat(n.style.top || '0'),
      width: 180,
      height: 90,
      rotation: 0,
      opacity: 1,
      visible: true,
      effectChain: [],
    };

    compositor?.registerLayer(layer);
  });

  if (compositor) {
    compositor.setRenderCallback(() => {});
    compositor.startRenderLoop();
  }
}

// Initialize lucide icons
lucide.createIcons();

// Initialize WebGL compositor (Phase 4)
initCompositor();

// Initialize Three.js 3D viewport (Phase 5)
let compositionEngine: import('./rendering/3d-viewport').CompositionEngine | null = null;

// Initialize Preview Player (Phase 7 - Media Engine)
let previewPlayer: PreviewPlayer | null = null;

// Initialize AI Panel (Phase 11 - AI Layer)
initAiPanel();

// Initialize panel resizing (responsive, space-saving)
initPanelResizing();

// Format a time in seconds as SMPTE timecode (HH:MM:SS:FF)
function formatTimecode(seconds: number, fps: number = 24): string {
  if (!isFinite(seconds) || seconds < 0) seconds = 0;
  const totalFrames = Math.round(seconds * fps);
  const frames = totalFrames % fps;
  const totalSeconds = Math.floor(totalFrames / fps);
  const secs = totalSeconds % 60;
  const totalMinutes = Math.floor(totalSeconds / 60);
  const mins = totalMinutes % 60;
  const hours = Math.floor(totalMinutes / 60);
  return `${String(hours).padStart(2, '0')}:${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}:${String(frames).padStart(2, '0')}`;
}

function initPreviewPlayer(canvas: HTMLCanvasElement | undefined): PreviewPlayer | null {
  if (!canvas) return null;
  const player = new PreviewPlayer({
    canvas,
    onTimeUpdate: (time: number) => {
      updatePlayheadUI();
      const tc = formatTimecode(time);
      if (els.timecode) els.timecode.textContent = tc;
      const previewTimecodeEl = document.querySelector('#preview-monitor .text-brand-blue');
      if (previewTimecodeEl) (previewTimecodeEl as HTMLElement).textContent = tc;
    },
    onPlaybackStateChanged: (ps: any) => {
      if (ps.status === 'playing') {
        if (els.playIcon) els.playIcon.setAttribute('data-lucide', 'pause');
      } else if (ps.status === 'paused') {
        if (els.playIcon) els.playIcon.setAttribute('data-lucide', 'play');
      }
    },
  });
  registerPlayer('preview', previewPlayer);
}

function initThreeDViewport(): void {
  const viewport = document.getElementById('canvas-viewport');
  if (!viewport || !compositor) return;

  const threeScene = new ThreeDSceneManager({
    backgroundColor: 0x0a0a0c,
    showGrid: true,
    showAxes: true,
    fov: 60,
    near: 0.1,
    far: 10000,
  });

  const threeContainer = document.createElement('div');
  threeContainer.id = 'three-viewport';
  threeContainer.style.cssText = 'position:absolute;top:0;left:0;width:100%;height:100%;opacity:0;pointer-events:none;z-index:4;transition:opacity 0.2s ease;';
  viewport.appendChild(threeContainer);

  compositionEngine = new CompositionEngine(compositor, threeScene);
  compositionEngine.mount3D(threeContainer);

  setTimeout(() => {
    if (compositionEngine) {
      compositionEngine.add3DNode('cam_1', 'camera', 'Main Camera', { x: 0, y: 0, z: 3000 });
      compositionEngine.add3DNode('light_1', 'light', 'Key Light', { x: 3000, y: 4000, z: 2000 });
      compositionEngine.add3DNode('light_2', 'light', 'Fill Light', { x: -2000, y: 1000, z: -2000 });
      compositionEngine.add3DNode('mesh_1', 'mesh', '3D Object', { x: 1500, y: 100, z: 500 });
      compositionEngine.add3DNode('mesh_2', 'mesh', 'Props', { x: -1500, y: 50, z: -300 });
    }
  }, 200);
}

// ========================================
// GLOBAL STATE (Zustand-backed, Phase 6)
// ========================================
const editor = useEditorStore;

// Legacy compatibility: expose getters/setters for existing code
const state = {
  get panX(): number { return editor.getState().panX; },
  set panX(v: number) { editor.getState().setPan(v, editor.getState().panY); },
  get panY(): number { return editor.getState().panY; },
  set panY(v: number) { editor.getState().setPan(editor.getState().panX, v); },
  get zoom(): number { return editor.getState().zoom; },
  set zoom(v: number) { editor.getState().setZoom(v); },
  get isPanning(): boolean { return editor.getState().activeTool === 'hand'; },
  set isPanning(v: boolean) { editor.getState().setActiveTool(v ? 'hand' : 'select'); },
  get startX(): number { return 0; },
  get startY(): number { return 0; },
  get nodes(): unknown[] { return []; },
  get connections(): Array<{ from: string; to: string }> { return editor.getState().connections; },
  set connections(v: Array<{ from: string; to: string }>) { /* no-op */ },
  get playheadX(): number { return editor.getState().currentTime * (editor.getState().fps || 24) * 10; },
  set playheadX(v: number) { editor.getState().setCurrentTime(v / (editor.getState().fps || 24) / 10); },
  get isPlaying(): boolean { return editor.getState().isPlaying; },
  get safeMargins(): boolean { return editor.getState().propertiesVisible; },
  get isWiring(): boolean { return editor.getState().isWiring; },
  set isWiring(v: boolean) { editor.getState().setIsWiring(v); },
  get wireStartNode(): string | null { return editor.getState().wireStartNode; },
  set wireStartNode(v: string | null) { editor.getState().setWireStartNode(v); },
  get wireStartPort(): HTMLElement | null { return editor.getState().wireStartPort; },
  set wireStartPort(v: HTMLElement | null) { editor.getState().setWireStartPort(v); },
  get loopPlayback(): boolean { return editor.getState().loopEnabled; },
  get snapEnabled(): boolean { return true; },
  get proxyMode(): boolean { return false; },
  get currentTime(): number { return editor.getState().currentTime; },
  get sequenceDuration(): number { return editor.getState().duration; },
  get fps(): number { return editor.getState().fps; },
  get selectedNode(): string | null { return editor.getState().selectedNodeIds[0] || null; },
  get selectedClip(): string | null { return null; },
  get markers(): unknown[] { return []; },
  get keyframes(): Record<string, unknown> { return {}; },
  get audioMeters(): Record<string, number> { return { a1: 0, a2: 0, master: 0 }; },
  get scopeData(): Record<string, unknown> { return { waveform: [], parade: { r: [], g: [], b: [] }, vectorscope: [] }; },
  get scopeAnimationId(): number | null { return null; },
  get exportProgress(): number { return editor.getState().exportProgress; },
  get exportInterval(): number | null { return null; },
  get aiRunning(): boolean { return editor.getState().aiRunning; },
  get transcriptItems(): unknown[] { return []; },
  get transcriptActiveIndex(): number { return 0; },

  // Writable proxies for backward compatibility
  set currentTime(v: number) { editor.getState().setCurrentTime(v); },
  set isPlaying(v: boolean) { editor.getState().setIsPlaying(v); },
  set safeMargins(v: boolean) { editor.getState().toggleProperties(); },
  set proxyMode(v: boolean) { /* no-op */ },
  set snapEnabled(v: boolean) { /* no-op */ },
  set loopPlayback(v: boolean) { editor.getState().setLoopEnabled(v); },
  set aiRunning(v: boolean) { editor.getState().setIsPlaying(v); }, // reuse setIsPlaying
};

let contextX = 0;
let contextY = 0;
let isScrubbing = false;
let prevDragging = false;
let prevStartX = 0;
let prevStartY = 0;
let prevInitX = 0;
let prevInitY = 0;
let playInterval: number | null = null;
let meterAnimationId: number | null = null;

// ========================================
// DOM ELEMENTS - Full functional mapping
// ========================================
const els = {
  viewport: document.getElementById('canvas-viewport'),
  content: document.getElementById('canvas-content'),
  svgLayer: document.getElementById('completed-wires'),
  playhead: document.getElementById('playhead'),
  timecode: document.getElementById('main-timecode'),
  playIcon: document.getElementById('play-icon'),
  previewWindow: document.getElementById('preview-monitor'),
  previewHeader: document.getElementById('preview-header'),
  timelineArea: document.getElementById('timeline-area'),
  timelineRuler: document.getElementById('timeline-ruler'),
  timelineLanes: document.getElementById('timeline-lanes'),
  sequenceDuration: document.getElementById('sequence-duration'),
  previewTimecode: document.getElementById('preview-timecode'),
  previewPlayIcon: document.getElementById('preview-play-icon'),
  previewSource: document.getElementById('preview-source'),
  previewTitle: document.getElementById('preview-title'),
  previewProxyBadge: document.getElementById('preview-proxy-badge'),
  previewZoomPct: document.getElementById('preview-zoom-pct'),
  previewResolution: document.getElementById('preview-resolution'),
  safeMargins: document.getElementById('safe-margins'),
  safeMarginsAction: document.getElementById('safe-margins-action'),
  proxyToggleBtn: document.getElementById('proxy-toggle-btn'),
  snapToggle: document.getElementById('snap-toggle'),
  timelineZoomSlider: document.getElementById('timeline-zoom-slider'),
  timelineZoomIn: document.getElementById('timeline-zoom-in'),
  timelineZoomOut: document.getElementById('timeline-zoom-out'),
  timelineInfo: document.getElementById('timeline-info'),
  markerCount: document.getElementById('marker-count'),
  zoomDisplay: document.getElementById('zoom-display'),
  statusSelection: document.getElementById('status-selection'),
  statusProject: document.getElementById('status-project'),
  metaFile: document.getElementById('meta-file'),
  metaRes: document.getElementById('meta-res'),
  metaFps: document.getElementById('meta-fps'),
  metaCodec: document.getElementById('meta-codec'),
  metaDuration: document.getElementById('meta-duration'),
  metaAudio: document.getElementById('meta-audio'),
  metaProxy: document.getElementById('meta-proxy'),
  clipInfoName: document.getElementById('clip-info-name'),
  clipInfoDur: document.getElementById('clip-info-dur'),
  clipInfoRes: document.getElementById('clip-info-res'),
  clipInfoFps: document.getElementById('clip-info-fps'),
  clipInfoProxy: document.getElementById('clip-info-proxy'),
  clipInfoIn: document.getElementById('clip-info-in'),
  clipInfoOut: document.getElementById('clip-info-out'),
  inspectorClipName: document.getElementById('inspector-clip-name'),
  masterMeterFill: document.getElementById('master-meter-fill'),
  masterDb: document.getElementById('master-db'),
  masterFader: document.getElementById('master-fader'),
  tempSlider: document.getElementById('temp-slider'),
  tintSlider: document.getElementById('tint-slider'),
  contrastSlider: document.getElementById('contrast-slider'),
  pivotSlider: document.getElementById('pivot-slider'),
  tempValue: document.getElementById('temp-value'),
  tintValue: document.getElementById('tint-value'),
  contrastValue: document.getElementById('contrast-value'),
  pivotValue: document.getElementById('pivot-value'),
  exportModal: document.getElementById('export-modal'),
  exportProgress: document.getElementById('export-progress'),
  exportBar: document.getElementById('export-bar'),
  exportPct: document.getElementById('export-pct'),
  exportStatus: document.getElementById('export-status'),
  exportBtn: document.getElementById('export-btn'),
  toastContainer: document.getElementById('toast-container'),
  shortcutOverlay: document.getElementById('shortcut-overlay'),
  shortcutSearch: document.getElementById('shortcut-search'),
  aiPanel: document.getElementById('ai-panel'),
  aiProgressContainer: document.getElementById('ai-progress-container'),
  aiProgressBar: document.getElementById('ai-progress-bar'),
  aiProgressText: document.getElementById('ai-progress-text'),
  transcriptList: document.getElementById('transcript-list'),
  captionOverlay: document.getElementById('captions-overlay'),
  addTrackBtn: document.getElementById('add-track-btn'),
  deleteTrackBtn: document.getElementById('delete-track-btn'),
  trackCount: document.getElementById('track-count'),
  scopeWaveform: document.getElementById('waveform-canvas'),
  scopeParade: document.getElementById('parade-canvas'),
  scopeVectorscope: document.getElementById('vectorscope-canvas'),
  waveformValue: document.getElementById('waveform-value'),
  paradeValue: document.getElementById('parade-value'),
  vectorscopeValue: document.getElementById('vectorscope-value'),
  meterA1: document.getElementById('meter-a1'),
  meterA2: document.getElementById('meter-a2'),
  meterMstr: document.getElementById('meter-mstr'),
  dbA1: document.getElementById('db-a1'),
  dbA2: document.getElementById('db-a2'),
  dbMstr: document.getElementById('db-mstr'),
  muteA1: document.getElementById('mute-a1'),
  muteA2: document.getElementById('mute-a2'),
  muteMstr: document.getElementById('mute-mstr'),
  soloA1: document.getElementById('solo-a1'),
  soloA2: document.getElementById('solo-a2'),
  eqToggle: document.getElementById('eq-toggle'),
  compressorToggle: document.getElementById('compressor-toggle'),
  noiseGateToggle: document.getElementById('noise-gate-toggle'),
  duckerToggle: document.getElementById('ducker-toggle'),
  peakMaster: document.getElementById('peak-master'),
  peakValue: document.getElementById('peak-value'),
  aiDialogueCoverage: document.getElementById('ai-dialogue-coverage'),
  aiCutRhythm: document.getElementById('ai-cut-rhythm'),
  aiColorConsistency: document.getElementById('ai-color-consistency'),
  aiAudioPeaks: document.getElementById('ai-audio-peaks'),
  aiRun: document.getElementById('ai-run'),
  aiStop: document.getElementById('ai-stop'),
  aiPrompt: document.getElementById('ai-prompt'),
  generateCaptionsBtn: document.getElementById('generate-captions-btn'),
  previewLoopIcon: document.getElementById('preview-loop-icon'),
  aiStatusText: document.getElementById('ai-status-text'),
  effectsSearch: document.getElementById('effects-search'),
  mediaSearch: document.getElementById('media-search'),
  exportResolutionModal: document.getElementById('export-resolution-modal'),
  exportFramerateModal: document.getElementById('export-framerate-modal'),
  exportQualityModal: document.getElementById('export-quality-modal'),
  exportEstimatedSize: document.getElementById('export-estimated-size'),
  lumetriTemp: document.getElementById('lumeti-temp'),
  lumetriContrast: document.getElementById('lumeti-contrast'),
  lumetriSat: document.getElementById('lumeti-sat'),
  lumetriTempVal: document.getElementById('lumeti-temp-val'),
  lumetriContrastVal: document.getElementById('lumeti-contrast-val'),
  lumetiSatVal: document.getElementById('lumeti-sat-val'),
  curvesCanvas: document.getElementById('curves-canvas'),
  previewFrame: document.getElementById('preview-frame'),
  previewCanvas: document.getElementById('preview-canvas'),
  previewPlayBtn: document.getElementById('preview-play-btn'),
  previewPauseBtn: document.getElementById('preview-pause-btn'),
  previewStopBtn: document.getElementById('preview-stop-btn'),
  previewSeek: document.getElementById('preview-seek'),
  previewLoopBtn: document.getElementById('preview-loop-toggle'),
  propertiesContent: document.getElementById('properties-content'),
  safeMarginsBtn: document.getElementById('safe-margins-btn'),
  toggleAi: document.getElementById('toggle-ai'),
  toggleScopes: document.getElementById('toggle-scopes'),
  toggleEffects: document.getElementById('toggle-effects'),
  toggleCaptions: document.getElementById('toggle-captions'),
  workspaceStrip: document.getElementById('workspace-strip'),
  timelineSeek: document.getElementById('timeline-seek') || (() => {
    const slider = document.createElement('input');
    slider.id = 'timeline-seek';
    slider.type = 'range';
    slider.min = '0';
    slider.max = '1000';
    slider.value = '0';
    slider.className = 'timeline-seek-slider';
    const timelineArea = document.getElementById('timeline-area');
    if (timelineArea) {
      const overlay = document.createElement('div');
      overlay.className = 'absolute bottom-0 left-0 right-0 h-1 pointer-events-none';
      overlay.appendChild(slider);
      timelineArea.appendChild(overlay);
    }
    return slider;
  })(),
};

// Add missing DOM refs for media engine
els.previewCanvas = document.getElementById('preview-canvas') || (() => {
  const canvas = document.createElement('canvas');
  canvas.id = 'preview-canvas';
  canvas.className = 'absolute inset-0 w-full h-full object-cover';
  const frame = document.getElementById('preview-frame');
  if (frame) {
    frame.querySelector('img')?.remove();
    frame.appendChild(canvas);
  }
  return canvas;
})();

// Add timelineSeek to els
els.timelineSeek = document.getElementById('timeline-seek') || (() => {
  const slider = document.createElement('input');
  slider.id = 'timeline-seek';
  slider.type = 'range';
  slider.min = '0';
  slider.max = '1000';
  slider.value = '0';
  slider.className = 'w-full h-1 bg-brand-muted rounded-lg appearance-none cursor-pointer';
  const timelineArea = document.getElementById('timeline-area');
  if (timelineArea) {
    const existing = timelineArea.querySelector('.timeline-seek-overlay');
    if (!existing) {
      const overlay = document.createElement('div');
      overlay.className = 'timeline-seek-overlay absolute bottom-0 left-0 right-0 h-1';
      overlay.appendChild(slider);
      timelineArea.appendChild(overlay);
    }
  }
  return slider;
})();

// --- API CLIENT ---
const API_BASE = '';  // Auto-detect: same origin
let currentProjectId: number | null = null;

async function apiPost(endpoint: string, data: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  try {
    const url = API_BASE + endpoint;
    const resp = await fetch(url, {
      method: 'POST',
      headers: {'Content-Type': 'application/json'},
      body: JSON.stringify(data)
    });
    return await resp.json();
  } catch (e) {
    console.warn('API POST failed:', endpoint, e);
    return { success: false, error: e.message || 'Network error' };
  }
}

async function apiGet(endpoint: string): Promise<Record<string, unknown>> {
  try {
    const url = API_BASE + endpoint;
    const resp = await fetch(url);
    return await resp.json();
  } catch (e) {
    console.warn('API GET failed:', endpoint, e);
    return { success: false, error: (e as Error).message || 'Network error' };
  }
}

async function apiDelete(endpoint: string): Promise<Record<string, unknown>> {
  try {
    const url = API_BASE + endpoint;
    const resp = await fetch(url, { method: 'DELETE' });
    return await resp.json();
  } catch (e) {
    console.warn('API DELETE failed:', endpoint, e);
    return { success: false, error: (e as Error).message || 'Network error' };
  }
}

async function apiPut(endpoint: string, data: Record<string, unknown> = {}): Promise<Record<string, unknown>> {
  try {
    const url = API_BASE + endpoint;
    const resp = await fetch(url, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(data),
    });
    return await resp.json();
  } catch (e) {
    console.warn('API PUT failed:', endpoint, e);
    return { success: false, error: (e as Error).message || 'Network error' };
  }
}

// --- COMPOSITING LOGIC ENGINE ---
const nodeRules: Record<string, { allowed: string[]; desc: string }> = {
  media: { allowed: ['fx', 'transition', 'color', 'media'], desc: 'A-Roll/B-Roll' },
  text: { allowed: ['fx', 'transition', 'color'], desc: 'Typography' },
  fx: { allowed: ['fx', 'transition', 'color'], desc: 'Visual Effects' },
  color: { allowed: ['fx', 'transition'], desc: 'Color Grading' },
  audio: { allowed: ['audio_fx', 'media'], desc: 'SFX / Score' },
  '3d': { allowed: ['media', 'text', 'solid'], desc: '3D Camera/Light' },
  null: { allowed: ['media', 'text', '3d', 'solid', 'null'], desc: 'Null Controller' },
  solid: { allowed: ['fx', 'transition', 'color'], desc: 'Solid Layer' },
  transition: { allowed: ['media', 'text'], desc: 'Transition' },
};

function getNodeColor(type: string): string {
  switch (type) {
    case 'media': return '#0A84FF';
    case 'text': return '#FF9F1C';
    case 'fx': return '#BF5AF2';
    case 'color': return '#FF375F';
    case '3d': return '#32ADE6';
    case 'null': return '#8E8E93';
    case 'audio': return '#28BC4E';
    case 'solid': return '#E5E5EA';
    case 'transition': return '#FFD60A';
    default: return '#ffffff';
  }
}

function validateConnection(sourceType: string, targetType: string): boolean {
  return nodeRules[sourceType]?.allowed.includes(targetType) ?? false;
}

function getConnectionErrorMessage(sourceType: string, targetType: string): string {
  if (sourceType === 'audio' && ['fx', 'color', '3d', 'solid'].includes(targetType)) {
    return "Audio layers cannot receive visual effects or 3D transforms.";
  }
  if (['fx', 'color'].includes(sourceType) && ['null', 'audio'].includes(targetType)) {
    return "Visual effects cannot be applied to Null objects or Audio tracks.";
  }
  if (sourceType === '3d' && ['fx', 'audio', 'color'].includes(targetType)) {
    return "Cameras and Lights control 3D space. They do not accept 2D filters.";
  }
  if (targetType === 'null' && sourceType !== 'null') {
    return "Nulls are controllers (Parents). You link layers TO Nulls, not the other way around.";
  }
  return `Cannot route ${nodeRules[sourceType]?.desc || sourceType} into ${nodeRules[targetType]?.desc || targetType}. Invalid compositing flow.`;
}

const canvasMenu = document.getElementById('canvas-context-menu');
const nodeMenu = document.getElementById('node-context-menu');

function hideContextMenus(): void {
  if (canvasMenu) canvasMenu.style.display = 'none';
  if (nodeMenu) nodeMenu.style.display = 'none';
}

document.addEventListener('click', hideContextMenus);

if (els.viewport) {
  els.viewport.addEventListener('contextmenu', (e) => {
    e.preventDefault();
    hideContextMenus();

    const targetNode = (e.target as HTMLElement).closest('.workflow-node');

    const rect = els.viewport.getBoundingClientRect();
    contextX = (e.clientX - rect.left - state.panX) / state.zoom;
    contextY = (e.clientY - rect.top - state.panY) / state.zoom;

    if (targetNode) {
      if (nodeMenu) {
        nodeMenu.style.left = `${e.clientX}px`;
        nodeMenu.style.top = `${e.clientY}px`;
        nodeMenu.style.display = 'block';
      }
    } else {
      if (canvasMenu) {
        canvasMenu.style.left = `${e.clientX}px`;
        canvasMenu.style.top = `${e.clientY}px`;
        canvasMenu.style.display = 'block';
      }
    }
  });
}

function updateMinimap(): void {
  const mapContent = document.getElementById('minimap-content');
  const mapViewport = document.getElementById('minimap-viewport');

  if (!mapContent || !mapViewport) return;

  const scaleX = 160 / 10000;
  const scaleY = 100 / 10000;

  mapContent.innerHTML = '';
  document.querySelectorAll('.workflow-node').forEach((node) => {
    const x = parseFloat((node as HTMLElement).style.left);
    const y = parseFloat((node as HTMLElement).style.top);
    const dot = document.createElement('div');
    dot.className = 'minimap-node';
    dot.style.left = `${x * scaleX}px`;
    dot.style.top = `${y * scaleY}px`;
    dot.style.width = '4px';
    dot.style.height = '4px';
    if ((node as HTMLElement).dataset.type === 'text') dot.style.background = '#FF9F1C';
    if ((node as HTMLElement).dataset.type === '3d') dot.style.background = '#28BC4E';
    mapContent.appendChild(dot);
  });

  const viewW = els.viewport.clientWidth / state.zoom;
  const viewH = els.viewport.clientHeight / state.zoom;

  mapViewport.style.left = `${-state.panX * scaleX}px`;
  mapViewport.style.top = `${-state.panY * scaleY}px`;
  mapViewport.style.width = `${viewW * scaleX}px`;
  mapViewport.style.height = `${viewH * scaleY}px`;
}

// --- PREVIEW WINDOW DRAGGING ---
if (els.previewHeader) {
  els.previewHeader.addEventListener('pointerdown', (e) => {
    if (e.button !== 0) return;
    prevDragging = true;
    els.previewHeader.setPointerCapture(e.pointerId);
    prevStartX = e.clientX;
    prevStartY = e.clientY;

    const rect = els.previewWindow.getBoundingClientRect();
    const parentRect = els.viewport.getBoundingClientRect();
    prevInitX = rect.left - parentRect.left;
    prevInitY = rect.top - parentRect.top;

    els.previewWindow.style.right = 'auto';
    e.stopPropagation();
  });
}

if (els.previewHeader) {
  els.previewHeader.addEventListener('pointermove', (e) => {
    if (!prevDragging) return;
    const dx = e.clientX - prevStartX;
    const dy = e.clientY - prevStartY;
    els.previewWindow.style.left = `${prevInitX + dx}px`;
    els.previewWindow.style.top = `${prevInitY + dy}px`;
  });
}

    const stopPrevDrag = (e: PointerEvent) => {
      if (!prevDragging) return;
      prevDragging = false;
      (els.previewHeader as HTMLElement).releasePointerCapture(e.pointerId);
    };
    
    els.previewHeader.addEventListener('pointerup', stopPrevDrag);

// --- CANVAS PANNING & ZOOM ---
function updateTransform(): void {
  if (els.content) {
    els.content.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
  }
  if (els.svgLayer && els.svgLayer.parentElement) {
    els.svgLayer.parentElement.style.transform = `translate(${state.panX}px, ${state.panY}px) scale(${state.zoom})`;
  }
}

if (els.viewport) {
  els.viewport.addEventListener('pointerdown', (e) => {
    if ((e.target as HTMLElement).closest('.glass-panel') || (e.target as HTMLElement).closest('.workflow-node') || (e.target as HTMLElement).closest('.wire-path') || (e.target as HTMLElement).closest('.port-container')) return;

    if (e.button === 1 || e.button === 0) {
      state.isPanning = true;
      els.viewport.setPointerCapture(e.pointerId);
      editor.getState().setPan(e.clientX - state.panX, e.clientY - state.panY);
      els.viewport.style.cursor = 'grabbing';
    }
  });
}

if (els.viewport) {
  els.viewport.addEventListener('pointermove', (e) => {
    if (state.isPanning) {
      editor.getState().setPan(e.clientX - (editor.getState().panX - (e.clientX - state.startX)), e.clientY - (editor.getState().panY - (e.clientY - state.startY)));
      updateTransform();
      updateMinimap();
    }

    if (editor.getState().isWiring) {
      const activeWire = document.getElementById('active-drag-wire');
      const startCoords = getPortCoords(editor.getState().wireStartPort ?? null);
      const contentRect = els.content.getBoundingClientRect();
      const endX = (e.clientX - contentRect.left) / editor.getState().zoom;
      const endY = (e.clientY - contentRect.top) / editor.getState().zoom;

      const ctrlX = (startCoords.x + endX) / 2;
      if (activeWire) {
        activeWire.setAttribute('d', `M ${startCoords.x} ${startCoords.y} C ${ctrlX} ${startCoords.y}, ${ctrlX} ${endY}, ${endX} ${endY}`);
      }

      let isHoveringPort = false;
      const dropTarget = document.elementFromPoint(e.clientX, e.clientY);

      if (dropTarget) {
        const portIn = dropTarget.closest('.port-container.in');
        if (portIn) {
          const targetNode = portIn.closest('.workflow-node');
          if (targetNode && targetNode.id !== editor.getState().wireStartNode) {
            isHoveringPort = true;
            const sourceNode = document.getElementById(editor.getState().wireStartNode);
            const sourceType = sourceNode?.dataset.type ?? '';
            const targetType = targetNode.dataset.type ?? '';

            if (validateConnection(sourceType, targetType)) {
              const color = getNodeColor(sourceType);
              if (activeWire) {
                activeWire.style.stroke = color;
                activeWire.style.filter = `drop-shadow(0 0 12px ${color})`;
              }
            } else {
              if (activeWire) {
                activeWire.style.stroke = '#FF453A';
                activeWire.style.filter = 'drop-shadow(0 0 15px rgba(255, 69, 58, 1))';
              }
            }
          }
        }
      }

      if (!isHoveringPort) {
        if (activeWire) {
          activeWire.style.stroke = '#FF9F1C';
          activeWire.style.filter = 'drop-shadow(0 0 8px rgba(255, 159, 28, 0.8))';
        }
      }
    }
  });
}

const stopPan = (e: PointerEvent) => {
  if (editor.getState().isPanning) {
    editor.getState().setPan(0, 0);
    els.viewport.releasePointerCapture(e.pointerId);
    els.viewport.style.cursor = 'grab';
  }
  if (editor.getState().isWiring) {
    editor.getState().setIsWiring(false);
    editor.getState().setIsPlaying(false);
    const activeWire = document.getElementById('active-drag-wire');
    if (activeWire) activeWire.classList.add('hidden');

    const dropTarget = document.elementFromPoint(e.clientX, e.clientY);
    if (dropTarget) {
      const portIn = dropTarget.closest('.port-container.in');
      if (portIn) {
        const targetNodeId = portIn.closest('.workflow-node')?.id;
        if (targetNodeId && targetNodeId !== editor.getState().wireStartNode) {
          const sourceNode = document.getElementById(editor.getState().wireStartNode);
          const targetNode = document.getElementById(targetNodeId);
          const sourceType = sourceNode?.dataset.type ?? '';
          const targetType = targetNode?.dataset.type ?? '';

          if (validateConnection(sourceType, targetType)) {
            const exists = editor.getState().connections.some((c) => c.from === editor.getState().wireStartNode && c.to === targetNodeId);
            if (!exists) {
              editor.getState().addConnection(editor.getState().wireStartNode!, targetNodeId);
              drawConnections();
              showToast("Nodes successfully linked.");
            }
          } else {
            const errorMsg = getConnectionErrorMessage(sourceType, targetType);
            showToast(`Connection Failed: ${errorMsg}`);
          }
        }
      }
    }
  }
};

if (els.viewport) {
  els.viewport.addEventListener('pointerup', stopPan);
}

if (els.viewport) {
  els.viewport.addEventListener('wheel', (e) => {
    if (e.ctrlKey || e.metaKey) {
      e.preventDefault();
      const zoomIntensity = 0.05;
      const delta = e.deltaY > 0 ? -zoomIntensity : zoomIntensity;
      const newZoom = Math.min(Math.max(0.2, state.zoom + delta), 2);

      const rect = els.viewport.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      state.panX = mouseX - (mouseX - editor.getState().panX) * (newZoom / state.zoom);
      state.panY = mouseY - (mouseY - editor.getState().panY) * (newZoom / state.zoom);
      editor.getState().setZoom(newZoom);
      updateTransform();
      updateMinimap();
    }
  }, { passive: false });
}

// --- NODE & WIRING SYSTEM ---
function getPortCoords(portEl: Element | null): { x: number; y: number } {
  if (!portEl) return { x: 0, y: 0 };
  const portRect = portEl.getBoundingClientRect();
  const contentRect = els.content.getBoundingClientRect();
  return {
    x: (portRect.left + portRect.width / 2 - contentRect.left) / state.zoom,
    y: (portRect.top + portRect.height / 2 - contentRect.top) / state.zoom,
  };
}

function snapToGrid(value: number, gridSize: number): number {
  if (gridSize <= 0) return value;
  return Math.round(value / gridSize) * gridSize;
}

function snapNode(node: HTMLElement, gridSize: number): { x: number; y: number } {
  const rect = node.getBoundingClientRect();
  const x = snapToGrid(rect.left, gridSize);
  const y = snapToGrid(rect.top, gridSize);
  return { x, y };
}

function drawConnections(): void {
  const svgGroup = document.getElementById('completed-wires');
  if (!svgGroup) return;
  svgGroup.innerHTML = '';

  state.connections.forEach((conn, index) => {
    const nodeFrom = document.getElementById((conn as Record<string, unknown>).from as string);
    const nodeTo = document.getElementById((conn as Record<string, unknown>).to as string);

    if (nodeFrom && nodeTo) {
      const portOut = nodeFrom.querySelector('.port-container.out');
      const portIn = nodeTo.querySelector('.port-container.in');

      if (portOut && portIn) {
        const start = getPortCoords(portOut);
        const end = getPortCoords(portIn);
        const ctrlX = (start.x + end.x) / 2;

        const path = document.createElementNS('http://www.w3.org/2000/svg', 'path');
        path.setAttribute('d', `M ${start.x} ${start.y} C ${ctrlX} ${start.y}, ${ctrlX} ${end.y}, ${end.x} ${end.y}`);
        path.setAttribute('class', 'wire-path connected');

        const type = (nodeFrom as HTMLElement).dataset.type ?? '';
        const color = getNodeColor(type);

        path.style.stroke = color;
        path.style.filter = `drop-shadow(0 0 8px ${color})`;

        path.addEventListener('dblclick', (e) => {
          state.connections.splice(index, 1);
          drawConnections();
          showToast("Connection severed");
          e.stopPropagation();
        });

        svgGroup.appendChild(path);
      }
    }
  });
}

function spawnMockNode(type: string, x: number, y: number, title: string): string {
  const nodeId = 'node_' + Date.now() + Math.floor(Math.random() * 1000);
  editor.getState().setCurrentTime(x); // sync with store

  if (currentProjectId) {
    const typeMap: Record<string, string> = {
      media: 'media',
      text: 'text',
      '3d': 'camera',
      fx: 'fx',
      color: 'color',
      audio: 'audio',
      null: 'null',
      solid: 'solid',
    };
    const nodeType = typeMap[type] || type;
    apiPost('/api/compositor/nodes', {
      project_id: currentProjectId,
      node_type: nodeType,
      label: title || type,
      x,
      y,
    });
  }

  // Register with compositor (Phase 4) and Zustand store (Phase 6)
  if (compositor) {
    const layer: CompositorLayer = {
      id: nodeId,
      type: type as NodeType,
      x,
      y,
      width: 180,
      height: 90,
      rotation: 0,
      opacity: 1,
      visible: true,
      effectChain: [],
    };
    compositor.registerLayer(layer);
  }
  editor.getState().selectNode(nodeId);

  const node = document.createElement('div');
  node.className = 'workflow-node';
  node.id = nodeId;
  node.dataset.type = type;
  node.style.left = `${x}px`;
  node.style.top = `${y}px`;

  let colorClass = 'white';
  let icon = 'box';

  switch (type) {
    case 'media':
      colorClass = 'brand-blue';
      icon = 'video';
      break;
    case 'text':
      colorClass = 'brand-orange';
      icon = 'type';
      break;
    case '3d':
      colorClass = 'cyan-400';
      icon = 'camera';
      node.style.borderColor = '#32ADE6';
      break;
    case 'fx':
      colorClass = 'purple-400';
      icon = 'wand-2';
      node.style.borderColor = '#BF5AF2';
      break;
    case 'color':
      colorClass = 'rose-500';
      icon = 'palette';
      node.style.borderColor = '#FF375F';
      break;
    case 'audio':
      colorClass = 'brand-green';
      icon = 'music';
      break;
    case 'null':
      colorClass = 'gray-400';
      icon = 'target';
      break;
  }

  node.innerHTML = `
    <div class="node-header border-b border-white/5">
      <div class="flex items-center gap-2">
        <i data-lucide="${icon}" class="w-3 h-3 text-${colorClass}"></i>
        <span class="text-[10px] font-bold text-white uppercase">${title}</span>
      </div>
    </div>
    <div class="p-3 text-[10px] text-brand-muted pointer-events-none">
      Properties mapped to panel.
    </div>
    <div class="port-container in" style="top: 50%;"><div class="node-port border-${colorClass} text-${colorClass}"></div></div>
    <div class="port-container out" style="top: 50%;"><div class="node-port border-${colorClass} text-${colorClass}"></div></div>
  `;

  node.addEventListener('pointerdown', (e) => {
    if (!e.target.closest('.port-container')) {
      document.querySelectorAll('.workflow-node').forEach((n) => n.classList.remove('selected'));
      node.classList.add('selected');
    }
  });

  const header = node.querySelector('.node-header');
  let isDraggingNode = false;
  let nodeStartX = 0;
  let nodeStartY = 0;
  let initLeft = 0;
  let initTop = 0;

  // Register interact.js drag on the node
  if (header) {
    const nodeId = node.id;
    interactionManager.registerDrag(node, { inertia: true }, (event: any) => {
      const dx = event.delta.x / editor.getState().zoom;
      const dy = event.delta.y / editor.getState().zoom;
      node.style.left = `${parseFloat(node.style.left || '0') + dx}px`;
      node.style.top = `${parseFloat(node.style.top || '0') + dy}px`;
      // Update compositor
      if (compositor) {
        const layer = compositor.getLayer(nodeId);
        if (layer) {
          compositor.updateLayer(nodeId, {
            x: parseFloat(node.style.left || '0'),
            y: parseFloat(node.style.top || '0'),
          });
        }
      }
    });

    header.addEventListener('pointerdown', (e: PointerEvent) => {
      isDraggingNode = true;
      header.setPointerCapture(e.pointerId);
      nodeStartX = e.clientX;
      nodeStartY = e.clientY;
      initLeft = parseFloat(node.style.left) || 0;
      initTop = parseFloat(node.style.top) || 0;
      node.classList.add('dragging');

      // GSAP scale feedback
      gsap.from(node, {
        scale: 1.02,
        duration: 0.1,
        ease: 'power2.out',
      });

      e.stopPropagation();
    });

    header.addEventListener('pointermove', (e: PointerEvent) => {
      if (!isDraggingNode) return;
      const dx = (e.clientX - nodeStartX) / editor.getState().zoom;
      const dy = (e.clientY - nodeStartY) / editor.getState().zoom;
      node.style.left = `${initLeft + dx}px`;
      node.style.top = `${initTop + dy}px`;
      drawConnections();
      updateMinimap();
      // Sync position to WebGL compositor (Phase 4)
      if (compositor && nodeId) {
        const layer = compositor.getLayer(nodeId);
        if (layer) {
          compositor.updateLayer(nodeId, { x: initLeft + dx, y: initTop + dy });
        }
      }
      // GSAP snap feedback
      if (state.snapEnabled) {
        const snapped = snapNode(node, 20);
        const curX = parseFloat(node.style.left) || 0;
        const curY = parseFloat(node.style.top) || 0;
        if (snapped.x !== curX || snapped.y !== curY) {
          gsap.to(node, {
            x: snapped.x - curX,
            y: snapped.y - curY,
            duration: 0.08,
            ease: 'power2.out',
          });
        }
      }
    });

    const stopNodeDrag = (e: PointerEvent) => {
      if (isDraggingNode) {
        isDraggingNode = false;
        header.releasePointerCapture(e.pointerId);
        node.classList.remove('dragging');
      }
    };
    header.addEventListener('pointerup', stopNodeDrag);
    header.addEventListener('pointercancel', stopNodeDrag);
  }

  const portOut = node.querySelector('.port-container.out');
  if (portOut) {
    portOut.addEventListener('pointerdown', (e) => {
      editor.getState().setIsWiring(true);
      editor.getState().setWireStartNode(nodeId);
      state.wireStartPort = portOut as HTMLElement;
      editor.getState().setWireStartPort(portOut as HTMLElement);

      const activeWire = document.getElementById('active-drag-wire');
      if (activeWire) activeWire.classList.remove('hidden');

      const startCoords = getPortCoords(portOut);
      if (activeWire) {
        activeWire.setAttribute('d', `M ${startCoords.x} ${startCoords.y} L ${startCoords.x} ${startCoords.y}`);
      }

      e.stopPropagation();
    });
  }

  if (els.content) {
    els.content.appendChild(node);
  }
  lucide.createIcons();
  updateMinimap();

  return nodeId;
}

// Spawn some initial nodes for the look
setTimeout(() => {
  updateTransform();
  els.content.innerHTML = '';

  const n1 = spawnMockNode('media', 4500, 4850, "A-Roll Interview");
  const n2 = spawnMockNode('color', 4850, 4800, "Lumetri Grade");
  const n3 = spawnMockNode('fx', 5200, 4850, "Gaussian Blur");
  const n4 = spawnMockNode('audio', 4500, 5000, "Dialogue Mic 1");
  const n5 = spawnMockNode('null', 4850, 4600, "Transform Controller");

  state.connections.push({ from: n1, to: n2 });
  state.connections.push({ from: n2, to: n3 });
  state.connections.push({ from: n5, to: n1 });

  setTimeout(() => {
    drawConnections();
  }, 50);
  lucide.createIcons();
}, 100);

// --- TIMELINE PLAYHEAD SCRUBBING ---
const playheadCap = els.playhead?.querySelector('.playhead-cap');
if (playheadCap) {
  playheadCap.addEventListener('pointerdown', (e) => {
    isScrubbing = true;
    document.body.style.cursor = 'ew-resize';
  });
}

document.addEventListener('pointermove', (e) => {
  if (!isScrubbing) return;
  const timelineRect = document.getElementById('timeline-area')?.getBoundingClientRect();
  if (!timelineRect) return;
  let newX = e.clientX - timelineRect.left;
  newX = Math.max(0, Math.min(newX, 2000));
  state.playheadX = newX;
  editor.getState().setCurrentTime(newX / (editor.getState().fps * 10));
  updatePlayheadUI();
});

document.addEventListener('pointerup', () => {
  if (isScrubbing) {
    isScrubbing = false;
    document.body.style.cursor = '';
  }
});

const timelineRuler = document.getElementById('timeline-ruler');
if (timelineRuler) {
  timelineRuler.addEventListener('click', (e) => {
    const timelineRect = document.getElementById('timeline-area')?.getBoundingClientRect();
    if (!timelineRect) return;
    state.playheadX = Math.max(0, e.clientX - timelineRect.left);
    editor.getState().setCurrentTime(state.playheadX / (editor.getState().fps * 10));
    updatePlayheadUI();
  });
}

function updatePlayheadUI(): void {
  if (els.playhead) {
    els.playhead.style.left = `${state.playheadX}px`;
  }
  const seconds = (state.playheadX / 100) * 5;
  const mins = Math.floor(seconds / 60);
  const secs = Math.floor(seconds % 60);
  const frames = Math.floor((seconds - Math.floor(seconds)) * 24);
  const tc = `00:${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}:${frames.toString().padStart(2, '0')}`;
  if (els.timecode) {
    els.timecode.textContent = tc;
  }
  const previewTimecodeEl = document.querySelector('#preview-monitor .text-brand-blue');
  if (previewTimecodeEl) {
    (previewTimecodeEl as HTMLElement).textContent = tc;
  }
}

// --- PLAYBACK ---
function togglePlay(): void {
  const newState = !editor.getState().isPlaying;
  editor.getState().setIsPlaying(newState);
  if (currentProjectId) {
    apiPost('/api/timeline/' + currentProjectId + '/play', {
      playing: newState,
    });
  }
  if (newState) {
    if (els.playIcon) els.playIcon.setAttribute('data-lucide', 'pause');
    // Also start preview player if available
    if (previewPlayer && els.previewCanvas) {
      previewPlayer.play();
    }
    playInterval = window.setInterval(() => {
      state.playheadX += 2;
      if (state.playheadX > 800) state.playheadX = 0;
      editor.getState().setCurrentTime(state.playheadX / (editor.getState().fps * 10));
      updatePlayheadUI();
    }, 33);
  } else {
    if (els.playIcon) els.playIcon.setAttribute('data-lucide', 'play');
    if (previewPlayer) previewPlayer.pause();
    if (playInterval) clearInterval(playInterval);
  }
  lucide.createIcons();
}

// --- KEYBOARD SHORTCUTS / COMMAND SYSTEM ---
function openShortcuts(): void {
  const o = document.getElementById('shortcut-overlay');
  if (!o) return;
  o.classList.add('show');
  o.setAttribute('aria-hidden', 'false');
  document.getElementById('shortcut-search')?.focus();
}

function closeShortcuts(): void {
  const o = document.getElementById('shortcut-overlay');
  if (!o) return;
  o.classList.remove('show');
  o.setAttribute('aria-hidden', 'true');
}

document.getElementById('open-shortcuts')?.addEventListener('click', openShortcuts);
document.getElementById('close-shortcuts')?.addEventListener('click', closeShortcuts);
document.getElementById('shortcut-overlay')?.addEventListener('click', (e) => {
  if ((e.target as HTMLElement).id === 'shortcut-overlay') closeShortcuts();
});
document.getElementById('shortcut-search')?.addEventListener('input', (e) => {
  const q = ((e.target as HTMLInputElement).value).trim().toLowerCase();
  document.querySelectorAll('#shortcut-list .shortcut-row').forEach((row) => {
    row.style.display = (!q || (row as HTMLElement).dataset.search?.includes(q)) ? 'grid' : 'none';
  });
});

function triggerShortcutAction(action: string): void {
  if (action === 'play') togglePlay();
  if (action === 'marker') {
    const ruler = document.getElementById('timeline-ruler');
    if (!ruler) return;
    const marker = document.createElement('i');
    marker.setAttribute('data-lucide', 'flag');
    marker.className = 'w-3 h-3 marker-flag text-brand-blue';
    marker.style.left = `${state.playheadX}px`;
    ruler.appendChild(marker);
    lucide.createIcons();
    showToast('Marker added at current timecode');
  }
  if (action === 'snap') {
    document.getElementById('snap-btn')?.click();
  }
  if (action === 'split') {
    showToast('Split command armed at playhead');
  }
  if (action === 'ripple') {
    document.getElementById('ripple-btn')?.click();
  }
}

window.addEventListener('keydown', (e) => {
  const tag = (e.target?.tagName || '').toLowerCase();
  const typing = ['input', 'textarea', 'select'].includes(tag) || e.target?.isContentEditable;
  if (e.code === 'Escape') {
    closeShortcuts();
    document.querySelectorAll('.menu-pop').forEach((x) => x.remove());
    return;
  }
  if (typing) return;

  if (e.code === 'F1') {
    e.preventDefault();
    openShortcuts();
    return;
  }
  if (e.code === 'Space') {
    e.preventDefault();
    triggerShortcutAction('play');
    return;
  }
  if (e.ctrlKey && e.key.toLowerCase() === 's') {
    e.preventDefault();
    showToast('Project saved');
    return;
  }
  if (e.ctrlKey && e.key.toLowerCase() === 'z') {
    e.preventDefault();
    showToast(e.shiftKey ? 'Redo' : 'Undo');
    return;
  }
  if (e.ctrlKey && e.key.toLowerCase() === 'k') {
    e.preventDefault();
    triggerShortcutAction('split');
    return;
  }
  if (e.shiftKey && e.key === 'Delete') {
    e.preventDefault();
    triggerShortcutAction('ripple');
    return;
  }
  if (e.key.toLowerCase() === 'm') {
    triggerShortcutAction('marker');
    return;
  }
  if (e.key.toLowerCase() === 'n') {
    triggerShortcutAction('snap');
    return;
  }

  if (e.key.toLowerCase() === 'v') showToast('Selection tool');
  if (e.key.toLowerCase() === 'c') showToast('Razor tool');
  if (e.key.toLowerCase() === 't') showToast('Text tool');
  if (e.key.toLowerCase() === 's') showToast('Shape tool');
  if (e.key.toLowerCase() === 'h') showToast('Hand tool');

  const panelKeys: Record<string, string> = {F2: '3d-viewport', F3: 'effects-panel', F4: 'ai-panel', F5: 'scopes-panel'};
  if (panelKeys[e.key]) {
    e.preventDefault();
    if (e.key === 'F2') {
      const in3D = compositionEngine?.toggle3DMode();
      showToast(in3D ? '3D Viewport activated' : '3D Viewport deactivated');
    } else {
      togglePanel(panelKeys[e.key]);
    }
  }
  if (e.key === 'F6') {
    e.preventDefault();
    document.querySelector('[data-workspace="color"]')?.click();
  }
  if (e.key === 'F7') {
    e.preventDefault();
    document.querySelector('[data-workspace="audio"]')?.click();
  }
  if (e.key === 'F8') {
    e.preventDefault();
    document.querySelector('[data-workspace="deliver"]')?.click();
  }
  if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'f') {
    e.preventDefault();
    document.documentElement.requestFullscreen?.();
  }
});

// --- EXPORT MODAL ---
function showExport(): void {
  const exportModalEl = document.getElementById('export-modal');
  if (exportModalEl) exportModalEl.style.display = 'flex';
}

function closeExport(): void {
  const m = document.getElementById('export-modal');
  if (m) {
    m.style.display = 'none';
    m.classList.add('hidden');
  }
  const p = document.getElementById('export-progress');
  if (p) p.classList.add('hidden');
  const b = document.getElementById('export-btn');
  if (b) b.classList.remove('hidden');
}

function startExport(): void {
  document.getElementById('export-btn')?.classList.add('hidden');
  const prog = document.getElementById('export-progress');
  if (prog) prog.classList.remove('hidden');

  if (currentProjectId) {
    apiPost('/api/render-jobs', {
      name: 'Export_' + new Date().toISOString().slice(0, 10),
      project_id: String(currentProjectId),
      format: 'mp4',
      resolution: '1920x1080',
      fps: 30,
    });
  }

  const bar = document.getElementById('export-bar');
  const pct = document.getElementById('export-pct');
  const stat = document.getElementById('export-status');

  let val = 0;
  if (bar) bar.style.width = '0%';

  const int = window.setInterval(() => {
    val += Math.random() * 5;
    if (val > 30 && stat) stat.textContent = "Encoding video stream...";
    if (val > 80 && stat) stat.textContent = "Multiplexing...";
    if (val >= 100) {
      val = 100;
      clearInterval(int);
      setTimeout(() => {
        closeExport();
        showToast("Export completed successfully: AI_Commercial_V1.mp4");
      }, 500);
    }
    if (bar) bar.style.width = `${val}%`;
    if (pct) pct.textContent = Math.floor(val).toString();
  }, 100);
}

// --- TOAST SYSTEM ---
function showToast(msg: string): void {
  const container = document.getElementById('toast-container');
  if (!container) return;
  const toast = document.createElement('div');
  toast.className =
    'toast-notification text-white px-4 py-2.5 rounded-xl shadow-2xl text-xs font-medium';
  toast.innerHTML = `<i data-lucide="check-circle-2" class="w-4 h-4 text-brand-blue mr-2"></i> <span class="truncate">${msg}</span>`;
  container.appendChild(toast);
  // @ts-ignore - lucide is global
  window.lucide?.createIcons();

  gsap.from(toast, {
    opacity: 0,
    y: 20,
    scale: 0.92,
    duration: 0.3,
    ease: 'power2.out',
  });

  // Auto-fade after 2 seconds
  gsap.to(toast, {
    opacity: 0,
    y: -10,
    scale: 0.95,
    duration: 0.5,
    delay: 2,
    ease: 'power2.inOut',
    onComplete: () => {
      if (toast.parentNode) toast.parentNode.removeChild(toast);
    }
  });
}

// Proxy toggle
const proxyBtn = document.getElementById('proxy-toggle-btn');
if (proxyBtn) {
  proxyBtn.addEventListener('click', () => {
    state.proxyMode = !state.proxyMode;
    editor.getState().setZoom(state.proxyMode ? 0.7 : 1); // proxy zoom effect
    const icon = proxyBtn.querySelector('i');
    if (icon) icon.setAttribute('data-lucide', state.proxyMode ? 'monitor-play' : 'monitor');
    proxyBtn.innerHTML = state.proxyMode ? 'Proxy: On' : 'Proxy: Off';
    proxyBtn.classList.toggle('bg-brand-blue/20', state.proxyMode);

    document.querySelectorAll('.tl-clip').forEach((clip) => {
      const badge = clip.querySelector('.proxy-badge');
      if (badge) badge.classList.toggle('hidden', !state.proxyMode);
    });

    const metaProxyEl = document.getElementById('meta-proxy');
    if (metaProxyEl) metaProxyEl.textContent = state.proxyMode ? 'On (720p)' : 'Off';
    const clipInfoProxyEl = document.getElementById('clip-info-proxy');
    if (clipInfoProxyEl) clipInfoProxyEl.innerHTML = state.proxyMode ? '<span class="proxy-badge">720p Proxy</span>' : '<span class="proxy-badge hidden">Off</span>';

    showToast(state.proxyMode ? "Proxy mode enabled" : "Proxy mode disabled");
  });
}

// Snap toggle
const snapBtn = document.getElementById('snap-toggle');
if (snapBtn) {
  snapBtn.addEventListener('click', () => {
    state.snapEnabled = !state.snapEnabled;
    editor.getState().setLoopEnabled(state.snapEnabled);
    snapBtn.classList.toggle('active', state.snapEnabled);
    showToast(state.snapEnabled ? "Snapping enabled" : "Snapping disabled");
  });
}

// Safe margins
const safeBtn = document.getElementById('safe-margins-btn');
if (safeBtn) {
  safeBtn.addEventListener('click', () => {
    state.safeMargins = !state.safeMargins;
    editor.getState().toggleProperties();
    document.getElementById('safe-margins')?.classList.toggle('hidden', !state.safeMargins);
    document.getElementById('safe-margins-action')?.classList.toggle('hidden', !state.safeMargins);
    showToast(state.safeMargins ? "Safe margins enabled" : "Safe margins disabled");
  });
}

const panelMap: Record<string, string> = {
  scopes: 'scopes-panel',
  effects: 'effects-panel',
  ai: 'ai-panel',
  color: 'color-panel',
  audio: 'audio-panel',
  deliver: 'deliver-panel',
  captions: 'captions-overlay',
};

function togglePanel(id: string): void {
  const el = document.getElementById(id);
  if (!el) return;
  el.classList.toggle('hidden');
}

document.querySelectorAll('[data-close]').forEach((b) => {
  b.addEventListener('click', () => {
    document.getElementById(b.dataset.close ?? '')?.classList.add('hidden');
  });
});
document.getElementById('toggle-ai')?.addEventListener('click', () => togglePanel('ai-panel'));
document.getElementById('toggle-scopes')?.addEventListener('click', () => togglePanel('scopes-panel'));
document.getElementById('toggle-effects')?.addEventListener('click', () => togglePanel('effects-panel'));
document.getElementById('toggle-3d')?.addEventListener('click', () => {
  const in3D = compositionEngine?.toggle3DMode();
  showToast(in3D ? '3D Viewport activated' : '3D Viewport deactivated');
});
document.querySelectorAll('.workspace-tab').forEach((tab) => {
  tab.addEventListener('click', () => {
    document.querySelectorAll('.workspace-tab').forEach((t) => t.classList.remove('active'));
    tab.classList.add('active');
    const w = (tab as HTMLElement).dataset.workspace;
    ['color-panel', 'audio-panel', 'deliver-panel'].forEach((id) => document.getElementById(id)?.classList.add('hidden'));
    if (w === 'color') togglePanel('color-panel');
    if (w === 'audio') togglePanel('audio-panel');
    if (w === 'deliver') togglePanel('deliver-panel');
    if (w === 'motion') showToast('Motion workspace activated: keyframes, masks and 3D controls ready');
    if (w === 'fusion') showToast('Fusion workspace activated: node compositor ready');
    if (w === 'edit') showToast('Edit workspace activated');
  });
});

// AI Actions with progress
let aiInterval: number | null = null;

function executeAIAction(action: string, btn?: HTMLElement, prompt?: string): void {
  if (state.aiRunning && action !== 'analyze') {
    showToast("AI is already running.");
    return;
  }
  if (btn) {
    btn.classList.add('running');
    state.aiRunning = true;
  }

  const container = document.getElementById('ai-progress-container');
  const bar = document.getElementById('ai-progress-bar');
  const text = document.getElementById('ai-progress-text');
  if (container) container.style.display = 'block';
  if (bar) bar.style.width = '0%';

  const names: Record<string, string> = {
    analyze: 'Analyzing sequence...',
    takes: 'Finding best takes...',
    reframe: 'Auto-reframing...',
    captions: 'Generating captions...',
    color: 'Matching color...',
    silence: 'Removing silence...',
    'custom-prompt': `Executing: ${prompt?.substring(0, 40) || '...'}`,
  };
  if (text) text.textContent = names[action] || `Running ${action}...`;

  let step = 0;
  if (aiInterval) clearInterval(aiInterval);
  aiInterval = window.setInterval(() => {
    step++;
    const p = Math.min(95, (step / 10) * 100);
    if (bar) bar.style.width = `${p}%`;
    if (step === 3 && text) text.textContent = names[action]?.replace('...', ' (optimizing)...') || 'Processing...';
    if (step >= 10) {
      clearInterval(aiInterval);
      aiInterval = null;
      state.aiRunning = false;
      document.querySelectorAll('.ai-action').forEach((b) => b.classList.remove('running'));
      if (bar) bar.style.width = '100%';
      if (text) text.textContent = 'Complete!';
      setTimeout(() => {
        if (container) container.style.display = 'none';
        if (bar) bar.style.width = '0%';
        showToast(`AI "${names[action]?.split(' ')[0] || action}" completed`);
        if (action === 'analyze') {
          const aiDialogueEl = document.getElementById('ai-dialogue-coverage');
          if (aiDialogueEl) aiDialogueEl.textContent = '97%';
          const aiCutRhythmEl = document.getElementById('ai-cut-rhythm');
          if (aiCutRhythmEl) aiCutRhythmEl.textContent = 'Dynamic';
          const c = document.getElementById('ai-color-consistency');
          if (c) {
            c.textContent = 'Good';
            c.className = 'text-brand-green';
          }
          const p = document.getElementById('ai-audio-peaks');
          if (p) {
            p.textContent = '0 alerts';
            p.className = 'text-brand-green';
          }
        }
        if (action === 'captions') generateMockCaptions();
        if (action === 'silence') {
          setTimeout(() => showToast("Removed 3 silence segments (4.2s total)"), 1500);
        }
      }, 500);
    }
  }, 150);
}

function generateMockCaptions(): void {
  const list = document.getElementById('transcript-list');
  if (!list) return;
  const items = [
    { tc: '00:35.12', text: 'The future of video editing is here.' },
    { tc: '00:38.44', text: 'AI-powered tools transform workflows.' },
    { tc: '00:42.01', text: 'From rough cut to final export.' },
    { tc: '00:46.33', text: 'Smart captions auto-sync to speech.' },
    { tc: '00:50.18', text: 'Color matching across all shots.' },
  ];
  items.forEach((item) => {
    const div = document.createElement('div');
    div.className = 'transcript-item';
    div.dataset.tc = item.tc;
    div.innerHTML = `
      <div class="flex items-start">
        <span class="tc">${item.tc}</span>
        <span class="text flex-1">${item.text.split(' ').map((w) => '<span class="word">'+w+'</span>').join(' ')}</span>
      </div>
      <div class="mt-1 h-1.5 bg-black/30 rounded-full overflow-hidden transcript-wave-mini"></div>
    `;
    list.appendChild(div);
  });
  showToast(`Generated ${items.length} captions`);
}

document.querySelectorAll('.ai-action').forEach((b) => {
  b.addEventListener('click', () => {
    const action = (b as HTMLElement).dataset.ai || (b.textContent?.trim().toLowerCase().replace(/\s+/g, '-'));
    executeAIAction(action, b as HTMLElement);
  });
});

const aiRunBtn = document.getElementById('ai-run');
if (aiRunBtn) {
  aiRunBtn.addEventListener('click', () => {
    const aiPromptEl = document.getElementById('ai-prompt');
    const prompt = aiPromptEl ? (aiPromptEl as HTMLInputElement).value.trim() : '';
    if (!prompt) {
      showToast("Enter a prompt for the AI");
      return;
    }
    executeAIAction('custom-prompt', aiRunBtn as HTMLElement, prompt);
  });
}

const aiStopBtn = document.getElementById('ai-stop');
if (aiStopBtn) {
  aiStopBtn.addEventListener('click', () => {
    if (aiInterval) {
      clearInterval(aiInterval);
      aiInterval = null;
      state.aiRunning = false;
    }
    document.querySelectorAll('.ai-action').forEach((b) => b.classList.remove('running'));
    const aiProgressContainerEl = document.getElementById('ai-progress-container');
    if (aiProgressContainerEl) aiProgressContainerEl.style.display = 'none';
    showToast("AI action stopped");
  });
}

const genCapBtn = document.getElementById('generate-captions-btn');
if (genCapBtn) {
  genCapBtn.addEventListener('click', () => executeAIAction('captions', genCapBtn as HTMLElement));
}

// Add richer timeline lanes and controls
const lanes = document.querySelector('#timeline-area .relative.w-\\[2000px\\]');
if (lanes) {
  const extra = document.createElement('div');
  extra.innerHTML = `
  <div class="track-lane"><div class="tl-clip text" style="left:360px;width:210px;background:rgba(191,90,242,.18);border-color:rgba(191,90,242,.5)"><i data-lucide="captions" class="w-3 h-3 mr-1"></i> CAPTIONS</div></div>
  <div class="track-lane"><div class="tl-clip audio" style="left:0;width:520px;background:rgba(10,132,255,.12);border-color:rgba(10,132,255,.35)"><i data-lucide="audio-lines" class="w-3 h-3 mr-1"></i> MUSIC / STEM</div></div>`;
  lanes.appendChild(extra);
  lucide.createIcons();
}

// Add a compact toolbar to the timeline header
const tlbar = document.querySelector('#timeline-area')?.parentElement?.previousElementSibling;
if (tlbar) {
  const tools = document.createElement('div');
  tools.className = 'flex items-center gap-1 ml-3';
  tools.innerHTML = '<button class="tool-btn" id="snap-btn">SNAP</button><button class="tool-btn" id="ripple-btn">RIPPLE</button><button class="tool-btn" id="caption-btn"><i data-lucide="captions" class="w-3 h-3"></i></button><button class="tool-btn" id="audio-btn"><i data-lucide="sliders-horizontal" class="w-3 h-3"></i></button>';
  tlbar.querySelector('.flex.items-center.gap-4')?.appendChild(tools);
  lucide.createIcons();
  document.getElementById('snap-btn')?.addEventListener('click', (e) => {
    (e.currentTarget as HTMLElement).classList.toggle('active');
    showToast('Timeline snapping toggled');
  });
  document.getElementById('ripple-btn')?.addEventListener('click', (e) => {
    (e.currentTarget as HTMLElement).classList.toggle('active');
    showToast('Ripple edit toggled');
  });
  document.getElementById('caption-btn')?.addEventListener('click', () => togglePanel('captions-overlay'));
  document.getElementById('audio-btn')?.addEventListener('click', () => togglePanel('audio-panel'));
}

document.querySelectorAll('.tl-clip').forEach((c) => {
  c.addEventListener('dblclick', () => {
    showToast('Clip opened in Inspector');
    document.getElementById('properties-content')?.scrollTo({ top: 0, behavior: 'smooth' });
  });
});

// Professional application menus + functional panel toggles
const menuNames = ['File', 'Edit', 'Composition', 'Layer', 'Effect', 'Tools', 'View', 'Window', 'Preferences', 'Help'];
const menuItems: Record<string, string[]> = {
  File: ['New Project', 'Open Project...', 'Save', 'Save As...', 'Import Media...', 'Export / Deliver', 'Exit'],
  Edit: ['Undo', 'Redo', 'Cut', 'Copy', 'Paste', 'Duplicate', 'Select All'],
  Composition: ['New Sequence...', 'Sequence Settings...', 'Add Track', 'Render Preview'],
  Layer: ['New Text Layer', 'New Adjustment Layer', 'New Camera', 'New Null', 'Pre-compose', 'Enable Motion Blur'],
  Effect: ['Effect Controls', 'Effects & Presets', 'Color Grade', 'Audio Effects'],
  Tools: ['Selection', 'Razor', 'Pen / Mask', 'Text', 'Shape', 'Hand', 'Zoom'],
  View: ['Fit', '100%', 'Safe Margins', 'Guides', 'Scopes', 'Full Screen'],
  Window: ['Project', 'Source Monitor', 'Program Monitor', 'Inspector', 'Effects', 'Scopes', 'Audio Mixer', 'AI Editor'],
  Preferences: ['Keyboard Shortcuts', 'Appearance', 'Media Cache', 'GPU / AI Engine'],
  Help: ['Keyboard Shortcuts', 'Documentation', 'System Diagnostics'],
};

function runMenuCommand(a: string): void {
  if (a === 'Keyboard Shortcuts') {
    openShortcuts();
    return;
  }
  if (a.includes('Effects')) togglePanel('effects-panel');
  else if (a.includes('Scopes')) togglePanel('scopes-panel');
  else if (a.includes('Color')) togglePanel('color-panel');
  else if (a.includes('Audio')) togglePanel('audio-panel');
  else if (a.includes('AI')) togglePanel('ai-panel');
  else if (a.includes('Export') || a.includes('Deliver')) showExport();
  else if (a.includes('New Text')) spawnMockNode('text', contextX || 4600, contextY || 4700, 'Text Layer');
  else if (a.includes('New Camera')) spawnMockNode('3d', contextX || 4600, contextY || 4700, '3D Camera');
  else if (a.includes('New Null')) spawnMockNode('null', contextX || 4600, contextY || 4700, 'Null Object');
  else showToast(a + ' selected');
}

const topMenu = document.querySelectorAll('nav:first-of-type > div:first-child > div');
topMenu.forEach((item, i) => {
  item.addEventListener('click', (e) => {
    e.stopPropagation();
    const existing = document.querySelector('.menu-pop');
    if (existing && (existing as HTMLElement).dataset.menu === menuNames[i]) {
      existing.remove();
      return;
    }
    document.querySelectorAll('.menu-pop').forEach((x) => x.remove());
    const pop = document.createElement('div');
    pop.className = 'menu-pop show';
    pop.dataset.menu = menuNames[i];
    pop.style.left = Math.max(4, item.getBoundingClientRect().left) + 'px';
    pop.innerHTML = menuItems[menuNames[i]].map((x) => `<div class="menu-row"><span>${x}</span><span class="menu-key">${(x.includes('...') ? '›' : '')}</span></div>`).join('');
    document.body.appendChild(pop);
    pop.querySelectorAll('.menu-row').forEach((row) => {
      row.addEventListener('click', () => {
        runMenuCommand((row.firstElementChild?.textContent ?? ''));
        pop.remove();
      });
    });
  });
});

document.addEventListener('click', (e) => {
  if (!e.target.closest('.menu-pop') && !e.target.closest('nav:first-of-type > div:first-child > div')) {
    document.querySelectorAll('.menu-pop').forEach((x) => x.remove());
  }
});

document.querySelectorAll('.collapsible-header').forEach((header) => {
  header.addEventListener('click', (e) => {
    e.stopPropagation();
    const target = (header as HTMLElement).dataset.collapseTarget;
    let body = null;

    if (target) body = document.querySelector(`[data-collapse-body="${target}"]`);

    if (!body && header.parentElement) {
      body = header.nextElementSibling;
    }

    if (body) {
      body.classList.toggle('hidden');
      header.classList.toggle('collapsed');
      const icon = header.querySelector('.collapse-chevron');
      if (icon) icon.style.transform = body.classList.contains('hidden') ? 'rotate(-90deg)' : 'rotate(0deg)';
    }
  });
});

// ============================================================
// PREVIEW PLAYBACK (Phase 7 - Media Engine)
// ============================================================

// --- PLAY BUTTON ---
if (els.previewPlayBtn) {
  els.previewPlayBtn.addEventListener('click', () => {
    if (!previewPlayer) {
      initPreviewPlayer(els.previewCanvas as unknown as HTMLCanvasElement || undefined);
      if (!previewPlayer) return;
    }
    previewPlayer.play();
    togglePlay();
  });
}

if (els.previewPauseBtn) {
  els.previewPauseBtn.addEventListener('click', () => {
    if (previewPlayer) previewPlayer.pause();
    togglePlay();
  });
}

if (els.previewStopBtn) {
  els.previewStopBtn.addEventListener('click', () => {
    if (previewPlayer) previewPlayer.stop();
    togglePlay();
  });
}

// --- PREVIEW SEEK SLIDER ---
if (els.previewSeek) {
  els.previewSeek.addEventListener('input', (e) => {
    const val = parseFloat((e.target as HTMLInputElement).value);
    if (previewPlayer) {
      previewPlayer.seek(val);
    }
    state.playheadX = val * (editor.getState().fps * 10);
    updatePlayheadUI();
  });
}

// --- TIMELINE SEEK (adds preview player sync) ---
els.timelineSeek?.addEventListener('input', (e) => {
  const val = parseFloat((e.target as HTMLInputElement).value);
  state.playheadX = val * (editor.getState().fps * 10);
  updatePlayheadUI();
  syncAllPlayersToTime(state.playheadX);
});

// --- PREVIEW LOOP TOGGLE ---
if (els.previewLoopBtn) {
  els.previewLoopBtn.addEventListener('click', () => {
    const isLooping = !previewPlayer?.isLooping;
    if (previewPlayer) {
      previewPlayer.setLooping(isLooping);
    }
    els.previewLoopIcon.setAttribute('data-lucide', isLooping ? 'repeat' : 'repeat-off');
    els.previewLoopIcon.parentElement?.classList.toggle('active', isLooping);
    lucide.createIcons();
    showToast(isLooping ? 'Loop enabled' : 'Loop disabled');
  });
}

// --- KEYBOARD SHORTCUTS ---
els.viewport?.addEventListener('keydown', (e) => {
  if (e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement) return;
  switch (e.key.toLowerCase()) {
    case ' ':
    case 'k':
      e.preventDefault();
      togglePlay();
      break;
    case 'arrowleft':
      e.preventDefault();
      state.playheadX = Math.max(0, state.playheadX - editor.getState().fps);
      updatePlayheadUI();
      syncAllPlayersToTime(state.playheadX);
      break;
    case 'arrowright':
      e.preventDefault();
      state.playheadX += editor.getState().fps;
      updatePlayheadUI();
      syncAllPlayersToTime(state.playheadX);
      break;
    case 'f':
      e.preventDefault();
      if (previewPlayer) previewPlayer.setFullscreen(!previewPlayer.isFullscreen);
      break;
    case 'm':
      e.preventDefault();
      if (previewPlayer) previewPlayer.toggleMute();
      break;
    case 'escape':
      if (els.shortcutOverlay?.classList.contains('show')) {
        els.shortcutOverlay?.classList.remove('show');
      }
      break;
  }
});

// ============================================================
// ENHANCED FUNCTIONALITY LAYER
// ============================================================

window.stepForward = function () {
  if (editor.getState().isPlaying) {
    editor.getState().setIsPlaying(false);
    if (playInterval) {
      clearInterval(playInterval);
      playInterval = null;
    }
    els.playIcon?.setAttribute('data-lucide', 'play');
    document.getElementById('preview-play-icon')?.setAttribute('data-lucide', 'play');
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }
  state.playheadX = Math.min(2000, state.playheadX + 2);
  updatePlayheadUI();
};

window.stepBackward = function () {
  if (editor.getState().isPlaying) {
    editor.getState().setIsPlaying(false);
    if (playInterval) {
      clearInterval(playInterval);
      playInterval = null;
    }
    els.playIcon?.setAttribute('data-lucide', 'play');
    document.getElementById('preview-play-icon')?.setAttribute('data-lucide', 'play');
    if (typeof lucide !== 'undefined') lucide.createIcons();
  }
  state.playheadX = Math.max(0, state.playheadX - 2);
  updatePlayheadUI();
};

window.loopPlayback = function () {
  state.loopPlayback = !state.loopPlayback;
  document.getElementById('preview-loop-icon')?.setAttribute('data-lucide', 'repeat');
  document.getElementById('preview-loop-icon')?.style.setProperty('color', state.loopPlayback ? '#0A84FF' : '');
  showToast(state.loopPlayback ? "Loop enabled" : "Loop disabled");
};