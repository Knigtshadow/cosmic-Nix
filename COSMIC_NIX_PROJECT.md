---
name: cosmic-nix
description: Cosmic Nix AI Video Editor — project state, architecture, debug/fix guide, and build roadmap (P01–P23).
version: 1.0.0
author: Hermes Agent
tags: [cosmic-nix, video-editor, ai-video, flask, react, vite, after-effects]
category: project
---

# COSMIC Nix — Project File

Project-level documentation for the **Cosmic Nix** AI video-editing application, organized into sections and sessions for debugging, fixing errors, and building the rest of the app.

> Source of truth note: this project has five "souls" — the production frontend (`frontend/src/`), the served build artifact (`backend/static/vite/`), the production backend (`backend/`), the design reference (`Cosmic Nix.html` + `/design`), and the updater (`updater/` + `tools/ui-update-engine/`). Never let a change touch more than one soul.

---

## 1. Project Overview

| Property | Value |
|---|---|
| **Name** | Cosmic Nix — AI Video Editor |
| **Repo root** | `D:\AI projects\Applications\Cosmic_Nix` |
| **Branch** | `p00-baseline-reconstruction` · 74 commits |
| **Type** | Local-first, Electron Desktop App + Web browser AI video editor |
| **Desktop Shell** | Electron v33.4.11 (Hardware WebGPU + WebCodecs + SharedArrayBuffer + Preload IPC) |
| **Frontend** | React 19 + TypeScript + Vite + Tailwind CSS + Three.js |
| **Workspaces** | Crimson Timeline (AE 2026) · Cosmos Nodes (DAG/PDG) · Atelier UI Studio (Figma Mode) |
| **Backend** | Python 3.11 + Flask + SQLite |
| **Render** | FFmpeg (H.264/NVENC), optional Adobe After Effects 2026 `aerender.exe` |
| **ML** | ONNX / Whisper (optional, offline-capable) |
| **Design** | Dark Phoenix ("Cosmic") + Crimson workspace |
| **Hardware target** | Windows 11, RTX 5050 8GB, i7-14600HX, 16GB RAM |
| **Run port** | `http://127.0.0.1:5000` |

> Do **not** redesign during consolidation. Translation of the design HTML into React is a later phase, not the current one.

---

## 2. Architecture Reference (source of truth)

**Production frontend** → `frontend/src/` (React 19 + TS + Vite). Served at `/` by `backend/static/vite/index.html` (the Vite build artifact).

**Production backend** → `backend/server.py` (Flask, ~339 routes) + `backend/database.py` (SQLite) + 28 system modules.

**Design canonical** → `Cosmic Nix.html` (repo root) + `backend/Cosmic Nix.html` (served at `/design`). Content-reference, never production source.

**Updater** → `updater/` package + `tools/ui-update-engine/`. Plan-only for this React/Vite project.

**Rollback** → `Project Design/Rollback/`, `backend/backups/`, `git stash`, `local-remote.git` (local bare repo).

---

## 3. Sections (Subsystems)

### A. Frontend — `frontend/src/`
- **Entry:** `main.tsx` → `app.tsx` (App shell)
- **Workspaces:** `components/cosmic/` (node-graph canvas, 5 node types, gradient wires), `components/crimson/` (3-column timeline panel), `components/` (global shell, panels, top bar)
- **Store:** `stores/` (Zustand: `appStore`, `workspaceStore`, `timelineStore`, `undoStore`, `selectionStore`, `propertyStore`, `layerPropertyStore`, `animationStore`, `editor-store`, `editor-machine`, `preferencesStore`)
- **Engines:** `engines/` (project, media, timeline, keyframe, folder, waveform, prototypeRouter, compEngine)
- **Rendering:** `rendering/` (3D viewport, compositor, shader pipeline, layer-quad, virtualized timeline, proxy-cache)
- **AI:** `ai/` (client + panel)
- **Interaction:** `interaction/` (dnd-timeline, gsap-helpers, interact-manager, panel-resize)
- **Media:** `media/media-engine.ts`
- **Test:** `test/` (api-client, app-mount, cube-lut, lut, undoStore)
- **Types:** `types/Project.ts`, `global.d.ts`; **UI:** `ui/shadcn-primitives.ts`, `react-ui.ts`
- **Styles:** `index.css`, `styles.css`, `styles/variables.css`

