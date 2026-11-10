import { create } from 'zustand';
import { useLayerPropertyStore } from '@/stores/layerPropertyStore.ts';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';
import {
  ImplementationPrototype,
  createInitialPrototypes,
  computeBeatMarkersPreview,
  computeShotCutPreview,
  computeSpeedRampKeyframes,
  runLocalVerificationChecks,
} from '@/engines/prototypeRouterEngine.ts';

/* ── Cosmic Nix — Creative Studio Phoenix v5.0 ────────────────────────────
   Unified Bi-Directional DAG + PDG State Store (HMR-Safe)
   Synchronizes the 8 Crimson NLE Layers, Per-Layer Modifier Order (MET/TME),
   12 Cosmos 3-Tier Semantic Zoom Nodes, CSV Localization Rows, and Dual Curves.
   ────────────────────────────────────────────────────────────────────────── */

export type StudioWorkspaceMode = 'cosmos' | 'hybrid' | 'crimson';
export type AspectRatioPreset = '16:9' | '9:16' | '1:1' | 'multi';
export type ViewerChannelMode = 'rgba' | 'alpha' | 'zdepth' | 'profiler';
export type ModifierStageName = 'Source' | 'Masks' | '3D Extrude' | 'Effects' | 'Transform';
export type TimelineTool = 'select' | 'razor' | 'trim' | 'delete' | 'keyframe';

export interface ImportedMediaItem {
  id: string;
  name: string;
  type: 'video' | 'audio' | 'image';
  url: string;
  duration: number; // in seconds
  width: number;
  height: number;
  thumbnail?: string;
  fileSize?: number;
}

export interface StudioClip {
  id: string;
  trackId: number;
  name: string;
  startFrame: number;
  durationFrames: number;
  inPoint: number;
  outPoint: number;
  sourceUrl?: string;
  thumbnailUrl?: string;
  type: 'video' | 'audio' | 'image' | 'text' | 'shape';
  color: string;
}

export interface TrackPropertyKeyframe {
  id: string;
  layerId: number;
  property: string; // 'positionX' | 'positionY' | 'scale' | 'rotation' | 'opacity'
  frame: number;
  value: number;
  interp?: 'linear' | 'easyEase' | 'easeIn' | 'easeOut' | 'hold' | 'bezier';
  influenceIn?: number;
  influenceOut?: number;
  speedIn?: number;
  speedOut?: number;
}

export interface CompMarkerItem {
  id: string;
  frame: number;
  label: string;
  color: string;
}

export interface CsvLocalizationRow {
  id: string;
  lang: 'EN' | 'FR' | 'JP';
  title: string;
  subtitle: string;
  accent: string;
  status: 'cooked' | 'dirty' | 'cooking';
  renderTimeMs: number;
}

export interface StudioLayerItem {
  id: number;
  name: string;
  type: 'camera' | 'light' | 'text' | 'shape' | 'adjustment' | 'video' | 'audio' | 'null';
  color: string;
  visible: boolean;
  solo: boolean;
  locked: boolean;
  is3D: boolean;
  continuouslyRasterizeTME: boolean;
  parentId: number | null;
  nodeId: string;
  inPoint: number;
  outPoint: number;
  csvLinked?: boolean;
  shy?: boolean;
  motionBlur?: boolean;
  effectsEnabled?: boolean;
  audioEnabled?: boolean;
  blendMode?: 'Normal' | 'Add' | 'Screen' | 'Multiply' | 'Overlay' | 'Difference';
  trackMatte?: 'None' | 'Alpha' | 'Alpha Inverted' | 'Luma' | 'Luma Inverted';
  stretchPercent?: number;
}

export interface CosmosNodePort {
  id: string;
  label: string;
  isOutput: boolean;
  row: number;
  socketType: 'stream' | 'data' | 'constraint' | 'scene3d' | 'audio';
}

export interface CosmosNodeItem {
  id: string;
  title: string;
  subtitle: string;
  icon: string;
  tier: 'macro' | 'meso' | 'micro';
  nodeCategory: 'plan' | 'csv' | 'media' | 'audio' | 'text' | 'shape' | 'camera' | 'light' | 'null' | 'lut' | 'scene3d' | 'merge' | 'out';
  accentColor: string;
  x: number;
  y: number;
  width: number;
  layerId?: number;
  ports: CosmosNodePort[];
}

export interface CosmosEdgeConnection {
  id: string;
  fromNode: string;
  fromRow: number;
  fromPort: string;
  toNode: string;
  toRow: number;
  toPort: string;
}

export interface ProceduralBehaviorItem {
  id: string;
  name: string;
  type: 'oscillator' | 'noise' | 'cloner';
  targetProperty: string;
  active: boolean;
  frequency: number;
  amplitude: number;
  falloff: number;
  count?: number;
}

export interface CurveKeyframe {
  id: string;
  time: number;      // 0..10 seconds
  value: number;     // normalized 0..100
  speedIn: number;   // velocity magnitude
  speedOut: number;
  influenceIn: number;  // 10..90%
  influenceOut: number; // 10..90%
}

export interface StudioStoreState {
  // Workspace & Viewport
  workspaceMode: StudioWorkspaceMode;
  setWorkspaceMode: (mode: StudioWorkspaceMode) => void;
  activeAspect: AspectRatioPreset;
  setActiveAspect: (aspect: AspectRatioPreset) => void;
  viewerChannel: ViewerChannelMode;
  setViewerChannel: (channel: ViewerChannelMode) => void;
  activeViewerSlot: 1 | 2;
  setActiveViewerSlot: (slot: 1 | 2) => void;
  dualViewerComparison: boolean;
  toggleDualViewerComparison: () => void;

  // Semantic Zoom in Cosmos (Macro < 40%, Meso 40..100%, Micro > 100%)
  semanticZoom: number;
  setSemanticZoom: (zoom: number) => void;
  highlightedNodeId: string | null;
  setHighlightedNodeId: (nodeId: string | null) => void;
  jumpToNodeInCosmos: (layerId: number) => void;

  // Cosmos Canvas Navigation & Viewport (Pan & Zoom)
  cosmosPan: { x: number; y: number };
  setCosmosPan: (pan: { x: number; y: number } | ((prev: { x: number; y: number }) => { x: number; y: number })) => void;
  cosmosZoom: number;
  setCosmosZoom: (zoom: number | ((prev: number) => number)) => void;
  resetCosmosView: () => void;

  // Settings & Layout Preferences
  showSettingsModal: boolean;
  setShowSettingsModal: (show: boolean) => void;
  showMicroLodBadges: boolean;
  setShowMicroLodBadges: (show: boolean) => void;
  starfieldDensity: 'high' | 'low' | 'off';
  setStarfieldDensity: (density: 'high' | 'low' | 'off') => void;
  snapToGrid: boolean;
  setSnapToGrid: (snap: boolean) => void;

  // 8 Synchronized Layers
  layers: StudioLayerItem[];
  selectedLayerId: number;
  setSelectedLayerId: (id: number) => void;
  addNewLayer: (type?: StudioLayerItem['type'], name?: string) => void;
  deleteLayer: (id?: number) => void;
  toggleLayerFlag: (id: number, flag: 'visible' | 'solo' | 'locked' | 'is3D' | 'shy' | 'motionBlur' | 'effectsEnabled' | 'audioEnabled') => void;
  setLayerParent: (id: number, parentId: number | null) => void;
  reorderLayers: (fromIndex: number, toIndex: number) => void;
  updateLayerTrim: (id: number, inPoint: number, outPoint: number) => void;
  cycleLayerColor: (id: number) => void;
  setLayerBlendMode: (id: number, blendMode: NonNullable<StudioLayerItem['blendMode']>) => void;
  setLayerTrackMatte: (id: number, trackMatte: NonNullable<StudioLayerItem['trackMatte']>) => void;
  setLayerStretch: (id: number, stretchPercent: number) => void;

  // Per-Layer Modifier Order Pipeline (MET vs. TME)
  modifierPipelines: Record<number, ModifierStageName[]>;
  toggleContinuouslyRasterize: (layerId: number) => void;
  reorderLayerModifiers: (layerId: number, fromIndex: number, toIndex: number) => void;

  // PDG CSV Localization Work Items
  csvRows: CsvLocalizationRow[];
  selectedCsvRowIndex: number;
  selectCsvRow: (index: number) => void;
  updateCsvCell: (index: number, field: 'title' | 'subtitle', value: string) => void;
  cookDirtyAssets: () => void;

  // 12 Cosmos DAG & PDG Nodes + Edges
  cosmosNodes: Record<string, CosmosNodeItem>;
  cosmosEdges: CosmosEdgeConnection[];
  updateNodePosition: (nodeId: string, x: number, y: number) => void;
  addEdgeConnection: (conn: Omit<CosmosEdgeConnection, 'id'>) => void;
  removeEdgeConnection: (edgeId: string) => void;
  spliceNodeOnEdge: (nodeId: string, edgeId: string) => void;

  // Cavalry-style Procedural Behaviors
  behaviors: ProceduralBehaviorItem[];
  toggleBehavior: (id: string) => void;
  updateBehaviorParam: (id: string, param: 'frequency' | 'amplitude' | 'falloff' | 'count', value: number) => void;

  // Dual Value/Speed Graph Editor
  timelineViewMode: 'tracks' | 'dual-graph' | 'split';
  setTimelineViewMode: (mode: 'tracks' | 'dual-graph' | 'split') => void;
  keyframes: CurveKeyframe[];
  updateKeyframe: (id: string, patch: Partial<CurveKeyframe>) => void;

  // Render Suite Modal
  showRenderModal: boolean;
  setShowRenderModal: (show: boolean) => void;

  // Onboarding Tutorial State
  showTutorial: boolean;
  setShowTutorial: (show: boolean) => void;
  tutorialStep: number;
  setTutorialStep: (step: number) => void;
  nextTutorialStep: () => void;
  prevTutorialStep: () => void;

  // Video Ingestion Engine
  importedMedia: ImportedMediaItem[];
  addImportedMedia: (media: ImportedMediaItem) => void;
  removeImportedMedia: (mediaId: string) => void;
  isDraggingOverWindow: boolean;
  setIsDraggingOverWindow: (isDragging: boolean) => void;

