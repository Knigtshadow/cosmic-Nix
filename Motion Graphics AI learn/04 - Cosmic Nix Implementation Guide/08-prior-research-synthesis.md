# 08 — Prior Research Synthesis (D:/AI projects/AI learn/)

> Bridging document between the **old research corpus** (`D:/AI projects/AI learn/`, 40 folders + `Roadmap/`, ~262 files) and the **new knowledge base** (`Motion Graphics AI learn/`, 15-phase roadmap in `04-implementation-roadmap.md`). Purpose: decide, folder by folder and topic by topic, what is worth carrying forward into the current React/TypeScript implementation plan — and what is dead weight.

---

## 1. Folder Inventory

| # | Folder | Files | What it covers |
|---|--------|------:|----------------|
| 1 | `01 - Inventory/` | 3 | AE 2026 install footprint: 438+ DLLs with naming taxonomy (`mc_*`, `dva*`, `av*`, GPU*), 224 effects, CEP/UXP hosting, ExtendScript runtime notes |
| 2 | `02 - System Map/` | 4 | Startup/preferences/global configuration; `system-map.md` (63 KB) is the deepest raw AE architecture dump in the corpus |
| 3 | `03 - Behavior/` | 4 | Full AE v26.2 behavior research: 3D layers, 3D rendering, general layer/property behavior, expressions |
| 4 | `03 - Behavior Research/` | 2 | Earlier pass over the same ground + a condensed summary (timeline/layer/property behavior) |
| 5 | `04 - Creative Studio Architecture/` | 7 | Target app architecture: `architecture.md`, `data-model.md`, engine/UI separation doctrine, project panel, text layer, text animation |
| 6 | `05 - Timeline/` | 9 | **Richest folder.** `timeline-data-model.md`, `timeline-specification.md` (35 KB, 19 components), `timeline-engine.md`, `timeline-api.md`, UI, tests, markers/labels |
| 7 | `06 - Effects System/` | 4 | AE effect architecture (15 categories), blending/compositing modes, track mattes, effect render order |
| 8 | `06 - Timeline Implementation/` | 4 | Vanilla-JS implementation plan for the old 1,266-line `app.js`, testing report, timeline editing research |
| 9 | `07 - Audio Waveform Display/` | 3 | Canvas-2D waveform rendering inside `app.js` with mock/procedural peaks and PNG serialize |
| 10 | `08 - Keyframe Animation Engine/` | 11 | **Largest folder.** `keyframe-engine.js` (540 lines), `keyframe-editor.js` graph editor, README, plus easing/motion-curves, graph-editor, mask-vector, shape-layer, shape-operator research |
| 11 | `08 - Transform System/` | 1 | One-page `phase13-spec.md`: `TransformGroup` TS schema + ops |
| 12 | `09 - Mask System/` | 1 | One-page `phase14-spec.md`: `Mask` TS schema + ops |
| 13 | `09 - Undo Redo System/` | 5 | `undo-engine.js` (650 lines), undo research, layer architecture research, preview-caching research, verify script |
| 14 | `10 - Project Save Load System/` | 5 | `project-engine.js` (581 lines), project research, property-system research, phase3/phase10 specs |
| 15 | `11 - Audio System/` | 4 | `audio-engine.js` (655 lines, real Web Audio: AudioContext, decodeAudioData, GainNode, StereoPanner), spec + verify |
| 16 | `12 - Media Asset System/` | 6 | `media-engine.js` (680 lines: import, thumbnails, missing/relink, proxies), `media-research.md` (29 KB), specs, verify |
| 17 | `13 - AI/` | 3 | `AI-engine.js` (790 lines: model registry, chat/complete/summarize/transcribe dispatch), AI research + spec |
| 18 | `13 - Layer Switches Modes & Visibility/` | 4 | 31 KB research (3D/guide/adjustment switches, quality modes) with a 43-line stub engine |
| 19 | `14 - Export Rendering/` | 5 | `rendering-engine.js` (537 lines, Canvas-2D + `MediaRecorder`), render spec, export/encoding research, render-queue research |
| 20 | `15 - Scripting Automation/` | 4 | ExtendScript/CEP/UXP/ScriptUI research (15 KB) with a 50-line *stub* engine that only simulates execution |
| 21 | `15 - UI UX/` | 4 | `canvas-panel.js` (1,063 lines, node-graph canvas), `assets-panel.js`, `ui-engine.js`, spec against the moodboard design |
| 22 | `16 - UI Architecture/` | 4 | AE workspace/panel/docking research (16 KB) + stub engine |
| 23 | `17 - Tools Shortcuts/` | 4 | Tools/shortcut registry research (21 KB) + stub engine |
| 24 | `18 - Search Navigation/` | 4 | Panel search, find, isolate mode, deep nested-comp search research (21 KB) + stub |
| 25 | `19 - Undo Redo/` | 4 | Command-pattern `UndoManager` (53 lines, redo/undo closures), research, spec, verify |
| 26 | `20 - Performance/` | 4 | Mercury GPU, RAM/cache allocation, undo levels, multiprocessing research (24 KB) + stub |
| 27 | `21 - Accessibility/` | 4 | WCAG conformance, keyboard-shortcut editor, input modalities research (18 KB) + stub |
| 28 | `22 - AI Integration/` | 4 | Agent/capability-graph/MCP/natural-language→JSX research (32 KB) + stub engine |
| 29 | `24 - Shape Layer System/` | 1 | Shape group/shape/property tree and data model (2.9 KB) |
| 30 | `25 - Shape Operators & Procedural Graphics/` | 1 | Repeater, Trim Paths, Merge Paths (boolean modes), Offset Paths, Pucker & Bloat (3 KB) |
| 31 | `26 - Text & Typography System/` | 1 | Text document model, character/paragraph properties, style ranges (3 KB) |
| 32 | `27 - Text Animation & Selectors/` | 1 | Animators + Range/Expression/Wiggly/Noise/Type selectors with data models (3.1 KB) |
| 33 | `28 - Masks Effects & Processing Order/` | 4 | `masks-effects-engine.js` (61-line `MaskEngine`), 23 KB render-order research (masks→effects→styles→transform, track mattes, collapse), spec |
| 34 | `30 - Expressions Debugging & Performance/` | 4 | Expression error UX, Expression Debugger, bake-to-keyframes, perf cost research (22 KB) + stub |
| 35 | `32 - 3D Layers & Coordinate Systems/` | 1 | World/local/parent/view/screen coordinate spaces, material options (2.9 KB) |
| 36 | `33 - Audio System/` | 1 | Audio layer types (stereo/5.1), volume/pan/pitch ranges, audio effect catalog (2.2 KB) |
| 37 | `33 - Cameras Lights & 3D Rendering/` | 1 | Camera (1-node/2-node, DOF, aperture, bokeh) and light types + properties (4.9 KB) |
| 38 | `34 - Preview & Caching/` | 1 | Fast Previews ladder (Off→Adaptive→Draft→Fast Draft→Wireframe), RAM vs disk cache (8.9 KB) |
| 39 | `45 - Final Integration/` | 1 | System integration matrix + named design patterns (command/observer/strategy/decorator) (3.9 KB) |
| 40 | `Roadmap/` | 6 | The Hermes autonomous-execution handoff package: P00–P23 detailed roadmap, fullstack instructions, execution prompts |
| — | Root files | 7 | `IDEA.md` (45-phase AE curriculum), `Final plan.md`, `MASTER_PLAN.md`, `RESEARCH_PROGRESS.md`, `RESEARCH_STATUS.md`, `TARGET-CONTRACT.md`, launch prompt |

