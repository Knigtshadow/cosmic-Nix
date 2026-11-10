# Cosmic Nix — Authoritative Architecture Map (Phase 3)

**Project:** Cosmic Nix — AI Video Editor (Flask-served browser app)
**Branch:** `p00-baseline-reconstruction` · HEAD `6837f7c`
**Date:** 2026-10-08

**Authoritative architecture:** one active frontend (`frontend/` + built
`backend/static/vite/`), one active backend (`backend/`), one authoritative
updater (`updater/` package). This document records what is authoritative,
what is historical, and how the layers connect.

---

## 1. LAYER STACK

```
┌─────────────────────────────────────────────────────────────┐
│  Browser Window (Chromium/Chrome)                            │
│  User interacts at http://127.0.0.1:5000/                    │
├─────────────────────────────────────────────────────────────┤
│  FRONTEND LAYER (browser)                                    │
│  React + TypeScript + Vite                                   │
│  - frontend/src/      → 21,021 L TS/TSX source (production)  │
│  - frontend/index.html → design shell (source for build)     │
│  - backend/static/vite/ → Vite BUILD ARTIFACT (served at /)  │
│  - backend/static/vite/vendor/ → vendored runtime libs       │
│  - backend/static/index.html → legacy Babel JSX design HTML  │
├─────────────────────────────────────────────────────────────┤
│  API LAYER (localhost:5000)                                  │
│  Flask REST API (339 routes)                                 │
│  - backend/server.py (monolith)  ← single-file source        │
│  - backend/system1_*.py … system25_*.py (28 subsystems)      │
│  - backend/ae_integration.py + ae_render_pipeline.py         │
│  - backend/render_engine.py, ml_engine.py, effects_engine.py │
├─────────────────────────────────────────────────────────────┤
│  DATA & MEDIA LAYER                                          │
│  SQLite  : backend/projects.db (12 tables)                   │
│  FFmpeg  : backend/render_engine.py                          │
│  Media   : backend/uploads/, demo_test/, thumbnails/         │
├─────────────────────────────────────────────────────────────┤
│  AI & EFFECTS LAYER                                          │
│  - ONNX/Whisper (backend/ml_engine.py)                       │
│  - AE 2026 (backend/ae_integration.py)                       │
│  - Compositor (frontend/src/rendering/compositor.ts)         │
│  - Effects engine (backend/system5_effects_vfx.py)           │
└─────────────────────────────────────────────────────────────┘
```

---

## 2. AUTHORITATIVE IMPLEMENTATIONS

| System | Authoritative | Location | Historical / archived | Notes |
|---|---|---|---|---|
| Frontend (source) | ✅ ACTIVE | `frontend/src/` (21,021 L) | `frontend/static/` (old shell) | React + TS + Vite |
| Frontend (served at `/`) | ✅ ACTIVE | `backend/static/vite/` (Vite build artifact) | `backend/static/index.html` (Babel JSX, /design) | `static_url_path=''` in `backend/config.py` |
| Backend server | ✅ ACTIVE | `backend/server.py` | `backend/system_old` (stale worktree) | Flask monolith, 339 routes |
| Backend subsystems | ✅ ACTIVE | `backend/system1_*` … `system25_*` (28 files) | `cosmic-Nix/backend/` (stale) | 28 subsystems |
| Updater (new) | ✅ ACTIVE | `updater/` package + `tools/ui-update-engine/` | `cosmic_nix_updater.py` (root), `backend/sync_design.py`, `backend/design_updater.py` | superseding legacy |
| Database | ✅ ACTIVE | `backend/projects.db` + `backend/database.py` | `cosmic-Nix/backend/projects.db` | SQLite |
| Design (canonical) | ✅ ACTIVE | `Cosmic Nix.html` (uncommitted) | `backend/Cosmic Nix.html` (copy) | `backend/Cosmic Nix.html` served at `/design` |
| Render engine | ✅ ACTIVE | `backend/render_engine.py` (FFmpeg) | `backend/ae_render_pipeline.py` (AE) | AE is optional render backend |
| AI/ML | ✅ ACTIVE | `backend/ml_engine.py`, `backend/ae_integration.py`, `frontend/src/ai/` | `backend/system21_*` (knowledge graph etc.) | AI layer |

---

## 3. DETAILED COMPONENT MAP

