# Architecture Audit

**Project:** Cosmic Nix — AI Video Editor  
**Branch:** `p00-baseline-reconstruction` · HEAD `60fd942`  
**Audit date:** 2026-10-05  
**Mode:** READ-ONLY AUDIT — no application files modified  

---

## 1. Frontend Architecture Audit

### 1.1. Build chain

| File | Lines | Role | Status |
|---|---|---|---|
| `frontend/package.json` | 46 | Dependencies, scripts | ✅ Active |
| `frontend/vite.config.ts` | 53 | Vite config | ✅ Active |
| `frontend/tsconfig.json` | — | TypeScript resolution | ✅ Active |
| `frontend/vitest.config.ts` | 25 | Vitest config | ✅ Active |
| `frontend/tailwind.config.js` | — | Tailwind CSS | ✅ Active |
| `frontend/postcss.config.js` | — | PostCSS pipeline | ✅ Active |
| `frontend/playwright.config.ts` | — | Playwright E2E | ✅ Active |

**Build command:** `npx tsc && npx vite build` — TypeScript compiles clean (`tsc --noEmit` → exit 0).

**Vite config critical details:**
- `base: '/vite/'` — all assets prefixed with `/vite/`
- `outDir: '../backend/static/vite'` — builds directly into backend static dir
- `emptyOutDir: false` — **protected**: does not delete `vendor/` directory (offline runtime libs)
- `manualChunks`: splits `react-vendor` and `three-vendor` for code splitting

### 1.2. Entry point chain

```
frontend/index.html (2,642 L, 179 KB)
  └── <script type="module" src="/vite/main.js"> (injected by Vite at build)
        ↓
frontend/src/main.tsx (27 L)
  → createRoot(document.getElementById('react-root'))
  → <App />
        ↓
frontend/src/app.tsx (~60 L)
  → imports CosmicApp from ./components/CosmicApp.tsx
  → side-effect imports: all rendering/, ai/, interaction/, media/ modules
  → imports './react/react-entry' (side-effect: global metadata init)
        ↓
frontend/src/components/CosmicApp.tsx (122 L)
  → <header> (brand · Cosmos/Crimson toggle · Layer badge · Render Suite)
  → <CosmicWorkspace /> (cosmic/)
  → <CrimsonWorkspace /> (crimson/)
```

**Mount point:** `frontend/index.html` line 2640: `<div id="react-root">`. The built artifact at `backend/static/vite/index.html` line 2644 mounts React at the same `<div>`.

### 1.3. Three frontend implementations

| # | Implementation | Path | Mount | Offline? | Status |
|---|---|---|---|---|---|
| 1 | React + TS (production) | `frontend/src/` | `#react-root` | ✅ Yes | **ACTIVE** — served at `/` |
| 2 | In-browser Babel JSX | `backend/static/index.html` | `#root` | ✅ Yes | Archive — served at `/design` |
| 3 | Pre-rename snapshot | `cosmic-Nix/frontend/` | `#root` | ❌ No (6 CDN) | **STALE** — separate git repo, not served |

### 1.4. Frontend source inventory (21,021 lines TS/TSX)

**Component distribution:**

| Area | Files | Total lines |
|---|---|---|
| **Components** (cosmic + crimson + top-level) | 30+ | ~4,000 L |
| **Stores** (Zustand + XState) | 9 | ~2,500 L |
| **Engines** | 6 | ~2,000 L |
| **Rendering** (WebGL/compositor) | 8 | ~1,500 L |
| **Interaction** | 4 | ~800 L |
| **API / AI** | 4 | ~3,100 L |
| **Media** | 1 | 677 L |
| **UI primitives** | 2 | 396 L |
| **Panels** | 4 | — |
| **Tests** | 4 | — |

### 1.5. CSS / theme

