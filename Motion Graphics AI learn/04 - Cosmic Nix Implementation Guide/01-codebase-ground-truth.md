# 01 — Cosmic Nix Codebase Ground Truth

*Verified by direct repo inspection, October 2026. Branch `p00-baseline-reconstruction`. ~56,000 lines across frontend TS/TSX + backend Python (55,998 verified: 21,144 TS/TSX + 34,854 Python, excluding node_modules/__pycache__).*

This is the honest inventory of what exists **today** — the baseline every recommendation in this KB is measured against.

---

## 1. Frontend (React 18 + TypeScript + Vite)

### Rendering engine (the core — WebGL compositor)

| File | Role |
|------|------|
| `rendering/compositor.ts` | Layer compositor — composites layers into a frame |
| `rendering/shader-pipeline.ts` | WebGL fragment-shader chain for effects |
| `rendering/effect-chain.ts` | Effect graph execution order (which effect runs on which layer) |
| `rendering/effects/` | Effect shader implementations |
| `rendering/layer-quad.ts` | Quad geometry for drawing layers |
| `rendering/3d-viewport.ts` | 3D layer viewport (perspective camera) |
| `rendering/three-3d.ts` | Three.js integration for 3D layers/cameras/lights |
| `rendering/proxy-cache.ts` | Proxy caching for preview performance |
| `rendering/virtualized-timeline.ts` | Timeline virtualization (only render visible rows) |
| `rendering/types.ts` | Render data types |

**Assessment:** the compositor core exists — shader pipeline, effect chain, layer quads, 3D viewport, proxy cache. This is the AE-equivalent "render engine" and the single most valuable asset in the project. Everything else is scaffolding around it.

### Engines (logic layer)

| File | Role | AE equivalent |
|------|------|---------------|
| `engines/compEngine.ts` | Composition logic | CompItem / comp tree |
| `engines/keyframeEngine.ts` | Keyframe animation + interpolation | Keyframe interpolator / expression time |
| `engines/mediaEngine.ts` + `media/media-engine.ts` | Media asset handling | Footage import |
| `engines/projectEngine.ts` | Project model | Project file (.aep analog) |
| `engines/waveformEngine.ts` | Audio waveform display | Audio waveform |
| `engines/folderEngine.ts` | Folder/asset organization | Project panel bins |

### Stores (state — Zustand)

`appStore`, `editor-store` + `editor-machine` (state machine), `timelineStore`, `propertyStore`, `selectionStore`, `undoStore`, `preferencesStore`, `workspaceStore`

**Assessment:** the state architecture is complete. Timeline, properties, undo/redo, selection, workspace — the AE "document model" exists in structured form.

### UI panels

Two workspace themes exist: **Cosmic** (node-graph style: `components/cosmic/` — NodeGraphCanvas, MediaNode, LumetriNode, TransformNode, PreviewNode, CompNode, StarfieldCanvas, FloatingAIPrompt) and **Crimson** (classic panels: LayerPanel, EffectsPanel, TimelineShell, InspectorPanel, RenderQueue, AudioMixer, CompositionPanel, MediaLibrary, ProjectManager). Plus shared: `Timeline.tsx`, `EffectControls.tsx`, `ExportModal.tsx`, `Stabilize.tsx`, `TransformPreview.tsx`, panels for `conform`, `keyframes`, `stabilize`, `storyboard`.

**Assessment:** Cosmic workspace is a *node-graph editor* (Resolve/Fusion paradigm!) and Crimson is a *panel editor* (AE/Premiere paradigm). The project already spans both UI philosophies.

### Interaction layer

`interaction/dnd-timeline.ts` (drag & drop timeline), `interaction/gsap-helpers.ts`, `interaction/interact-manager.ts`, `interaction/panel-resize.ts`

### AI layer

`ai/ai-client.ts`, `ai/ai-panel.ts`, `components/AIPanel.tsx`, `components/cosmic/FloatingAIPrompt.tsx`