### 3.1 Frontend (source of truth — PRODUCTION)
```
frontend/
├── index.html                      # HTML shell (2,642 L, source for build)
├── vite.config.ts                  # base:'/vite/', outDir:'../backend/static/vite', emptyOutDir:false
├── tsconfig.json
├── vitest.config.ts
├── tailwind.config.js
├── postcss.config.js
├── playwright.config.ts
├── package.json
├── package-lock.json
├── src/
│   ├── main.tsx                    # React entry (createRoot('#react-root'))
│   ├── app.tsx                     # App shell (panels + timeline + inspector + AI)
│   ├── styles.css
│   ├── styles/
│   │   └── variables.css
│   ├── arch/
│   │   └── cosmicSystems.ts
│   ├── components/
│   │   ├── cosmic/                 # CosmicWorkspace + nodes + canvas
│   │   │   ├── CosmicWorkspace.tsx
│   │   │   ├── CompNode.tsx, TransformNode.tsx, MediaNode.tsx,
│   │   │   ├── LumetriNode.tsx, PreviewNode.tsx
│   │   │   ├── NodeGraphCanvas.tsx, StarfieldCanvas.tsx
│   │   │   ├── FloatingAIPrompt.tsx, CosmicNode.tsx
│   │   │   └── ... 
│   │   ├── crimson/                # CrimsonWorkspace + panels
│   │   │   ├── CrimsonWorkspace.tsx
│   │   │   ├── ProjectPanel.tsx, PreviewPanel.tsx
│   │   │   ├── TimelineShell.tsx, InspectorPanel.tsx
│   │   │   ├── EffectsPanel.tsx, LayerPanel.tsx
│   │   │   ├── MediaLibrary.tsx, ProjectManager.tsx
│   │   │   ├── RenderQueue.tsx
│   │   │   └── ... 
│   │   ├── Panels (TabSelector, TopBar, RecoveryPrompt, ...)
│   │   ├── components/AppShell.tsx, Icon.tsx, ...
│   │   └── ...
│   ├── stores/                     # Zustand stores
│   │   ├── appStore.ts, editor-store.ts, editor-machine.ts
│   │   ├── layerPropertyStore.ts, propertyStore.ts
│   │   ├── selectionStore.ts, timelineStore.ts, undoStore.ts
│   │   ├── workspaceStore.ts, preferencesStore.ts
│   │   └── index.ts
│   ├── engines/                    # project/media/keyframe/waveform/folder
│   │   ├── mediaEngine.ts, projectEngine.ts
│   │   ├── keyframeEngine.ts, folderEngine.ts
│   │   ├── waveformEngine.ts
│   │   └── ... 
│   ├── rendering/                  # WebGL compositor, Three.js 3D, effects
│   │   ├── compositor.ts
│   │   ├── three-3d.ts
│   │   ├── shader-pipeline.ts
│   │   ├── effects/effect-chain.ts
│   │   ├── layer-quad.ts
│   │   ├── proxy-cache.ts
│   │   └── virtualized-timeline.ts
│   ├── ai/                         # AI client + panel
│   │   ├── ai-client.ts
│   │   └── ai-panel.ts
│   ├── api/                        # API client
│   │   ├── api-client.ts, client.ts
│   │   └── ...
│   ├── interaction/                # drag/drop, gsap, interact, resize
│   │   ├── dnd-timeline.ts
│   │   ├── gsap-helpers.ts
│   │   ├── interact-manager.ts
│   │   └── panel-resize.ts
│   ├── panels/                     # conform, keyframes, stabilize, storyboard
│   ├── ui/                         # react-ui, shadcn-primitives, shadcn
│   ├── utils/                      # toast
│   └── test/                       # vitest unit tests
├── public/
│   └── vendor/                     # ALL offline runtime libs
│       ├── react.production.min.js
│       ├── react-dom.production.min.js
│       ├── babel.min.js
│       ├── tailwind.min.js
│       ├── three.min.js
│       ├── fontawesome/ (CSS + webfonts)
│       ├── fonts/ (Inter, JetBrains Mono, ...)
│       ├── lucide.min.js
│       ├── placeholder.svg
│       ├── fonts.css
│       └── placeholder.svg
├── js/
│   └── video-library.js            # legacy JS (stale)
├── static/
│   └── index.html                  # old standalone design shell
```