### B. Backend — `backend/`
- **`server.py`** — Flask monolith (339 routes): video API, LUT API, project API, composition API, asset registry API, layer model API, track/clip/effects/keyframe APIs, render routes
- **`database.py`** — SQLite layer (tables: projects, tracks, clips, transitions, effects, keyframes, markers, render_jobs, ml_results, thumbnails, system_settings, project_versions)
- **Config** — `config.py` (paths, server, defaults, presets, GPU/ML/AE config)
- **Engines** — `effects_engine.py`, `render_engine.py`, `ml_engine.py`, `lut_engine.py`, `tracking_engine.py`
- **System modules (28)** — `system1_project_mgr.py` … `system25_*.py`, `system2a_asset_registry.py`, `system4a_composition.py`, `system6a_layer_model.py`
- **Integration** — `ae_integration.py` (AE 2026 bridge), `ae_render_pipeline.py`, `design_updater.py`, `sync_design.py`
- **Tests** — `test_api.py` (9 tests), `test_results.json`

### C. Design & Updater
- **`Cosmic Nix.html`** — canonical design source (served at `/design`)
- **`updater/`** package — `updater/__main__.py`, `adapters/` (react_vite.py, static_design.py), `analysis.py`, `apply.py`, `backup.py`, `cli.py`, `config.py`, `history.py`, `intake.py`, `mapping.py`, `models.py`, `pipeline.py`, `planner.py`, `report.py`, `security.py`, `store.py`, `validate.py`
- **`tools/ui-update-engine/`** — the design-sync engine (Applied/Backups/Incoming/Processing/ProjectProfiles/Rejected/Reports/UpdateHistory directories)

### D. Peripheral / Research
- **`src-cpp/`** — `ae_timeline_engine.cpp/.h` (C++ AE timeline engine, optional)
- **`src-tauri/`** — Rust desktop app *does not exist* in main branch; Tauri is a desired-but-not-present direction
- **`docs/`** — architecture, design, implementation, research, consolidation maps
- **`Project Design/`** — design research + rollback copies
- **`Instructions/`** — instruction documentation (currently empty in place)
- **`archive/`** — historical design iterations, rollback, update copies, embedded repos, old builds

---

## 4. Sessions (Debug & Build Roadmap)

These are the agent sessions/workstreams. Each is a discrete task with acceptance criteria.

### Session 0 — Environment & Health
- Validate the build lifecycle: `cd frontend && npm install && npm run build` (expect 0 errors, 109 modules) + `npm run lint` + `npm run test:run`.
- Validate backend: `cd backend && pip install -r requirements.txt && python -m pytest test_api.py` (expect 9/9).
- Start server: `python backend/server.py`; confirm `GET /` → HTTP 200.
- Confirm `backend/static/vite/` is protected build output — never edit directly.

### Session 1 — Project Lifecycle & Persistence (P01 foundation)
- Add project presets (1080p/4K/vertical 9:16/custom) to `config.py` `PROJECT_PRESETS`.
- Add `project_versions` table + auto-save to `database.py`.
- Add `/api/project/save-state`, `/api/project/restore-state`, `/api/project/integrity`, `/api/project/lock`, `/api/project/unlock`, `/api/project/save-as`, `/api/project/duplicate` routes (already partly present in `server.py`).
- Acceptance: create → save-state → restore → duplicate works; integrity scan reports zero errors.

### Session 2 — Project Shell & Workspaces (P02)
- Build the app shell in `frontend/src/app.tsx` with Cosmic (node-graph) + Crimson (timeline) workspaces.
- Wire the Zustand stores; verify `useAppStore()` mounts the shell.
- Acceptance: app renders, both workspaces switch, store persists.

### Session 3 — Project Lifecycle, Persistence & Recovery (P03)
- Full project CRUD in React + backend sync (`projectEngine.ts`).
- Auto-save + version history (last 5 states).
- Missing-file recovery (re-link).
- Acceptance: create/open/save/recover project across restart.

### Session 4 — Composition & Nesting (P04)
- Implement `system4a_composition.py` fully (compositions, layers, nesting, ancestors/descendants).
- Wire `/api/composition/*` routes + React components.
- Acceptance: create/nest/duplicate/composition integrity works end-to-end.

### Session 5 — Media Ingestion & Asset Browser (P05)
- Thumbnails (FFmpeg `-ss`/`-vframes` at 25/50/75%), waveforms (showwavespic), proxies (720p, `ultrafast`).
- Batch import + media pool view + bin/folder organization.
- `/api/media/import`, `/api/media/thumbnail`, `/api/media/waveform`, `/api/media/proxy` routes.
- Acceptance: import completes, thumbnail/waveform/proxy generated and displayed.