**Structural note.** The corpus contains **two generations**. Generation A (folders 01–15) was written against the *vanilla-JS* single-file app (`frontend/app.js`, ~1,266 lines) and produced both specs and runnable engines. Generation B (folders 13b–45) is AE behavior research for the same target, mostly prose plus tiny stub "engines". Generation A's specs are generally better; generation B's research is generally broader.

---

## 2. What Was Actually Designed (Technical Folders)

### Keyframe animation engine (`08/`)
- **Data model:** a `track` = ordered `keyframes[]`; each keyframe carries `time`, `value`, `interpolation` (linear/hold/bezier), and easing handles; tracks serialize/deserialize to JSON.
- **Engine architecture:** single global `KeyframeEngine` object with pure functions — no framework, no DOM. Interpolation primitives: `lerp`, `cubicBezier(p0..p3,t)`, `easeIn/easeOut/easeInOut`, `exponential`, `hold`; evaluation via `getValueAtTime(keyframes, time)` + `getVelocityAtTime` (for speed graphs).
- **Algorithms:** bezier curve point/tangent evaluation, binary-ish keyframe search (`findKeyframeIndex`, `findClosestKeyframe` for snapping), keyframe CRUD (add/remove/move/duplicate/select/clear).
- **UI:** `keyframe-editor.js` — canvas graph editor with time↔X and value↔Y coordinate converters, diamond keyframe glyphs color-coded by interpolation type, draggable tangent handles, plus a smaller curve/easing editor. Explicitly canvas + dark theme (`#0b0c10`), so it is *layout-independent*.
- **Directly reusable:** the interpolation function set and the `getValueAtTime`/velocity contract are stack-neutral and lift cleanly into `keyframeEngine.ts`. The graph editor is a UI prototype only.

