# Project Architecture Baseline

**Project:** Cosmic Nix — AI Video Editor (web-native, Flask-served)  
**Branch:** `p00-baseline-reconstruction` · HEAD `60fd942`  
**Audit date:** 2026-10-05  
**Mode:** READ-ONLY AUDIT — no application files modified  

---

## 1. Executive Summary

Cosmic Nix is a **local-first, browser-served video editing application**. The entire stack runs on `127.0.0.1` via a Python Flask backend that serves a React + TypeScript frontend, backed by SQLite, FFmpeg, and optional After Effects / ONNX Runtime / Whisper integrations.

**Key architectural fact:** Despite Tauri scripts in `package.json`, there is **no Tauri/Rust layer** in the repository. The application is a **browser app served by Flask** — it runs in a browser window, not a Tauri desktop shell.

---

## 2. Layer Stack

```
┌─────────────────────────────────────────────────────────────┐
│  Browser Window (Chromium/Chrome)                            │
│  User interacts at http://127.0.0.1:5000/                    │
├─────────────────────────────────────────────────────────────┤
│  FRONTEND LAYER (browser)                                    │
│  React + TypeScript + Vite                                   │
│  - frontend/           → source (21,021 lines TS/TSX)        │
│  - backend/static/vite/ → build output (served at /)         │
│  - backend/static/vite/vendor/ → vendored runtime libs       │
│  - frontend/index.html → design shell (2,642 L, source)      │
├─────────────────────────────────────────────────────────────┤
│  API LAYER (localhost:5000)                                  │
│  Flask REST API (339 routes: 303 in server.py + 36 in AE)    │
│  - backend/server.py (6,438 lines)  ← single-file monolith  │
│  - backend/system1-25_*.py (25 subsystems)                   │
│  - backend/ae_integration.py (1,590 L) + ae_render_pipeline  │
│  - backend/render_engine.py, ml_engine.py, effects_engine.py │
├─────────────────────────────────────────────────────────────┤
│  DATA & MEDIA LAYER                                          │
│  SQLite: backend/projects.db (12 tables)                     │
│  Media: uploads/, demo_test/, renders/ (runtime dirs)        │
│  Models: backend/models/onnx/ (optional, downloaded on demand)│
│  FFmpeg/ffprobe: system PATH (installed & available)         │
│  AE: E:/Adobe Apps/Adobe After Effects 2026/ (optional)       │
└─────────────────────────────────────────────────────────────┘
```

---

## 3. Data Flow

### 3.1. Application boot sequence

```
1. User opens http://127.0.0.1:5000/ in browser
2. Flask serves backend/static/vite/index.html (Vite build artifact)
3. Browser loads /vite/main.js (440KB) + vendor chunks from /vite/vendor/*
4. React mounts at <div id="react-root"> (line 2640 of frontend/index.html)
5. React app (src/main.tsx → src/app.tsx → CosmicApp) initializes
6. Side-effect imports load: rendering/, ai/, interaction/, media/, react/react-entry
7. react-entry.tsx populates window.__COSMIC_*__ globals (system registry)
8. User interacts → React calls fetch() → Flask API → SQLite/FFmpeg/ONNX
```

### 3.2. Media data flow (paths, not memory)

**Video files are referenced by file path, never loaded into browser memory:**

```
User selects file
  → <input type="file"> → FormData → POST /api/media/upload
  → File saved to: backend/uploads/ (runtime, .gitignore'd)
  
Playback:
  → <video src="http://127.0.0.1:5000/uploads/<filename>">
  → Browser streams directly from filesystem path
  → No full file loaded into JS heap
  
Thumbnails:
  → FFmpeg extracts frame → backend/thumbnails/<name>.jpg
  → <img src="http://127.0.0.1:5000/thumbnails/<name>.jpg">
  
Render output:
  → FFmpeg composites frames → backend/renders/<output>.mp4
  → <a href="http://127.0.0.1:5000/renders/<output>.mp4">Download
```

### 3.3. API communication