  // Core Video Editing Engine
  fps: number;
  playheadFrame: number;
  activeTool: TimelineTool;
  setActiveTool: (tool: TimelineTool) => void;
  clips: StudioClip[];
  addClipToTrack: (
    trackId: number,
    file: { name: string; url?: string; duration?: number; width?: number; height?: number; thumbnail?: string; type?: string },
    startFrame?: number,
    durationFrames?: number
  ) => void;
  splitClip: (clipId?: string, frame?: number) => void;
  trimClipLeft: (clipId: string, deltaFrames: number) => void;
  trimClipRight: (clipId: string, deltaFrames: number) => void;
  moveClip: (clipId: string, newStartFrame: number) => void;
  deleteClip: (clipId: string, ripple?: boolean) => void;
  setPlayhead: (frame: number) => void;
  splitLayerAtPlayhead: (layerId?: number) => void;
  duplicateLayer: (layerId?: number) => void;

  // After Effects Work Area (B / N), Markers (*), Master Switches & Graph Editor
  workAreaStartFrame: number;
  workAreaEndFrame: number;
  setWorkArea: (startFrame: number, endFrame: number) => void;
  trimCompToWorkArea: () => void;
  liftWorkArea: () => void;
  extractWorkArea: () => void;
  compMarkers: CompMarkerItem[];
  addCompMarker: (frame?: number, label?: string) => void;
  removeCompMarker: (id: string) => void;
  hideShyLayers: boolean;
  toggleHideShyLayers: () => void;
  motionBlurMaster: boolean;
  toggleMotionBlurMaster: () => void;
  graphEditorOpen: boolean;
  setGraphEditorOpen: (open: boolean) => void;
  graphEditorType: 'value' | 'speed';
  setGraphEditorType: (type: 'value' | 'speed') => void;
  layerSearchQuery: string;
  setLayerSearchQuery: (query: string) => void;
  showModesColumn: boolean;
  toggleShowModesColumn: () => void;
  showParentColumn: boolean;
  toggleShowParentColumn: () => void;

  // Accordion Timeline Layers & Inline Keyframe Lanes
  expandedLayerIds: number[];
  toggleLayerExpanded: (layerId: number) => void;
  trackKeyframes: Record<number, TrackPropertyKeyframe[]>;
  toggleKeyframeAtPlayhead: (layerId: number, property: string) => void;
  updateKeyframeFrame: (layerId: number, kfId: string, newFrame: number) => void;
  updateTrackKeyframeValue: (layerId: number, kfId: string, newValue: number) => void;
  setKeyframeInterpolation: (
    layerId: number,
    kfId: string,
    interp: NonNullable<TrackPropertyKeyframe['interp']>
  ) => void;
  setPropertyValueAtPlayhead: (layerId: number, property: string, value: number) => void;
  jumpToNearestKeyframe: (direction: 'prev' | 'next') => void;
  deleteKeyframe: (layerId: number, kfId: string) => void;

  // Prototype Tester & Auto-Router to Main Project
  showPrototypeTester: boolean;
  setShowPrototypeTester: (show: boolean) => void;
  prototypes: ImplementationPrototype[];
  selectedPrototypeId: string;
  setSelectedPrototypeId: (id: string) => void;
  updatePrototypeSensitivity: (id: string, sensitivity: number) => void;
  stageCustomPrototype: (
    title: string,
    aeSymbol: string,
    description: string,
    markerFrame: number,
    keyframeValue: number
  ) => void;
  runPrototypeTests: (id: string) => Promise<boolean>;
  approveAndRoutePrototype: (id: string) => Promise<boolean>;
  rollbackPrototype: (id: string) => void;
}

const INITIAL_CLIPS: StudioClip[] = [
  { id: 'clip-1', trackId: 1, name: 'Camera Orbit Rig', startFrame: 0, durationFrames: 300, inPoint: 0, outPoint: 300, type: 'video', color: '#38bdf8' },
  { id: 'clip-2', trackId: 2, name: 'Point Light Key', startFrame: 6, durationFrames: 288, inPoint: 6, outPoint: 294, type: 'video', color: '#f59e0b' },
  { id: 'clip-3', trackId: 3, name: '3D Extruded Title', startFrame: 12, durationFrames: 273, inPoint: 12, outPoint: 285, type: 'text', color: '#818cf8' },
  { id: 'clip-4', trackId: 4, name: 'Nebula Torus Ring', startFrame: 18, durationFrames: 258, inPoint: 18, outPoint: 276, type: 'shape', color: '#f59e0b' },
  { id: 'clip-5', trackId: 5, name: 'Grade & Exposure', startFrame: 0, durationFrames: 300, inPoint: 0, outPoint: 300, type: 'video', color: '#ef4444' },
  { id: 'clip-6', trackId: 6, name: '1_DeepSpace_Main.mov', startFrame: 0, durationFrames: 300, inPoint: 0, outPoint: 300, type: 'video', color: '#38bdf8' },
  { id: 'clip-7', trackId: 7, name: 'ambient_space.wav', startFrame: 0, durationFrames: 300, inPoint: 0, outPoint: 300, type: 'audio', color: '#10b981' },
  { id: 'clip-8', trackId: 8, name: 'Master Orbit Null', startFrame: 0, durationFrames: 300, inPoint: 0, outPoint: 300, type: 'video', color: '#64748b' },
];

const INITIAL_TRACK_KEYFRAMES: Record<number, TrackPropertyKeyframe[]> = {
  3: [
    { id: 'kf-3-px-1', layerId: 3, property: 'positionX', frame: 0, value: 0, interp: 'easyEase', influenceIn: 33.3, influenceOut: 33.3, speedIn: 0, speedOut: 0 },
    { id: 'kf-3-px-2', layerId: 3, property: 'positionX', frame: 90, value: 65, interp: 'easyEase', influenceIn: 45, influenceOut: 45, speedIn: 0, speedOut: 0 },
    { id: 'kf-3-px-3', layerId: 3, property: 'positionX', frame: 180, value: 0, interp: 'easyEase', influenceIn: 33.3, influenceOut: 33.3, speedIn: 0, speedOut: 0 },
    { id: 'kf-3-sc-1', layerId: 3, property: 'scale', frame: 0, value: 80, interp: 'easeOut', influenceIn: 16.7, influenceOut: 40, speedIn: 0, speedOut: 0 },
    { id: 'kf-3-sc-2', layerId: 3, property: 'scale', frame: 120, value: 112, interp: 'easyEase', influenceIn: 35, influenceOut: 35, speedIn: 0, speedOut: 0 },
    { id: 'kf-3-op-1', layerId: 3, property: 'opacity', frame: 0, value: 0, interp: 'linear' },
    { id: 'kf-3-op-2', layerId: 3, property: 'opacity', frame: 30, value: 100, interp: 'easyEase', influenceIn: 33.3, influenceOut: 33.3 },
  ],
  4: [
    { id: 'kf-4-rt-1', layerId: 4, property: 'rotation', frame: 0, value: 0, interp: 'linear' },
    { id: 'kf-4-rt-2', layerId: 4, property: 'rotation', frame: 150, value: 180, interp: 'easyEase', influenceIn: 33.3, influenceOut: 33.3 },
    { id: 'kf-4-rt-3', layerId: 4, property: 'rotation', frame: 300, value: 360, interp: 'linear' },
    { id: 'kf-4-sc-1', layerId: 4, property: 'scale', frame: 0, value: 95, interp: 'easyEase' },
    { id: 'kf-4-sc-2', layerId: 4, property: 'scale', frame: 150, value: 108, interp: 'easyEase' },
  ],
  6: [
    { id: 'kf-6-op-1', layerId: 6, property: 'opacity', frame: 0, value: 100, interp: 'hold' },
    { id: 'kf-6-sc-1', layerId: 6, property: 'scale', frame: 0, value: 100, interp: 'linear' },
    { id: 'kf-6-sc-2', layerId: 6, property: 'scale', frame: 240, value: 108, interp: 'easyEase' },
  ],
};

const INITIAL_LAYERS: StudioLayerItem[] = [
  {
    id: 1,
    name: 'Camera Layer 1 (Active 3D)',
    type: 'camera',
    color: '#38bdf8',
    visible: true,
    solo: false,
    locked: false,
    is3D: true,
    continuouslyRasterizeTME: false,
    parentId: 8,
    nodeId: 'cameraNode',
    inPoint: 0.0,
    outPoint: 10.0,
  },
  {
    id: 2,
    name: 'Point Light 1',
    type: 'light',
    color: '#f59e0b',
    visible: true,
    solo: false,
    locked: false,
    is3D: true,
    continuouslyRasterizeTME: false,
    parentId: 8,
    nodeId: 'lightNode',
    inPoint: 0.2,
    outPoint: 9.8,
  },
  {
    id: 3,
    name: 'Text Layer ("DEEP SPACE SUITE")',
    type: 'text',
    color: '#818cf8',
    visible: true,
    solo: false,
    locked: false,
    is3D: true,
    continuouslyRasterizeTME: true,
    parentId: null,
    nodeId: 'textNode',
    inPoint: 0.4,
    outPoint: 9.5,
    csvLinked: true,
  },
  {
    id: 4,
    name: 'Shape Layer (Nebula Ring)',
    type: 'shape',
    color: '#f59e0b',
    visible: true,
    solo: false,
    locked: false,
    is3D: true,
    continuouslyRasterizeTME: true,
    parentId: 8,
    nodeId: 'shapeNode',
    inPoint: 0.6,
    outPoint: 9.2,
  },
  {
    id: 5,
    name: 'Adjustment Layer (Grade)',
    type: 'adjustment',
    color: '#ef4444',
    visible: true,
    solo: false,
    locked: false,
    is3D: false,
    continuouslyRasterizeTME: false,
    parentId: null,
    nodeId: 'lutNode',
    inPoint: 0.0,
    outPoint: 10.0,
  },
  {
    id: 6,
    name: 'Video Footage (1_DeepSpace_Main.mov)',
    type: 'video',
    color: '#38bdf8',
    visible: true,
    solo: false,
    locked: false,
    is3D: true,
    continuouslyRasterizeTME: false,
    parentId: null,
    nodeId: 'media',
    inPoint: 0.0,
    outPoint: 10.0,
  },
  {
    id: 7,
    name: 'Audio Layer (ambient_space.wav)',
    type: 'audio',
    color: '#10b981',
    visible: true,
    solo: false,
    locked: false,
    is3D: false,
    continuouslyRasterizeTME: false,
    parentId: null,
    nodeId: 'audioNode',
    inPoint: 0.0,
    outPoint: 10.0,
  },
  {
    id: 8,
    name: 'Null Object 1 (Master Orbit Rig)',
    type: 'null',
    color: '#64748b',
    visible: true,
    solo: false,
    locked: false,
    is3D: true,
    continuouslyRasterizeTME: false,
    parentId: null,
    nodeId: 'nullNode',
    inPoint: 0.0,
    outPoint: 10.0,
  },
];