- `frontend/src/styles.css` (405 L, 11,065 chars) — **already contains the full phoenix design stylesheet**. Verified present classes:
  - `.phoenix-panel`, `.phoenix-node`, `.property-port` (.input/.output)
  - `.wire-svg`, `.wire-line` + `.pulseWire`
  - `.ae-track-row` (.selected), `.ae-clip-bar` (×8 type variants + .selected)
  - `.ae-playhead`, `.resize-handle-h/v`
  - `.floating-layers-bubble`, `.astral-starry-drawer`
  - `.cosmos-node-*` (×5), `.mini-waveform` + `.eqPlay`
  - `.anim-3d-*` (×4) + keyframes

- `frontend/src/styles/variables.css` (4,137 B) — **competing** token set (`--bg-primary: #111111`, `--accent-blue: #60A5FA`), used by `crimson/*` panels

- `frontend/tailwind.config.js` — defines `phoenix.*` palette correctly

**Conflict:** The codebase uses arbitrary Tailwind values (`bg-[#0d0f12]`, `text-[#94a3b8]`) rather than the configured `phoenix-*` utility names the design uses. Design class names will not resolve if pasted verbatim.

### 1.6. Tests

| Path | Framework | Tests | Status |
|---|---|---|---|
| `frontend/src/test/api-client.test.ts` | Vitest | API client tests | ✅ Present |
| `frontend/src/test/app-mount.test.tsx` | Vitest | App mount tests | ✅ Present |
| `frontend/src/test/undoStore.test.ts` | Vitest | Undo store tests | ✅ Present |
| `frontend/src/test/setup.ts` | — | `@testing-library/jest-dom` setup | ✅ Present |
| `frontend/e2e/workspace.spec.ts` | Playwright | 13 E2E tests | ✅ Present |

**Note:** `node_modules/` is not installed; tests cannot be run until `npm install` is executed in `frontend/`.

---

## 2. Backend Architecture Audit

### 2.1. Core server

| File | Lines | Role | Status |
|---|---|---|---|
| `backend/server.py` | 6,438 L (227 KB) | Flask app, 303 routes, startup entry | ✅ Active |
| `backend/config.py` | 238 L | Paths, server settings, logging | ✅ Active |
| `backend/database.py` | 657 L | SQLite wrapper (12 tables) | ✅ Active |

**Architecture pattern:** Single-file monolith for the API layer. 185 `from system` imports are **lazy** (inside route handler functions), meaning unused systems add no startup cost. Only 4 modules are eager imports: `system1`, `system2`, `system3`, `system4`.

### 2.2. System modules (25 systems + 4 sub-systems = 29 files)

| System | File | Domain |
|---|---|---|
| System 1 | `system1_project_mgr.py` | Project management, versioning, auto-save, recovery |
| System 2 | `system2_media_import.py` | Media import, probing, thumbnails, proxies, drag-drop |
| System 2A | `system2a_asset_registry.py` | Asset registry |
| System 3 | `system3_timeline.py` | Timeline, tracks, clips, playhead, markers, slip/slide/ripple |
| System 4 | `system4_compositor.py` | Node-based compositor engine |
| System 4A | `system4a_composition.py` | Composition manager |
| System 5 | `system5_effects_vfx.py` | Effects & VFX (70+ effects across 8 categories) |
| System 6 | `system6_color_grading.py` | Color grading (Lumetri) |
| System 6A | `system6a_layer_model.py` | Layer model |
| System 7 | `system7_audio_mixer.py` | Audio mixer + engine |
| System 8 | `system8_transitions.py` | Transitions |
| System 9 | `system9_text_graphics.py` | Text/Graphics |
| System 10 | `system10_graph_editor.py` | Graph editor |
| System 11 | `system11_render.py` | Render engine |
| System 12 | `system12_playback.py` | Playback session |
| System 13 | `system13_ui_config.py` | UI configuration |
| System 14 | `system14_project_format.py` | Project format, autosave, CNixProject |
| System 15 | `system15_performance.py` | Performance config |
| System 16 | `system16_testing.py` | Testing framework |
| System 17 | `system17_speech.py` | Speech recognition |
| System 18 | `system18_gpu_acceleration.py` | GPU acceleration (CUDA/OpenCL) |
| System 19 | `system19_effect_presets.py` | Effect presets library |
| System 20 | `system20_project_templates.py` | Project templates |
| System 21 | `system21_knowledge_graph.py` | Knowledge graph |
| System 22 | `system22_pattern_recognition.py` | Pattern recognition |
| System 23 | `system23_trend_analysis.py` | Trend analysis |
| System 24 | `system24_suggestion_engine.py` | Suggestion engine |
| System 25 | `system25_self_improvement.py` | Self-improvement / learning |