- **Base URL:** `http://127.0.0.1:5000` (hardcoded in `frontend/src/api/api-client.ts`, 1,986 lines)
- **Protocol:** HTTP/JSON
- **Auth:** None (local-only app)
- **Transport:** `fetch()` with async/await, `ApiError` class for errors
- **WebSocket:** Not used — all REST polling
- **Total API routes:** 339 (303 in `server.py`, 36 in `ae_integration.py`)

---

## 4. Technology Stack

### 4.1. Frontend

| Technology | Version | Source |
|---|---|---|
| React | 19.3.0 | `frontend/package.json` p17 |
| React DOM | 19.3.0 | `frontend/package.json` p18 |
| TypeScript | 5.6.0 | `frontend/package.json` p29 |
| Vite | 6.0.0 | `frontend/vite.config.ts` |
| Tailwind CSS | 4.0.0 | `frontend/tailwind.config.js` |
| Three.js | 0.160.0 | `frontend/package.json` p26 |
| Zustand | 4.5.2 | `frontend/package.json` p28 |
| XState | 5.17.0 | `frontend/package.json` p28 |
| GSAP | 3.12.5 | `frontend/package.json` p22 |
| interact.js | 1.10.2 | `frontend/package.json` p23 |
| dnd-kit | 6.1.0 / 8.0.0 | `frontend/package.json` p18-19 |
| React Router | 7.18.4 | `frontend/package.json` p25 |
| Vitest | 5.0.3 | `frontend/package.json` p30 |
| Playwright | 1.63.0 | `frontend/package.json` p31 |

### 4.2. Backend

| Technology | Version | Source |
|---|---|---|
| Python | 3.12.10 | `BLOCKERS_AND_LIMITATIONS.md` p85 |
| Flask | 3.0.0 | `requirements.txt` |
| SQLite | stdlib `sqlite3` | `backend/database.py` |
| FFmpeg | n9.0.1-11 | system PATH (verified) |
| ONNX Runtime | 1.16.0 | `requirements.txt` (optional dep) |
| NumPy | 1.24.0 | `requirements.txt` |
| Werkzeug | 3.0.0 | `requirements.txt` |
| ffmpeg-python | 0.2.0 | `requirements.txt` |

**Optional (not installed, gracefully degraded):**
- After Effects (`aerender.exe`) — `backend/ae_integration.py`
- Whisper — `backend/system17_speech.py`
- PyTorch — `backend/ml_engine.py`
- CUDA/cuDNN — `backend/system18_gpu_acceleration.py`

### 4.3. Desktop target

| Target | Status | Source |
|---|---|---|
| Tauri | **NOT PRESENT** | No `src-tauri/`, no `Cargo.toml`, no `*.rs`, no Rust toolchain |
| Electron | **NOT PRESENT** | No `electron/` directory |
| Web only | **ACTIVE** | Flask-served browser app at `127.0.0.1:5000` |

`frontend/package.json` has scripts `tauri` and `tauri:build` (lines 13-14), but they point at a binary that is not installed. No `@tauri-apps/*` dependency exists in any `package.json`.

---

## 5. System Architecture

### 5.1. Backend module structure (38 Python files)

The backend follows a **25-system architecture** pattern, with `server.py` as the monolith entry point.

| Files | Role |
|---|---|
| `backend/server.py` (6,438 L) | Flask app, 303 routes, startup entry |
| `backend/config.py` (238 L) | All paths, server settings, logging |
| `backend/database.py` (657 L) | SQLite wrapper (12 tables) |
| `backend/render_engine.py` (451 L) | FFmpeg rendering pipeline, 27 render presets |
| `backend/ml_engine.py` (409 L) | AI/ML inference (ONNX Runtime) |
| `backend/effects_engine.py` (768 L) | Effects registry & definitions |
| `backend/system1_*` … `system25_*` | 25 subsystem modules + 4 sub-systems (29 files) |
| `backend/ae_integration.py` (1,590 L) | AE capabilities, render queue, JSX generation (36 routes) |
| `backend/ae_render_pipeline.py` (864 L) | JSX builder + aerender.exe execution wrapper |
| `backend/updater/*.py` | Auto-update pipeline (analysis → apply) |

### 5.2. API surface (339 total routes)

