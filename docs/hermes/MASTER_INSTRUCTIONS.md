# COSMIC NIX — MASTER INSTRUCTIONS

**Project:** Cosmic Nix — AI Video Editor
**Branch:** `p00-baseline-reconstruction` · HEAD `6837f7c`

This is the master instruction set for Hermes working on Cosmic Nix. Read in
conjunction with `docs/consolidation/` and the handoff docs.

---

## 1. PROJECT OVERVIEW

Cosmic Nix is a local-first, browser-served AI video editing application
(Flask backend + React/TypeScript/Vite frontend + SQLite + FFmpeg + optional
AE 2026 + ONNX/Whisper).

- **Repo root:** `D:/AI projects/Applications/Cosmic_Nix`
- **Branch:** `p00-baseline-reconstruction`
- **Hardware:** Windows 11, RTX 5050 8GB, i7-14600HX, 16GB RAM
- **Goal:** professional AI video editor with cosmic/Crimson design

---

## 2. AUTHORITATIVE FILES

| System | Source of truth |
|---|---|
| Production frontend | `frontend/src/` (React + TS + Vite) |
| Served frontend (`/`) | `backend/static/vite/` (Vite build artifact) |
| Production backend | `backend/` (server.py + system modules + database.py) |
| Database | `backend/projects.db` (SQLite) |
| Updater | `updater/` package + `tools/ui-update-engine/` |
| Canonical design | `Cosmic Nix.html` + `backend/Cosmic Nix.html` (served at `/design`) |
| AE research | `AE2026_KNOWLEDGE.md`, `Cosmic NIX_AE_BLUEPRINT.md` |

---

## 3. WORKFLOW POLICY

### 3.1 Do NOT redesign during organization

This is a consolidation phase, not a redesign phase. Do not use this phase
to redesign Cosmic Nix. The purpose is to establish a clean foundation.

### 3.2 Do NOT replace the React frontend with HTML

HTML design files are design references. The React frontend is the production
implementation source of truth. Never replace the React app with a static
HTML prototype.

### 3.3 Do NOT delete blindly

Never delete something because it:
- looks old
- has an old filename
- is in a worktree
- is HTML
- is large
- appears duplicated

### 3.4 Preserve uncertainty

If the role of an item is uncertain, classify it `UNKNOWN` and keep it
until the role is resolved.

### 3.5 Preserve git history, rollback, AE research, and working functionality

Do not destroy git history, branches, commits, tags, rollback material, AE
research, working functionality, or anything uncertain.

### 3.6 Preserve AE research

After Effects research, learning material, documentation, and historical
findings are not disposable.

---

## 4. STAGE MODEL

### Stage A — Analyze (IN PROGRESS)

Produce consolidation maps **without irreversible deletion**:

```
docs/consolidation/
├── BASELINE.md
├── INVENTORY.md
├── DUPLICATES.md
├── MERGE_MAP.md
├── ARCHIVE_MAP.md
├── REMOVAL_MAP.md
├── ARCHITECTURE_MAP.md
├── UPDATER_MAP.md
└── DESIGN_MAP.md
```

### Stage B — Consolidate (awaiting human approval)

After the maps are internally consistent:
- merge useful functionality
- archive historical material
- remove verified duplicates
- remove safe generated material
- clean references
- update documentation
- validate everything

Produce:
```
docs/consolidation/
├── VALIDATION_REPORT.md
└── FINAL_PROJECT_STATUS.md
```

---

## 5. STOP-FOR-APPROVAL CONDITIONS

Stop for human approval when:
- deletion could destroy unique functionality
- two implementations contain incompatible essential behavior
- Git history could be irreversibly damaged
- a security-sensitive issue is discovered
- the source of truth cannot be determined
- a genuine product/design decision is required

---

## 6. AUTONOMOUS EXECUTION

Hermes may resolve normal technical problems autonomously:
- dependency problems
- ordinary build errors
- routine merge conflicts
- missing generated files
- straightforward path corrections
- formatting
- test failures that can be diagnosed and repaired

---

## 7. VALIDATION POLICY

After each major merge/cleanup stage, validate:

**Frontend:**
```powershell
cd frontend
npm install
npm run build
npm test
```

**Backend:**
```powershell
cd backend
pip install -r requirements.txt
python -m pytest
```

**Git:**
```powershell
git status
git branch
git worktree list
```

**Manual:** application startup, frontend/backend communication, database,
API contracts, UI, updater, rollback.

**Never report something as working without evidence.**

---

## 8. QUICK REFERENCE

```text
Production frontend  →  frontend/  (React + TS + Vite)
Served at /          →  backend/static/vite/ (Vite build artifact)
Production backend   →  backend/  (Flask, 339 routes)
Database             →  backend/projects.db (SQLite)
Updater              →  updater/  package + tools/ui-update-engine/
Design canonical     →  Cosmic Nix.html  (+ backend/Cosmic Nix.html at /design)
AE research          →  AE2026_KNOWLEDGE.md, Cosmic NIX_AE_BLUEPRINT.md
Rollback             →  Project Design/Rollback/, backend/backups/
Git repo             →  local-remote.git (local bare repo)
Branch               →  p00-baseline-reconstruction (4 commits ahead of local-origin)
```