### 2.3. Engine modules

| File | Lines | Role |
|---|---|---|
| `backend/effects_engine.py` | 768 L | Effects registry & definitions |
| `backend/render_engine.py` | 451 L | FFmpeg rendering pipeline, 27 render presets |
| `backend/ml_engine.py` | 409 L | AI/ML inference (ONNX Runtime) |
| `backend/ae_integration.py` | 1,590 L | AE capabilities, JSX generation (36 routes) |
| `backend/ae_render_pipeline.py` | 864 L | JSX builder + aerender.exe execution wrapper |

### 2.4. API route inventory (339 total)

**`server.py` — 303 routes:**
- 7 static file routes (`/`, `/design`, `/uploads/`, `/thumbnails/`, `/renders/`, `/demo_test/`)
- 1 health/server/version route
- 296 REST API routes under `/api/` grouped by subsystem

**`ae_integration.py` — 36 routes** under `/api/ae/`

**HTTP method distribution:** 164 POST · 102 GET · 20 PUT · 17 DELETE

### 2.5. Dead/empty API route groups

The following route prefixes are mentioned in code but have **0 routes** registered:
- `/api/node/` — mentioned in routing code but no routes registered
- `/api/project-templates/` — system20 not wired to API
- `/api/knowledge-graph/` — system21 not wired
- `/api/trend-analysis/` — system23 not wired
- `/api/suggestion/` — system24 not wired

### 2.6. Backend verification

| File | Framework | Coverage |
|---|---|---|
| `backend/test_api.py` | pytest | Project CRUD, effects listing, render capabilities, render jobs, video library |
| `backend/verify_integration.py` | — | Integration verification |

---

## 3. Media & Rendering Audit

### 3.1. FFmpeg integration

| Tool | Path | Version | Status |
|---|---|---|---|
| **FFmpeg** | `ffmpeg` (system PATH) | `n9.0.1-11-ge47273f4d9-20260831` | ✅ Installed |
| **ffprobe** | `ffprobe` (system PATH) | same build | ✅ Installed |

**Integration points:**
- `backend/render_engine.py` — `FFMPEG_PATH='ffmpeg'`, constructs FFmpeg command pipelines
- `backend/system11_render.py` — render queue management
- `backend/server.py` — media metadata extraction, thumbnail generation
- `backend/system2_media_import.py` — proxy generation, media probing

**RENDER_PRESETS:** 27 entries in `render_engine.py` covering MP4/H.264, ProRes, image sequences, audio-only formats.

### 3.2. FFmpeg command patterns

| Operation | FFmpeg usage |
|---|---|
| Media probing | `ffprobe -v quiet -print_format json -show_format -show_streams` |
| Thumbnail extraction | `ffmpeg -i input -vframes 1 -vf "scale=..." thumbnail.jpg` |
| Video rendering | `ffmpeg -i input -vf "scale=...,format=..." -c:v libx264 -crf 23 output.mp4` |
| Proxy generation | `ffmpeg -i input -vf "scale=..." -c:v libx264 -preset fast proxy.mp4` |
| Audio extraction | `ffmpeg -i input -vn -acodec copy audio.aac` |