**`server.py` — 303 routes:**
- 7 static file routes (`/`, `/design`, `/uploads/`, `/thumbnails/`, `/renders/`, `/demo_test/`, `/api/health`)
- 296 REST API routes under `/api/`

| API Group | Route prefix | Count | System module |
|---|---|---|---|
| Project management | `/api/project/<id>` | 35 | system1_project_mgr |
| Learning/self-improvement | `/api/learning/` | 25 | system25_self_improvement |
| Timeline | `/api/timeline/` | 20 | system3_timeline |
| Composition | `/api/composition/` | 14 | system4a_composition |
| Compositor | `/api/compositor/` | 14 | system4_compositor |
| UI configuration | `/api/ui/` | 13 | system13_ui_config |
| Playback | `/api/playback/` | 10 | system12_playback |
| Performance | `/api/performance/` | 10 | system15_performance |
| GPU | `/api/gpu/` | 8 | system18_gpu_acceleration |
| Layer model | `/api/layer/` | 9 | system6a_layer_model |
| Audio | `/api/audio/` | 9 | system7_audio_mixer |
| Media | `/api/media/` | 8 | system2_media_import |
| Effects/VFX | `/api/effects-vfx/` | 8 | system5_effects_vfx |
| Video | `/api/video/` | 7 | render_engine |
| Render jobs | `/api/render-jobs/` | 8 | system19_effect_presets |
| AI/ML | `/api/ai/`, `/api/ml/` | 13 | ml_engine |
| Graph editor | `/api/graph/` | 7 | system10_graph_editor |
| Color grading | `/api/color-grading/` | 6 | system6_color_grading |
| Speech | `/api/speech/` | 6 | system17_speech |
| Effect presets | `/api/effect-presets/` | 6 | system19_effect_presets |
| Assets | `/api/asset/` | 5 | system2a_asset_registry |
| Transitions | `/api/transitions/` | 5 | system8_transitions |
| Project templates | `/api/project-templates/` | 5 | system20_project_templates |
| Track | `/api/track/` | 4 | system3_timeline |
| Render | `/api/render/` | 4 | system11_render |
| Text/graphics | `/api/text/` | 4 | system9_text_graphics |
| Testing | `/api/testing/` | 4 | system16_testing |
| Cache | `/api/cache/` | 4 | — |
| Recovery | `/api/recovery/` | 1 | system14_project_format |
| Update | `/api/update/` | 3 | cosmic_nix_updater |
| Script | `/api/script/` | 1 | — |
| Render formats | `/api/render-formats/` | 1 | — |
| Render presets | `/api/render-presets/` | 1 | — |
| Server | `/api/server` | 1 | — |
| Sync | `/api/sync` | 1 | — |
| Version | `/api/version` | 1 | — |

**HTTP method distribution:** 164 POST · 102 GET · 20 PUT · 17 DELETE

**`ae_integration.py` — 36 routes** under `/api/ae/` (capabilities, status, render queue/execute/CLI, JSX generation, models, shaders, effects, CEP/UXP manifests, VR, scripts, import, comp properties).

### 5.3. Frontend module structure (21,021 lines TS/TSX)

