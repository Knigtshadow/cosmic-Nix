# UI_MIGRATION_AUDIT.md

**Project:** Cosmic Nix — full-stack video-editing application
**Repo:** `D:/AI projects/Applications/Cosmic_Nix` (branch `p00-baseline-reconstruction`, HEAD `60fd942`)
**Design reference:** `Cosmic-nix-update1.html` (93,448 B, 1,272 lines) — *authoritative, per user directive*
**Date:** 2026-10-05
**Mode:** READ-ONLY AUDIT — no application files modified
**Status:** AUDIT COMPLETE — 1 architectural blocker + 1 open decision (Tauri) require human input

---

## 0. Executive summary

Five findings change the shape of the migration. Four are good news; one is a blocker.

| # | Finding | Impact |
|---|---|---|
| 1 | **`/` serves a hybrid page.** The static mock app (2,645 lines, 82 element IDs, 3 inline vanilla-JS blocks) is the page shell, and `<div id="react-root">` + `/vite/main.js` is appended at the very bottom. Both render. | **BLOCKER** — React cannot be the single live frontend until the static shell is retired |
| 2 | **`Cosmic-nix-update1.html` is already a React app** — `<div id="root">` + 960 lines of in-browser Babel JSX. It is not a static mockup. | The "reconstruct in React" task is a **port**, not a rewrite |
| 3 | **The Cosmos workspace is already ~95% ported.** `cosmic/CosmicWorkspace.tsx` (560 L) has all 5 nodes, ports, gradient wires, elastic bezier, Layers Hub, Astral Inspector, and the full per-layer-type property model. | Small delta, mostly visual |
| 4 | **`frontend/src/styles.css` already carries the design's full CSS** — `.phoenix-panel`, `.phoenix-node`, `.property-port`, `.wire-line`+`pulseWire`, `.ae-track-row`, `.ae-clip-bar`×8, `.ae-playhead`, `.astral-starry-drawer`, `.anim-3d-*`×4, `.mini-waveform`, `.cosmos-node-*`. | The theme layer is done |
| 5 | **Tauri does not exist in this repository.** No `src-tauri/`, no `tauri.conf.json`, no `Cargo.toml`, no `*.rs`, no `@tauri-apps/*` dependency. `cargo` and `rustc` are not installed. Only two npm scripts (`tauri`, `tauri:build`) point at a binary that is not present. | **OPEN DECISION** — the directive's "existing Tauri architecture" does not exist |

**Net:** the React/TS side is far closer to the design than expected. The real work is
(a) retiring the static shell from `/`, and (b) filling a modest visual/interaction delta.

---

## 1. Design reference inventory — `Cosmic-nix-update1.html`

### 1.1 Nature of the file

```
Cosmic-nix-update1.html
├── <head>
│   ├── CDN: react@18, react-dom@18, @babel/standalone, tailwindcss, three.js r128
│   │        + Font Awesome 6.4.0        ← 6 external references (see §1.5)
│   ├── <script> lines 24–47   — tailwind.config (phoenix palette)
│   └── <style>  lines 49–306  — the complete design stylesheet (257 lines)
└── <body>
    ├── <div id="root"></div>
    └── <script type="text/babel"> lines 311–1271 — the entire application (960 lines of JSX)
```

It is a **React 18 application compiled in the browser by Babel standalone**. Confirmed:
`ReactDOM.createRoot(document.getElementById('root'))` at line 1269.

### 1.2 Component tree (extracted from the JSX)