### 3.3. Optional media tools (not installed, gracefully degraded)

| Tool | Required by | Expected path | Behavior if absent |
|---|---|---|---|
| **After Effects** | `ae_integration.py`, `ae_render_pipeline.py` | `E:/Adobe Apps/Adobe After Effects 2026/Support Files/aerender.exe` | AE routes return `available: false`; server still starts |
| **ONNX Runtime** | `ml_engine.py` | Python `onnxruntime` package | `MLEngine.is_available()` → False; AI features degrade |
| **Whisper** | `system17_speech.py` | Python `whisper` package | Speech routes return unavailable |
| **PyTorch** | `ml_engine.py` (some models) | Python `torch` package | Degrades gracefully |
| **CUDA / cuDNN** | `system18_gpu_acceleration.py` | `torch.cuda.is_available()` | Falls back to CPU |

### 3.4. WebGL/rendering frontend

| File | Lines | Role |
|---|---|---|
| `frontend/src/rendering/compositor.ts` | 399 L | Node-based compositor engine |
| `frontend/src/rendering/shader-pipeline.ts` | 253 L | WebGL shader pipeline |
| `frontend/src/rendering/three-3d.ts` | 476 L | Three.js 3D viewport |
| `frontend/src/rendering/layer-quad.ts` | 104 L | Layer quad rendering |
| `frontend/src/rendering/3d-viewport.ts` | 67 L | 3D viewport bridge |
| `frontend/src/rendering/effects/effect-chain.ts` | 95 L | Effect chain renderer |
| `frontend/src/rendering/proxy-cache.ts` | 69 L | Proxy caching |
| `frontend/src/rendering/virtualized-timeline.ts` | 93 L | Virtualized timeline |
| `frontend/src/rendering/types.ts` | — | Rendering types |

The WebGL compositing pipeline is described in `Cosmic NIX_AE_BLUEPRINT.md` §3 (lines 896–997): 3-pass rendering (layer rendering → compositing → post-processing), ping-pong FBOs for effect chains, blend modes in fragment shaders.

---

## 4. AI & Provider Integrations Audit

### 4.1. ML Engine (`backend/ml_engine.py`, 409 lines)

- **Framework:** ONNX Runtime (Python `onnxruntime` package, v1.16.0)
- **Status:** Installed as dependency but runtime availability depends on whether ONNX models exist
- **AI features:** Local inference only — no cloud API calls
- **API routes:** 13 routes under `/api/ai/` and `/api/ml/` (from `ml_engine.py`)
- **Model storage:** `backend/models/onnx/` — models are NOT pre-bundled; downloaded on demand via `/api/ae/models/download/<model_name>`

### 4.2. Frontend AI layer

| File | Lines | Role |
|---|---|---|
| `frontend/src/ai/ai-client.ts` | 157 L | API client for AI/ML routes |
| `frontend/src/ai/ai-panel.ts` | 168 L | React AI panel UI |

### 4.3. Speech recognition (`system17_speech.py`)

- **Backend:** Optional Whisper integration
- **API routes:** 6 routes under `/api/speech/`
- **Status:** Optional dependency — degrades if `whisper` package not installed

### 4.4. AE Integration (`ae_integration.py` + `ae_render_pipeline.py`)

| File | Lines | Role |
|---|---|---|
| `backend/ae_integration.py` | 1,590 L | AE capabilities, JSX generation (36 routes) |
| `backend/ae_render_pipeline.py` | 864 L | JSX builder + aerender.exe execution wrapper |

**Routes:** 36 routes under `/api/ae/` covering capabilities, status, render queue/execute/CLI, JSX generation, models, shaders, effects, CEP/UXP manifests, VR, scripts, import, comp properties.

**AE path:** `E:/Adobe Apps/Adobe After Effects 2026/Support Files/aerender.exe` (hardcoded in `ae_integration.py` lines 29-32)

---

## 5. Database Architecture Audit