```
frontend/src/
├── main.tsx              (27 L)     — React entry: createRoot(#react-root) → App
├── app.tsx               (~60 L)    — side-effect imports + CosmicApp wrapper
├── styles.css            (405 L)    — full phoenix design stylesheet
├── styles/variables.css  (4,137 B)  — competing color token set
├── arch/
│   └── cosmicSystems.ts  (5,876 B)  — system registry (10 systems, Phase 1–45 map)
├── ai/                             — AI client + panel
│   ├── ai-client.ts (157 L)        — API client for AI/ML routes
│   └── ai-panel.ts (168 L)         — React AI panel UI
├── api/                            — API communication
│   ├── api-client.ts (1,986 L)     — full REST client (300+ methods)
│   └── client.ts (113 L)
├── components/                     — UI components (30+ files)
│   ├── CosmicApp.tsx (122 L)       — workspace shell (Cosmos + Crimson)
│   ├── AppShell.tsx (932 L)        — legacy shell (see §7)
│   ├── Timeline.tsx (322 L)
│   ├── cosmic/                     — Cosmic workspace (node-graph)
│   │   ├── CosmicWorkspace.tsx (560 L)
│   │   ├── CosmicNode.tsx (173 L)
│   │   ├── StarfieldCanvas.tsx (157 L)
│   │   ├── NodeGraphCanvas.tsx (109 L)
│   │   ├── CompNode.tsx (99 L)
│   │   ├── LumetriNode.tsx (82 L)
│   │   ├── PreviewNode.tsx (71 L)
│   │   ├── MediaNode.tsx
│   │   ├── TransformNode.tsx
│   │   └── FloatingAIPrompt.tsx
│   └── crimson/                    — Crimson workspace (timeline)
│       ├── CrimsonWorkspace (138 L)
│       ├── MediaLibrary (563 L)
│       ├── LayerPanel (487 L)
│       ├── ContextualInspector (474 L)
│       ├── CompositionPanel (428 L)
│       ├── RenderQueue (391 L)
│       ├── ProjectManager (371 L)
│       ├── TimelineShell (280 L)
│       ├── AudioMixer (277 L)
│       ├── EffectsPanel (225 L)
│       ├── InspectorPanel (136 L)
│       ├── ProjectPanel (107 L)
│       └── PreviewPanel (84 L)
├── engines/                        — Frontend engines
│   ├── projectEngine.ts (487 L)
│   ├── keyframeEngine.ts (400 L)
│   ├── waveformEngine.ts (300 L)
│   ├── mediaEngine.ts (212 L)
│   ├── compEngine.ts (160 L)
│   └── folderEngine.ts (139 L)
├── interaction/                    — User interaction
│   ├── interact-manager.ts (200 L)
│   ├── dnd-timeline.ts (200 L)
│   ├── gsap-helpers.ts (207 L)
│   └── panel-resize.ts (102 L)
├── rendering/                      — WebGL compositing pipeline
│   ├── compositor.ts (399 L)
│   ├── shader-pipeline.ts (253 L)
│   ├── three-3d.ts (476 L)
│   ├── layer-quad.ts (104 L)
│   ├── 3d-viewport.ts (67 L)
│   ├── effects/effect-chain.ts (95 L)
│   ├── proxy-cache.ts (69 L)
│   ├── virtualized-timeline.ts (93 L)
│   └── types.ts
├── stores/                         — State management (Zustand + XState)
│   ├── appStore.ts (462 L)
│   ├── undoStore.ts (340 L)
│   ├── timelineStore.ts (331 L)
│   ├── workspaceStore.ts (191 L)
│   ├── preferencesStore.ts (135 L)
│   ├── propertyStore.ts (188 L)
│   ├── editor-store.ts (173 L)
│   ├── editor-machine.ts (188 L)  — XState v5 machine
│   ├── selectionStore.ts (65 L)
│   └── index.ts
├── ui/                             — UI primitives
│   ├── shadcn-primitives.ts (243 L)
│   └── react-ui.ts (163 L)
├── media/                          — Media handling
│   └── media-engine.ts (677 L)
├── panels/                         — Dockable panels
│   ├── conform.tsx
│   ├── keyframes.tsx
│   ├── stabilize.tsx
│   └── storyboard.tsx
├── react/                          — Legacy React app (see §7)
│   ├── app.tsx (1,100 L)           — Old inline JSX App (side-effect import)
│   └── react-entry.tsx (2,621 B)
├── test/                           — Frontend tests
│   ├── setup.ts
│   ├── api-client.test.ts
│   ├── app-mount.test.tsx
│   └── undoStore.test.ts
├── types/global.d.ts
└── utils/toast.ts (136 L)
```

### 5.4. Key path configuration

From `backend/config.py` (canonical paths):