### 3.2 Backend (source of truth)
```
backend/
├── server.py                       # Flask monolith (339 routes)
├── config.py                       # paths, settings, presets, GPU/ML
├── config/
│   ├── preferences.json
│   └── ui_prefs.json
├── database.py                     # SQLite layer
├── database.py.bak                 # backup (untracked)
├── effects_engine.py
├── render_engine.py                # FFmpeg render engine
├── ml_engine.py                    # ONNX/Whisper ML engine
├── ae_integration.py               # AE 2026 bridge + routes
├── ae_render_pipeline.py
├── system1_project_mgr.py          # CRUD, versioning, auto-save, crash recovery
├── system2_media_import.py         # media import, asset browser, drag-drop
├── system3_timeline.py             # timeline tracks, clips, playhead
├── system4_compositor.py           # compositor engine
├── system4a_composition.py         # composition model
├── system5_effects_vfx.py          # effects + VFX
├── system6_color_grading.py        # color grading
├── system6a_layer_model.py         # layer model
├── system7_audio_mixer.py          # audio mixer
├── system8_transitions.py          # transitions
├── system9_text_graphics.py        # text/graphics
├── system10_graph_editor.py        # graph editor
├── system11_render.py              # render
├── system12_playback.py            # playback
├── system13_ui_config.py           # UI config
├── system14_project_format.py      # project format
├── system15_performance.py         # performance
├── system16_testing.py             # testing
├── system17_speech.py              # speech
├── system18_gpu_acceleration.py    # GPU acceleration (RTX 5050 NVENC)
├── system19_effect_presets.py      # effect presets
├── system20_project_templates.py   # project templates
├── system21_knowledge_graph.py     # AI knowledge graph
├── system22_pattern_recognition.py # pattern recognition
├── system23_trend_analysis.py      # trend analysis
├── system24_suggestion_engine.py   # suggestion engine
├── system25_self_improvement.py    # self-improvement
├── system2a_asset_registry.py      # asset registry
├── requirements.txt
├── README.md
├── SETUP.md
├── static/                         # design HTML + Vite build output
│   ├── index.html                  # 93 KB, /design
│   ├── Cosmic-nix-update1-12.html  # 93 KB, /design (identical to index.html)
│   ├── Cosmic-nix-update1-13.html  # archive
│   ├── Cosmic-nix-update1-14.html  # archive
│   └── vite/                       # protected Vite build artifact
│       ├── index.html              # 995 B, served at /
│       ├── main.js
│       ├── main.css
│       ├── react-vendor.js
│       ├── three-vendor.js
│       └── vendor/                 # offline runtime libs (protected)
├── backups/                        # project auto-save crash copies
├── uploads/                        # uploaded videos
├── demo_test/                      # demo videos
├── thumbnails/                     # thumbnails
├── renders/                        # render output
├── test_api.py                     # backend API tests
├── test_project_mgr.db
├── test_results.json
├── server.log, server_restart.log
├── verify_integration.py
└── venv/ (156M)                    # Python venv
```

### 3.3 API layer (localhost:5000)
339 routes in `backend/server.py` (grep shows 303 in server.py + 36 in AE).
Key curated routes:

| Method | Path | Purpose |
|---|---|---|
| GET | `/` | Serve React app (`backend/static/vite/index.html`) |
| GET | `/design` | Serve Phoenix design (`backend/Cosmic Nix.html`) |
| GET | `/uploads/<path>` | Serve uploads |
| POST | `/api/video/metadata` | video metadata extraction |
| POST | `/api/video/upload` | upload video |
| GET | `/api/video/library` | library |
| POST | `/api/video/delete` | delete video |
| POST | `/api/video/create-test` | create test video |
| POST | `/api/video/thumbnail` | generate thumbnail |
| GET | `/api/project` | list projects |
| POST | `/api/project` | create project |
| GET | `/api/project/<id>` | get project |
| PUT | `/api/project/<id>` | update project |
| DELETE | `/api/project/<id>` | delete project |
| POST | `/api/project/<id>/save-as` | save as |
| POST | `/api/project/<id>/duplicate` | duplicate |
| GET | `/api/project/<id>/integrity` | integrity |
| POST | `/api/project/<id>/lock` | lock |
| POST | `/api/project/<id>/unlock` | unlock |
| (AE routes) | via `register_ae_routes` | AE integration routes |
| (updater API) | via `updater/` package | auto-update API |