const INITIAL_MODIFIER_PIPELINES: Record<number, ModifierStageName[]> = {
  1: ['Source', 'Transform'],
  2: ['Source', 'Transform'],
  // Layer 3 has Vector TME active by default: Transform -> 3D Extrude -> Masks -> Effects
  3: ['Source', 'Transform', '3D Extrude', 'Masks', 'Effects'],
  4: ['Source', 'Transform', 'Masks', 'Effects'],
  5: ['Source', 'Masks', 'Effects', 'Transform'],
  6: ['Source', 'Masks', 'Effects', 'Transform'],
  7: ['Source', 'Effects'],
  8: ['Source', 'Transform'],
};

const INITIAL_CSV_ROWS: CsvLocalizationRow[] = [
  {
    id: 'row-en',
    lang: 'EN',
    title: 'DEEP SPACE SUITE',
    subtitle: 'PHOENIX v5.0 • ORBITAL TELEMETRY',
    accent: '#38bdf8',
    status: 'cooked',
    renderTimeMs: 1.6,
  },
  {
    id: 'row-fr',
    lang: 'FR',
    title: 'SUITE ESPACE PROFOND',
    subtitle: 'PHOENIX v5.0 • TÉLÉMÉTRIE ORBITALE',
    accent: '#818cf8',
    status: 'cooked',
    renderTimeMs: 1.8,
  },
  {
    id: 'row-jp',
    lang: 'JP',
    title: 'ディープスペース',
    subtitle: 'PHOENIX v5.0 • 軌道テレメトリ',
    accent: '#f59e0b',
    status: 'cooked',
    renderTimeMs: 1.7,
  },
];

const INITIAL_COSMOS_NODES: Record<string, CosmosNodeItem> = {
  planNode: {
    id: 'planNode',
    title: 'Project Shot Plan',
    subtitle: 'PDG Dependency Root',
    icon: 'fa-solid fa-diagram-project',
    tier: 'macro',
    nodeCategory: 'plan',
    accentColor: '#f59e0b',
    x: 40,
    y: 60,
    width: 220,
    ports: [
      { id: 'plan_out', label: 'Work Plan Out', isOutput: true, row: 0, socketType: 'data' },
    ],
  },
  csvNode: {
    id: 'csvNode',
    title: 'CSV Spreadsheet Driver',
    subtitle: 'Campaign_Localizations.csv',
    icon: 'fa-solid fa-table',
    tier: 'macro',
    nodeCategory: 'csv',
    accentColor: '#f59e0b',
    x: 40,
    y: 210,
    width: 230,
    ports: [
      { id: 'plan_in', label: 'Plan Trigger', isOutput: false, row: 0, socketType: 'data' },
      { id: 'csv_string_out', label: 'Row Title String', isOutput: true, row: 0, socketType: 'data' },
      { id: 'csv_accent_out', label: 'Accent Hex', isOutput: true, row: 1, socketType: 'data' },
    ],
  },
  media: {
    id: 'media',
    title: 'Video Source',
    subtitle: '1_DeepSpace_Main.mov',
    icon: 'fa-solid fa-film',
    tier: 'meso',
    nodeCategory: 'media',
    accentColor: '#38bdf8',
    x: 310,
    y: 70,
    width: 225,
    layerId: 6,
    ports: [
      { id: 'out_stream', label: 'Out Stream (RGBA)', isOutput: true, row: 0, socketType: 'stream' },
    ],
  },
  audioNode: {
    id: 'audioNode',
    title: 'SFX Audio Master',
    subtitle: 'ambient_space.wav',
    icon: 'fa-solid fa-volume-high',
    tier: 'meso',
    nodeCategory: 'audio',
    accentColor: '#10b981',
    x: 310,
    y: 310,
    width: 225,
    layerId: 7,
    ports: [
      { id: 'audio_gain', label: 'Gain (dB)', isOutput: false, row: 0, socketType: 'audio' },
      { id: 'audio_eq', label: 'EQ Low', isOutput: false, row: 1, socketType: 'audio' },
      { id: 'audio_amp_out', label: 'Amplitude Mod', isOutput: true, row: 0, socketType: 'data' },
    ],
  },
  nullNode: {
    id: 'nullNode',
    title: 'Null Orbit Controller',
    subtitle: 'Master Rig #8',
    icon: 'fa-solid fa-crosshairs',
    tier: 'meso',
    nodeCategory: 'null',
    accentColor: '#64748b',
    x: 310,
    y: 475,
    width: 225,
    layerId: 8,
    ports: [
      { id: 'parent_mtx_out', label: 'Transform Mtx', isOutput: true, row: 0, socketType: 'constraint' },
    ],
  },
  textNode: {
    id: 'textNode',
    title: '3D Typography Layer',
    subtitle: 'Extruded Bevel Mesh',
    icon: 'fa-solid fa-font',
    tier: 'meso',
    nodeCategory: 'text',
    accentColor: '#a78bfa',
    x: 590,
    y: 60,
    width: 245,
    layerId: 3,
    ports: [
      { id: 'text_string', label: 'CSV String In', isOutput: false, row: 0, socketType: 'data' },
      { id: 'text_size', label: 'Size (px)', isOutput: false, row: 1, socketType: 'data' },
      { id: 'text_tracking', label: 'Tracking', isOutput: false, row: 2, socketType: 'data' },
      { id: 'text_mesh_out', label: '3D Mesh Out', isOutput: true, row: 0, socketType: 'scene3d' },
    ],
  },
  shapeNode: {
    id: 'shapeNode',
    title: 'Shape Generator',
    subtitle: 'Nebula Ring (TME)',
    icon: 'fa-solid fa-shapes',
    tier: 'meso',
    nodeCategory: 'shape',
    accentColor: '#facc15',
    x: 590,
    y: 265,
    width: 245,
    layerId: 4,
    ports: [
      { id: 'shape_type', label: 'Geometry Type', isOutput: false, row: 0, socketType: 'data' },
      { id: 'shape_scale', label: 'Scale Mod', isOutput: false, row: 1, socketType: 'data' },
      { id: 'shape_out', label: 'Vector Out', isOutput: true, row: 0, socketType: 'stream' },
    ],
  },
  lightNode: {
    id: 'lightNode',
    title: 'Point Light 1',
    subtitle: '3D Specular Emitter',
    icon: 'fa-solid fa-lightbulb',
    tier: 'meso',
    nodeCategory: 'light',
    accentColor: '#f59e0b',
    x: 590,
    y: 425,
    width: 245,
    layerId: 2,
    ports: [
      { id: 'light_parent_in', label: 'Orbit Rig In', isOutput: false, row: 0, socketType: 'constraint' },
      { id: 'light_out', label: 'Light Ray Out', isOutput: true, row: 0, socketType: 'scene3d' },
    ],
  },
  cameraNode: {
    id: 'cameraNode',
    title: '3D Camera',
    subtitle: '50mm f/2.8 DOF',
    icon: 'fa-solid fa-camera-retro',
    tier: 'meso',
    nodeCategory: 'camera',
    accentColor: '#2dd4bf',
    x: 590,
    y: 555,
    width: 245,
    layerId: 1,
    ports: [
      { id: 'cam_focal', label: 'Focal Length', isOutput: false, row: 0, socketType: 'constraint' },
      { id: 'cam_aperture', label: 'Aperture DOF', isOutput: false, row: 1, socketType: 'data' },
      { id: 'cam_out', label: 'Camera Frustum', isOutput: true, row: 0, socketType: 'scene3d' },
    ],
  },
  scene3dNode: {
    id: 'scene3dNode',
    title: 'USD Scene3D Collector',
    subtitle: 'Hydra PBR + Z-Depth AOV',
    icon: 'fa-solid fa-cubes',
    tier: 'meso',
    nodeCategory: 'scene3d',
    accentColor: '#38bdf8',
    x: 895,
    y: 120,
    width: 235,
    ports: [
      { id: 'scene_mesh_in', label: '3D Text Mesh', isOutput: false, row: 0, socketType: 'scene3d' },
      { id: 'scene_light_in', label: 'Point Light', isOutput: false, row: 1, socketType: 'scene3d' },
      { id: 'scene_cam_in', label: 'Active Camera', isOutput: false, row: 2, socketType: 'scene3d' },
      { id: 'scene_rgba_out', label: 'Rendered RGBA', isOutput: true, row: 0, socketType: 'stream' },
    ],
  },
  mergeSpineNode: {
    id: 'mergeSpineNode',
    title: 'Merge Spine Compositor',
    subtitle: '8-Layer Unified DAG',
    icon: 'fa-solid fa-code-merge',
    tier: 'meso',
    nodeCategory: 'merge',
    accentColor: '#10b981',
    x: 895,
    y: 330,
    width: 235,
    ports: [
      { id: 'merge_bg_in', label: 'Bg (Video)', isOutput: false, row: 0, socketType: 'stream' },
      { id: 'merge_shape_in', label: 'Fg1 (Shape)', isOutput: false, row: 1, socketType: 'stream' },
      { id: 'merge_3d_in', label: 'Fg2 (Scene3D)', isOutput: false, row: 2, socketType: 'stream' },
      { id: 'merge_out', label: 'Composite Out', isOutput: true, row: 0, socketType: 'stream' },
    ],
  },
  lutNode: {
    id: 'lutNode',
    title: 'LUT & Lumetri Grade',
    subtitle: 'Adjustment Layer #5',
    icon: 'fa-solid fa-sliders',
    tier: 'meso',
    nodeCategory: 'lut',
    accentColor: '#ef4444',
    x: 1175,
    y: 180,
    width: 225,
    layerId: 5,
    ports: [
      { id: 'lut_in', label: 'Comp Stream In', isOutput: false, row: 0, socketType: 'stream' },
      { id: 'lut_out', label: 'Graded RGBA Out', isOutput: true, row: 0, socketType: 'stream' },
    ],
  },
  wedgeOutNode: {
    id: 'wedgeOutNode',
    title: 'Multi-Format MediaOut',
    subtitle: '16:9 • 9:16 • 1:1 Wedger',
    icon: 'fa-solid fa-tower-broadcast',
    tier: 'macro',
    nodeCategory: 'out',
    accentColor: '#818cf8',
    x: 1175,
    y: 370,
    width: 225,
    ports: [
      { id: 'out_final_in', label: 'Master Stream In', isOutput: false, row: 0, socketType: 'stream' },
      { id: 'out_16_9', label: '16:9 Broadcast', isOutput: true, row: 0, socketType: 'stream' },
      { id: 'out_9_16', label: '9:16 Vertical', isOutput: true, row: 1, socketType: 'stream' },
    ],
  },
};

