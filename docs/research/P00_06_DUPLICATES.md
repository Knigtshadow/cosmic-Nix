# P00-06 · Duplicate, Obsolete & Overwrite-Hazard Files

**Phase:** 00 — Baseline Reconstruction (READ-ONLY AUDIT)  
**Branch:** `p00-baseline-reconstruction` · HEAD `16f2977`  
**Mode:** READ-ONLY — no application files were modified

---

## 1. Duplicate file analysis

The codebase contains significant duplication across its three frontend implementations and a stale worktree. This section documents every identified duplicate cluster.

### 1.1. Frontend trio: React vs Design HTML vs Old snapshot

| File | Location | Lines | Duplicate of | Relationship |
|---|---|---|---|---|
| `frontend/index.html` | root repo | 2,642 | Same design as `backend/static/index.html` | **Source** — the 2,642 L design shell |
| `backend/static/vite/index.html` | root repo | 2,645 | Same design as `frontend/index.html` | Vite **build output** — NOT source |
| `backend/static/index.html` | root repo | 1,272 | Same design, different format | **Design HTML** — Babel JSX, served at `/design` |
| `backend/static/Cosmic-nix-update1-12.html` | root repo | 1,272 | **Byte-identical** to `backend/static/index.html` | Served at `/design` route |
| `cosmic-Nix/frontend/index.html` | separate repo | 2,642 | Pre-rename version of `frontend/index.html` | Stale — 6 CDN refs |

### 1.2. Backend/test_api.py duplication

| File | Lines | Status |
|---|---|---|
| `backend/test_api.py` | — | Active (root repo) |
| `cosmic-Nix/backend/test_api.py` | 5,090 L | Stale (separate repo, not tracked) |

### 1.3. Stale worktree — `.git/worktrees/Bug_Fixes/`

A stale worktree checkout at `.git/worktrees/Bug_Fixes/` contains:

| File | Lines | Status |
|---|---|---|
| `app_old.ts` | 1,888 L | Duplicate of `frontend/src/app_old.ts` |
| `frontend/static/index.html` | — | Old design copy |
| `react/app.tsx` | 1,100 L | Duplicate of `frontend/src/react/app.tsx` |

These are **not** in the root repo's working tree — they exist only in the stale worktree's isolated checkout.

### 1.4. Frontend internal duplicates

| File | Lines | Status |
|---|---|---|
| `frontend/src/app_old.ts` | 1,888 L | ⚠️ **Legacy** — not imported by `app.tsx` |
| `frontend/src/react/app.tsx` | 1,100 L | ⚠️ **Old React App** — imported as side-effect only (line 17 of cosmicSystems.ts) |
| `frontend/src/react/react-entry.tsx` | 2,621 B | ⚠️ Old entry helper — imported by `app.tsx`? (unclear) |
| `frontend/src/styles.css` | 405 L | Full phoenix design stylesheet |
| `frontend/src/styles/variables.css` | 4,137 B | **Competing** palette token set |

---

## 2. Obsolete files & dead code

### 2.1. Legacy React App (`frontend/src/react/`)

The `frontend/src/react/app.tsx` (1,100 L) is an old pre-adoption React App that defines an `App()` function with an **inline JSX layout** (MenuBar, TopBar, WorkspaceStrip, CosmicWorkspace, CrimsonWorkspace). This is different from the active app composition.

**Import chain:**
```
frontend/src/arch/cosmicSystems.ts (line 17)
  → import './react/app'      (side-effect import only — definitions loaded but App() unused)
```

The **active** App is in `frontend/src/app.tsx` (line ~60), which imports from `components/CosmicApp.tsx`. The `react/app.tsx` `App()` export is not used.

### 2.2. Legacy vanilla app (`frontend/src/app_old.ts`)

1,888 lines of vanilla JS implementing timeline, node wiring, panels. **Not imported** by the active `app.tsx`. Only referenced by `arch/cosmicSystems.ts`.

### 2.3. Dead backend routes

Some API route groups have 0 entries after inventory:
- `/api/node/` — mentioned in routing code but no routes registered
- `/api/project-templates/` — 0 routes (system20 not wired)
- `/api/knowledge-graph/` — 0 routes (system21 not wired)
- `/api/trend-analysis/` — 0 routes (system23 not wired)
- `/api/suggestion/` — 0 routes (system24 not wired)

These systems exist as Python modules but are not exposed via API.

### 2.4. Tauri — declared but absent

`frontend/package.json` has `"tauri"` and `"tauri:build"` scripts, but:
- No `src-tauri/` directory
- No `@tauri-apps/` in package.json dependencies
- No `.tauri/` directory
- No `Cargo.toml` / `Cargo.lock` (Rust toolchain absent)

---

## 3. Overwrite hazards (critical)

These scripts can clobber build artifacts or design files when run carelessly:

| Script | Risk | Details |
|---|---|---|
| ⚠️ `restore_design.py` | **HIGH** | Writes to 6 roots INCLUDING `backend/static/vite/index.html` — will clobber the Vite build artifact. If run after `npx vite build`, the build output is overwritten with the design HTML (1,272 L Babel JSX instead of 2,645 L Vite-built). |
| ✅ `sync_design.py` | None | Only writes `backend/static/index.html` + `Cosmic-nix-update1-12.html`. Vite artifact is in `TARGETS` exclusion. |
| ✅ `cosmic_nix_updater.py` | None | `backend/static/vite/index.html` is in `PROTECTED` list. |
| ✅ `update_frontend_design.py` | None | Only writes `backend/static/index.html`. |
| ✅ `npx vite build` | None | Writes only to `backend/static/vite/` (outDir). Does not touch `backend/static/index.html`. |

### 3.1. `restore_design.py` hazard detail

From the script:
```python
ROOTS = [
    'backend/static/index.html',
    'backend/static/vite/index.html',      # ← HARZARD
    'backend/static/Cosmic-nix-update1-12.html',
    'backend/static/Cosmic-nix-update1-13.html',
    'backend/static/Cosmic-nix-update1-14.html',
    'frontend/index.html',
]
```

**Remediation needed:** Add `backend/static/vite/index.html` to a PROTECTED/skip list in `restore_design.py`, matching the pattern already established in `sync_design.py` (commit `60fd942`) and `cosmic_nix_updater.py`.