---

## 4. DATA / DATABASE

- **Database:** SQLite `backend/projects.db` (12 tables).
- **Database layer:** `backend/database.py` (SQLite wrapper).
- **Project manager:** `backend/system1_project_mgr.py` (CRUD, versioning,
  auto-save every 60s, crash recovery, full serialization).
- **Backup:** `backend/backups/` (crash-recovery copies).

---

## 5. RENDERING

- **Video decode/analyze:** FFmpeg via backend/render_engine.py + system2_media_import.py.
- **Backend compositor:** `backend/system4_compositor.py`.
- **Backend render:** `backend/render_engine.py` (FFmpeg, libx264, GPU NVENC).
- **AE render (optional):** `backend/ae_render_pipeline.py` + `backend/ae_integration.py`
  (AE 2026 bridge, `aerender.exe`).
- **Frontend WebGL compositor:** `frontend/src/rendering/compositor.ts`.
- **Frontend 3D viewport:** `frontend/src/rendering/three-3d.ts` (Three.js).
- **Frontend effects:** `frontend/src/rendering/effects/effect-chain.ts`.
- **GPU acceleration:** `backend/system18_gpu_acceleration.py` (NVIDIA RTX 5050).

---

## 6. MEDIA PIPELINE

```
Video file path (client) → POST /api/video/upload (path, not bytes)
  → ffprobe/ffmpeg metadata (system2_media_import.py, render_engine.py)
  → library (POST /api/video/library)
  → clip in timeline (system3_timeline.py)
  → clips in timeline (system4_compositor.py)
  → effects (system5_effects_vfx.py)
  → render (FFmpeg render_engine.py + GPU NVENC)
  → output to backend/uploads/ or backend/renders/
  → thumbnail (POST /api/video/thumbnail)
```

---

## 7. AI LAYER

```
Frontend (ai-client.ts, ai-panel.tsx) 
  → backend routes (AI services)
  → backend/ml_engine.py (ONNX + Whisper)
  → backend/ae_integration.py (AE 2026 AI/render bridge)
  → backend/system21_knowledge_graph.py (knowledge graph)
  → backend/system22_pattern_recognition.py (pattern recognition)
  → backend/system23_trend_analysis.py (trend analysis)
  → backend/system24_suggestion_engine.py (suggestion engine)
  → backend/system25_self_improvement.py (self-improvement)
```

---

## 8. STATE MANAGEMENT (frontend, Zustand)
```
appStore.ts, editor-store.ts, editor-machine.ts (XState),
layerPropertyStore.ts, propertyStore.ts, selectionStore.ts,
timelineStore.ts, undoStore.ts, workspaceStore.ts, preferencesStore.ts
```

---

## 9. COMMUNICATION (frontend ↔ backend)
```
HTTP REST (Flask, 127.0.0.1:5000)
  - server.py routes (339 routes)
  - updater API routes (updater/ package)
  - client.ts + api-client.ts in frontend
  - fetch/axios calls from React components
  - Video files: passed as file PATHS (not loaded into memory) — saves RAM
```

---

## 10. UPDATER

See `docs/consolidation/UPDATER_MAP.md` for the detailed updater map.

---

## 11. SHARED / MISSING SYMBOLS

| Item | Status |
|---|---|
| Frontend + backend communication | CONFIGURED (REST API) |
| Tauri/desktop layer | NOT PRESENT — app is a browser app served by Flask |
| Installer/packaging | none (manual) |
| Vite build artifact | `backend/static/vite/` (regenerated by `npm run build`) |

---

## 12. ARCHITECTURE PRINCIPLES

1. **One authoritative frontend:** `frontend/` + built
   `backend/static/vite/` (served at `/`).
2. **One authoritative backend:** `backend/` server.py + system modules.
3. **One authoritative updater:** `updater/` package + `tools/ui-update-engine/`.
4. **One authoritative design:** `Cosmic Nix.html` canonical design source;
   `backend/Cosmic Nix.html` served at `/design`.
5. **HTML design files are references, not production source.** The React
   frontend is the production implementation source of truth.
6. **Generated build output (`backend/static/vite/`) is protected** — the
   updater refuses to overwrite it with design HTML.
7. **Offline runtime is mandatory** — all libs vendored at
   `backend/static/vite/vendor/` and `frontend/src/public/vendor/`.