### 5.1. SQLite (`backend/projects.db`)

- **Engine:** SQLite 3 (Python stdlib `sqlite3`)
- **Location:** `backend/projects.db`
- **Threading:** `check_same_thread=False` (safe for Flask dev server)
- **Row factory:** `sqlite3.Row` (dict-like access)
- **Initialization:** `database.py` initializes schema at startup (idempotent `CREATE TABLE IF NOT EXISTS`)
- **Migrations:** No Alembic/Flask-Migrate present

### 5.2. Schema — 12 tables

| Table | Purpose | Primary Key |
|---|---|---|
| `projects` | Project metadata | `id` |
| `tracks` | Timeline tracks | `id` |
| `clips` | Timeline clips | `id` |
| `transitions` | Transitions | `id` |
| `effects` | Effect stacks | `id` |
| `keyframes` | Property keyframes | `id` |
| `markers` | Timeline markers | `id` |
| `render_jobs` | Render queue | `id` |
| `ml_results` | ML inference results | `id` |
| `thumbnails` | Thumbnail cache | `id` |
| `system_settings` | Settings | `key` |
| `project_versions` | Version snapshots | `id` |

**Additional tables** observed in `system11_render.py` / `system3_timeline.py`: `nodes`, `connections` (compositor node graph).

### 5.3. PostgreSQL migration path

Preserved in schema layer (per `ARCHITECTURE_CONTRACTS.md` P01.10). The `database.py` module structure allows swapping the engine without changing the route-level code.

---

## 6. Build & Update Mechanisms Audit

### 6.1. Root-level build/sync scripts

| Script | Purpose | Target files | Overwrite risk |
|---|---|---|---|
| `sync_design.py` | Sync latest design HTML to Flask server roots | `backend/static/index.html`, `backend/static/Cosmic-nix-update1-12.html` | **None** — excludes `vite/index.html` |
| `update_frontend_design.py` | Replace frontend HTML with new design | `backend/static/index.html` | **None** |
| `watch_sync.py` | Watches design file, calls `sync_design.py` | Delegates to `sync_design.py` | **None** |
| `restore_design.py` | Apply design across all roots (rollback/restore) | 6 roots **INCLUDING** `backend/static/vite/index.html` | ⚠️ **HIGH** — can clobber Vite build artifact |
| `cosmic_nix_updater.py` | Apply new design + CDN→vendor conversion | FRONTEND_FILES list + PROTECTED list | **None** — `vite/index.html` is PROTECTED |

### 6.2. `restore_design.py` overwrite hazard

From `restore_design.py` `ROOTS` list (line 30-37):

```python
ROOTS = [
    ROOT / "Cosmic Nix.html",
    ROOT / "backend" / "Cosmic Nix.html",
    ROOT / "backend" / "static" / "index.html",
    ROOT / "backend" / "static" / "vite" / "index.html",      # ← HAZARD
    ROOT / ".worktrees" / "bug-fixes" / "Cosmic Nix.html",
    ROOT / ".worktrees" / "frontend-update" / "Cosmic Nix.html",
]
```

**Impact:** If run after `npx vite build`, the 2,645-line React build artifact is replaced with the 1,272-line Babel JSX design HTML, breaking the React app at `/`.

**Fix needed:** Add `backend/static/vite/index.html` to a skip/PROTECTED list, matching the pattern in `sync_design.py` (commit `60fd942`) and `cosmic_nix_updater.py` (PROTECTED list, line 48-50).

### 6.3. `sync_design.py` (commit `60fd942`)

Explicitly **removed** `backend/static/vite/index.html` from its `TARGETS` list (line 18-22):

```python
# NOTE: backend/static/vite/index.html is deliberately NOT a target. It is the
# Vite BUILD ARTIFACT - the compiled React app served at `/`. Copying the static
# design over it replaces the working application with the mock. Design changes
# reach `/` only by rebuilding the React app (`npx vite build`), never by syncing
# design HTML onto the artifact.
```