```
App
├── state: workspace | isTransitioning | isPlaying | currentTime | duration | zoom
│          showLayersModal | selectedLayerId | showAstralProps | activeTabPanel
│          layoutState {binWidth, propsWidth, timelineHeight}
│          layersList[8] | effectsList[5] | layerProperties{8 types} | nodes{5} | connections
├── <header>            — brand · Cosmos|Crimson toggle · Layer badge · Render Suite
├── Cosmos workspace
│   ├── <canvas #cosmos-canvas>      — three.js starfield, 15,000 points, additive, mouse-parallax
│   ├── Layers Hub bubble + modal    — 8 layers, select-to-focus
│   ├── Astral Inspector tab + drawer (w-80, slide, 2 tabs: Properties | Effects)
│   │   └── renderPropertiesUI() — 8 layer-type property panels (see §1.4)
│   ├── <svg.wire-svg>               — per-connection <linearGradient> + elastic bezier + live wire
│   └── 5 nodes: Video Source | SFX Audio | Typography Layer | Shape Generator | 3D Camera
│       each: header (colour-coded 3px top border) + property rows w/ input/output ports
└── Crimson workspace
    ├── Project Bin (resizable w)  · resize-handle-h
    ├── Program Monitor (flex-1)   — 3D text preview + transport (timecode/play/step) · resize-handle-h
    ├── Properties/Effects panel (resizable w)
    ├── resize-handle-v
    └── Timeline (resizable h)     — layer list (360px) + ruler + clip bars + playhead
```

### 1.3 Design tokens (from `<style>` + tailwind.config)

| Token | Value |
|---|---|
| `phoenix.bg` | `#0d0f12` |
| `phoenix.panel` | `#15181e` |
| `phoenix.border` | `#242933` |
| `phoenix.hover` | `#1e232d` |
| `phoenix.accent` | `#6366f1` |
| `phoenix.highlight` | `#38bdf8` |
| `phoenix.text` / `muted` | `#f1f5f9` / `#94a3b8` |
| Node colours | media `#38bdf8` · audio `#4ade80` · text `#a78bfa` · shape `#facc15` · camera `#2dd4bf` |
| Fonts | Inter (UI) · JetBrains Mono (timecode/numeric) |
| Glass | `.phoenix-panel` rgba(21,24,30,.92) blur(16px) · `.phoenix-node` rgba(17,19,24,.85) blur(20px/24px) |
| Astral drawer | linear-gradient 135° rgba(13,15,22,.96)→rgba(10,12,18,.98), blur(24px), 0.4s cubic-bezier(0.16,1,0.3,1) |

### 1.4 Property panels — 8 layer types (the densest part of the design)

| Layer type | Sections | Controls |
|---|---|---|
| `text` | Source & Style · Typography · Appearance · Transform & 3D | text, font, blend, size, tracking, leading, baseline, fill, stroke, stroke-width, opacity, posX/Y, scale, rotation, skew, extrude, 3D animator (5 presets) |
| `camera` | Lens · Depth of Field · Transform | focal, zoom, AoV, iris shape, aperture, blur level, focus distance, PoI X/Y/Z |
| `shape` | Geometry · Appearance · Transform | shape type, W, H, size, points, inner radius, roundness, fill, stroke, stroke-width, posX/Y, scale, rotation, opacity |
| `light` | Light Settings | light type, colour, intensity, cone angle, falloff |
| `adjustment` | Color Grading (Lumetri) · Filters | exposure, contrast, saturation, tint, blur |
| `video` | Playback · Basic Correction | speed, time stretch, LUT/grade, brightness, contrast |
| `audio` | Audio Levels · Parametric EQ | gain, pan, EQ low/mid/high |
| `null` | Transform (Control) | posX/Y/Z, scale |

Reusable primitives in the design: `PropSlider`, `PropColor`, `PropSelect`, `PropSection`.

### 1.5 Offline status of the reference

The reference loads **6 external resources** (react, react-dom, babel, tailwind, three.js, font-awesome).
The **vendored counterparts already exist** in `backend/static/vite/vendor/`
(`react.production.min.js`, `react-dom.production.min.js`, `babel.min.js`, `tailwind.min.js`,
`three.min.js`, `fontawesome/`, `fonts/`). The sibling file `Cosmic Nix.html` is the same design
with those 6 references already rewritten to `/vite/vendor/*` — i.e. **the offline conversion of
this exact design has already been done once** and can be reused verbatim.

### 1.6 Design behaviours to preserve