### Timeline data model (`05/`, `D:/AI projects/AI learn/04 - Creative Studio Architecture/data-model.md`)
- **Data model:** full TypeScript `Project → Folder → Footage → Comp → Layer → TransformGroup/effects/masks` graph, with `BlendMode` enum (19 modes, numerically keyed), `InterpolationType` (`linear|hold|bezier|roving`), `LayerType` (`av|solid|null|text|shape|camera|light|guide`), `MediaType`, and a `FRAME_RATES` constant table. `BaseLayer` carries `inPoint/outPoint/startTime`, `parentId`, `guideLayer`, `label` 1–16, and a `comment` field for JSON metadata (mirroring AE).
- **Engine design:** `timeline-engine.md` defines the engine/UI boundary — engine owns property evaluation, interpolation, parent transform hierarchy, snapping, undo history; UI, file I/O, media decode and audio are *not* engine concerns. Architecture diagram shows UI → Engine API → Domain layer.
- **Algorithms:** work-area/in-out math, snapping (frames/keyframes/markers), parent-child transform composition, frame-accurate CTI positioning.
- **Directly reusable:** the entire `timeline-data-model.md` and `D:/AI projects/AI learn/04 - Creative Studio Architecture/data-model.md` type set is the single most valuable artifact in the corpus and maps almost 1:1 onto the new KB's store/schema layer.

### Effects system (`06/`, `28/`)
- **Model:** non-destructive effect = `{ id, name, type, category, parameters, layerId }` with a `Preset` wrapper (`phase11-spec.md`); 15 AE categories catalogued (Generate, Color Correction, Distort, Noise, Blur & Sharpen, Stylize, Transition, Text, Channel, Keying, Matte, Simulation, Utility, Expression Controls, Layer Styles).
- **Processing order (the key finding):** layer source → masks → effects (top→bottom) → layer styles → transform. Plus mask stacking order, track mattes (alpha/luma), adjustment layers, collapse-transformations render order.
- **Engine:** `masks-effects-engine.js` is a 61-line `MaskEngine` holding per-layer mask/effect arrays and a configurable `renderOrder` pipeline builder — a skeleton, not an implementation.
- **Directly reusable:** the render-order rules and the mask-matting taxonomy feed the new Phase 2 declarative effect format and per-effect masks; the JS engine is not reusable.

### Shape layer system (`24/`, `25/`, `08/shape-*`)
- **Model:** `ShapeLayer {shapes, transform}`, `Group {shapes, transform, collapsed}`, `Shape {type, properties, children}`, `MergePath {mode}`, `Fill`, `Stroke`.
- **Operators:** Repeater (copies + per-copy transform + blend), Trim Paths (start/end/offset %), Merge Paths (Merge/Add/Subtract/Intersect/Exclude booleans), Offset Paths (±distance, round/bevel/miter joins), Pucker & Bloat (−100…+100 %).
- **Directly reusable:** the group-tree model and the operator parameter sets are a ready checklist for a procedural-graphics pass; no code to reuse.