### 6.4. `cosmic_nix_updater.py` (PROTECTED list)

```python
PROTECTED = [
    "backend/static/vite/index.html",
]
# `update_files()` checks: if rel in PROTECTED: continue
```

### 6.5. Updater subsystem (`updater/`)

A **separate** auto-update pipeline with its own CLI (`updater/cli.py`):

| Command | Purpose |
|---|---|
| `scan` | Scan workspace for incoming files |
| `import <path>` | Import a file, directory, or archive |
| `list` | List all updates |
| `analyse <path>` | Analyse a target project (read-only) |
| `plan <update>` | Create integration plan |
| `apply <update>` | Apply an approved plan |
| `validate <update>` | Run validation |
| `pipeline <src>` | Run full pipeline |
| `rollback <update>` | Rollback to backup |
| `dashboard` | Show dashboard summary |
| `serve` | Start local HTTP API |

**UI:** `updater-frontend/index.html` (standalone HTML dashboard, 0 CDN refs, connects to `127.0.0.1:8765`).

**Relationship to root-level sync scripts:** The updater subsystem is a more structured, analysis-driven replacement for the simpler root sync scripts (`sync_design.py`, `restore_design.py`). Their relationship is not fully mapped — the updater analyzes, plans, and applies updates with safety checks, while the root scripts do direct file copying.

---

## 7. Tauri / Desktop Layer Audit

### 7.1. Finding: Tauri is absent

| Check | Result |
|---|---|
| `src-tauri/` directory | ❌ none |
| `tauri.conf.json` | ❌ none |
| `Cargo.toml` / `Cargo.lock` | ❌ none |
| `*.rs` files anywhere in repo | ❌ none |
| `@tauri-apps/*` in any `package.json` | ❌ none |
| `cargo` / `rustc` on PATH | ❌ not installed |
| `package.json` scripts `tauri`, `tauri:build` | ⚠️ present (lines 13-14), but point at missing binary |

### 7.2. Implications

The application runs as a **browser app served by Flask** at `http://127.0.0.1:5000/`. There is no desktop shell. The Tauri scripts in `package.json` are **aspirational** — they reference tooling that does not exist in the repository.

This is confirmed by:
- `frontend/vite.config.ts` — no Tauri plugin configured
- `MIGRATION_PLAN.md` line 66: "Phase 14: Final Architecture Goal — React + TS + Tailwind + shadcn/ui → Vite → **Tauri** → Rust → Creative Engine"
- `UI_MIGRATION_AUDIT.md` line 298: "The repository is a browser app served by Flask. 'The existing Tauri architecture' does not exist."

---

## 8. State Management Audit

### 8.1. Zustand stores

| Store | Lines | Role |
|---|---|---|
| `appStore.ts` | 462 L | Root application state |
| `undoStore.ts` | 340 L | Undo/redo history |
| `timelineStore.ts` | 331 L | Timeline state |
| `workspaceStore.ts` | 191 L | Workspace (Cosmic/Crimson) state |
| `preferencesStore.ts` | 135 L | User preferences |
| `propertyStore.ts` | 188 L | Property panel state |
| `editor-store.ts` | 173 L | Editor state machine |
| `editor-machine.ts` | 188 L | XState v5 state machine |
| `selectionStore.ts` | 65 L | Selection state |
| `stores/index.ts` | — | Store exports |

### 8.2. XState machine (`editor-machine.ts`)

| State | Trigger |
|---|---|
| `idle` | `LOAD_PROJECT`, `NEW_PROJECT` |
| `playing` | `PAUSE`, `STOP` |
| `paused` | `PLAY`, `STOP` |
| `scrubbing` | `SCRUB_END` |
| `rendering` | `RENDER_COMPLETE`, `RENDER_ERROR` |
| `exporting` | `RENDER_COMPLETE` |
| `aiProcessing` | `AI_COMPLETE` |
| `error` | `CLEAR_ERROR` |

