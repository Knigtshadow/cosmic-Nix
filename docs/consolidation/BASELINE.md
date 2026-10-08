# Cosmic Nix — Consolidation Baseline

**Project:** Cosmic Nix — AI Video Editor (Flask-served browser app)
**Branch:** `p00-baseline-reconstruction` · HEAD `6837f7c`
**Audit date:** 2026-10-08
**Phase 0 — Safety Check (read-only, no deletions)**

---

## 1. PROJECT ROOT

```
D:/AI projects/Applications/Cosmic_Nix          (linux path /d/AI projects/Applications/Cosmic_Nix)
```

## 2. GIT BRANCH

- Current branch: `p00-baseline-reconstruction` (checked out)
- Local branches:
  `3d-scene`, `AlphaNix_backend`, `Backend`, `Bug_Fixes`, `Final_Build`,
  `Frontend_Design`, `Implementation`, `ae-vfx-integration`, `agents/*`,
  `ai-layer`, `creative-engine`, `main`, `master`, `performance`,
  `phase-9-react-adoption`, `start-clean`
- Remote-tracking refs: `local-origin/*`, `origin/*`, `new-origin/*`
- HEAD = `6837f7c` "fix(ui): remove obsolete design file after consolidation"

## 3. GIT STATUS

```
On branch p00-baseline-reconstruction
Your branch is ahead of 'local-origin/p00-baseline-reconstruction' by 4 commits.
Untracked files:
  Cosmic_Nix_Alpha.html
  IMPLEMENTATION_READY.md
  New/
  backend/design_test.html
  backend/static/Cosmic-nix-update1-12.html
  backend/static/index.html
  cosmic-Nix/
  frontend/nul
  nul
  p01_feature_record.md
```

Local commits ahead: 4 (not yet pushed to `local-origin`).

## 4. GIT WORKTREES

| Worktree path | Branch | HEAD |
|---|---|---|
| `D:/AI projects/Applications/Cosmic_Nix` | `p00-baseline-reconstruction` | `6837f7c` |
| `D:/AI projects/Applications/Cosmic_Nix/.worktrees/Bug_Fixes` | `Bug_Fixes` | `b41f294` |
| `D:/AI projects/Applications/Cosmic_Nix/.worktrees/Frontend_Design` | `Frontend_Design` | `8e81fe4` |

## 5. ALL BRANCHES (top-level)

`3d-scene`, `AlphaNix_backend`, `Backend`, `Bug_Fixes`, `Final_Build`,
`Frontend_Design`, `Implementation`, `ae-vfx-integration`, `agents/*`,
`ai-layer`, `creative-engine`, `main`, `master`, `p00-baseline-reconstruction`,
`performance`, `phase-9-react-adoption`, `start-clean`.

## 6. RELEVANT TAGS

None.

## 7. BACKUP / ROLLBACK MECHANISMS

- `Project Design/Rollback/` — pre-update design revisions and rollback
  copies (e.g. `Dark_Phoenix__pre_update_revision.html`,
  `Video_Editor_AI_Pro_Studio__original_rollback.html`).
- `backend/backups/` — project auto-save crash-recovery copies.
- `tools/ui-update-engine/Backups/` — update-engine backup directory
  (currently only a `.gitkeep`).
- `projects.db.bak` — SQLite project DB backup (untracked).
- `git stash` — `stash@{0}`: "On feat/system-4-node-compositor: WIP: pre-existing
  backend modifications" (saved backend WIP, not pushed).
- `local-remote.git` — a local bare repo (a push target), NOT the official
  `origin`. `origin` = GitHub `https://github.com/Knigtshadow/cosmic-Nix.git`
  (unreachable from this environment; `gh` auth also broken here).

## 8. PROJECT SIZE

| Directory | Size |
|---|---|
| `backend/` | 173M (includes venv) |
| `frontend/node_modules` | 206M |
| `backend/venv` | 156M |
| `frontend/venv` | 14M |
| Entire repo (excl. `.git`) | 496M |
| `node_modules` (both roots) | 206M |

## 9. ACTIVE FRONTEND

**Source of truth:** `frontend/` (React + TypeScript + Vite).
Directly served production: `backend/static/vite/index.html` (the Vite build
artifact, `static_url_path=''` in `backend/config.py`).

- `frontend/index.html` — React design shell (2,642 L), Vite source.
- `frontend/src/main.tsx` — React entry (`createRoot(document.getElementById('react-root'))`).
- `frontend/src/app.tsx` — `<App />` shell wiring panels, timeline, inspector, AI.
- `frontend/src/stores/` — Zustand state stores.
- `frontend/src/rendering/` — WebGL compositor, Three.js 3D viewport, shader pipeline.
- `frontend/vite.config.ts` — `base: '/vite/'`, `outDir: '../backend/static/vite'`,
  `manualChunks`, `emptyOutDir: false` (protects `vendor/`).
- `frontend/src/public/vendor/` — all runtime libs vendored locally
  (react, react-dom, babel, tailwind, three, fontawesome, fonts, lucide).

## 10. ACTIVE BACKEND

**Source of truth:** `backend/`.
- `backend/server.py` — Flask monolith (~6,438 L), 339 routes.
- `backend/config.py` — paths, settings, GPU/ML presets.
- `backend/database.py` — SQLite persistence layer (`projects.db`).
- `backend/system1_*.py` … `system25_*.py` — 28 feature subsystems
  (project manager, timeline, compositor, effects/VFX, AI, speech, etc.).
- `backend/ae_integration.py` + `backend/ae_render_pipeline.py` — After Effects 2026 bridge.
- `backend/render_engine.py` — FFmpeg render pipeline.
- `backend/ml_engine.py` — ONNX ML / Whisper.
- `backend/effects_engine.py`.
- `backend/static/` — design HTML copies + Vite build output.
- `backend/venv/` — Python venv (156M).

## 11. UPDATER LOCATION

- `cosmic_nix_updater.py` (root) — old single-file updater (legacy).
- `updater/` package — new UI Update Engine: analysis, intake, mapping, planner,
  apply, backup, security, store, validate, pipeline, adapters
  (`react_vite.py`, `static_design.py`).
- `tools/ui-update-engine/` — the UI dashboard workspace for the engine
  (Incoming/Processing/Applied/Rejected/Reports/UpdateHistory/ProjectProfiles).
- `backend/design_updater.py` — legacy per-system updater (superseded by `updater/`).

The canonical design served at `/design` is `backend/Cosmic Nix.html`.
The build artifact `backend/static/vite/index.html` (served at `/`) is
**protected** — the updater explicitly refuses to overwrite it.
