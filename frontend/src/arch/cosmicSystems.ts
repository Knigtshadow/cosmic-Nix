/**
 * Cosmic Nix — System / Capability Registry
 * Phase 1 — Application Architecture (AE "Application Architecture" → Cosmic Nix mapping)
 *
 * Maps Adobe After Effects' modular subsystem boundaries (see
 * `D:/AI learn/01 - Inventory/inventory.md` + `D:/AI learn/02 - System Map/`)
 * onto the actual modules/subsystems of the Cosmic Nix web-native editor.
 *
 * This registry is the seed of the AI-readable capability graph (masterplan
 * Phase 45): every subsystem here carries its AE reference, its Cosmic Nix
 * implementation module, and the masterplan phase that owns it.
 */

export type MasterplanPhase =
  | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16
  | 17 | 18 | 19 | 20 | 21 | 22 | 23 | 24 | 25 | 26 | 27 | 28 | 29 | 30
  | 31 | 32 | 33 | 34 | 35 | 36 | 37 | 38 | 39 | 40 | 41 | 42 | 43 | 44 | 45;

/** A Cosmic Nix subsystem + the AE capability it realizes. */
export interface CosmicNixSystem {
  id: string;            // stable machine key
  name: string;          // human label
  aeReference: string;   // AE subsystem/file this maps to (from research)
  cosmicNixModule: string; // source module implementing it
  description: string;
  phase: MasterplanPhase;  // masterplan phase that owns this capability
}

/**
 * Canonical subsystem map. Each entry was inspected against the live Cosmic Nix
 * source tree (frontend/src/...) so the import paths below are real modules.
 */
export const COSMIC_NIX_SYSTEMS: CosmicNixSystem[] = [
  {
    id: 'core',
    name: 'Application Core',
    aeReference: 'After Effects.exe + App framework (lifecycle, workspaces, panels)',
    cosmicNixModule: 'src/App.tsx, src/stores/appStore.ts, src/stores/editor-store.ts, src/stores/editor-machine.ts',
    description: 'Application lifecycle, workspace/panel orchestration, global editor state machine.',
    phase: 1,
  },
  {
    id: 'media-core',
    name: 'Media Core',
    aeReference: 'mc_*.dll + FFmpeg av*.dll (codec pipeline, decode/encode)',
    cosmicNixModule: 'src/media/media-engine.ts',
    description: 'Media ingestion, decoding, transcoding and format handling.',
    phase: 5,
  },
  {
    id: 'ai-ml',
    name: 'AI / Machine Learning',
    aeReference: 'DVA AI/ML stack (49 dva*.dll, ONNX Runtime, OpenVINO, OpenCV)',
    cosmicNixModule: 'src/ai/ai-client.ts, src/ai/ai-panel.ts',
    description: 'AI model registry, local/cloud inference dispatch, AI panel UI.',
    phase: 45,
  },
  {
    id: 'rendering',
    name: 'Rendering Engine',
    aeReference: 'RendererCPU.dll + RendererGPU.dll (dual render paths)',
    cosmicNixModule: 'src/rendering/compositor.ts, src/rendering/shader-pipeline.ts, src/rendering/three-3d.ts, src/rendering/3d-viewport.ts, src/rendering/virtualized-timeline.ts',
    description: 'Unified 2D/3D compositing pipeline with CPU + GPU backends and an animated timeline.',
    phase: 33,
  },
  {
    id: 'color',
    name: 'Color Management',
    aeReference: 'OpenColorIO + ACES 1.2/1.3',
    cosmicNixModule: 'src/rendering/shader-pipeline.ts',
    description: 'Color space conversion, ACES transform chain, view transforms.',
    phase: 23,
  },
  {
    id: 'scene',
    name: 'Scene Graph (USD)',
    aeReference: 'USD plugins (Universal Scene Description)',
    cosmicNixModule: 'src/rendering/3d-viewport.ts, src/rendering/layer-quad.ts',
    description: 'Hierarchical scene representation, layers/quads, spatial transforms.',
    phase: 8,
  },
  {
    id: 'timeline',
    name: 'Timeline & Animation',
    aeReference: 'Timeline panel, keyframe editor, graph editor',
    cosmicNixModule: 'src/react/app.tsx (Timeline), src/engines/keyframeEngine.ts, src/react/react-entry.tsx',
    description: 'Tracks, clips, playhead, keyframes, interpolation, graph editing.',
    phase: 18,
  },
  {
    id: 'interaction',
    name: 'Interaction & Input',
    aeReference: 'Tools system, shortcuts, selection, direct manipulation, mouse/keyboard modifiers',
    cosmicNixModule: 'src/interaction/interact-manager.ts, src/interaction/panel-resize.ts, src/interaction/dnd-timeline.ts, src/interaction/gsap-helpers.ts',
    description: 'Unified pointer/keyboard input, drag/resize, snap, timeline scrubbing.',
    phase: 40,
  },
  {
    id: 'panels',
    name: 'Panels & Extensions',
    aeReference: 'CEP extensions (CEF HTML/JS panels + ExtendScript bridge) + UXP',
    cosmicNixModule: 'src/panels/conform.tsx, src/panels/keyframes.tsx, src/panels/stabilize.tsx, src/panels/storyboard.tsx, src/ui/react-ui.ts',
    description: 'Dockable, tabbed panel system with extension points.',
    phase: 39,
  },
  {
    id: 'scripting',
    name: 'Scripting',
    aeReference: 'ExtendScript (ES3) + commandLineRenderer.jsx',
    cosmicNixModule: 'backend/ (Flask render/automation routes)',
    description: 'Headless CLI/automated render and scripting entry points.',
    phase: 38,
  },
  {
    id: 'metadata',
    name: 'Metadata',
    aeReference: 'XMP metadata system',
    cosmicNixModule: 'src/engines/projectEngine.ts',
    description: 'Project/asset metadata, relinking, dependency tracking, persistence.',
    phase: 4,
  },
  {
    id: 'presets',
    name: 'Presets',
    aeReference: '623 animation presets (.ffx)',
    cosmicNixModule: 'src/ai/ai-client.ts',
    description: 'Effect/animation preset registry and application.',
    phase: 28,
  },
];

/** Capabilities exposed by the system (the AI-ready graph leaves). */
export const COSMIC_NIX_CAPABILITIES = COSMIC_NIX_SYSTEMS.map((s) => s.id);

/** Lookup a subsystem by id. */
export const getSystem = (id: string): CosmicNixSystem | undefined =>
  COSMIC_NIX_SYSTEMS.find((s) => s.id === id);

/** Ordered capability list for AI/automation consumers (Phase 45). */
export const COSMIC_NIX_CAPABILITY_GRAPH = COSMIC_NIX_SYSTEMS.map((s) => ({
  id: s.id,
  name: s.name,
  phase: s.phase,
  module: s.cosmicNixModule,
}));