---

## 2. Backend (Python Flask)

### Core

| File | Role |
|------|------|
| `server.py` | Flask app — serves `backend/static/` at web root (`static_url_path=''`) |
| `config.py` | Config incl. `DESIGN_FILE_DIR` — `/` serves `Cosmic-nix-update1-12.html` |
| `database.py` | SQLite layer (`projects.db`) |
| `render_engine.py` | FFmpeg render engine |
| `effects_engine.py` | Effect processing |
| `ae_integration.py` | AE integration (aerender bridge) |
| `ae_render_pipeline.py` | AE render pipeline |
| `ml_engine.py` | ML/AI engine |

### Systems 1–25 (numbered feature modules)

Project mgr (1), asset registry (2a), media import (2), timeline (3), … graph editor (10), render (11), playback (12), UI config (13), project format (14), performance (15), testing (16), speech (17), GPU acceleration (18), effect presets (19), project templates (20), knowledge graph (21), pattern recognition (22), trend analysis (23), suggestion engine (24), self-improvement (25).

**Assessment:** the backend is a feature-complete skeleton — project, timeline, render, GPU acceleration, and a deep AI stack (21–25) already exist as modules. `ae_integration.py` + `ae_render_pipeline.py` are the bridge to real AE for professional renders.

---

## 3. Where the KB research plugs in

| Gap observed in codebase today | What the research fills |
|--------------------------------|--------------------------|
| Compositor exists, but which effects does it implement? | `01 - After Effects/02-effects-and-plugins-catalog.md` — the full AE catalog (383 plugins, 272 shader libraries) as a checklist; `02 - Premiere Pro/03-effects-color-audio.md` (Premiere Lumetri); `03 - DaVinci Resolve/03-color-page-and-color-science.md` (Resolve ACES pipeline) |
| `keyframeEngine.ts` exists — is its interpolation model complete? | `01 - After Effects/04-expressions-motion-graphics.md` — AE's expression engine as the spec for easing, loopOut, wiggle, valueAtTime |
| No visible **node graph execution** in frontend rendering (Cosmic UI is node-shaped but effects run layer-chained) | `03 - DaVinci Resolve/02-fusion-page-and-node-compositing.md` — the Merge node/Apply Mode semantics; decides whether Cosmic Nix should adopt Resolve's node model for effects |
| No color-management layer (no ACES/color space transform) | `03 - DaVinci Resolve/03-color-page-and-color-science.md` — RCM/ACES pipeline; `01 - After Effects` shader ref has the ACEOptRGBtoRGB 3-stage kernels |
| `projectEngine.ts` — what format? | `01 - After Effects/05-file-formats-and-interchange.md` (.aep internals), `02 - Premiere Pro` (.prproj XML schema) — decide Cosmic Nix's native project format |
| Export modal exists — codec parity? | `01 - After Effects/05-file-formats-and-interchange.md` + `02 - Premiere Pro/04-export-render-pipeline.md` + `03 - DaVinci Resolve/04-fairlight-and-deliver.md` — the codec/export matrix to implement against |
| Scripting/automation: none in the web editor | `01 - After Effects/03-scripting-and-automation.md`, `02 - Premiere Pro/05-scripting-and-integration-playbook.md`, `03 - DaVinci Resolve/05-scripting-and-integration-playbook.md` — the ExtendScript/Resolve API patterns to port into a sandboxed JS/Lua-like scripting layer |

---

## 4. Hardware envelope (constrains every recommendation)

- **RTX 5050 8GB VRAM** — WebGL2 texture budget: keep preview under ~4K, proxies at 1080p or lower, free VRAM promptly (see the `local-ai-gpu-memory` skill's approach)
- **16GB system RAM** — never decode full video into memory; work by file path (user preference, recorded in profile)
- **i7-14600HX** — 14 cores; FFmpeg render workers can parallelize but must respect 16GB RAM