const INITIAL_EDGES: CosmosEdgeConnection[] = [
  { id: 'e-plan-csv', fromNode: 'planNode', fromRow: 0, fromPort: 'plan_out', toNode: 'csvNode', toRow: 0, toPort: 'plan_in' },
  { id: 'e-csv-text', fromNode: 'csvNode', fromRow: 0, fromPort: 'csv_string_out', toNode: 'textNode', toRow: 0, toPort: 'text_string' },
  { id: 'e-media-merge', fromNode: 'media', fromRow: 0, fromPort: 'out_stream', toNode: 'mergeSpineNode', toRow: 0, toPort: 'merge_bg_in' },
  { id: 'e-audio-shape', fromNode: 'audioNode', fromRow: 0, fromPort: 'audio_amp_out', toNode: 'shapeNode', toRow: 1, toPort: 'shape_scale' },
  { id: 'e-shape-merge', fromNode: 'shapeNode', fromRow: 0, fromPort: 'shape_out', toNode: 'mergeSpineNode', toRow: 1, toPort: 'merge_shape_in' },
  { id: 'e-null-light', fromNode: 'nullNode', fromRow: 0, fromPort: 'parent_mtx_out', toNode: 'lightNode', toRow: 0, toPort: 'light_parent_in' },
  { id: 'e-null-cam', fromNode: 'nullNode', fromRow: 0, fromPort: 'parent_mtx_out', toNode: 'cameraNode', toRow: 0, toPort: 'cam_focal' },
  { id: 'e-text-scene', fromNode: 'textNode', fromRow: 0, fromPort: 'text_mesh_out', toNode: 'scene3dNode', toRow: 0, toPort: 'scene_mesh_in' },
  { id: 'e-light-scene', fromNode: 'lightNode', fromRow: 0, fromPort: 'light_out', toNode: 'scene3dNode', toRow: 1, toPort: 'scene_light_in' },
  { id: 'e-cam-scene', fromNode: 'cameraNode', fromRow: 0, fromPort: 'cam_out', toNode: 'scene3dNode', toRow: 2, toPort: 'scene_cam_in' },
  { id: 'e-scene-merge', fromNode: 'scene3dNode', fromRow: 0, fromPort: 'scene_rgba_out', toNode: 'mergeSpineNode', toRow: 2, toPort: 'merge_3d_in' },
  { id: 'e-merge-lut', fromNode: 'mergeSpineNode', fromRow: 0, fromPort: 'merge_out', toNode: 'lutNode', toRow: 0, toPort: 'lut_in' },
  { id: 'e-lut-wedge', fromNode: 'lutNode', fromRow: 0, fromPort: 'lut_out', toNode: 'wedgeOutNode', toRow: 0, toPort: 'out_final_in' },
];

const INITIAL_BEHAVIORS: ProceduralBehaviorItem[] = [
  {
    id: 'bhv-osc',
    name: 'Harmonic Oscillator',
    type: 'oscillator',
    targetProperty: 'Text 3D Elevation & Tracking',
    active: true,
    frequency: 2.4,
    amplitude: 35,
    falloff: 80,
  },
  {
    id: 'bhv-noise',
    name: 'Simplex Noise Field',
    type: 'noise',
    targetProperty: 'Nebula Ring Scale Drift',
    active: true,
    frequency: 1.2,
    amplitude: 18,
    falloff: 65,
  },
  {
    id: 'bhv-cloner',
    name: 'Radial Cloner / Duplicator',
    type: 'cloner',
    targetProperty: 'Orbital Ring Instances',
    active: false,
    frequency: 1.0,
    amplitude: 240,
    falloff: 100,
    count: 12,
  },
];

const INITIAL_KEYFRAMES: CurveKeyframe[] = [
  { id: 'kf-1', time: 0.5, value: 15, speedIn: 20, speedOut: 85, influenceIn: 35, influenceOut: 65 },
  { id: 'kf-2', time: 3.2, value: 88, speedIn: 140, speedOut: 140, influenceIn: 55, influenceOut: 55 },
  { id: 'kf-3', time: 6.5, value: 32, speedIn: 95, speedOut: 95, influenceIn: 45, influenceOut: 50 },
  { id: 'kf-4', time: 9.2, value: 92, speedIn: 60, speedOut: 15, influenceIn: 60, influenceOut: 35 },
];

