# Phase 00 Architecture Baseline Brief

**Project:** Cosmic Nix — AI Video Editor (web-native, Flask-served)  
**Branch:** `p00-baseline-reconstruction` · HEAD `60fd942`  
**Audit date:** 2026-10-05  
**Mode:** READ-ONLY AUDIT — no application files modified  

---

## 1. Purpose & Scope

This document is the **Phase 00 directive**. It defines the audit mandate, the six required deliverables, and the acceptance criteria for Phase 00 completion. Phase 00 is a *baseline reconstruction*: a complete architectural audit of the current repository state with zero code changes. Phase 01 begins only after all six documents are produced and reviewed.

### 1.1 What Phase 00 covers

| Area | Scope |
|---|---|
| Project root & layout | All root-level files, directories, scripts, and the embedded git repos |
| React/TS/Vite frontend | `frontend/` — entry points, build config, source tree, tests |
| Tauri/Rust layer | Any `src-tauri/`, `Cargo.toml`, `*.rs` — verified present or absent |
| Backend/API/database | `backend/` — Flask server, 38 Python modules, SQLite schema, 339 API routes |
| FFmpeg/media/rendering | FFmpeg/ffprobe integration, render presets, proxy generation |
| AI/provider integrations | ONNX Runtime, ML engine, optional Whisper, model storage |
| Tests | Frontend (Vitest, Playwright) and backend (pytest) test coverage |
| Build/update mechanisms | Vite build pipeline, sync scripts, updater subsystem |
| Duplicate/legacy/generated systems | `cosmic-Nix/` embedded repo, stale worktrees, `app_old.ts`, old React app |
| Overwrite hazards | Scripts that can clobber build artifacts or design files |
| CDN/external runtime dependencies | Every `https://` reference in served/frontend files |

### 1.2 Boundaries (out of scope)

- **Do NOT migrate `cosmic-nix-update1.html`** — it remains a design/UX reference.
- **Do NOT begin Phase 01** — no implementation work.
- **Do NOT redesign or migrate the frontend** — audit only.
- **Do NOT delete anything** — document, don't remove.

### 1.3 Audit methodology

All findings are backed by **repository evidence** (file reads, line counts, grep counts, git status). Every claim about remote state, CI, or file contents is verified via fresh reads, not memory. The six deliverables must cite the exact file paths and line numbers they reference.

---

## 2. The Six Required Documents

| # | Document | Focus |
|---|---|---|
| 1 | `PROJECT_ARCHITECTURE_BASELINE.md` | Complete project architecture: layers, data flow, tech stack, key paths |
| 2 | `ARCHITECTURE_AUDIT.md` | Component-by-component audit of frontend, backend, and integrations |
| 3 | `REDUNDANCY_REPORT.md` | All duplicate, obsolete, legacy, and stale files with disposition |
| 4 | `FRONTEND_SOURCE_OF_TRUTH.md` | Which frontend is production, which is archive, which is stale — with evidence |
| 5 | `OFFLINE_DEPENDENCY_AUDIT.md` | Every CDN/external reference, with vendored counterparts verified |
| 6 | `RESTRUCTURE_PLAN.md` | Remediation plan with priorities, risks, and Phase 01 sequence |

Each document must:
- Cite repository evidence (file paths, line numbers, grep counts)
- Classify findings as CRITICAL / HIGH / MEDIUM / LOW priority
- State verified status (not inferred)
- Reference the canonical source-of-truth for each artifact

---

## 3. Acceptance Criteria

Phase 00 is complete when all six documents exist and:
1. Each covers the full scope defined in §1.1
2. Every claim is backed by a file path or command output
3. The source-of-truth matrix is unambiguous and evidence-backed
4. All overwrite hazards are identified with reproduction steps
5. All CDN/external dependencies are enumerated and classified
6. The recommended Phase 01 sequence is sequenced by risk and dependency

---

## 4. Phase 00 Completion Report (to be compiled at end)

The final report must contain:
- What was discovered
- What was validated
- The confirmed production source of truth
- Tauri's actual role
- Offline/CDN findings
- Duplicate/legacy findings
- Overwrite hazards
- Unresolved issues
- Recommended Phase 01 sequence

---

## 5. Key Facts (verified at audit start)

- **Flask server** (`backend/server.py`, 6,438 lines) serves the React app at `http://127.0.0.1:5000/`
- **Active frontend:** `frontend/` (React + TS + Vite), built to `backend/static/vite/`
- **`/`** → `backend/static/vite/index.html` (Vite build artifact — React app + static shell hybrid)
- **`/design`** → `backend/static/Cosmic-nix-update1-12.html` (Babel JSX design reference)
- **FFmpeg** installed and available; AE/ONNX/Whisper are optional, gracefully degraded
- **Tauri:** Not present — no `src-tauri/`, no `Cargo.toml`, no `*.rs` files, no Rust toolchain
- **Embedded repo:** `cosmic-Nix/` is a separate git repo (untracked by root), pre-rename, 6 CDN refs
- **Stale worktree:** `.git/worktrees/Bug_Fixes/` contains duplicate legacy files
- **`restore_design.py`** is the sole remaining overwrite hazard — writes to `backend/static/vite/index.html`
- **Offline status:** The active project is fully offline (0 CDN refs); `cosmic-Nix/` is NOT

---

## 6. Pre-existing P00 Audit Files

The following files were already present in the working tree (uncommitted) and served as audit starting points. This Phase 00 audit re-verifies every finding against live repository state:

- `P00_01_PROJECT_MAPPING.md` — root layout, startup paths, scripts, git strategy
- `P00_02_FRONTEND_INVENTORY.md` — three frontend implementations, build output
- `P00_03_BACKEND_AUDIT.md` — 38 modules, 339 routes, SQLite, FFmpeg/AE/ONNX
- `P00_04_DATABASE.md` — SQLite schema, paths, external tools
- `P00_05_COMMUNICATION.md` — frontend↔backend API paths, three-way frontend mapping
- `P00_06_DUPLICATES.md` — duplicate/obsolete/dead code, Tauri absence
- `P00_07_OFFLINE_AUDIT.md` — vendor inventory, CDN scan results
- `P00_08_SOURCE_OF_TRUTH.md` — SoT matrix, ADRs, critical routing facts
- `P00_09_REMEDIATION.md` — prioritized action table

The six required documents below supersede and consolidate these into the final Phase 00 deliverables.