```python
BASE_DIR = Path(__file__).parent.parent              # → Cosmic_Nix/ (root)
BACKEND_DIR = Path(__file__).parent                  # → backend/
DESIGN_FILE_DIR = BACKEND_DIR / 'static'             # → backend/static/
UPLOAD_FOLDER = BASE_DIR / 'uploads'
DEMO_FOLDER = BASE_DIR / 'demo_test'
DATABASE_PATH = BACKEND_DIR / 'projects.db'
MODELS_DIR = BACKEND_DIR / 'models'
THUMBNAILS_DIR = BASE_DIR / 'thumbnails'
RENDER_OUTPUT_DIR = BASE_DIR / 'renders'
THUMBNAILS_DIR = BACKEND_DIR / 'thumbnails'
```

---

## 6. Build & Startup

### 6.1. Application server (primary entry point)

```bash
cd D:/AI\ projects/Applications/Cosmic_Nix/backend
python server.py
```
- Host: `127.0.0.1` (configurable via `SERVER_HOST`)
- Port: `5000` (configurable via `SERVER_PORT`)
- Debug: `True` by default
- Frontend served at: `http://localhost:5000/`

### 6.2. Frontend dev server (development only)

```bash
cd D:/AI\ projects/Applications/Cosmic_Nix/frontend
npx vite                    # dev server on http://localhost:5173
npx vitest                  # unit tests
npx playwright test         # E2E tests (frontend/e2e/)
```

### 6.3. Production build pipeline

```bash
cd D:/AI\ projects/Applications/Cosmic_Nix/frontend
npx vite build             # builds to ../backend/static/vite/
```

Vite config (`frontend/vite.config.ts`):
- `base: '/vite/'` — all assets prefixed with `/vite/`
- `outDir: '../backend/static/vite'` — build output to backend static
- `emptyOutDir: false` — **critical**: does NOT clear the `vendor/` directory (which holds offline runtime libs)
- `manualChunks`: splits `react-vendor` and `three-vendor` for code splitting

### 6.4. Server startup sequence (from `server.py` lines 6,417–6,438)

1. Create Flask app with `static_folder='static'`, `static_url_path=''`
2. Load config from `config.py`
3. Initialize `Database(DATABASE_PATH)` — SQLite connection
4. Initialize `EffectsEngine` + `EFFECT_DEFINITIONS`
5. Initialize `RenderEngine` + `get_render_engine()`
6. Initialize `MLEngine` + `get_ml_engine()` + `MLFeatures`
7. Eager-import: `system1_project_mgr`, `system2_media_import`, `system3_timeline`, `system4_compositor`
8. Lazy-import: `system5-25` modules (imported inside route handlers, not at startup)
9. Register AE routes via `register_ae_routes(app)`
10. `app.run(host=127.0.0.1, port=5000, debug=True)`

---

## 7. Legacy & Redundant Code

### 7.1. Legacy React app (`frontend/src/react/app.tsx`)

**1,100 lines** — an old pre-adoption React App that defines an `App()` function with inline JSX layout (MenuBar, TopBar, WorkspaceStrip, CosmicWorkspace, CrimsonWorkspace).

**Import chain:**
```
frontend/src/arch/cosmicSystems.ts (line 17)
  → import './react/app'      (side-effect import only)
```

The side-effect import in `cosmicSystems.ts` causes `react/app.tsx` to be bundled, but its `App()` export is **NOT used** by the active rendering path. The active `App()` is in `frontend/src/app.tsx` → `components/CosmicApp.tsx`.

`frontend/src/app.tsx` (line 23) also imports `react/react-entry.tsx` for its side effects (global system metadata initialization).

### 7.2. Legacy vanilla JS (`frontend/src/app_old.ts`)

**1,888 lines** of vanilla JS implementing timeline, node wiring, panels, transport. **Not imported** by the active `app.tsx`. Only referenced by `arch/cosmicSystems.ts` in its `cosmicNixModule` field (string reference, not an import).

### 7.3. Competing CSS palettes

| File | Palette | Used by |
|---|---|---|
| `frontend/index.html` inline `<style>` / `styles.css` | phoenix: `#0d0f12`, `#15181e`, `#242933`, `#6366f1`, `#38bdf8` | Active design (Cosmic workspace) |
| `frontend/src/styles/variables.css` | `--bg-primary: #111111`, `--accent-blue: #60A5FA` | Crimson workspace panels |

**Conflict:** Two competing color palettes coexist. The active one depends on load order. Documented in `P00_07_OFFLINE_AUDIT.md` §4.2.