### Session 6 — Layer Model (P06)
- `system6a_layer_model.py` — layers, hierarchy, switches, modes.
- `/api/layer/*` routes (create/get/update/delete/duplicate/parent/toggle switch/set timing/reorder/integrity).
- Acceptance: create/parent/toggle-switch/reorder/integrity in React.

### Session 7 — Properties & Transforms (P07)
- Transform (position/scale/rotation/opacity/anchor) + keyframe data model.
- `/api/layer/<id>/transform` + `/api/clip/<id>/keyframes` endpoints (already in `server.py`).
- Acceptance: transform edits persist; keyframe add/update/delete.

### Session 8 — Timeline Editing (P08)
- Clip ops: split (razor C), delete, ripple delete, duplicate, slip, slide, truncate.
- Trim handles, ripple edit, time remap (speed keyframes).
- `/api/timeline/*` routes + `Timeline`/`Track`/`Clip` models (already in `system3_timeline.py`).
- Acceptance: full trim/split/ripple/slip/slide cycle.

### Session 9 — Keyframe Animation (P09)
- Keyframe data model + interpolation (linear/bezier/hold/ease).
- Keyframe editor + timeline diamond rendering.
- `/api/clip/<id>/keyframes` endpoints (already in `server.py`).
- Acceptance: keyframe add/move/delete/velocity + graph editor.

### Session 10 — Graph Editor (P10)
- Speed graph + value graph view (AE-style). Keyframe influence handles.
- Integration with `keyframeEngine.ts` + `propertyStore.ts`.
- Acceptance: velocity editing + graph navigation.

### Session 11 — Shapes & Vector Paths (P11)
- Rectangle/ellipse/polygon/star/pen tools; shape properties (fill/stroke/corner radius/feather).
- Acceptance: draw + animate a shape.

### Session 12 — Text & Typography (P12)
- Text tool, full text editor (font/size/style/alignment/color), text on path, text animator, text presets.
- `/api/text/*` routes.
- Acceptance: add/format/animate text.

### Session 13 — Masks, Mattes & Compositing (P13)
- Mask system (add/remove/properties), matte generation, blend modes (13+), motion blur, 3D layer system.
- `/api/composition/<id>/layers` (already) + mask endpoints.
- Acceptance: mask a clip, apply blend mode, motion blur.


### Session 13.5 — Graphics: Shader Graph (NEW)
### One-line pitch
Turn the project's existing HLSL/*.csod shader references into a semi-visual shader graph editor, so custom GPU effects (glow, bloom, film grain, vignette, chromatic aberration, color passes) are built by wiring small GLSL shader blocks — compiled to WebGL at runtime, no code required.
### Why it fits
- **Already referenced, not yet built.** The roadmap (P14) cites 272 .csod HLSL shaders as "algorithm reference for WebGL implementation" — this converts that reference into the actual implementation.
- **Fits the hardware focus.** The project targets RTX 5050 8GB; every frame already passes through `frontend/src/rendering/shader-pipeline.ts` and `three-3d.ts`. The GPU is the one machine resource that runs free right now.
- **Fits the architecture.** Reuses the compositor (`compositor.ts`), node graph (`NodeGraphCanvas.tsx`), and the WebGL/Three.js pipeline. No rewrite required.
- **Offline-capable.** Glow/grain/vignette are pure WebGL — no CDN, no online AI, no network. It works with network disabled, which the project's core requirement demands.
- **Cross-pollinates the roadmap.** Shader passes feed the Effects engine (P14), the Timeline (P08), and the Compositor (P04).
### Where it plugs in
| Piece | File | Job |
|---|---|---|
| Node graph canvas | `frontend/src/components/cosmic/NodeGraphCanvas.tsx` | existing graph canvas — extend to accept shader nodes |
| Compositor | `frontend/src/rendering/compositor.ts` | apply the compiled shader pass to frames |
| Shader pipeline | `frontend/src/rendering/shader-pipeline.ts` | build the real-time 2D/3D shader |
| Three.js 3D viewport | `frontend/src/rendering/three-3d.ts` | optional: apply shader to 3D viewport |
| Backend effect registry | `backend/effects_engine.py` | register a `GLSLShader` category |
| Server API | `backend/server.py` | add `/api/shader/graph`, `/api/shader/compile`, `/api/shader/apply` |
### Scope (pilot — high value, low risk)
1. Five primitive shader blocks: `math` (scalar/vector ops), `color` (mix/balance), `blur` (box Gaussian), `mask` (alpha clip), `write` (output). Each is a runnable GLSL snippet with editable uniforms.
2. A 2D node canvas (extend `NodeGraphCanvas.tsx`) where you drag nodes and wire ports.
3. A real-time preview overlay in the Cosmic workspace showing the shader applied to the current clip.
4. One backend effect (`GLSLShader`) that stores the wired graph as JSON and applies it at render time.
5. Tests: compile a fixed graph → assert the GLSL compiles → run the single-pixel shading test.
### Acceptance criteria
- [ ] A user can drag 5 shader nodes and wire them together in the 2D canvas.
- [ ] The graph compiles to a valid fragment shader and applies to the live timeline in real time.
- [ ] The same shader runs in the 3D viewport.
- [ ] A custom shader can be saved as a project effect (in `backend/effects_engine.py`), not only a preview.
- [ ] **Offline:** the app launches and the shader preview works with `network` disabled.
- [ ] A GLSL "inspect/source" view lets the user see and edit the generated fragment shader.
### Effort & priority
- **Effort:** Med-High (new rendering subsystem: node canvas + graph compile + preview + backend effect). ~1 agent-session each for: (a) node canvas + compile step, (b) preview + 3D viewport, (c) backend effect + API.
- **Priority:** High — the single largest missing capability that directly uses the RTX 5050's GPU and differentiates Cosmic Nix from the baseline React/Flask stack.

