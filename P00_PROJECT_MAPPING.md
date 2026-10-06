# P00-01 · Project Mapping & Startup/Build Scripts

**Phase:** 00 — Baseline Reconstruction (READ-ONLY AUDIT)  
**Branch:** `p00-baseline-reconstruction` · HEAD `16f2977`  
**Audit date:** 2026-10-05  
**Mode:** READ-ONLY — no application files were modified

---

## 1. Project root & layout

```
D:/AI projects/Applications/Cosmic_Nix/
├── .git/                          # root git repo (3-branch strategy, see §4)
├── .gitignore
├── MIGRATION_PLAN.md              # Phases 3–14 roadmap (Phase 3 & 4 marked COMPLETE)
├── frontend/                      # React+TS source (production frontend SoT)
├── backend/                       # Flask server + 38 Python modules + static assets
├── cosmic-Nix/                    # EMBEDDED git repo (separate, see §5)
├── updater/                       # Auto-update pipeline (analysis → apply)
├── uploads/, demo_test/           # Media storage (runtime, not in repo)
├── renders/                       # Render output (runtime)
├── *.py at root                   # Utility scripts (see §3)
├── *.md at root                   # Documentation (see §6)
└── requirements.txt               # Python deps
```

### 1.1. Package managers & tooling

| Tool | Location | Purpose |
|---|---|---|
| `git` | root `.git/` + `cosmic-Nix/.git/` | Two independent git repos |
| `python3` | backend | Flask server, system modules |
| `pip` | root | Python deps (`requirements.txt`) |
| `node` + `npm` | `frontend/` | Vite build, dev server, Playwright, Vitest |
| `npx vite` / `npx vitest` | `frontend/` | Build & test tooling |
| `npx playwright` | `frontend/` | E2E tests (`frontend/e2e/`) |

**No `.bat`, `.sh`, or `.ps1` startup scripts exist at repo root.**  
(The `.bat`/`.py` files present are for auxiliary tasks like `start_chrome.bat`, `sfx_organizer.py`, etc.)

---

## 2. Startup paths

### 2.1. Application server (primary entry point)

```bash
cd D:/AI projects/Applications/Cosmic_Nix
cd backend
python server.py
```

- **Host:** `127.0.0.1` (configurable via `SERVER_HOST` env)
- **Port:** `5000` (configurable via `SERVER_PORT` env)
- **Debug:** `true` by default (via `config.py` line 43)
- **Frontend served at:** `http://localhost:5000/`
- **Startup output** prints capability status (FFmpeg, AE, ONNX) to stdout.

### 2.2. Frontend dev server (development only)

```bash
cd frontend
npx vite                    # dev server on http://localhost:5173
npx vitest                  # unit tests
npx playwright test         # E2E tests (frontend/e2e/)
```

### 2.3. Build pipeline (production frontend)

```bash
cd frontend
npx vite build             # builds to ../backend/static/vite/
```

- `vite.config.ts` configures `outDir: '../backend/static/vite'` with `emptyOutDir: true`.
- The build artifact `backend/static/vite/index.html` is **regenerated on every `vite build`** — it is not a stable hand-maintained file.

---

## 3. Build & sync scripts (root-level `.py`)

| Script | Purpose | Target files written | Overwrite risk |
|---|---|---|---|
| `sync_design.py` | Sync latest design HTML to Flask server roots | `backend/static/index.html`, `backend/static/Cosmic-nix-update1-12.html` | **None** — does NOT touch `backend/static/vite/index.html` |
| `update_frontend_design.py` | Replace frontend HTML with new design | `backend/static/index.html` (from `COSMIC_NIX_NEW_DESIGN.html`) | **None** |
| `watch_sync.py` | Watches design file, calls sync_design.py | Delegates to `sync_design.py` | **None** |
| `restore_design.py` | Apply design across all roots (rollback/restore) | **6 roots including `backend/static/vite/index.html`** | ⚠️ **HARZARD** — can clobber the Vite build artifact. See P00-07. |
| `cosmic_nix_updater.py` | Apply new design + CDN→vendor conversion + backup/rollback | FRONTEND_FILES list (see source) + PROTECTED list | **None** — `backend/static/vite/index.html` is in PROTECTED |

> **Note:** `sync_design.py` (commit `60fd942`) explicitly removed `backend/static/vite/index.html` from its `TARGETS` list with an explanatory comment. `restore_design.py` was **not** given the same treatment.

---

