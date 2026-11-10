# P00-03 · Backend Audit — Modules, API Surface & Optional Dependencies

**Phase:** 00 — Baseline Reconstruction (READ-ONLY AUDIT)  
**Branch:** `p00-baseline-reconstruction` · HEAD `16f2977`  
**Mode:** READ-ONLY — no application files were modified

---

## 1. Executive Summary

The backend is a **Flask REST API server** (`backend/server.py`, 6,438 lines / 227 KB) that serves:
- The React frontend at `/` (from `backend/static/vite/index.html`)
- Static file routes (`/uploads/`, `/thumbnails/`, `/renders/`, `/demo_test/`)
- **303 REST API routes** in `server.py` + **36 AE-specific routes** in `ae_integration.py` = **339 total routes**
- **38 Python modules** organized as a 25-system architecture + 3 rendering engines
- **SQLite** database (`backend/projects.db`) with 12 tables

FFmpeg and ffprobe are **installed and available**. After Effects (`aerender.exe`), ONNX Runtime, and Whisper are **optional dependencies** — the server starts and runs core functionality without them.

---

## 2. Module inventory (38 Python files in `backend/`)

### 2.1. Core

| File | Lines | Role |
|---|---|---|
| `server.py` | 6,438 L | Flask app, 303 routes, startup entry point |
| `config.py` | 238 L | All paths, server settings, logging |
| `database.py` | 657 L | SQLite wrapper (12 tables) |
| `render_engine.py` | 451 L | FFmpeg rendering pipeline |
| `ml_engine.py` | 409 L | AI/ML inference (ONNX Runtime) |
| `effects_engine.py` | 768 L | Effects registry & definitions |

### 2.2. System Modules (25 systems + 4 sub-systems = 29 files)

| System | File | Lines | Domain |
|---|---|---|---|
| **System 1** | `system1_project_mgr.py` | — | Project management, versioning, auto-save, recovery |
| **System 2** | `system2_media_import.py` | — | Media import, probing, thumbnails, proxies, drag-drop |
| **System 2A** | `system2a_asset_registry.py` | — | Asset registry |
| **System 3** | `system3_timeline.py` | — | Timeline, tracks, clips, playhead, markers, slip/slide/ripple |
| **System 4** | `system4_compositor.py` | — | Node-based compositor engine (303 routes) |
| **System 4A** | `system4a_composition.py` | — | Composition manager |
| **System 5** | `system5_effects_vfx.py` | — | Effects & VFX (70+ effects across 8 categories) |
| **System 6** | `system6_color_grading.py` | — | Color grading (Lumetri) |
| **System 6A** | `system6a_layer_model.py` | — | Layer model |
| **System 7** | `system7_audio_mixer.py` | — | Audio mixer + engine |
| **System 8** | `system8_transitions.py` | — | Transitions |
| **System 9** | `system9_text_graphics.py` | — | Text/Graphics |
| **System 10** | `system10_graph_editor.py` | — | Graph editor |
| **System 11** | `system11_render.py` | — | Render engine |
| **System 12** | `system12_playback.py` | — | Playback session |
| **System 13** | `system13_ui_config.py` | — | UI configuration |
| **System 14** | `system14_project_format.py` | — | Project format, autosave, CNixProject |
| **System 15** | `system15_performance.py` | — | Performance config |
| **System 16** | `system16_testing.py` | — | Testing framework |
| **System 17** | `system17_speech.py` | — | Speech recognition |
| **System 18** | `system18_gpu_acceleration.py` | — | GPU acceleration (CUDA/OpenCL) |
| **System 19** | `system19_effect_presets.py` | — | Effect presets library |
| **System 20** | `system20_project_templates.py` | — | Project templates |
| **System 21** | `system21_knowledge_graph.py` | — | Knowledge graph |
| **System 22** | `system22_pattern_recognition.py` | — | Pattern recognition |
| **System 23** | `system23_trend_analysis.py` | — | Trend analysis |
| **System 24** | `system24_suggestion_engine.py` | — | Suggestion engine |
| **System 25** | `system25_self_improvement.py` | — | Self-improvement / learning |

### 2.3. After Effects Integration