### Session 14.5 — Effects Engine (P14)
- Extend existing 30 effects; add: Gaussian Blur, Exposure, Color Correction, Curves, Levels, Lumetri Color, Ultra Key, Noise, Glow, Drop Shadow, Gradient, Text, Sharpen, Posterize, Channel Blur.
- `/api/effects/*` routes (already in `server.py`).
- Acceptance: add/effect-stack/reorder/enable-disable presets.

### Session 15.5 — Audio Mixer (P15)
- Unlimited audio tracks, clip volume/pan/pitch/delay/fade, audio keyframes.
- `/api/audio/*` routes + EQ/compressor/reverb/delay effects.
- Waveform generation (already listed in Session 5).
- Acceptance: mix audio, automate volume, export mixdown.

### Session 16.5 — Preview, Playback, Cache (P16)
- Playback with proxy workflow, LRU frame cache, virtualized timeline.
- `/api/playback/*` / `/api/proxy/*` routes.
- Acceptance: smooth scrub at 10+ clips on RTX 5050 8GB.

### Session 17.5 — Render & Export (P17)
- Render queue (priority/status/progress), batch render, render presets, NVENC (RTX 5050), all export formats.
- `/api/render/*`, `/api/export/*` routes.
- Acceptance: render a project to H.264/H.265 (NVENC) + ProRes.

### Session 18.5 — 3D, Cameras, Lights (P18)
- 3D layer system, Z-position, 3D camera, lights, depth of field, shadows.
- `/api/rendering/*` + `three-3d.ts` + `compositor.ts` work.
- Acceptance: 3D camera-track + depth of field.

### Session 19.5 — Expressions & Debugging (P19)
- Expression language: `time`, `value`, `wiggle()`, `loopOut()`, `linear()`, `ease()`, `clamp()`, math functions.
- Expression field on each property.
- Debugger: breakpoints on timeline, property inspector, expression parser.

### Session 20.5 — Scripting & Plugins (P20)
- Plugin/extension host, scripting API, extension marketplace.
- `/api/plugins/*` routes.

### Session 21.5 — AI Features (P21)
- Transcription (Whisper ONNX, ~300MB), A-roll detection, B-roll suggestions, on-screen text suggestions, trend-based edits.
- Isolated behind explicit service boundaries; offline fail gracefully.
- Acceptance: transcribe a clip offline; A-roll detect; suggest B-roll.

### Session 22.5 — Undo/Redo, Search, Accessibility, Performance (P22)
- Full undo/redo (Ctrl+Z/Y), global search, accessibility (ARIA, keyboard nav), performance (virtual scroll, debounced updates, LRU cache).
- Acceptance: undo/redo tree; search across project; a11y audit passes.

### Session 23.5 — Integration, Hardening & Release (P23)
- End-to-end workflow tests, performance tests, stress tests (50 clips, 20 effects, 4K).
- Release packaging (NSIS), update check, rollback verification.
- Acceptance: `npm run build` clean; full test suite pass; packaged installer.

---

## 5. Debug & Fix Guide

### How to start the app
- **Backend:** `cd backend && pip install -r requirements.txt && python server.py` → `http://127.0.0.1:5000`
- **Frontend (dev):** `cd frontend && npm install && npm run dev`
- **Frontend (prod build):** `cd frontend && npm run build && npm run preview`