## 4. Git strategy (root repo)

```
Branch: p00-baseline-reconstruction   (HEAD 16f2977)
```

| Branch | Purpose |
|---|---|
| `p00-baseline-reconstruction` | Phase 00 audit baseline (current) |
| `feat/system-4-node-compositor` | Phase 3+4 work (committed `19b76d8`) |
| `feat/system-4-node-compositor` is the target for the Node-based compositor. |

**GitHub remote is NOT reachable** from this environment (`gh auth` broken). Local-only git workflow.

### 4.1. Worktree investigation

```
.git/worktrees/Bug_Fixes  ← stale worktree checkout (contains old/duplicate files)
```

The stale `.worktrees/Bug_Fixes` checkout contains `app_old.ts` (1,888 L), `react/app.tsx` (1,100 L), and `frontend/static/index.html` — these are **not** in the main repo and are not current.

---

## 5. The embedded `cosmic-Nix/` repository (⚠️ SEPARATE GIT REPO)

`cosmic-Nix/` is a **standalone git repository** embedded inside the working directory. It is:

- **NOT tracked** by the root repo (`git ls-files` returns 0 files for the path).
- Listed in `.gitignore` under "Worktrees (embedded git repos)".
- Own branch: `p00-baseline-reconstruction` · HEAD `09dc21a`.
- A **pre-rename snapshot** of the project — its files still reference the old "Video Editor AI" naming and its `frontend/index.html` still has **6 CDN dependencies** (see P00-05-02).
- Contains its own `backend/`, `frontend/` with **old code** that does not match the root repo's current state.

**Verdict:** `cosmic-Nix/` is a stale, frozen copy from before the offline-vendoring and rename work. It should either be archived or git-removed; it is not an active build target.

---

## 6. Documentation inventory (root `.md` files)

| File | Purpose | Status |
|---|---|---|
| `ARCHITECTURE_BASELINE_BRIEF.md` | Phase 00 directive (this audit's mandate) | Active |
| `MIGRATION_PLAN.md` | Phases 3–14 roadmap | Phases 3–4 COMPLETE |
| `UI_MIGRATION_AUDIT.md` | Full React↔Design mapping audit | Complete, 388 lines |
| `ARCHITECTURE_CONTRACTS.md` | P01 contracts (time model, data schemas, ADRs) | Complete |
| `Cosmic NIX_AE_BLUEPRINT.md` | AE 2026 internals → web app mapping | 42 KB reference |
| `AE2026_INTEGRATION_PROMPT.md` | AE integration prompt | — |
| `AE2026_KNOWLEDGE.md` | AE 2026 knowledge base | — |
| `BLOCKERS_AND_LIMITATIONS.md` | Known blockers | — |
| `BRANCH_STRATEGY.md` | Git branching model | — |
| `DESIGN_FIX_COMPLETE.md` | Design fix log | — |
| `FEATURE_REGISTRY.md` | Feature catalog | — |
| `IDEA.md` | Project IDEA (original concept) | — |
| `IMPLEMENTATION_PLAN.md` / `_PROGRESS.md` | Implementation tracking | — |
| `P08_EFFECTS_PLAN.md` | Effects plan | — |
| `RESEARCH_IMPLEMENTATION_MAP.md` | Research→impl map | — |
| `SFX_ORGANIZATION.md` | Sound effects organizer docs | — |
| `STARTUP_FIX.md` | Startup fix log | — |
| `UI_UX_IMPLEMENTATION.md` | UI/UX implementation | — |
| `UPDATE_COMPLETE.md` / `UPDATE_STATUS.md` | Update logs | — |
| `VALIDATION_REPORT.md` | Validation | — |

---

## 7. Key path references

```python
# From backend/config.py (canonical paths)
BASE_DIR = Path(__file__).parent.parent          # → Cosmic_Nix/           (root)
BACKEND_DIR = Path(__file__).parent              # → backend/
DESIGN_FILE_DIR = BACKEND_DIR / 'static'          # → backend/static/        (served at web root)
UPLOAD_FOLDER = BASE_DIR / 'uploads'
DEMO_FOLDER = BASE_DIR / 'demo_test'
DATABASE_PATH = BACKEND_DIR / 'projects.db'
MODELS_DIR = BACKEND_DIR / 'models'
THUMBNAILS_DIR = BACKEND_DIR / 'thumbnails'
RENDER_OUTPUT_DIR = BASE_DIR / 'renders'
```