| File | Lines | Role |
|---|---|---|
| `ae_integration.py` | 1,590 L | AE capabilities, render queue, JSX generation (36 routes) |
| `ae_render_pipeline.py` | 864 L | JSX builder + aerender.exe execution wrapper |

### 2.4. Updater

| File | Lines | Role |
|---|---|---|
| `updater/api.py` | — | Updater API |
| `updater/analysis.py` | — | Update analysis |
| `updater/apply.py` | — | Apply updates |
| `updater/backup.py` | — | Create backups |
| `updater/config.py` | — | Updater config |
| `updater/intake.py` | — | Intake new design |
| `updater/planner.py` | — | Update planner |
| `updater/security.py` | — | Security checks |
| `updater/store.py` | — | Update store |
| `updater/validate.py` | — | Validate updates |
| `updater/pipeline.py` | — | Pipeline orchestration |

> **Note:** The `updater/` package appears to be a separate auto-update subsystem with its own pipeline. Its relationship to the root-level sync scripts (`sync_design.py`, `cosmic_nix_updater.py`) is not yet fully mapped.

### 2.5. Verification

| File | Framework | Coverage |
|---|---|---|
| `backend/test_api.py` | pytest | Project CRUD, effects listing, render capabilities, render jobs, video library |

---

## 3. API surface (339 total routes)

### 3.1. `server.py` — 303 routes

**Static file routes (7):**

| Route | Purpose |
|---|---|
| `/` | Serves `backend/static/vite/index.html` (React app) |
| `/design` | Serves `backend/static/Cosmic-nix-update1-12.html` |
| `/uploads/<filename>` | Uploaded videos |
| `/demo_test/<filename>` | Demo test videos |
| `/thumbnails/<filename>` | Thumbnail cache |
| `/renders/<filename>` | Render outputs |

**REST API routes — 296 under `/api/`**

| API Group | Route prefix | Count | Primary system module |
|---|---|---|---|
| Project management | `/api/project/<id>` | 35 | system1_project_mgr |
| Learning/self-improvement | `/api/learning/` | 25 | system25_self_improvement |
| Timeline | `/api/timeline/` | 20 | system3_timeline |
| Composition | `/api/composition/` | 14 | system4a_composition |
| Compositor | `/api/compositor/` | 14 | system4_compositor |
| UI configuration | `/api/ui/` | 13 | system13_ui_config |
| Playback | `/api/playback/` | 10 | system12_playback |
| Performance | `/api/performance/` | 10 | system15_performance |
| Layer model | `/api/layer/` | 9 | system6a_layer_model |
| Audio | `/api/audio/` | 9 | system7_audio_mixer |
| Media | `/api/media/` | 8 | system2_media_import |
| Effects/VFX | `/api/effects-vfx/` | 8 | system5_effects_vfx |
| Render jobs | `/api/render-jobs/` | 8 | system19_effect_presets |
| GPU | `/api/gpu/` | 8 | system18_gpu_acceleration |
| Video | `/api/video/` | 7 | render_engine |
| Graph editor | `/api/graph/` | 7 | system10_graph_editor |
| AI/ML | `/api/ai/`, `/api/ml/` | 13 | ml_engine |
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
| Update | `/api/update/` | 3 | cosmic_nix_updater |
| Import queue | `/api/import-queue/` | 2 | system2_media_import |
| Effects | `/api/effects/` | 2 | effects_engine |
| Script | `/api/script/` | 1 | — |
| Recovery | `/api/recovery/` | 1 | system14_project_format |
| Render formats | `/api/render-formats/` | 1 | — |
| Render presets | `/api/render-presets/` | 1 | — |
| Health | `/api/health` | 1 | — |
| Server | `/api/server` | 1 | — |
| Sync | `/api/sync` | 1 | — |
| Version | `/api/version` | 1 | — |

**HTTP method distribution:** 164 POST · 102 GET · 20 PUT · 17 DELETE

### 3.2. `ae_integration.py` — 36 routes under `/api/ae/`

