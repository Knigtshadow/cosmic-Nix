# Cosmic Nix — Updater Map (Phase 9)

**Project:** Cosmic Nix — AI Video Editor
**Branch:** `p00-baseline-reconstruction` · HEAD `6837f7c`
**Date:** 2026-10-08

**Goal:** one authoritative updater, with a clear design-update path that
never blindy replaces the production React app with a static HTML prototype.

---

## 1. UPDATER OVERVIEW

Two updater systems exist:

| System | Status | Location |
|---|---|---|
| New UI Update Engine (CANONICAL) | ✅ ACTIVE | `updater/` package + `tools/ui-update-engine/` |
| Legacy single-file updater | OBSOLETE | `cosmic_nix_updater.py` (root) |
| Legacy per-system updater | OBSOLETE | `backend/design_updater.py` |
| Legacy sync script | OBSOLETE | `backend/sync_design.py` |

---

## 2. HOW DESIGN FILES ENTER THE UPDATE PIPELINE

1. A design reference file is placed in `Incoming/Designs/` (e.g.
   `Cosmic_Nix_Alpha.html`, `Cosmic-nix-update1.html`).
2. The `UpdaterApp` inspects it and creates an integration plan.
3. For a React + TypeScript + Vite project, the plan is **plan-only
   (requires code change)** — the engine records and validates the update
   but does NOT overwrite application source, Vite config, or generated files.
4. An approved plan is applied: approved changes are ported into
   `frontend/src/` (the production frontend source of truth).
5. `npm run build` regenerates `backend/static/vite/` from the updated
   `frontend/src/`.
6. The Phoenix design copy (`backend/Cosmic Nix.html`) is kept in sync for
   the `/design` reference route.

---

## 3. HOW DESIGNS ARE TRANSLATED INTO THE PRODUCTION FRONTEND

The design HTML is NOT copied into the React app. The workflow is:

```
Approved Design (HTML)
  ↓
Design Analysis (UpdaterApp analyse)
  ↓
Component / Interaction Mapping (manual handoff)
  ↓
Port approved changes into frontend/src/ (React components)
  ↓
npm run build  →  Vite regenerates backend/static/vite/
  ↓
Validation (vitest + playwright + build check)
  ↓
Approved Build (serve at /)
```

The design HTML remains a **design reference** at `/design` (served by
`backend/server.py:216-220`). React owns the entire live application.

---

## 4. PROTECTED FILES (the updater must NOT overwrite)

- `backend/static/vite/index.html` — the Vite build artifact, served at `/`.
  The legacy `cosmic_nix_updater.py` lists it as PROTECTED; `update_files()`
  refuses to touch it.
- `backend/static/vite/vendor/` — offline runtime libs (protected by
  `emptyOutDir: false` in `frontend/vite.config.ts`).
- `frontend/src/` — React source of truth (the updater returns
  `plan_only_requires_code_change` for React projects).

---

## 5. OLD UPDATER SCRIPTS (legacy, superseded)

| File | Why superseded | Status |
|---|---|---|
| `cosmic_nix_updater.py` (root) | Old single-file updater | LEGACY — superseded by `updater/` |
| `backend/design_updater.py` | Per-system updater | LEGACY — superseded by `updater/` |
| `backend/sync_design.py` | Legacy design-sync script | LEGACY — superseded by `updater/` |

**Confirmation of superseded status:**
- `backend/config.py` only defines `DESIGN_FILE_DIR = BACKEND_DIR / 'static'`
  — no legacy updater entry points.
- `backend/server.py` only defines the Flask routes; no legacy updater entry points.

---

## 6. MULTIPLE UPDATE MECHANISMS (verified)

| Mechanism | Status |
|---|---|
| `updater/` package (analysis → intake → mapping → planner → apply → validate) | ✅ ACTIVE — canonical |
| `tools/ui-update-engine/` (dashboard workspace) | ✅ ACTIVE — UI for the engine |
| `cosmic_nix_updater.py` (root) | LEGACY — superseded |
| `backend/design_updater.py` | LEGACY — superseded |
| `backend/sync_design.py` | LEGACY — superseded |
| `update_frontend_design.py` (root) | LEGACY — superseded |

---

## 7. ROLLBACK

| Mechanism | Status |
|---|---|
| `Project Design/Rollback/` | design revisions + rollback copies (pre-update revision, original rollback) |
| `backend/backups/` | project auto-save crash-recovery copies |
| `git stash` | `stash@{0}` — backend WIP (saved) |
| `local-remote.git` | local bare repo (a push target) |
| `git worktree` | separate history for `Bug_Fixes` and `Frontend_Design` |

The updater package has a `rollback` command in its CLI.

---

## 8. GENERATED BUILD OUTPUT CANNOT OVERWRITE SOURCE

- `backend/static/vite/` is the Vite build output. `vite.config.ts`
  sets `emptyOutDir: false`, so Vite never deletes `vendor/`.
- `backend/static/vite/index.html` is protected.
- The updater package intentionally returns `plan_only_requires_code_change`
  for React projects and does not overwrite application source, Vite config,
  or generated files.

---

## 9. DESIRED MODEL (verified)

```
Approved Design (HTML)
  ↓
Update Engine (UpdaterApp + updater/ package)
  ↓
React Frontend (frontend/src/ — source of truth)
  ↓
Validation (vitest + playwright + npm run build)
  ↓
Approved Build (backend/static/vite/ — served at /)
```

---

## 10. VALIDATION OF UPDATER HEALTH

| Command | Purpose |
|---|---|
| `python -m updater --help` | CLI entry point |
| `python -m updater analyse <path>` | analyse a design file (read-only) |
| `python -m updater plan <update>` | create integration plan |
| `python -m updater validate <update>` | run validation |
| `python -m updater pipeline <src>` | run full pipeline |
| `python -m updater rollback <update>` | rollback to backup |
| `python -m updater history` | show update history |
| `python tools/ui-update-engine/UpdaterApp/...` | UI dashboard |

---

## 11. VERIFICATION — is the updater functional right now?

- `[OK]` `updater/` package exists and has a CLI (`cli.py`).
- `[OK]` `updater/adapters/base.py`, `react_vite.py`, `static_design.py`.
- `[OK]` `updater/__init__.py` + `__main__.py` work.
- `[OK]` `tools/ui-update-engine/COSMIC_NIX_INTEGRATION.md` documents the
  safe workflow.
- `[OK]` `backend/server.py:216-220` serves `backend/Cosmic Nix.html` at
  `/design` — no updater dependency.
- `[OK]` `backend/static/vite/index.html` is protected.

---

## 12. OBSOLETE DESIGN HTML COPIES (confirmed)

| File | Status |
|---|---|
| `backend/static/index.html` | byte-identical to `Cosmic-nix-update1-12.html`; served at `/design` |
| `backend/static/Cosmic-nix-update1-12.html` | byte-identical to `index.html`; served at `/design` |
| `backend/static/Cosmic-nix-update1-13.html` | superseded (archive) |
| `backend/static/Cosmic-nix-update1-14.html` | superseded (archive) |

One copy (`backend/Cosmic Nix.html`) serves at `/design`. The others are
duplicates/archives of the same design.