### Text & typography + text animation (`26/`, `27/`, `04/text-*`)
- **Model:** text document (characters, paragraphs, style ranges); character properties (font family/style/size, fill, stroke, tracking, leading, baseline shift); paragraph properties (alignment, spacing, indent, margins, auto-size/leading).
- **Animators:** per-animator property sets (Source Text, Character Value, Position, Scale, Rotation, Opacity…) modulated by **selectors** — Range (`start/end/offset/smoothness/basedOn`), Expression (returns 0–100 % influence), Wiggly (`amount/frequency/seed`), Noise, Type. Data models given for all five.
- **Directly reusable:** the selector abstraction (especially Range + Expression) is the strongest conceptual asset here; the rest is a feature checklist.

### Export / rendering (`14/`)
- **Engine:** `RenderingEngine` module with settings/jobs/cache/worker state; frame queue with `FRAME_READY`/`JOB_COMPLETE`/`JOB_FAILED` messages; export by compositing frames to a canvas and recording with `MediaRecorder`, PNG export via `canvas.toDataURL`; a `FrameEvaluation` quality-scaling API, `CacheManager`, `OutputManager`, render-queue UI spec, and resolution/quality presets.
- **Supporting research:** `export-encoding-research.md`, `render-queue-research.md` (multi-frame, background render, queue semantics).
- **Directly reusable:** the job/queue state machine and quality-preset table are useful design references. `MediaRecorder` browser export is **superseded** — the new KB's `05-browser-export-technology.md` specifies WebCodecs + FFmpeg/NVENC, which is the right path.

### Scripting automation (`15/`)
- Research covers ExtendScript (ES3 + `File`/`Folder`/`app` DOM), ScriptUI, CEP vs UXP, the object model (`app → project → items → layers → properties`), ESTK debugging, CLI `afterfx.exe -r script.jsx`.
- **Engine:** a 50-line stub whose `runScript()` literally sets `status = 'complete'` without executing anything. Nothing reusable but the research.

### AI engine (`13/`, `22/`)
- `AI-engine.js`: model registry (LLaMA 3 8B/70B, Mistral, Whisper, GPT/Claude/Gemini entries with size, quantization, capability lists), model selection heuristic by prompt, and `chat`/`complete`/`summarize`/`transcribe` methods.
- `D:/AI projects/AI learn/22 - AI Integration/ai-research.md`: the genuinely forward-looking document — MCP server for AE, natural-language→ExtendScript, composition-aware chat, **capability graph** as machine-readable app state, agent workflow (health → create comp → layers → keyframes → expressions → effects → frame capture → iterate), prompts, editorial planning, DAIS asset standard, JSON/XML comp export, REST API.
- **Directly reusable:** the capability-graph concept and the agent loop outline map well onto the new KB's Phase 11 template/data-driven rendering; the engine itself is a dispatch shell with no transport.

### Undo / redo (`09/`, `19/`)
- Two independent designs. `09/undo-engine.js`: 650-line global `UndoEngine` with `maxUndoLevels: 100`, action IDs/timestamps, push/undo/redo stacks, `clearRedoOnNewAction`. `19/undo-engine.js`: 53-line `UndoManager` using **command objects with `redoFn`/`undoFn` closures** and a pointer index.
- **Directly reusable:** the command-pattern version is the correct shape for a zustand app; the 650-line version is the shape to avoid.

### Masks (`09 - Mask System/`, `28/`)
- `phase14-spec.md`: `Mask { type:'path', points:[x,y][], feather, expanded }` with add/remove/setFeather/setExpanded ops. Note it predates the later mask taxonomy (feather falloff, opacity, expansion modes, mask blends) that `28/` and the new KB Phase 2 both carry.

---

## 3. Reuse Assessment