| Behaviour | Where in design |
|---|---|
| Node drag (mouse) | `handleNodeMouseDown` / `handleNodeMouseMove`, `draggingNode` ref |
| Port wiring | `startWiringFrom` / `finishWiringTo`; output→input only, dedup, self-connection rejected |
| Live wire preview | dashed animated path, gradient white↔node colour |
| Elastic bezier | `drawElasticWire` — `tensionX = max(dx*0.5, 50)`, `droop = dx*0.15` |
| Panel resizing | `layoutState` + `isDraggingDivider` (bin/props/timeline), clamped min/max |
| Workspace transition | 300 ms fade-out → swap → 50 ms fade-in |
| Playback | `setInterval` 33 ms, wraps at duration |
| Timecode | `formatTimecode(sec)` → `M:SS:FF` at 30 fps |
| Starfield | 15,000 points, mouse-parallax coupled to camera focal length, `fov = 75*(50/focal)` |
| 3D text animators | `zSpaceFlyIn` · `kineticWave3D` · `flipSpin3D` · `matrixDepthDrop` |
| 3D text render | font, tracking→em, `-webkit-text-stroke`, opacity, posX/Y+baseline offset |

---

## 2. Current React application inventory

### 2.1 Build chain

```
frontend/index.html  (179,437 B, 2,642 lines — the design's static page shell + <div id="react-root">)
        │
        ├── frontend/src/main.tsx    → createRoot(#react-root) → App
        ├── frontend/src/app.tsx     → CosmicApp + side-effect imports of every engine module
        └── frontend/src/components/CosmicApp.tsx
                ├── header (brand · Cosmos/Crimson · Layer badge · Render Suite)
                ├── <CosmicWorkspace/>   (cosmic)
                └── <CrimsonWorkspace/>  (crimson)
        │
        ▼  vite.config.ts  base:'/vite/', outDir:'../backend/static/vite', emptyOutDir:false
backend/static/vite/  { main.js 440 KB, main.css 54 KB, react-vendor.js, three-vendor.js, vendor/ }
        ▼
backend/server.py  @app.route('/')  →  send_from_directory(DESIGN_FILE_DIR/'vite', 'index.html')
```

- **TypeScript:** `npx tsc --noEmit` → **exit 0, clean**.
- **Tests:** `e2e/workspace.spec.ts` (13 Playwright tests) + `src/test/{api-client,undoStore}.test.ts` (vitest).
- **Build artifacts** are current (2026-10-04 23:19).

### 2.2 Source inventory — 21,021 lines TS/TSX