### How to run tests
- **Frontend:** `cd frontend && npm run test:run` (vitest)
- **Backend:** `cd backend && python -m pytest test_api.py`
- **Type check:** `cd frontend && npx tsc --noEmit`

### Debugging workflow
1. Read the error: console output, server log (`backend/server.log`), `server_output.log`.
2. Isolate: is the failing module in `frontend/src/` (source of truth) or `backend/static/vite/` (generated artifact — do not edit)?
3. Reproduce with the smallest path: edit → build → serve → observe.
4. Fix in the source file; rebuild; re-test.
5. Verify with evidence (run the actual test command; do not claim passed without evidence).

### Known error patterns observed in the working tree
- **CRLF line-ending warnings** on some modified backend/frontend files. Harmless, but set `git config core.autocrlf input` if you want clean diffs.
- **Modified files** (already uncommitted): 16 frontend UI files + 16 backend files in Cosmic Nix, plus 8 new files in the backend. Check `git status` before making changes so you know what is already in flight.
- **Generated artifact:** `backend/static/vite/` is the Vite build output. It is regenerated from `frontend/src/` — edit source, not the artifact.
- **Protected paths** (per `REMOVAL_MAP.md`): `backend/static/vite/`, `backend/Cosmic Nix.html`, `Project Design/`, `Instructions/`, `updater/`, `tools/ui-update-engine/`. Do not delete or overwrite without human approval.

### Rollback
- `Project Design/Rollback/` — design revisions
- `backend/backups/` — project auto-save copies
- `git stash` — backend WIP
- `git worktree` — `Bug_Fixes`, `Frontend_Design`
- `local-remote.git/` — local bare repo (push target)

---

## 6. Build & Test Instructions

### Frontend build & test
```bash
cd frontend
npm install
npm run lint
npm run test:run      # vitest (15 tests)
npm run build         # tsc && vite build  (expect 0 errors, 109 modules, 1.56s)
```

### Backend build & test
```bash
cd backend
pip install -r requirements.txt
python -m pytest test_api.py          # expect 9/9
python -c "from server import app; print(app.url_map)"   # confirm 339 routes
```

### Git
```bash
git status
git branch
git worktree list
```

### Manual checks (when adding a feature)
1. Start server + frontend.
2. Exercise the workflow via the UI or a REST client (curl / httpie).
3. Confirm DB state changes (check `backend/projects.db`).
4. Confirm offline-capable (network disabled → app must still start).

---

## 7. References

| Reference | Location |
|---|---|
| Master instructions | `docs/hermes/MASTER_INSTRUCTIONS.md` |
| Start here | `docs/hermes/START_HERE.md` |
| Consolidated execution guide | `docs/hermes/CONSOLIDATED_EXECUTION_GUIDE.md` |
| Project truth | `docs/hermes/PROJECT_TRUTH.md` |
| Architecture contracts | `docs/architecture/ARCHITECTURE_CONTRACTS.md` |
| Project architecture baseline | `docs/architecture/PROJECT_ARCHITECTURE_BASELINE.md` |
| Architecture audit | `docs/architecture/ARCHITECTURE_AUDIT.md` |
| Current design | `docs/design/CURRENT_DESIGN.md` |
| Feature registry | `docs/design/FEATURE_REGISTRY.md` |
| Frontend source of truth | `docs/design/FRONTEND_SOURCE_OF_TRUTH.md` |
| Implementation plan (P01–P23) | `docs/implementation/IMPLEMENTATION_PLAN.md` |
| Implementation progress | `docs/implementation/IMPLEMENTATION_PROGRESS.md` |
| Implementation ready | `docs/implementation/IMPLEMENTATION_READY.md` |
| AE knowledge (research) | `docs/research/AE2026_KNOWLEDGE.md` |
| AE integration prompt | `docs/research/AE2026_INTEGRATION_PROMPT.md` |
| Updater map | `docs/consolidation/UPDATER_MAP.md` |
| Architecture map | `docs/consolidation/ARCHITECTURE_MAP.md` |
| Final status (on hold) | `docs/consolidation/FINAL_PROJECT_STATUS.md` |

---

## 8. Quick Contacts

- **Supported command:** `python -m updater` → dashboard at `http://127.0.0.1:8765/app`
- **API root:** `http://127.0.0.1:5000/api/`
- **Design reference:** `http://127.0.0.1:5000/design`
- **Key rules:** do not redesign during consolidation; do not replace React with HTML; do not delete without approval; do not edit `backend/static/vite/`.