| Topic | Verdict | Reasoning / required rework |
|---|---|---|
| Timeline + comp/layer **data model** (`05/`, `D:/AI projects/AI learn/04 - Creative Studio Architecture/data-model.md`) | **REUSE AS-IS** | Plain TypeScript interfaces, zero framework coupling; drop straight into `stores/` + `projectEngine.ts`. Only change: adapt to the new KB's JSON-document/SQLite persistence model. |
| Engine/UI separation doctrine (`D:/AI projects/AI learn/04 - Creative Studio Architecture/engine-ui-separation.md`) | **REUSE AS-IS** | Matches the new architecture plan's invariants almost word for word; cite it as the origin of the rule. |
| Keyframe **interpolation functions** + `getValueAtTime`/velocity contract (`08/keyframe-engine.js`) | **REUSE WITH REWORK** | Port the ~15 pure functions verbatim into `keyframeEngine.ts`, then add: bezier *temporal* easing with in/out handles (current code only does cubic point interpolation), roving keyframes, and float-time caching for expressions. |
| Keyframe **graph editor UI** (`08/keyframe-editor.js`) | **REUSE WITH REWORK** | Canvas drawing and coordinate converters are stack-neutral and worth keeping as a React `<canvas>` component; replace the imperative global-state wiring with props/stores, and the color scheme with the design tokens. |
| Effects **catalog + render-order rules** (`06/`, `28/`) | **REUSE WITH REWORK** | Keep the 15-category taxonomy and the masks→effects→styles→transform order as the spec; re-express as the new KB's declarative `{ id, category, params[], glsl }` format with GPU shaders instead of CPU-side JS. |
| Mask **model** (`09 - Mask System/phase14-spec`) | **REUSE WITH REWORK** | Schema is fine but thin; extend with feather falloff, opacity, expansion mode and the per-effect mask shapes required by new Phase 2. |
| Shape layer **model + operators** (`24/`, `25/`) | **REUSE WITH REWORK** | Model and operator parameter sets are a solid checklist; needs a GPU/vector renderer design (path tessellation, trim-path geometry) that the corpus never produced. |
| Text **animator/selector** model (`27/`, `04/text-animation`) | **REUSE WITH REWORK** | The Range/Expression selector abstraction is directly usable; needs per-character geometry (glyph layout + per-char transform) which does not exist yet. |
| Audio **engine** (`11/audio-engine.js`) | **REUSE WITH REWORK** | The Web Audio wiring (AudioContext, `decodeAudioData`, `createBufferSource` + GainNode + StereoPanner, ramped volume/pan) is genuinely correct code. Wrap as a typed module and extend to buses/sends/insert plugins per new Phase 9. |
| Media **engine** (`12/media-engine.js`) | **REUSE WITH REWORK** | Registry shape (add/list/findMissing/relink/setProxy/stats) is sound; must move file probing to the Flask backend (`/api/media/probe`) and become UI-agnostic. |
| **Undo/redo** (`19/undo-engine.js`) | **REUSE WITH REWORK** | Command pattern with `redoFn`/`undoFn` is the right primitive; rework = express commands as zustand store mutations, add a DB journal for reload survival (new Phase 8). |
| Node-graph canvas (`15 - UI UX/canvas-panel.js`) | **REUSE WITH REWORK** | 1,063 lines of node/edge/pan/zoom/wire drawing — useful as interaction reference for new Phase 5's `NodeGraphCanvas.tsx`, but it has no execution engine behind it. |
| Render **queue / job state machine** (`14/`) | **REUSE WITH REWORK** | Job lifecycle and quality presets are reusable as design; the `MediaRecorder` export path is not. |
| Preferences/startup research (`02/`) | **REUSE WITH REWORK** | Forward-compatible prefs merge with clamping is a good pattern; write it as a zustand store, not a DOM-coupled object. |
| **AI capability graph / agent loop** (`D:/AI projects/AI learn/22 - AI Integration/ai-research.md`) | **REUSE AS-IS (concept)** | The capability-graph-as-machine-readable-state idea is the most reusable *idea* in the corpus and directly serves new Phase 11. |
| AE behavior research: 3D, cameras/lights, preview/caching, search, tools, accessibility, performance (`32/`, `33a/`, `33b/`, `34/`, `18/`, `17/`, `21/`, `20/`) | **REUSE AS-IS (reference)** | Pure AE feature documentation with no code attached; keep as a feature checklist, consult when those phases come up. No rework cost. |
| **Vanilla-JS engines** (`06 - Timeline Implementation/`, `07 - Audio Waveform Display/`, `15 - UI UX/components/*.js`) | **STALE** | Written against `frontend/app.js`, which `TARGET-CONTRACT.md` proves is a dead file with zero references. The React/TS rewrite made all of it invisible to the user. Read for intent, never for code. |
| `AI-engine.js` (`13 - AI/`) | **STALE** | A browser-side model registry + simulated dispatch; incompatible with a Flask backend, local-model, or MCP-based design. |
| `scripting-engine.js` (`15 - Scripting Automation/`) | **STALE / DISCARD** | A stub that fakes success. Misleading if treated as an implementation. |
| `09/undo-engine.js` (650-line version) | **SUPERSEDED** | Replaced by the cleaner command-pattern `19/undo-engine.js`, and ultimately by the zustand `undoStore` in new Phase 8. |
| Whole-corpus **roadmap + phase plan** (`Roadmap/`, `Final plan.md`, `MASTER_PLAN.md`, `RESEARCH_PROGRESS.md`) | **SUPERSEDED by the new KB** | The 45-phase AE-learning curriculum and the P00–P23 Hermes execution roadmap are learning-program artifacts. The new `03-architecture-plan.md` + `04-implementation-roadmap.md` is grounded in the real ~56K-LOC codebase and is now the plan of record. |
| Short per-phase `phaseN-spec.md` stubs (`08 - Transform System/`, `09 - Mask System/`, `06 - Effects System/`) | **SUPERSEDED** | One-page schemas whose content is already absorbed into `timeline-data-model.md` and the new architecture plan. |