| Area | Files |
|---|---|
| **Stores (Zustand + XState)** | `appStore` 462 · `undoStore` 340 · `timelineStore` 331 · `workspaceStore` 191 · `propertyStore` 188 · `editor-store` 173 · `preferencesStore` 135 · `selectionStore` 65 · `editor-machine` (XState) |
| **Engines** | `projectEngine` 487 · `keyframeEngine` 400 · `waveformEngine` 300 · `mediaEngine` 212 · `compEngine` 160 · `folderEngine` 139 |
| **Rendering** | `three-3d` 476 · `compositor` 399 · `shader-pipeline` 253 · `layer-quad` 104 · `effects/effect-chain` 95 · `virtualized-timeline` 93 · `proxy-cache` 69 · `3d-viewport` 67 |
| **Interaction** | `gsap-helpers` 207 · `interact-manager` 200 · `dnd-timeline` 200 · `panel-resize` 102 |
| **API / AI** | `api/api-client.ts` 1,986 · `api/client.ts` 113 · `ai/ai-client.ts` 157 · `ai/ai-panel.ts` 168 |
| **Media** | `media/media-engine.ts` 677 |
| **UI primitives** | `ui/shadcn-primitives.ts` 243 · `ui/react-ui.ts` 163 |
| **cosmic/** | `CosmicWorkspace` 560 · `CosmicNode` 173 · `StarfieldCanvas` 157 · `NodeGraphCanvas` 109 · `CompNode` 99 · `LumetriNode` 82 · `PreviewNode` 71 · `MediaNode` · `TransformNode` · `FloatingAIPrompt` |
| **crimson/** | `MediaLibrary` 563 · `LayerPanel` 487 · `ContextualInspector` 474 · `CompositionPanel` 428 · `RenderQueue` 391 · `ProjectManager` 371 · `TimelineShell` 280 · `AudioMixer` 277 · `EffectsPanel` 225 · `CrimsonWorkspace` 138 · `InspectorPanel` 136 · `ProjectPanel` 107 · `PreviewPanel` 84 |
| **top-level components** | `AppShell` 932 · `Timeline` 322 · `EffectControls` 234 · `RecoveryPrompt` 145 · `TopBar` 123 · `Inspector` 89 · `ProjectPanel` 87 · `ExportModal` 74 · `TransformPreview` 73 · `Stabilize` · `TabSelector` · `AIPanel` · `Icon` |
| **panels/** | `conform.tsx` · `keyframes.tsx` · `stabilize.tsx` · `storyboard.tsx` |

### 2.3 CSS / theme

- `src/styles.css` (405 L) — **already contains the design's stylesheet**: verified present are
  `.phoenix-panel`, `.phoenix-node`, `.property-port`(.input/.output), `.wire-svg`, `.wire-line`+`pulseWire`,
  `.ae-track-row`(.selected), `.ae-clip-bar` (+8 type variants + `.selected`), `.ae-playhead`,
  `.resize-handle-h/v`, `.floating-layers-bubble`, `.astral-starry-drawer`, `.cosmos-node`(+5),
  `.mini-waveform`+`eqPlay`, `.anim-3d-*`×4 + their keyframes.
- `src/styles/variables.css` (4,137 B) — a **second, different** token set (`--bg-primary #111111`,
  `--accent-blue #60A5FA`) used by the `crimson/*` panels. **Two competing palettes coexist.**
- `tailwind.config.js` — defines the `phoenix.*` palette correctly.
- **Gap:** the codebase uses arbitrary Tailwind values (`bg-[#0d0f12]`, `text-[#94a3b8]`) rather than
  the configured `phoenix-*` utility names the design uses. Cosmetic, but it means the design's
  class names will not resolve if pasted verbatim.

---

## 3. THE BLOCKER — `/` serves a hybrid page

```
backend/static/vite/index.html   (2,645 lines)
├── lines 1–2640   the static "Video Editor AI - Pro Studio" app
│                  82 element IDs, 3 inline <script> blocks of vanilla JS
│                  (timeline, panels, node wiring, modals)
├── line 2641      </script>
├── line 2644      <div id="react-root"></div>
└── line 811       <script type="module" src="/vite/main.js">   ← the React bundle
```

`frontend/index.html` is the source of this file; `vite build` injects the three asset tags
(`modulepreload` ×2 + `main.css`) and `main.js`. Everything else is the hand-maintained static app.

**Consequence:** the page served at `http://localhost:5000/` is the **static mock app with the React
app appended underneath it**. Both are live. The directive's requirement —

> "React + TypeScript must become the single live frontend source of truth"

— **is not currently satisfied**, and cannot be satisfied without removing the static shell.

This is precisely the class of change the directive's §15 reserves for human sign-off, because the
static shell's 3 inline scripts contain working behaviour (timeline, node wiring, panels) that the
React app may or may not already cover. Blindly deleting 2,640 lines risks silent capability loss.

---

## 4. Design → React mapping

Legend: **REUSE** = exists, needs only restyle/wiring · **EXTEND** = exists, needs new capability · **NEW** = must be created

| # | Design element | Target React component | Status | Notes |
|---|---|---|---|---|
| 1 | App shell + header | `components/CosmicApp.tsx` (122 L) | **REUSE** | Same structure, same copy. Cosmetic deltas only. |
| 2 | Cosmos/Crimson toggle | `CosmicApp` + `workspaceStore` | **REUSE** | Identical logic; store persists the choice. |
| 3 | Starfield (15k points) | `cosmic/StarfieldCanvas.tsx` (157 L) | **EXTEND** | Verify count/parallax/focal coupling match. |
| 4 | 5 node types + headers | `cosmic/CosmicNode.tsx` (173 L) | **REUSE** | Colour-coded top borders present. |
| 5 | Property rows + ports | `cosmic/CosmicWorkspace` | **REUSE** | All 5 nodes, all ports, correct rows. |
| 6 | Gradient + elastic wires | `cosmic/CosmicWorkspace` | **REUSE** | `drawElasticWire`, `pulseWire` present. |
| 7 | Wiring interaction | `cosmic/CosmicWorkspace` | **REUSE** | output→input, dedup, self-reject — matches. |
| 8 | Layers Hub bubble+modal | `cosmic/CosmicWorkspace` | **REUSE** | 8 layers, select-to-focus. |
| 9 | Astral Inspector drawer | `cosmic/CosmicWorkspace` | **REUSE** | Slide + 2 tabs present. |
| 10 | **8 layer-type property panels** | `cosmic/CosmicWorkspace` | **EXTEND** | Only `text` is fully rendered; the other 7 types fall through to a placeholder. Design defines all 8. |
| 11 | `PropSlider/Color/Select/Section` | `ui/` | **NEW** | Extract as shared primitives. |
| 12 | Crimson: Project Bin | `crimson/ProjectManager` (371 L) | **REUSE** | Already richer than the design. |
| 13 | Crimson: Program Monitor | `crimson/PreviewPanel` (84 L) | **EXTEND** | Design shows live 3D-text + transport + timecode; current shows a placeholder `<img>` + `{currentFrame}/3600`. |
| 14 | Crimson: Props/Effects panel | `crimson/InspectorPanel`/`ContextualInspector` | **REUSE** | Present. |
| 15 | Crimson: Timeline | `crimson/TimelineShell` (280 L) | **REUSE** | 4 tabs, layer rows, clip bars, playhead. |
| 16 | Panel resize (bin/props/timeline) | `interaction/panel-resize.ts` (102 L) | **EXTEND** | Design's `layoutState` clamps; current panels use fixed `style={{width:'280px'}}`. |
| 17 | Timecode `M:SS:FF` | `workspaceStore.frameToTimecode` | **REUSE** | Exists, and is FPS-aware (design hardcodes 30). |
| 18 | Playback loop | `workspaceStore` + `timelineStore` | **REUSE** | Store-based, better than the design's `setInterval`. |
| 19 | 3D text animators ×4 | `styles.css` | **REUSE** | All 4 keyframes present. |
| 20 | Offline vendoring | `backend/static/vite/vendor/` | **REUSE** | Already done for this exact design in `Cosmic Nix.html`. |

**Summary:** 16 of 20 map to existing React code. Only 1 item is genuinely new (shared property
primitives) and 3 need extending (7 missing property panels, preview monitor, resize clamping).

---

## 5. Subsystem audit (directive §2/§4)

### 5.1 Backend — 38 modules, ~30,000 lines

| Module group | Files |
|---|---|
| Core | `server.py` 6,438 L / 227 KB · `database.py` 657 L · `config.py` 238 L |
| Systems 1–25 | `system1_project_mgr` … `system25_self_improvement` (project, media, timeline, compositor, effects, colour, audio, transitions, text, graph editor, render, playback, UI config, project format, performance, testing, speech, GPU, presets, templates, knowledge graph, pattern recognition, trend analysis, suggestion engine, self-improvement) |
| Engines | `effects_engine` 768 L · `render_engine` 451 L · `ml_engine` 409 L |
| After Effects | `ae_integration` 1,590 L · `ae_render_pipeline` 864 L |
| Verification | `test_api.py` · `verify_integration.py` |

### 5.2 API surface

- **`server.py`** — 80+ REST routes: `/api/video/*`, `/api/project/*`, `/api/composition/*`,
  `/api/asset/*`, plus `/`, `/design`, `/uploads`, `/thumbnails`, `/renders`.
- **`ae_integration.py`** — 36 routes under `/api/ae/*` (capabilities, status, render queue/execute/CLI,
  JSX generation, models, shaders, effects, CEP/UXP manifests, VR, scripts, import, comp properties).

### 5.3 Database

- **SQLite** via `sqlite3` (`check_same_thread=False`, `row_factory=sqlite3.Row`).
- **12 tables:** `projects`, `tracks`, `clips`, `transitions`, `effects`, `keyframes`, `markers`,
  `render_jobs`, `ml_results`, `thumbnails`, `system_settings`, `project_versions`.
- PostgreSQL migration path preserved in the schema layer (per `ARCHITECTURE_CONTRACTS.md`).

### 5.4 Media / rendering

| Capability | Status |
|---|---|
| **ffmpeg** | ✅ **installed & on PATH** — `n9.0.1-11-ge47273f4d9-20260831` |
| **ffprobe** | ✅ **installed & on PATH** — same build |
| ffmpeg integration | `render_engine.py` (`FFMPEG_PATH='ffmpeg'`), `system11_render.py`, `server.py` (metadata, thumbnails) |
| **aerender.exe** | ⚠️ wired (`ae_integration.py`, `ae_render_pipeline.py`) — **requires a local AE install**; *optional dependency* |
| ONNX Runtime | referenced by `ml_engine.py` — *optional dependency* |
| Whisper / speech | `system17_speech.py` — *optional dependency* |
| WebGL / three.js / WebCodecs | `rendering/` (compositor, shader-pipeline, three-3d, layer-quad, proxy-cache) |

> Per directive §12: aerender/ONNX/Whisper are **OPTIONAL DEPENDENCY UNAVAILABLE**, not **BROKEN**.

### 5.5 Tauri — **NOT PRESENT**

| Check | Result |
|---|---|
| `src-tauri/` directory | ❌ none |
| `tauri.conf.json` | ❌ none |
| `Cargo.toml` / `*.rs` | ❌ none |
| `@tauri-apps/*` in any `package.json` | ❌ none |
| `cargo` / `rustc` on PATH | ❌ not installed |
| `package.json` scripts `"tauri"`, `"tauri:build"` | ⚠️ present, but point at a missing binary |

The repository is a **browser app served by Flask**. "The existing Tauri architecture" does not exist.

### 5.6 Sync-script overwrite risk (directive §9) — **already fixed**

| Script | Writes | React source at risk? |
|---|---|---|
| `sync_design.py` | `backend/static/index.html`, `backend/static/Cosmic-nix-update1-12.html` | ✅ **No** — commit `60fd942` explicitly removed `vite/index.html` from `TARGETS`, with a comment explaining why |
| `restore_design.py` | 6 roots incl. `backend/static/vite/index.html` | ⚠️ **still lists it** — this is the one remaining path that can clobber the build artifact |
| `update_frontend_design.py` | `backend/static/index.html` | ✅ No |
| `watch_sync.py` | delegates to `sync_design.py` | ✅ No |

**Action:** `restore_design.py` needs the same treatment `sync_design.py` already received.

### 5.7 Offline rule

| Root | External refs |
|---|---|
| `Cosmic-nix-update1.html` (reference) | ❌ 6 CDN refs (by design — it is the un-vendored reference) |
| `Cosmic Nix.html` | ✅ none — same design, vendored |
| `backend/static/{index,Cosmic-nix-update1-12/13/14}.html` | ✅ none |
| `frontend/index.html` | ✅ none — **already vendored** (uses `/vite/vendor/*`) |

---

## 6. Dead / redundant code (directive: "remove only after dependency verification")

| Item | Size | Verified unreferenced? | Verdict |
|---|---|---|---|
| `frontend/js/` | empty | yes | safe to remove |
| `frontend/static/` | empty | yes | safe to remove |
| `frontend/index.html.bak` | 182 KB | yes (no references) | safe to remove |
| `frontend/verify-page.cjs` | 1.7 KB | no references found | candidate |
| `frontend/test_media.mts` | 3.5 KB | no references found | candidate |
| `frontend/_vite.log`, `vite.log` | small | n/a | logs |
| `src/components/CrimsonWorkspace.tsx` (top level) | — | **not** imported (`CosmicApp` imports `crimson/CrimsonWorkspace.tsx`) | candidate — **verify the top-level file is not the one used** |
| `backend/static/vite/index.html` static shell | 2,640 L | **BLOCKER, not dead** — it is what `/` serves | needs decision, not deletion |

**Note:** the earlier worktree investigation reported `app_old.ts` (1,888 L), `react/app.tsx` (1,100 L)
and `frontend/static/index.html` as duplicates. In the **main repo** these files are **not present** —
they exist only in the stale `.worktrees/Bug_Fixes` checkout. Only `src/react/app.tsx` remains and it
**is** referenced (by `arch/cosmicSystems.ts`).

---

## 7. Recommended migration plan

| Phase | Work | Risk |
|---|---|---|
| **0** | Resolve the two open decisions (§8) | — |
| **1** | Extract shared primitives: `PropSection`, `PropSlider`, `PropColor`, `PropSelect` from the design's inline components | Low |
| **2** | Port the **7 missing layer-type property panels** into the Astral Inspector (design §1.4) | Low |
| **3** | Port the **Program Monitor** live 3D-text preview + transport + timecode | Low |
| **4** | Add design-clamped resize to Crimson's three panels (`layoutState` equivalent) | Low |
| **5** | Reconcile the two palettes (`phoenix.*` Tailwind config vs `--accent-*` variables) | Low |
| **6** | Verify starfield parity (15k points, parallax, focal coupling) | Low |
| **7** | **Retire the static shell from `/`** — decide what the React app must absorb first | **HIGH — needs sign-off** |
| **8** | Harden `restore_design.py` to stop writing `vite/index.html` | Low |
| **9** | Delete verified-dead files | Low |
| **10** | Build → `tsc` → Playwright → backend tests → visual + functional validation reports | — |

---

## 8. Open decisions requiring human input

### 8.1 The static shell at `/` (BLOCKER)
`/` currently serves the 2,640-line static mock **plus** the React app. To make React the single
source of truth, the static shell must go — but its 3 inline scripts contain behaviour that must be
confirmed as covered by React first. Options: (a) inventory the static JS and port any gaps, then
strip it; (b) strip it now and treat React as authoritative; (c) leave it and only restyle React.

### 8.2 Tauri (OPEN DECISION)
The directive says "reconstruct in the existing React + TypeScript + Vite + **Tauri** architecture",
but Tauri is not present and Rust is not installed. Options: (a) proceed web-only (Flask-served) and
treat Tauri as a later phase; (b) scaffold Tauri now (requires installing the Rust toolchain).

---

## 9. Files inspected (read-only)

**Design:** `Cosmic-nix-update1.html` (complete), `Cosmic Nix.html` (diff), `backend/static/vite/index.html`,
`frontend/index.html`
**Frontend:** `package.json`, `vite.config.ts`, `tsconfig.json`, `tailwind.config.js`, `playwright.config.ts`,
`vitest.config.ts`, `e2e/workspace.spec.ts`, `src/{main.tsx,app.tsx,styles.css}`, `src/styles/variables.css`,
`src/components/{CosmicApp.tsx,AppShell.tsx}`, `src/components/cosmic/*`, `src/components/crimson/*`,
`src/stores/workspaceStore.ts`, full `src/` inventory
**Backend:** `server.py` (routes), `database.py` (schema), `config.py`, `render_engine.py`, `ae_integration.py`,
`ae_render_pipeline.py`, all `system*.py` inventory
**Scripts:** `sync_design.py`, `restore_design.py`, `update_frontend_design.py`, `watch_sync.py`
**Docs:** `ARCHITECTURE_CONTRACTS.md`, `BLOCKERS_AND_LIMITATIONS.md`, `FEATURE_REGISTRY.md`, `MIGRATION_PLAN.md`

**Nothing was modified. Nothing was deleted. No build was run.**