export const useStudioStore = create<StudioStoreState>((set, get) => ({
  workspaceMode: 'cosmos',
  setWorkspaceMode: (mode) => {
    set({ workspaceMode: mode });
    // Keep legacy workspaceStore in sync
    const ws = useWorkspaceStore.getState();
    ws.setActiveWorkspace(mode === 'crimson' ? 'crimson' : 'cosmic');
  },

  activeAspect: '16:9',
  setActiveAspect: (aspect) => set({ activeAspect: aspect }),

  viewerChannel: 'rgba',
  setViewerChannel: (channel) => set({ viewerChannel: channel }),

  activeViewerSlot: 1,
  setActiveViewerSlot: (slot) => set({ activeViewerSlot: slot }),

  dualViewerComparison: false,
  toggleDualViewerComparison: () => set((s) => ({ dualViewerComparison: !s.dualViewerComparison })),

  semanticZoom: 85,
  setSemanticZoom: (zoom) => set({ semanticZoom: Math.max(20, Math.min(180, zoom)) }),

  cosmosPan: { x: 40, y: 30 },
  setCosmosPan: (pan) =>
    set((s) => ({
      cosmosPan: typeof pan === 'function' ? pan(s.cosmosPan) : pan,
    })),
  cosmosZoom: 0.85,
  setCosmosZoom: (zoom) =>
    set((s) => ({
      cosmosZoom: Math.max(0.2, Math.min(2.5, typeof zoom === 'function' ? zoom(s.cosmosZoom) : zoom)),
    })),
  resetCosmosView: () => set({ cosmosPan: { x: 40, y: 30 }, cosmosZoom: 0.85 }),

  showSettingsModal: false,
  setShowSettingsModal: (show) => set({ showSettingsModal: show }),
  showMicroLodBadges: false,
  setShowMicroLodBadges: (show) => set({ showMicroLodBadges: show }),
  starfieldDensity: 'high',
  setStarfieldDensity: (density) => set({ starfieldDensity: density }),
  snapToGrid: false,
  setSnapToGrid: (snap) => set({ snapToGrid: snap }),

  highlightedNodeId: 'textNode',
  setHighlightedNodeId: (nodeId) => set({ highlightedNodeId: nodeId }),

  jumpToNodeInCosmos: (layerId) => {
    const layer = get().layers.find((l) => l.id === layerId);
    if (!layer) return;
    set({
      selectedLayerId: layerId,
      highlightedNodeId: layer.nodeId,
      workspaceMode: 'cosmos',
    });
    useWorkspaceStore.getState().setSelectedLayerId(layerId);
  },

  layers: INITIAL_LAYERS,
  selectedLayerId: 3,
  setSelectedLayerId: (id) => {
    const layer = get().layers.find((l) => l.id === id);
    set({
      selectedLayerId: id,
      highlightedNodeId: layer?.nodeId || null,
    });
    useWorkspaceStore.getState().setSelectedLayerId(id);
  },

  addNewLayer: (type = 'adjustment', customName) => {
    const s = get();
    const newId = Math.max(...s.layers.map((l) => l.id), 0) + 1;
    const palette = ['#38bdf8', '#818cf8', '#f59e0b', '#10b981', '#ef4444', '#e879f9', '#2dd4bf', '#64748b'];
    const assignedColor = palette[newId % palette.length];
    const layerName = customName || `${type.charAt(0).toUpperCase() + type.slice(1)} Layer ${newId}`;

    const newLayer: StudioLayerItem = {
      id: newId,
      name: layerName,
      type,
      color: assignedColor,
      visible: true,
      solo: false,
      locked: false,
      is3D: false,
      continuouslyRasterizeTME: false,
      parentId: null,
      nodeId: `node_${newId}`,
      inPoint: 0.0,
      outPoint: 10.0,
    };

    const newClip: StudioClip = {
      id: `clip-${newId}-${Date.now()}`,
      trackId: newId,
      name: layerName,
      startFrame: 0,
      durationFrames: Math.round(10 * s.fps),
      inPoint: 0,
      outPoint: Math.round(10 * s.fps),
      color: assignedColor,
      type: type === 'video' ? 'video' : type === 'audio' ? 'audio' : 'text',
    };

    const nextLayers = [newLayer, ...s.layers];
    set({
      layers: nextLayers,
      selectedLayerId: newId,
      clips: [...s.clips, newClip],
      modifierPipelines: {
        ...s.modifierPipelines,
        [newId]: ['Source', 'Masks', 'Effects', 'Transform'],
      },
    });

    useWorkspaceStore.getState().setLayersList(
      nextLayers.map((l) => ({
        id: l.id,
        name: l.name,
        type: l.type,
        active: l.visible,
        is3D: l.is3D,
      }))
    );
  },

  deleteLayer: (id) => {
    const s = get();
    const targetId = id ?? s.selectedLayerId;
    if (s.layers.length <= 1) return; // Prevent deleting the last remaining layer

    const nextLayers = s.layers.filter((l) => l.id !== targetId);
    const nextSelectedId = nextLayers[0]?.id || 1;

    set({
      layers: nextLayers,
      selectedLayerId: nextSelectedId,
      clips: s.clips.filter((c) => c.trackId !== targetId),
    });

    useWorkspaceStore.getState().setLayersList(
      nextLayers.map((l) => ({
        id: l.id,
        name: l.name,
        type: l.type,
        active: l.visible,
        is3D: l.is3D,
      }))
    );
  },

  toggleLayerFlag: (id, flag) =>
    set((s) => ({
      layers: s.layers.map((l) => {
        if (l.id !== id) return l;
        const currentVal = l[flag] ?? (flag === 'effectsEnabled' || flag === 'audioEnabled' ? true : false);
        return { ...l, [flag]: !currentVal };
      }),
    })),

  setLayerParent: (id, parentId) =>
    set((s) => ({
      layers: s.layers.map((l) => (l.id === id ? { ...l, parentId } : l)),
    })),

  cycleLayerColor: (id) =>
    set((s) => {
      const palette = ['#38bdf8', '#818cf8', '#f59e0b', '#10b981', '#ef4444', '#e879f9', '#2dd4bf', '#64748b'];
      return {
        layers: s.layers.map((l) => {
          if (l.id !== id) return l;
          const idx = palette.indexOf(l.color);
          const nextColor = palette[(idx + 1) % palette.length];
          return { ...l, color: nextColor };
        }),
        clips: s.clips.map((c) => {
          if (c.trackId !== id) return c;
          const idx = palette.indexOf(c.color);
          const nextColor = palette[(idx + 1) % palette.length];
          return { ...c, color: nextColor };
        }),
      };
    }),

  setLayerBlendMode: (id, blendMode) =>
    set((s) => ({
      layers: s.layers.map((l) => (l.id === id ? { ...l, blendMode } : l)),
    })),

  setLayerTrackMatte: (id, trackMatte) =>
    set((s) => ({
      layers: s.layers.map((l) => (l.id === id ? { ...l, trackMatte } : l)),
    })),

  setLayerStretch: (id, stretchPercent) =>
    set((s) => {
      const clamped = Math.max(10, Math.min(500, Math.round(stretchPercent)));
      const targetLayer = s.layers.find((l) => l.id === id);
      const oldStretch = targetLayer?.stretchPercent || 100;
      const ratio = clamped / oldStretch;

      return {
        layers: s.layers.map((l) => (l.id === id ? { ...l, stretchPercent: clamped } : l)),
        clips: s.clips.map((c) =>
          c.trackId === id
            ? {
                ...c,
                durationFrames: Math.max(5, Math.round(c.durationFrames * ratio)),
                outPoint: c.inPoint + Math.max(5, Math.round(c.durationFrames * ratio)),
              }
            : c
        ),
        trackKeyframes: {
          ...s.trackKeyframes,
          [id]: (s.trackKeyframes[id] || []).map((kf) => ({
            ...kf,
            frame: Math.max(0, Math.round(kf.frame * ratio)),
          })),
        },
      };
    }),

  reorderLayers: (fromIndex, toIndex) =>
    set((s) => {
      if (fromIndex < 0 || toIndex < 0 || fromIndex >= s.layers.length || toIndex >= s.layers.length) {
        return s;
      }
      const next = [...s.layers];
      const [moved] = next.splice(fromIndex, 1);
      next.splice(toIndex, 0, moved);
      // Sync with legacy workspaceStore
      useWorkspaceStore.getState().setLayersList(
        next.map((l) => ({
          id: l.id,
          name: l.name,
          type: l.type,
          active: l.visible,
          is3D: l.is3D,
        }))
      );
      return { layers: next };
    }),

  updateLayerTrim: (id, inPoint, outPoint) =>
    set((s) => ({
      layers: s.layers.map((l) =>
        l.id === id
          ? {
              ...l,
              inPoint: Math.max(0, Math.min(inPoint, outPoint - 0.5)),
              outPoint: Math.min(10, Math.max(outPoint, inPoint + 0.5)),
            }
          : l
      ),
    })),

  modifierPipelines: INITIAL_MODIFIER_PIPELINES,

  toggleContinuouslyRasterize: (layerId) =>
    set((s) => {
      const targetLayer = s.layers.find((l) => l.id === layerId);
      if (!targetLayer) return s;
      const nextTME = !targetLayer.continuouslyRasterizeTME;
      const currentPipeline = s.modifierPipelines[layerId] || ['Source', 'Masks', 'Effects', 'Transform'];
      let nextPipeline: ModifierStageName[];
      if (nextTME) {
        // Vector TME order: Source -> Transform -> 3D Extrude -> Masks -> Effects
        nextPipeline = currentPipeline.includes('3D Extrude')
          ? ['Source', 'Transform', '3D Extrude', 'Masks', 'Effects']
          : ['Source', 'Transform', 'Masks', 'Effects'];
      } else {
        // Standard Raster MET order: Source -> Masks -> 3D Extrude -> Effects -> Transform
        nextPipeline = currentPipeline.includes('3D Extrude')
          ? ['Source', 'Masks', '3D Extrude', 'Effects', 'Transform']
          : ['Source', 'Masks', 'Effects', 'Transform'];
      }
      return {
        layers: s.layers.map((l) =>
          l.id === layerId ? { ...l, continuouslyRasterizeTME: nextTME } : l
        ),
        modifierPipelines: {
          ...s.modifierPipelines,
          [layerId]: nextPipeline,
        },
      };
    }),

  reorderLayerModifiers: (layerId, fromIndex, toIndex) =>
    set((s) => {
      const current = [...(s.modifierPipelines[layerId] || ['Source', 'Masks', 'Effects', 'Transform'])];
      if (fromIndex < 0 || toIndex < 0 || fromIndex >= current.length || toIndex >= current.length) {
        return s;
      }
      const [moved] = current.splice(fromIndex, 1);
      current.splice(toIndex, 0, moved);
      return {
        modifierPipelines: {
          ...s.modifierPipelines,
          [layerId]: current,
        },
      };
    }),

  csvRows: INITIAL_CSV_ROWS,
  selectedCsvRowIndex: 0,
  selectCsvRow: (index) => {
    const rows = get().csvRows;
    const row = rows[index];
    if (!row) return;
    set({ selectedCsvRowIndex: index });
    // Bi-directionally update the 3D Text layer content & stroke color
    const propStore = useLayerPropertyStore.getState();
    propStore.updateProp('text', 'textContent', row.title);
    propStore.updateProp('text', 'strokeColor', row.accent);
  },

  updateCsvCell: (index, field, value) => {
    set((s) => {
      const nextRows = s.csvRows.map((r, idx) =>
        idx === index ? { ...r, [field]: value, status: 'dirty' as const } : r
      );
      return { csvRows: nextRows };
    });
    if (index === get().selectedCsvRowIndex && field === 'title') {
      useLayerPropertyStore.getState().updateProp('text', 'textContent', value);
    }
  },

  cookDirtyAssets: () =>
    set((s) => ({
      csvRows: s.csvRows.map((r) => ({ ...r, status: 'cooked' as const })),
    })),

  cosmosNodes: INITIAL_COSMOS_NODES,
  cosmosEdges: INITIAL_EDGES,

  updateNodePosition: (nodeId, x, y) =>
    set((s) => {
      const existing = s.cosmosNodes[nodeId];
      if (!existing) return s;
      return {
        cosmosNodes: {
          ...s.cosmosNodes,
          [nodeId]: { ...existing, x, y },
        },
      };
    }),

  addEdgeConnection: (conn) =>
    set((s) => {
      const exists = s.cosmosEdges.some(
        (c) =>
          c.fromNode === conn.fromNode &&
          c.fromPort === conn.fromPort &&
          c.toNode === conn.toNode &&
          c.toPort === conn.toPort
      );
      if (exists) return s;
      const newEdge: CosmosEdgeConnection = {
        ...conn,
        id: `edge-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      };
      return { cosmosEdges: [...s.cosmosEdges, newEdge] };
    }),

  removeEdgeConnection: (edgeId) =>
    set((s) => ({
      cosmosEdges: s.cosmosEdges.filter((e) => e.id !== edgeId),
    })),

  spliceNodeOnEdge: (nodeId, edgeId) =>
    set((s) => {
      const targetEdge = s.cosmosEdges.find((e) => e.id === edgeId);
      const spliceNode = s.cosmosNodes[nodeId];
      if (!targetEdge || !spliceNode) return s;
      const inPort = spliceNode.ports.find((p) => !p.isOutput);
      const outPort = spliceNode.ports.find((p) => p.isOutput);
      if (!inPort || !outPort) return s;

      const filtered = s.cosmosEdges.filter((e) => e.id !== edgeId);
      const edgeA: CosmosEdgeConnection = {
        id: `edge-splice-a-${Date.now()}`,
        fromNode: targetEdge.fromNode,
        fromRow: targetEdge.fromRow,
        fromPort: targetEdge.fromPort,
        toNode: nodeId,
        toRow: inPort.row,
        toPort: inPort.id,
      };
      const edgeB: CosmosEdgeConnection = {
        id: `edge-splice-b-${Date.now()}`,
        fromNode: nodeId,
        fromRow: outPort.row,
        fromPort: outPort.id,
        toNode: targetEdge.toNode,
        toRow: targetEdge.toRow,
        toPort: targetEdge.toPort,
      };
      return { cosmosEdges: [...filtered, edgeA, edgeB] };
    }),

  behaviors: INITIAL_BEHAVIORS,
  toggleBehavior: (id) =>
    set((s) => ({
      behaviors: s.behaviors.map((b) => (b.id === id ? { ...b, active: !b.active } : b)),
    })),

  updateBehaviorParam: (id, param, value) =>
    set((s) => ({
      behaviors: s.behaviors.map((b) => (b.id === id ? { ...b, [param]: value } : b)),
    })),

  timelineViewMode: 'split',
  setTimelineViewMode: (mode) => set({ timelineViewMode: mode }),

  keyframes: INITIAL_KEYFRAMES,
  updateKeyframe: (id, patch) =>
    set((s) => ({
      keyframes: s.keyframes.map((kf) => (kf.id === id ? { ...kf, ...patch } : kf)),
    })),

  showRenderModal: false,
  setShowRenderModal: (show) => set({ showRenderModal: show }),

  // Onboarding Tutorial State
  showTutorial: true,
  setShowTutorial: (show) => set({ showTutorial: show }),
  tutorialStep: 0,
  setTutorialStep: (step) => set({ tutorialStep: Math.max(0, Math.min(4, step)) }),
  nextTutorialStep: () => set((s) => ({ tutorialStep: Math.min(4, s.tutorialStep + 1) })),
  prevTutorialStep: () => set((s) => ({ tutorialStep: Math.max(0, s.tutorialStep - 1) })),

  // Video Ingestion Engine
  importedMedia: [],
  addImportedMedia: (media) => set((s) => ({ importedMedia: [media, ...s.importedMedia] })),
  removeImportedMedia: (mediaId) =>
    set((s) => ({ importedMedia: s.importedMedia.filter((m) => m.id !== mediaId) })),
  isDraggingOverWindow: false,
  setIsDraggingOverWindow: (val) => set({ isDraggingOverWindow: val }),

  // Core Video Editing Engine
  fps: 30,
  playheadFrame: 0,
  activeTool: 'select',
  setActiveTool: (tool) => set({ activeTool: tool }),
  clips: INITIAL_CLIPS,
  addClipToTrack: (trackId, file, startFrame, durationFrames) => {
    const s = get();
    const stFrame = startFrame !== undefined ? startFrame : s.playheadFrame;
    const durFrames = durationFrames !== undefined ? durationFrames : Math.round((file.duration || 5) * s.fps);
    const newClip: StudioClip = {
      id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      trackId,
      name: file.name,
      startFrame: stFrame,
      durationFrames: Math.max(15, durFrames),
      inPoint: 0,
      outPoint: Math.max(15, durFrames),
      sourceUrl: file.url,
      thumbnailUrl: file.thumbnail,
      type: (file.type as any) || 'video',
      color: s.layers.find((l) => l.id === trackId)?.color || '#38bdf8',
    };
    set({ clips: [...s.clips, newClip] });
  },

  splitClip: (clipId, frame) => {
    const s = get();
    const targetFrame = frame !== undefined ? frame : s.playheadFrame;
    let targetClip: StudioClip | undefined;
    if (clipId) {
      targetClip = s.clips.find((c) => c.id === clipId);
    } else {
      // Find clip on selected layer intersecting targetFrame
      targetClip =
        s.clips.find(
          (c) => c.trackId === s.selectedLayerId && targetFrame > c.startFrame && targetFrame < c.startFrame + c.durationFrames
        ) ||
        s.clips.find(
          (c) => targetFrame > c.startFrame && targetFrame < c.startFrame + c.durationFrames
        );
    }

    if (!targetClip) return;
    if (targetFrame <= targetClip.startFrame || targetFrame >= targetClip.startFrame + targetClip.durationFrames) return;

    const splitOffset = targetFrame - targetClip.startFrame;
    const firstPart: StudioClip = {
      ...targetClip,
      durationFrames: splitOffset,
      outPoint: targetClip.inPoint + splitOffset,
    };
    const secondPart: StudioClip = {
      ...targetClip,
      id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      name: `${targetClip.name} (Split)`,
      startFrame: targetFrame,
      durationFrames: targetClip.durationFrames - splitOffset,
      inPoint: targetClip.inPoint + splitOffset,
      outPoint: targetClip.outPoint,
    };

    set({
      clips: s.clips.map((c) => (c.id === targetClip!.id ? firstPart : c)).concat(secondPart),
    });
  },

  trimClipLeft: (clipId, deltaFrames) => {
    set((s) => ({
      clips: s.clips.map((c) => {
        if (c.id !== clipId) return c;
        const newStart = Math.max(0, c.startFrame + deltaFrames);
        const newDuration = Math.max(5, c.durationFrames - deltaFrames);
        const newIn = Math.max(0, c.inPoint + deltaFrames);
        return {
          ...c,
          startFrame: newStart,
          durationFrames: newDuration,
          inPoint: newIn,
        };
      }),
    }));
  },

  trimClipRight: (clipId, deltaFrames) => {
    set((s) => ({
      clips: s.clips.map((c) => {
        if (c.id !== clipId) return c;
        const newDuration = Math.max(5, c.durationFrames + deltaFrames);
        const newOut = c.inPoint + newDuration;
        return {
          ...c,
          durationFrames: newDuration,
          outPoint: newOut,
        };
      }),
    }));
  },

  moveClip: (clipId, newStartFrame) => {
    set((s) => ({
      clips: s.clips.map((c) =>
        c.id === clipId ? { ...c, startFrame: Math.max(0, Math.round(newStartFrame)) } : c
      ),
    }));
  },

  deleteClip: (clipId, ripple = false) => {
    const s = get();
    const clip = s.clips.find((c) => c.id === clipId);
    if (!clip) return;
    if (!ripple) {
      set({ clips: s.clips.filter((c) => c.id !== clipId) });
      return;
    }
    const freedFrames = clip.durationFrames;
    set({
      clips: s.clips
        .filter((c) => c.id !== clipId)
        .map((c) =>
          c.trackId === clip.trackId && c.startFrame > clip.startFrame
            ? { ...c, startFrame: Math.max(0, c.startFrame - freedFrames) }
            : c
        ),
    });
  },

  setPlayhead: (frame) => {
    const fps = get().fps;
    const clampedFrame = Math.max(0, Math.round(frame));
    set({ playheadFrame: clampedFrame });
    useWorkspaceStore.getState().setCurrentTime(clampedFrame / fps);
  },

  splitLayerAtPlayhead: (layerId) => {
    const s = get();
    const targetLayerId = layerId ?? s.selectedLayerId;
    const targetFrame = s.playheadFrame;
    const targetClip = s.clips.find(
      (c) =>
        c.trackId === targetLayerId &&
        targetFrame > c.startFrame &&
        targetFrame < c.startFrame + c.durationFrames
    );
    if (!targetClip) {
      s.splitClip(undefined, targetFrame);
      return;
    }

    const sourceLayer = s.layers.find((l) => l.id === targetLayerId);
    if (!sourceLayer) return;

    const newLayerId = Math.max(...s.layers.map((l) => l.id), 0) + 1;
    const splitOffset = targetFrame - targetClip.startFrame;

    const lowerClip: StudioClip = {
      ...targetClip,
      durationFrames: splitOffset,
      outPoint: targetClip.inPoint + splitOffset,
    };

    const upperClip: StudioClip = {
      ...targetClip,
      id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      trackId: newLayerId,
      name: `${targetClip.name} 2`,
      startFrame: targetFrame,
      durationFrames: targetClip.durationFrames - splitOffset,
      inPoint: targetClip.inPoint + splitOffset,
      outPoint: targetClip.outPoint,
    };

    const newLayer: StudioLayerItem = {
      ...sourceLayer,
      id: newLayerId,
      name: `${sourceLayer.name.replace(/\s*\(Split\)$/, '')} 2`,
      inPoint: Number((targetFrame / s.fps).toFixed(2)),
    };

    const layerIndex = s.layers.findIndex((l) => l.id === targetLayerId);
    const nextLayers = [...s.layers];
    // After Effects SplitLayerGrowsUpwardsPref: insert split part directly above
    nextLayers.splice(Math.max(0, layerIndex), 0, newLayer);

    const existingKfs = s.trackKeyframes[targetLayerId] || [];
    const copiedKfs: TrackPropertyKeyframe[] = existingKfs.map((kf, idx) => ({
      ...kf,
      id: `kf-${newLayerId}-${kf.property}-${Date.now()}-${idx}`,
      layerId: newLayerId,
    }));

    set({
      layers: nextLayers,
      selectedLayerId: newLayerId,
      clips: s.clips.map((c) => (c.id === targetClip.id ? lowerClip : c)).concat(upperClip),
      trackKeyframes: {
        ...s.trackKeyframes,
        [newLayerId]: copiedKfs,
      },
      modifierPipelines: {
        ...s.modifierPipelines,
        [newLayerId]: [...(s.modifierPipelines[targetLayerId] || ['Source', 'Masks', 'Effects', 'Transform'])],
      },
    });
  },

  duplicateLayer: (layerId) => {
    const s = get();
    const targetLayerId = layerId ?? s.selectedLayerId;
    const sourceLayer = s.layers.find((l) => l.id === targetLayerId);
    if (!sourceLayer) return;

    const newLayerId = Math.max(...s.layers.map((l) => l.id), 0) + 1;
    const newLayer: StudioLayerItem = {
      ...sourceLayer,
      id: newLayerId,
      name: `${sourceLayer.name} Copy`,
    };

    const layerIndex = s.layers.findIndex((l) => l.id === targetLayerId);
    const nextLayers = [...s.layers];
    nextLayers.splice(Math.max(0, layerIndex), 0, newLayer);

    const newClips = s.clips
      .filter((c) => c.trackId === targetLayerId)
      .map((c) => ({
        ...c,
        id: `clip-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        trackId: newLayerId,
        name: `${c.name} Copy`,
      }));

    const existingKfs = s.trackKeyframes[targetLayerId] || [];
    const copiedKfs: TrackPropertyKeyframe[] = existingKfs.map((kf, idx) => ({
      ...kf,
      id: `kf-${newLayerId}-${kf.property}-${Date.now()}-${idx}`,
      layerId: newLayerId,
    }));

    set({
      layers: nextLayers,
      selectedLayerId: newLayerId,
      clips: [...s.clips, ...newClips],
      trackKeyframes: {
        ...s.trackKeyframes,
        [newLayerId]: copiedKfs,
      },
      modifierPipelines: {
        ...s.modifierPipelines,
        [newLayerId]: [...(s.modifierPipelines[targetLayerId] || ['Source', 'Masks', 'Effects', 'Transform'])],
      },
    });
  },

  // After Effects Work Area (B / N), Markers (*), Master Switches & Graph Editor
  workAreaStartFrame: 0,
  workAreaEndFrame: 300,
  setWorkArea: (startFrame, endFrame) => {
    const st = Math.max(0, Math.round(Math.min(startFrame, endFrame - 5)));
    const en = Math.max(st + 5, Math.round(endFrame));
    set({ workAreaStartFrame: st, workAreaEndFrame: en });
  },

  trimCompToWorkArea: () => {
    const s = get();
    const st = s.workAreaStartFrame;
    const en = s.workAreaEndFrame;
    const newDurationFrames = Math.max(15, en - st);
    const newDurationSec = Number((newDurationFrames / s.fps).toFixed(2));

    const updatedClips = s.clips
      .map((c) => {
        const clipEnd = c.startFrame + c.durationFrames;
        const clampedStart = Math.max(st, c.startFrame) - st;
        const clampedEnd = Math.min(en, clipEnd) - st;
        const dur = Math.max(5, clampedEnd - clampedStart);
        return {
          ...c,
          startFrame: Math.max(0, clampedStart),
          durationFrames: dur,
          outPoint: c.inPoint + dur,
        };
      });

    const updatedKfs: Record<number, TrackPropertyKeyframe[]> = {};
    for (const [lid, list] of Object.entries(s.trackKeyframes)) {
      updatedKfs[Number(lid)] = list.map((kf) => ({
        ...kf,
        frame: Math.max(0, Math.min(newDurationFrames, kf.frame - st)),
      }));
    }

    useWorkspaceStore.getState().setDuration(newDurationSec);
    set({
      clips: updatedClips,
      trackKeyframes: updatedKfs,
      workAreaStartFrame: 0,
      workAreaEndFrame: newDurationFrames,
      playheadFrame: Math.max(0, Math.min(newDurationFrames, s.playheadFrame - st)),
    });
  },

  liftWorkArea: () => {
    const s = get();
    const st = s.workAreaStartFrame;
    const en = s.workAreaEndFrame;
    const nextClips: StudioClip[] = [];

    for (const c of s.clips) {
      const cEnd = c.startFrame + c.durationFrames;
      if (cEnd <= st || c.startFrame >= en) {
        nextClips.push(c);
      } else if (c.startFrame < st && cEnd > en) {
        nextClips.push({
          ...c,
          durationFrames: st - c.startFrame,
          outPoint: c.inPoint + (st - c.startFrame),
        });
        nextClips.push({
          ...c,
          id: `clip-lift-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          startFrame: en,
          durationFrames: cEnd - en,
          inPoint: c.inPoint + (en - c.startFrame),
        });
      } else if (c.startFrame < st) {
        nextClips.push({
          ...c,
          durationFrames: Math.max(5, st - c.startFrame),
        });
      } else if (cEnd > en) {
        nextClips.push({
          ...c,
          startFrame: en,
          durationFrames: Math.max(5, cEnd - en),
        });
      }
    }
    set({ clips: nextClips });
  },

  extractWorkArea: () => {
    const s = get();
    const st = s.workAreaStartFrame;
    const en = s.workAreaEndFrame;
    const gap = Math.max(0, en - st);
    s.liftWorkArea();
    const afterLift = get().clips.map((c) =>
      c.startFrame >= en ? { ...c, startFrame: Math.max(st, c.startFrame - gap) } : c
    );
    set({ clips: afterLift });
  },

  compMarkers: [
    { id: 'mk-1', frame: 30, label: 'Intro Reveal', color: '#38bdf8' },
    { id: 'mk-2', frame: 120, label: 'Hero Orbit Peak', color: '#f59e0b' },
    { id: 'mk-3', frame: 240, label: 'Outro Resolve', color: '#10b981' },
  ],
  addCompMarker: (frame, label) => {
    const s = get();
    const f = frame ?? s.playheadFrame;
    const newMk: CompMarkerItem = {
      id: `mk-${Date.now()}`,
      frame: f,
      label: label || `M${s.compMarkers.length + 1}`,
      color: '#38bdf8',
    };
    set({ compMarkers: [...s.compMarkers.filter((m) => m.frame !== f), newMk] });
  },
  removeCompMarker: (id) =>
    set((s) => ({ compMarkers: s.compMarkers.filter((m) => m.id !== id) })),

  hideShyLayers: false,
  toggleHideShyLayers: () => set((s) => ({ hideShyLayers: !s.hideShyLayers })),

  motionBlurMaster: true,
  toggleMotionBlurMaster: () => set((s) => ({ motionBlurMaster: !s.motionBlurMaster })),

  graphEditorOpen: false,
  setGraphEditorOpen: (open) => set({ graphEditorOpen: open }),
  graphEditorType: 'value',
  setGraphEditorType: (type) => set({ graphEditorType: type }),

  layerSearchQuery: '',
  setLayerSearchQuery: (query) => set({ layerSearchQuery: query }),

  showModesColumn: true,
  toggleShowModesColumn: () => set((s) => ({ showModesColumn: !s.showModesColumn })),
  showParentColumn: true,
  toggleShowParentColumn: () => set((s) => ({ showParentColumn: !s.showParentColumn })),

  // Accordion Timeline & Keyframe Lanes
  expandedLayerIds: [3],
  toggleLayerExpanded: (layerId) =>
    set((s) => ({
      expandedLayerIds: s.expandedLayerIds.includes(layerId)
        ? s.expandedLayerIds.filter((id) => id !== layerId)
        : [...s.expandedLayerIds, layerId],
    })),

  trackKeyframes: INITIAL_TRACK_KEYFRAMES,
  toggleKeyframeAtPlayhead: (layerId, property) => {
    const s = get();
    const currentFrame = s.playheadFrame;
    const existingList = s.trackKeyframes[layerId] || [];
    const foundIndex = existingList.findIndex(
      (kf) => kf.property === property && Math.abs(kf.frame - currentFrame) <= 2
    );
    if (foundIndex >= 0) {
      set({
        trackKeyframes: {
          ...s.trackKeyframes,
          [layerId]: existingList.filter((_, idx) => idx !== foundIndex),
        },
      });
    } else {
      const propExisting = existingList.filter((k) => k.property === property);
      const lastVal = propExisting.length > 0 ? propExisting[propExisting.length - 1].value : 100;
      const newKf: TrackPropertyKeyframe = {
        id: `kf-${layerId}-${property}-${Date.now()}`,
        layerId,
        property,
        frame: currentFrame,
        value: lastVal,
        interp: 'easyEase',
        influenceIn: 33.3,
        influenceOut: 33.3,
        speedIn: 0,
        speedOut: 0,
      };
      set({
        trackKeyframes: {
          ...s.trackKeyframes,
          [layerId]: [...existingList, newKf].sort((a, b) => a.frame - b.frame),
        },
      });
    }
  },

  updateKeyframeFrame: (layerId, kfId, newFrame) =>
    set((s) => ({
      trackKeyframes: {
        ...s.trackKeyframes,
        [layerId]: (s.trackKeyframes[layerId] || [])
          .map((kf) => (kf.id === kfId ? { ...kf, frame: Math.max(0, Math.round(newFrame)) } : kf))
          .sort((a, b) => a.frame - b.frame),
      },
    })),

  updateTrackKeyframeValue: (layerId, kfId, newValue) =>
    set((s) => ({
      trackKeyframes: {
        ...s.trackKeyframes,
        [layerId]: (s.trackKeyframes[layerId] || []).map((kf) =>
          kf.id === kfId ? { ...kf, value: Math.round(newValue * 10) / 10 } : kf
        ),
      },
    })),

  setKeyframeInterpolation: (layerId, kfId, interp) =>
    set((s) => ({
      trackKeyframes: {
        ...s.trackKeyframes,
        [layerId]: (s.trackKeyframes[layerId] || []).map((kf) => {
          if (kf.id !== kfId) return kf;
          const infIn = interp === 'easyEase' || interp === 'easeIn' ? 33.3 : interp === 'hold' ? 0.1 : 16.7;
          const infOut = interp === 'easyEase' || interp === 'easeOut' ? 33.3 : interp === 'hold' ? 0.1 : 16.7;
          return {
            ...kf,
            interp,
            influenceIn: infIn,
            influenceOut: infOut,
          };
        }),
      },
    })),

  setPropertyValueAtPlayhead: (layerId, property, value) => {
    const s = get();
    const currentFrame = s.playheadFrame;
    const existingList = s.trackKeyframes[layerId] || [];
    const foundIndex = existingList.findIndex(
      (kf) => kf.property === property && Math.abs(kf.frame - currentFrame) <= 2
    );
    if (foundIndex >= 0) {
      set({
        trackKeyframes: {
          ...s.trackKeyframes,
          [layerId]: existingList.map((kf, idx) =>
            idx === foundIndex ? { ...kf, value: Math.round(value * 10) / 10 } : kf
          ),
        },
      });
    } else {
      const newKf: TrackPropertyKeyframe = {
        id: `kf-${layerId}-${property}-${Date.now()}`,
        layerId,
        property,
        frame: currentFrame,
        value: Math.round(value * 10) / 10,
        interp: 'easyEase',
        influenceIn: 33.3,
        influenceOut: 33.3,
      };
      set({
        trackKeyframes: {
          ...s.trackKeyframes,
          [layerId]: [...existingList, newKf].sort((a, b) => a.frame - b.frame),
        },
      });
    }
  },

  jumpToNearestKeyframe: (direction) => {
    const s = get();
    const allFrames = new Set<number>();
    for (const kfs of Object.values(s.trackKeyframes)) {
      for (const kf of kfs) {
        allFrames.add(kf.frame);
      }
    }
    const sorted = Array.from(allFrames).sort((a, b) => a - b);
    if (sorted.length === 0) return;

    let target = s.playheadFrame;
    if (direction === 'prev') {
      const prev = [...sorted].reverse().find((f) => f < s.playheadFrame);
      target = prev !== undefined ? prev : sorted[0];
    } else {
      const next = sorted.find((f) => f > s.playheadFrame);
      target = next !== undefined ? next : sorted[sorted.length - 1];
    }
    s.setPlayhead(target);
  },

  deleteKeyframe: (layerId, kfId) =>
    set((s) => ({
      trackKeyframes: {
        ...s.trackKeyframes,
        [layerId]: (s.trackKeyframes[layerId] || []).filter((kf) => kf.id !== kfId),
      },
    })),

  // ── Prototype Tester & Auto-Router to Main Project ────────────────────────
  showPrototypeTester: false,
  setShowPrototypeTester: (show) => set({ showPrototypeTester: show }),
  prototypes: createInitialPrototypes(),
  selectedPrototypeId: 'proto-beat-markers',
  setSelectedPrototypeId: (id) => set({ selectedPrototypeId: id }),

  updatePrototypeSensitivity: (id, sensitivity) =>
    set((s) => {
      const clamped = Math.max(0.1, Math.min(1.0, sensitivity));
      const compFrames = s.workAreaEndFrame || 300;
      return {
        prototypes: s.prototypes.map((p) => {
          if (p.id !== id) return p;
          let stagedMarkers = p.stagedMarkers;
          let stagedSplits = p.stagedSplits;
          let stagedKeyframes = p.stagedKeyframes;
          let previewSummary = p.previewSummary;

          if (id === 'proto-beat-markers') {
            stagedMarkers = computeBeatMarkersPreview(401, compFrames, clamped);
            previewSummary = `Detected ${stagedMarkers.length} transient audio beat peaks across ${compFrames} frames (Sensitivity ${Math.round(clamped * 100)}%).`;
          } else if (id === 'proto-shot-cut') {
            stagedSplits = computeShotCutPreview('6', '1_DeepSpace_Main.mov', compFrames, clamped);
            stagedMarkers = stagedSplits.map((sp, i) => ({
              id: `proto-cut-m-${i}`,
              frame: sp.frame,
              label: `Cut ${i + 1} (${Math.round(sp.confidence * 100)}%)`,
              color: '#f43f5e',
            }));
            previewSummary = `Identified ${stagedSplits.length} scene boundary cuts for automatic BEE_Layer split (Sensitivity ${Math.round(clamped * 100)}%).`;
          } else if (id === 'proto-speed-ramp') {
            stagedKeyframes = computeSpeedRampKeyframes(clamped);
            previewSummary = `Staged ${stagedKeyframes.length} Easy-Ease Bezier keyframes with ${Math.round(clamped * 100)}% ramp intensity.`;
          }

          const checks = runLocalVerificationChecks(id, stagedMarkers, stagedSplits, stagedKeyframes);
          return {
            ...p,
            sensitivity: clamped,
            stagedMarkers,
            stagedSplits,
            stagedKeyframes,
            previewSummary,
            checks,
            status: p.status === 'routed' ? 'routed' : checks.every((c) => c.passed) ? 'verified' : 'failed',
          };
        }),
      };
    }),

  stageCustomPrototype: (title, aeSymbol, description, markerFrame, keyframeValue) =>
    set((s) => {
      const id = `proto-custom-${Date.now()}`;
      const compFrames = s.workAreaEndFrame || 300;
      const safeFrame = Math.max(1, Math.min(compFrames - 1, Math.round(markerFrame)));
      const stagedMarkers = [
        {
          id: `${id}-m1`,
          frame: safeFrame,
          label: `${title} @ ${safeFrame}f`,
          color: '#38bdf8',
        },
      ];
      const stagedSplits = [
        {
          layerId: String(s.selectedLayerId),
          layerName: s.layers.find((l) => l.id === s.selectedLayerId)?.name || 'Active Layer',
          frame: safeFrame,
          confidence: 0.95,
        },
      ];
      const stagedKeyframes = [
        {
          property: 'Scale',
          frame: safeFrame,
          value: keyframeValue,
          interpolation: 'bezier' as const,
        },
      ];
      const checks = runLocalVerificationChecks(id, stagedMarkers, stagedSplits, stagedKeyframes);
      const customProto: ImplementationPrototype = {
        id,
        title: title.trim() || 'Custom Staged AE Prototype',
        aeSymbol: aeSymbol.trim() || 'Custom_TDB_BEE_Hook',
        aeSourceBinary: 'User Staged Sandbox -> Main Project',
        category: 'Custom',
        description: description.trim() || 'Custom user-staged implementation verified in sandbox before routing.',
        status: checks.every((c) => c.passed) ? 'verified' : 'staged',
        sensitivity: 0.8,
        checks,
        previewSummary: `Staged custom marker & split @ ${safeFrame}f + Scale=${keyframeValue}% on selected layer.`,
        stagedMarkers,
        stagedSplits,
        stagedKeyframes,
      };
      return {
        prototypes: [customProto, ...s.prototypes],
        selectedPrototypeId: id,
      };
    }),

  runPrototypeTests: async (id) => {
    const s = get();
    const target = s.prototypes.find((p) => p.id === id);
    if (!target) return false;

    const localChecks = runLocalVerificationChecks(
      id,
      target.stagedMarkers,
      target.stagedSplits,
      target.stagedKeyframes
    );
    let allPassed = localChecks.every((c) => c.passed);

    // Sync verification telemetry with Flask backend (/api/prototypes/test) if reachable
    try {
      const res = await fetch('/api/prototypes/test', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prototypeId: id,
          payload: {
            fps: s.fps,
            durationFrames: s.workAreaEndFrame || 300,
            stagedMarkers: target.stagedMarkers,
            stagedSplits: target.stagedSplits,
            stagedKeyframes: target.stagedKeyframes,
          },
        }),
      });
      if (res.ok) {
        const data = await res.json();
        if (typeof data.passed === 'boolean') {
          allPassed = allPassed && data.passed;
        }
      }
    } catch {
      // Offline / Vite standalone fallback uses deterministic local C++ bridge checks
    }

    set((state) => ({
      prototypes: state.prototypes.map((p) =>
        p.id === id
          ? {
              ...p,
              checks: localChecks,
              status: p.status === 'routed' ? 'routed' : allPassed ? 'verified' : 'failed',
            }
          : p
      ),
    }));
    return allPassed;
  },

  approveAndRoutePrototype: async (id) => {
    const s = get();
    const proto = s.prototypes.find((p) => p.id === id);
    if (!proto) return false;

    // 1. Always run verification checks before routing to Main Project
    const passed = await get().runPrototypeTests(id);
    if (!passed) return false;

    // 2. Notify backend auto-router (/api/prototypes/approve)
    try {
      await fetch('/api/prototypes/approve', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          prototypeId: proto.id,
          title: proto.title,
          aeModule: proto.aeSourceBinary,
          summary: proto.previewSummary,
          payload: {
            fps: s.fps,
            durationFrames: s.workAreaEndFrame || 300,
            stagedMarkers: proto.stagedMarkers,
            stagedSplits: proto.stagedSplits,
            stagedKeyframes: proto.stagedKeyframes,
          },
        }),
      });
    } catch {
      // Non-blocking if backend is offline
    }

    // 3. Automatically route approved prototype state into the live Main Project!
    set((state) => {
      let nextMarkers = [...state.compMarkers];
      let nextClips = [...state.clips];
      let nextKeyframes = { ...state.trackKeyframes };
      let nextLayers = [...state.layers];
      let nextExpanded = [...state.expandedLayerIds];

      // Route staged markers into Main Project Composition Ruler
      if (proto.stagedMarkers.length > 0) {
        const filtered = nextMarkers.filter((m) => !m.id.startsWith(`routed-${id}-`));
        const routedMarkers: CompMarkerItem[] = proto.stagedMarkers.map((sm, idx) => ({
          id: `routed-${id}-${idx}`,
          frame: sm.frame,
          label: sm.label,
          color: sm.color,
        }));
        nextMarkers = [...filtered, ...routedMarkers].sort((a, b) => a.frame - b.frame);
      }

      // Route AI Shot-Cut splits into BEE_Layer clips on Track 6 (or target layer)
      if (proto.id === 'proto-shot-cut' || proto.stagedSplits.length > 0) {
        const splitFrames = proto.stagedSplits.map((sp) => sp.frame).sort((a, b) => a - b);
        const targetTrackId = proto.id === 'proto-shot-cut' ? 6 : state.selectedLayerId;
        for (const splitFrame of splitFrames) {
          const updatedClips: StudioClip[] = [];
          for (const clip of nextClips) {
            const clipEnd = clip.startFrame + clip.durationFrames;
            if (clip.trackId === targetTrackId && splitFrame > clip.startFrame + 2 && splitFrame < clipEnd - 2) {
              const firstDur = splitFrame - clip.startFrame;
              const secondDur = clip.durationFrames - firstDur;
              updatedClips.push({
                ...clip,
                durationFrames: firstDur,
                outPoint: clip.inPoint + firstDur,
              });
              updatedClips.push({
                ...clip,
                id: `routed-${id}-clip-${splitFrame}-${Math.random().toString(36).slice(2, 6)}`,
                name: `${clip.name} [Cut @${splitFrame}f]`,
                startFrame: splitFrame,
                durationFrames: secondDur,
                inPoint: clip.inPoint + firstDur,
              });
            } else {
              updatedClips.push(clip);
            }
          }
          nextClips = updatedClips;
        }
      }

      // Route Speed-Ramp / Custom TDB Bezier Keyframes into active layer
      if (proto.stagedKeyframes.length > 0) {
        const targetLayerId = state.selectedLayerId || 3;
        const existing = (nextKeyframes[targetLayerId] || []).filter(
          (k) => !k.id.startsWith(`routed-${id}-`)
        );
        const mappedKfs: TrackPropertyKeyframe[] = proto.stagedKeyframes.map((sk, idx) => {
          const propKey =
            sk.property === 'Scale'
              ? 'scale'
              : sk.property === 'Position X'
              ? 'positionX'
              : sk.property === 'Opacity'
              ? 'opacity'
              : 'rotation';
          return {
            id: `routed-${id}-kf-${idx}`,
            layerId: targetLayerId,
            property: propKey,
            frame: sk.frame,
            value: sk.value,
            interp: sk.interpolation === 'bezier' ? 'easyEase' : sk.interpolation,
            influenceIn: 40,
            influenceOut: 40,
            speedIn: 0,
            speedOut: 0,
          };
        });
        nextKeyframes[targetLayerId] = [...existing, ...mappedKfs].sort((a, b) => a.frame - b.frame);
        if (!nextExpanded.includes(targetLayerId)) {
          nextExpanded.push(targetLayerId);
        }
      }

      // Route "Sort Layers by In Point.jsx" into Main Project layer stack
      if (proto.id === 'proto-sort-inpoint') {
        nextLayers = [...nextLayers].sort((a, b) => {
          const minClipA = Math.min(
            ...nextClips.filter((c) => c.trackId === a.id).map((c) => c.startFrame),
            Math.round(a.inPoint * state.fps)
          );
          const minClipB = Math.min(
            ...nextClips.filter((c) => c.trackId === b.id).map((c) => c.startFrame),
            Math.round(b.inPoint * state.fps)
          );
          return minClipA - minClipB;
        });
      }

      // Route "Convert Selected Properties to Markers.jsx" from live selected layer keyframes
      if (proto.id === 'proto-prop-markers') {
        const targetLayerId = state.selectedLayerId || 3;
        const layerKfs = nextKeyframes[targetLayerId] || [];
        const withoutOld = nextMarkers.filter((m) => !m.id.startsWith('routed-proto-prop-markers-'));
        const generated: CompMarkerItem[] = layerKfs.map((kf, idx) => ({
          id: `routed-proto-prop-markers-${idx}`,
          frame: kf.frame,
          label: `${kf.property}=${kf.value}`,
          color: '#f59e0b',
        }));
        nextMarkers = [...withoutOld, ...generated].sort((a, b) => a.frame - b.frame);
      }

      const timestamp = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

      return {
        compMarkers: nextMarkers,
        clips: nextClips,
        trackKeyframes: nextKeyframes,
        layers: nextLayers,
        expandedLayerIds: nextExpanded,
        prototypes: state.prototypes.map((p) =>
          p.id === id
            ? {
                ...p,
                status: 'routed',
                routedAt: `Routed @ ${timestamp}`,
              }
            : p
        ),
      };
    });

    return true;
  },

  rollbackPrototype: (id) => {
    try {
      fetch('/api/prototypes/rollback', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prototypeId: id }),
      }).catch(() => {});
    } catch {
      // ignore offline
    }

    set((state) => ({
      compMarkers: state.compMarkers.filter((m) => !m.id.startsWith(`routed-${id}-`)),
      trackKeyframes: Object.fromEntries(
        Object.entries(state.trackKeyframes).map(([lid, kfs]) => [
          Number(lid),
          kfs.filter((k) => !k.id.startsWith(`routed-${id}-`)),
        ])
      ),
      prototypes: state.prototypes.map((p) =>
        p.id === id
          ? {
              ...p,
              status: 'verified',
              routedAt: undefined,
            }
          : p
      ),
    }));
  },
}));