---

## 4. Mapping: Prior Research → New Roadmap Phases

| Prior-research topic (folder) | New roadmap phase(s) | Contribution |
|---|---|---|
| Timeline/comp/layer data model (`05/`, `D:/AI projects/AI learn/04 - Creative Studio Architecture/data-model.md`) | **Phase 8 — Persistence** (JSON documents in SQLite); underpins 5, 6, 9 | The canonical type set for stores and the project document |
| Engine/UI separation (`D:/AI projects/AI learn/04 - Creative Studio Architecture/engine-ui-separation.md`) | **Phase 5 — Node graph engine**; architecture plan §6 invariants | The boundary rule engines-vs-React |
| Keyframe interpolation + graph editor (`08/`) | **Phase 1 — Expression engine v1** (same engine module: `keyframeEngine.ts`) | Interpolation primitives, velocity/speed-graph contract, graph-editor interaction design |
| Expressions + expression debugging (`03 - Behavior/expression-research`, `30/`) | **Phase 1 — Expression engine v1** | AE expression API surface (`time`, `wiggle`, `loopOut`, `valueAtTime`) and error/bake-to-keyframes behavior |
| Effects catalog + render order (`06/`, `28/`) | **Phase 2 — Effect library foundation** | Category taxonomy, stacking order, preset model |
| Mask model + matting taxonomy (`09 - Mask System/`, `28/`) | **Phase 2** (per-effect masks: ellipse/rect/polygon, feather, invert) | Mask schema and matting rules |
| Timeline editing verbs research (`06 - Timeline Implementation/`) | **Phase 6 — Editing completeness** | Insert/overwrite/lift/extract/ripple/roll/slip/slide semantics + undo command list |
| Undo/redo engines (`09/`, `19/`) | **Phase 8 — Persistence** (store snapshots + DB journal) | Command pattern primitive |
| Audio engine + audio system research (`11/`, `33 - Audio System/`) | **Phase 9 — Audio mixing** (buses, mixer strips, Web Audio graph, loudnorm) | Working Web Audio node wiring; effect/bus catalog |
| Media engine (`12/`) | **Phase 6** (per-clip conform), **Phase 13** (proxy cache) | Footage/interpretation/proxy/relink model |
| Rendering engine + render queue research (`14/`) | **Phase 7 — Render pipeline upgrade** (smart rendering, NVENC, presets, job queue) | Queue/job lifecycle, quality presets, segment-analysis idea |
| Browser export via `MediaRecorder` (`14/`) | **Phase 7** — but replaced by `05-browser-export-technology.md` (WebCodecs) | Historical only; do not port |
| Preview & caching research (`34/`) | **Phase 13 — Performance & smart cache** | The degrade ladder and cache-tier taxonomy |
| Performance/GPU research (`20/`) | **Phase 13**; **Phase 15** (VRAM/FBO budget) | Mercury-style multiprocessing → worker pool; VRAM discipline |
| 3D layers, cameras, lights (`32/`, `33 - Cameras Lights/`) | **Phase 15 — Advanced compositing** (3D depth pipeline) | Coordinate-space and material-option spec |
| Shape layers + operators (`24/`, `25/`, `08/shape-*`) | **No dedicated phase** — fits Phase 2/Phase 5 as procedural generation | Group-tree model + operator parameters; flagged as an unfilled gap |
| Text & typography, text animators/selectors (`26/`, `27/`) | **No dedicated phase** — implicit in **Phase 11 — Template system** (title templates) | Animator/selector model; the largest uncovered area |
| Scripting/automation research (`15/`) | **Phase 11 — Template system** (data payloads, `.cnxgt`) and **Phase 12 — Interchange** | Sandboxed-scripting requirements; JSX/ExtendScript as the behavior reference |
| AI engine + AI integration/capability graph (`13/`, `22/`) | **Phase 11 — Template system** (systems write control payloads); **Phase 12** (captions via whisper.cpp) | Capability-graph concept, agent workflow, prompts |
| UI architecture / workspaces / tools / search / accessibility (`16/`, `17/`, `18/`, `21/`) | **No phase** — cross-cutting polish (P4) | Feature checklist only |
| Final integration patterns (`45/`) | Architecture plan §1 principles | Named design patterns (command/observer/strategy) already in use |
| `Roadmap/` package, `Final plan.md`, `MASTER_PLAN.md` | Superseded by `03`/`04` in this KB | Governance history only |