---

## 8. Startup Diagnostics

On server startup, `server.py` prints capability status:

```
======================================================================
VIDEO EDITOR AI - FLASK SERVER
======================================================================
Server running at: http://127.0.0.1:5000/
Upload folder: D:/AI projects/Applications/Cosmic_Nix/uploads
Demo folder: D:/AI projects/Applications/Cosmic_Nix/demo_test
Database: D:/AI projects/Applications/Cosmic_Nix/backend/projects.db

--- Capabilities ---
After Effects: Available / Not found
FFmpeg: Available
ONNX Runtime: Available / Not installed
System 1 (Project Mgmt): Ready — versioning, auto-save, recovery
System 2 (Media Import): Ready — probe, thumbnails, proxies, drag-drop
System 3 (Timeline): Ready — tracks, clips, slip/slide/ripple, markers
```

---

## 9. Embedded Repos & Worktrees

### 9.1. `cosmic-Nix/` — separate git repository

- **NOT tracked** by root git (`git ls-files` returns 0 files for the path)
- Listed in `.gitignore` under "Worktrees (embedded git repos)"
- Own branch: `p00-baseline-reconstruction` · HEAD `09dc21a`
- Pre-rename snapshot ("Video Editor AI" naming)
- `cosmic-Nix/frontend/index.html` has **6 CDN dependencies** (see `P00_07_OFFLINE_AUDIT.md` §3)
- **Not an active build target** — Flask does not serve from it

### 9.2. Stale worktree

`.git/worktrees/Bug_Fixes/` contains:
- `app_old.ts` (1,888 L) — duplicate of `frontend/src/app_old.ts`
- `react/app.tsx` (1,100 L) — duplicate of `frontend/src/react/app.tsx`
- `frontend/static/index.html` — old design copy

These files exist **only in the stale worktree's isolated checkout**, not in the root repo's working tree.

---

## 10. Documentation Inventory

| Document | Purpose | Status |
|---|---|---|
| `ARCHITECTURE_BASELINE_BRIEF.md` | Phase 00 directive (this audit's mandate) | ✅ Created (Phase 00) |
| `MIGRATION_PLAN.md` | Phases 3–14 roadmap | Phases 3–4 COMPLETE |
| `UI_MIGRATION_AUDIT.md` | Full React↔Design mapping audit | Complete, 388 lines |
| `ARCHITECTURE_CONTRACTS.md` | P01 contracts (time model, data schemas, ADRs) | Complete |
| `Cosmic NIX_AE_BLUEPRINT.md` | AE 2026 internals → web app mapping | 42 KB reference |
| `BLOCKERS_AND_LIMITATIONS.md` | Known blockers & limitations | Complete |
| `CREATIVE_STUDIO_TECHNOLOGY_ARCHITECTURE.md` | AE→web architecture blueprint | 42 KB reference |
| `IMPLEMENTATION_PLAN.md` / `_PROGRESS.md` | Implementation tracking | Phases 1–13 tracked |
| `P00_01` through `P00_09` | Phase 00 sub-audits | Present in working tree (uncommitted) |

---

## 11. Key Architecture Decisions (ADRs)

From `ARCHITECTURE_CONTRACTS.md`:

| ADR | Decision | Rationale |
|---|---|---|
| ADR-001 | Time Model: `seconds` (float64) canonical, `frames` (integer) for display | Precise arithmetic, avoids floating-point drift |
| ADR-002 | Zustand for application state (not Redux) | Simpler API, better TS integration, lighter bundle |
| ADR-003 | SQLite for local persistence | Local-first, no server required, ACID transactions |
| ADR-004 | Flask REST API over JSON | Python ecosystem + FFmpeg bindings, single-process |
| ADR-005 | Two-workspace model: Cosmic (node-graph) + Crimson (timeline) | Separates compositing from linear editing |

---

## 12. Verified Startup Command

```bash
cd backend
python server.py
```

Server prints capability status to stdout (FFmpeg, AE, ONNX availability). Frontend is served at `http://127.0.0.1:5000/` from `backend/static/vite/index.html`.