| Route | Method | Purpose |
|---|---|---|
| `/api/ae/capabilities` | GET | AE installation, GPU, models, shaders, effects counts |
| `/api/ae/status` | GET | AE status check |
| `/api/ae/system/compatibility` | GET | System compatibility report |
| `/api/ae/project/generate-jsx` | POST | Build JSX from timeline |
| `/api/ae/project/generate-render-jsx` | POST | Build render JSX |
| `/api/ae/project/templates` | GET | JSX project templates |
| `/api/ae/render/queue` | POST | Queue a render job |
| `/api/ae/render/status/<job_id>` | GET | Render job status |
| `/api/ae/render/cancel/<job_id>` | DELETE | Cancel render job |
| `/api/ae/render/execute` | POST | Execute aerender.exe |
| `/api/ae/render/cli` | POST | Build aerender CLI args |
| `/api/ae/render/templates` | GET | Render templates |
| `/api/ae/models/list` | GET | ML model listing |
| `/api/ae/models/local` | GET | Local ML models |
| `/api/ae/models/download/<model_name>` | POST | Download model |
| *(21 more routes continued)* | | |

Routes are registered via `register_ae_routes(app)` called at server startup (line 6436).

---

## 4. Database — `backend/projects.db` (SQLite)

### 4.1. Connection

```python
# From backend/database.py
conn = sqlite3.connect(DATABASE_PATH, check_same_thread=False)
conn.row_factory = sqlite3.Row
```

| Setting | Value |
|---|---|
| Engine | SQLite 3 (Python stdlib `sqlite3`) |
| Threading | `check_same_thread=False` (safe for Flask dev server) |
| Row factory | `sqlite3.Row` (dict-like access) |
| PostgreSQL migration path | Preserved in schema layer (per `ARCHITECTURE_CONTRACTS.md` P01.10) |

### 4.2. Schema — 12 tables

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

**Additional tables observed in `system11_render.py` / `system3_timeline.py`:** `nodes`, `connections` (compositor node graph)

---

## 5. External dependencies & media tools

### 5.1. Installed & available ✅

| Tool | Path | Version |
|---|---|---|
| **FFmpeg** | `ffmpeg` (on PATH) | `n9.0.1-11-ge47273f4d9-20260831` |
| **ffprobe** | `ffprobe` (on PATH) | same build |

### 5.2. Optional dependencies (not installed, gracefully degraded)

| Tool | Required by | Behavior if absent |
|---|---|---|
| **aerender.exe** | `ae_integration.py`, `ae_render_pipeline.py` | AE routes return capability=false; server still starts |
| **ONNX Runtime** | `ml_engine.py` | `ml_engine.is_available()` returns False; AI features degrade |
| **Whisper** | `system17_speech.py` | Speech routes return unavailable |

### 5.3. External runtime paths

```python
# From ae_integration.py (lines 29-32)
AE_INSTALL   = Path(r"E:/Adobe Apps/Adobe After Effects 2026")
AE_AERENDER = AE_INSTALL / "Support Files" / "aerender.exe"
AE_AFTERFX  = AE_INSTALL / "Support Files" / "AfterFX.exe"
```

---

## 6. Backend startup sequence

From `backend/server.py` lines 6,417–6,438:

1. Create Flask app with `static_folder='static'`, `static_url_path=''`
2. Load config from `config.py`
3. Initialize `Database(DATABASE_PATH)`
4. Initialize `EffectsEngine` + `EFFECT_DEFINITIONS`
5. Initialize `RenderEngine` + `get_render_engine()`
6. Initialize `MLEngine` + `get_ml_engine()` + `MLFeatures`
7. Import `system1-4` modules (eager)
8. Register `system5-25` modules (lazy, inside route handlers — `from system5_effects_vfx import ...`)
9. Register AE routes via `register_ae_routes(app)`
10. `app.run(host=127.0.0.1, port=5000, debug=True)`

### 6.1. Startup diagnostics output

```
======================================================================
VIDEO EDITOR AI - FLASK SERVER
======================================================================

Server running at: http://127.0.0.1:5000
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

## 7. Key facts

- `server.py` is 6,438 lines — it is a **single-file monolith** for the API layer.
- 185 `from system` imports are **lazy** (inside route handler functions), meaning unused systems add no startup cost.
- 4 modules are **eager imports**: `system1_project_mgr`, `system2_media_import`, `system3_timeline`, `system4_compositor`.
- The AE integration is self-contained in `ae_integration.py` (1,590 L) + `ae_render_pipeline.py` (864 L), registered at startup but does not block boot if AE is absent.
- Backend tests (`backend/test_api.py`) use pytest with Flask's `test_client`.