---

## 5. Conclusion

**What the prior research contributes.** Three things the new KB does not have. First, a **complete, framework-neutral TypeScript data model** for project/comp/layer/transform/footage (`D:/AI projects/AI learn/05 - Timeline/timeline-data-model.md` + `D:/AI projects/AI learn/04 - Creative Studio Architecture/data-model.md`) — the highest-value artifact in the corpus and a direct drop-in for the store and persistence layers of Phases 5, 6, 8. Second, a set of **stack-neutral algorithm implementations** that are already correct: keyframe interpolation and value/velocity evaluation, the Web Audio playback graph in `audio-engine.js`, the media registry in `media-engine.js`, and the command-pattern undo manager. Third, **AE behavioral ground truth** at a depth the new KB does not attempt — render order (masks → effects → styles → transform), track mattes, collapse transformations, the Fast Previews ladder, shape operators, text animators/selectors, camera and light models. That documentation should be treated as the reference spec whenever a roadmap phase needs to know *what a professional editor does*, rather than re-deriving it.

**What should be ignored.** Everything targeting `frontend/app.js`: the timeline implementation plan in `06 - Timeline Implementation/`, the waveform renderer in `07 - Audio Waveform Display/`, and the whole of `15 - UI UX/components/*.js`. `TARGET-CONTRACT.md` in the same corpus already declares that file dead — code written there cannot reach the user, so reading it as an implementation reference is a trap. Likewise discard `scripting-engine.js` (a stub that reports success without executing) and treat `13 - AI/AI-engine.js` as a design sketch, not code. The 650-line `09/undo-engine.js` is superseded by its own 53-line successor. Most importantly, the corpus's **governance layer** — the 45-phase AE learning curriculum, the P00–P23 Hermes execution roadmap, and the master/final plans — is superseded by `03-cosmic-nix-architecture-plan.md` and `04-implementation-roadmap.md`, which are grounded in the actual ~56K-LOC React/TypeScript codebase. Use the old corpus for *what to build and how it should behave*; use the new KB for *where it lands and in what order*.

**Two gaps worth noting.** The corpus researched shape layers (`24/`, `25/`) and text animation (`26/`, `27/`) in detail, but the 15-phase roadmap has no dedicated phase for either — they surface only implicitly inside Phase 2 and Phase 11. Both are motion-graphics differentiators; if they matter to the product, they need their own phase inserted before Phase 11.