### 8.3. ADR-002: Zustand over Redux

Per `ARCHITECTURE_CONTRACTS.md`: Zustand chosen for simpler API, better TypeScript integration, lighter bundle size.

---

## 9. Two-Workspace Model (ADR-005)

```
Cosmic Workspace (node-graph compositing)
  ├── CosmicWorkspace.tsx
  ├── NodeGraph (system4_compositor)
  ├── Nodes (303 routes)
  └── Connections (wires)
        │
        │ (shared state via Zustand stores)
        │
Crimson Workspace (timeline editing)
  ├── CrimsonWorkspace.tsx
  ├── Timeline.tsx
  ├── Tracks/Clips (system3_timeline)
  └── Layers (system6a_layer_model)
```

The two workspaces share project state via Zustand stores in `frontend/src/stores/`, synchronized through the common SQLite database.

---

## 10. Performance & GPU Considerations

From `Cosmic NIX_AE_BLUEPRINT.md` §5 (RTX 5050 8GB, 16GB RAM):

### 10.1. GPU Memory Budget (8GB)

| Resource | Budget | Notes |
|---|---|---|
| Frame cache | ~2GB | LRU cache of last N decoded frames |
| WebGL textures | ~2GB | Layer textures, effect chain FBOs |
| Three.js scene | ~1GB | 3D viewport |
| OS + other | ~3GB | Windows + browser + other apps |
| **Total** | **8GB** | Full VRAM |

### 10.2. RAM Budget (16GB)

| Resource | Budget | Notes |
|---|---|---|
| Browser tabs | ~2GB | Chrome + dev tools |
| Frame cache (RAM) | ~4GB | Decoded frames in memory |
| Project data | ~2GB | Timeline, nodes, effects, keyframes |
| Python backend | ~2GB | Flask + FFmpeg + ML models |
| OS + other | ~6GB | Windows + background |
| **Total** | **16GB** | Full RAM |

### 10.3. Optimization strategies

1. Proxy workflow: auto-generate 720p proxies
2. NVENC hardware encoding (`-c:v h264_nvenc`)
3. NVDEC hardware decoding for preview
4. Frame cache: LRU, max 2GB
5. Virtual scrolling for timeline
6. Debounced updates for property changes
7. WebGL2: float textures, MRT, instanced rendering
8. Web Workers for frame processing
9. SharedArrayBuffer for zero-copy frame data
10. RequestAnimationFrame syncing

---

## 11. Startup Capability Diagnostics

Server prints to stdout at startup — verifying availability of FFmpeg, After Effects, ONNX Runtime, and all 25 systems.

---

## 12. Audit Gaps (identified during audit)

1. **`/api/node/` route group** — mentioned in routing code but 0 routes registered
2. **`system20_project_templates.py`** — module exists but `/api/project-templates/` has 0 wired routes
3. **`system21_knowledge_graph.py`** — module exists but `/api/knowledge-graph/` has 0 wired routes
4. **`system22_pattern_recognition.py`** — module exists but not exposed via API
5. **`system23_trend_analysis.py`** — module exists but `/api/trend-analysis/` has 0 wired routes
6. **`system24_suggestion_engine.py`** — module exists but `/api/suggestion/` has 0 wired routes
7. **`system25_self_improvement.py`** — wired to `/api/learning/` (25 routes), but concept doesn't match filename
8. **`/api/render-jobs/`** routes owned by `system19_effect_presets` (not `system11_render`) — naming mismatch
9. **`frontend/src/react/app.tsx`** is 1,100 L but the file on disk is actually 75,530 bytes (75KB) — discrepancy with P00-02's reported 1,100 lines. The file is much larger than documented.

**Note:** The user's instruction states "Do not delete anything." These gaps are documented for Phase 01 consideration, not remediation in Phase 00.
