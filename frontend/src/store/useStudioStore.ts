import { create } from 'zustand';
import { useLayerPropertyStore } from '@/stores/layerPropertyStore.ts';
import { useWorkspaceStore } from '@/stores/workspaceStore.ts';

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

  // 8 Synchronized Layers
  layers: StudioLayerItem[];
  selectedLayerId: number;
  setSelectedLayerId: (id: number) => void;
  toggleLayerFlag: (id: number, flag: 'visible' | 'solo' | 'locked' | 'is3D') => void;
  setLayerParent: (id: number, parentId: number | null) => void;
  reorderLayers: (fromIndex: number, toIndex: number) => void;
  updateLayerTrim: (id: number, inPoint: number, outPoint: number) => void;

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
  deleteClip: (clipId: string, ripple?: boolean) => void;
  setPlayhead: (frame: number) => void;

  // Accordion Timeline Layers & Inline Keyframe Lanes
  expandedLayerIds: number[];
  toggleLayerExpanded: (layerId: number) => void;
  trackKeyframes: Record<number, TrackPropertyKeyframe[]>;
  toggleKeyframeAtPlayhead: (layerId: number, property: string) => void;
  updateKeyframeFrame: (layerId: number, kfId: string, newFrame: number) => void;
  deleteKeyframe: (layerId: number, kfId: string) => void;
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
    { id: 'kf-3-px-1', layerId: 3, property: 'positionX', frame: 0, value: 0 },
    { id: 'kf-3-px-2', layerId: 3, property: 'positionX', frame: 90, value: 45 },
    { id: 'kf-3-px-3', layerId: 3, property: 'positionX', frame: 180, value: 0 },
    { id: 'kf-3-sc-1', layerId: 3, property: 'scale', frame: 0, value: 80 },
    { id: 'kf-3-sc-2', layerId: 3, property: 'scale', frame: 120, value: 110 },
    { id: 'kf-3-op-1', layerId: 3, property: 'opacity', frame: 0, value: 0 },
    { id: 'kf-3-op-2', layerId: 3, property: 'opacity', frame: 30, value: 100 },
  ],
  4: [
    { id: 'kf-4-rt-1', layerId: 4, property: 'rotation', frame: 0, value: 0 },
    { id: 'kf-4-rt-2', layerId: 4, property: 'rotation', frame: 150, value: 180 },
    { id: 'kf-4-rt-3', layerId: 4, property: 'rotation', frame: 300, value: 360 },
    { id: 'kf-4-sc-1', layerId: 4, property: 'scale', frame: 0, value: 95 },
    { id: 'kf-4-sc-2', layerId: 4, property: 'scale', frame: 150, value: 105 },
  ],
  6: [
    { id: 'kf-6-op-1', layerId: 6, property: 'opacity', frame: 0, value: 100 },
    { id: 'kf-6-sc-1', layerId: 6, property: 'scale', frame: 0, value: 100 },
    { id: 'kf-6-sc-2', layerId: 6, property: 'scale', frame: 240, value: 108 },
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

  toggleLayerFlag: (id, flag) =>
    set((s) => ({
      layers: s.layers.map((l) => (l.id === id ? { ...l, [flag]: !l[flag] } : l)),
    })),

  setLayerParent: (id, parentId) =>
    set((s) => ({
      layers: s.layers.map((l) => (l.id === id ? { ...l, parentId } : l)),
    })),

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
      const newKf: TrackPropertyKeyframe = {
        id: `kf-${layerId}-${property}-${Date.now()}`,
        layerId,
        property,
        frame: currentFrame,
        value: 100,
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

  deleteKeyframe: (layerId, kfId) =>
    set((s) => ({
      trackKeyframes: {
        ...s.trackKeyframes,
        [layerId]: (s.trackKeyframes[layerId] || []).filter((kf) => kf.id !== kfId),
      },
    })),
}));
