# Redundancy Report

**Project:** Cosmic Nix — AI Video Editor  
**Branch:** `p00-baseline-reconstruction` · HEAD `60fd942`  
**Audit date:** 2026-10-05  
**Mode:** READ-ONLY AUDIT — no application files modified  

---

## 1. Executive Summary

The repository contains **significant duplication** across three frontend implementations, a stale embedded git repo, a stale worktree, and legacy code that is still side-effect-imported. This report catalogs every duplicate cluster, assesses each for safety to remove, and classifies the risk level.

> **Note:** Per Phase 00 directive: "Do NOT delete anything" and "remove only after dependency verification." All recommendations are documented but no files are deleted in Phase 00.

---

## 2. Frontend Duplicate Cluster

The repository contains **three distinct frontend implementations** serving the same application UI:

### 2.1. Three-way frontend inventory

| File | Location | Lines | Bytes | Mount point | CDN refs | Served at | Git tracked? | Offline? |
|---|---|---|---|---|---|---|---|---|
| `frontend/index.html` | root repo | 2,642 | 179 KB | `#react-root` | 0 | Source for Vite build | ✅ Yes | ✅ Yes |
| `backend/static/vite/index.html` | root repo | 2,645 | ~600 KB | `#react-root` | 0 | `/` (active production) | ✅ Yes (build artifact) | ✅ Yes |
| `backend/static/index.html` | root repo | 1,272 | 93 KB | `#root` (Babel JSX) | 0 | Not directly served | ✅ Yes | ✅ Yes |
| `backend/static/Cosmic-nix-update1-12.html` | root repo | 1,272 | — | `#root` (Babel JSX) | 0 | `/design` | ✅ Yes | ✅ Yes |
| `backend/static/Cosmic-nix-update1-13.html` | root repo | — | — | `#root` | 0 | Archive | ✅ Yes | ✅ Yes |
| `backend/static/Cosmic-nix-update1-14.html` | root repo | — | — | `#root` | 0 | Archive | ✅ Yes | ✅ Yes |
| `Cosmic Nix.html` | root repo | — | 93 KB | `#root` | 0 | Not served (canonical design) | ✅ Yes (uncommitted) | ✅ Yes |
| `backend/Cosmic Nix.html` | root repo | — | — | `#root` | 0 | Not served | ✅ Yes (uncommitted) | ✅ Yes |
| `cosmic-Nix/frontend/index.html` | separate repo | 2,642 | — | `#root` | **6** | Not served | ❌ No (separate repo) | ❌ No |
| `cosmic-Nix/backend/static/index.html` | separate repo | — | — | `#root` | — | Not served | ❌ No | ✅ (but separate repo) |

### 2.2. Duplicate analysis

**Cluster A: Design HTML variants (6 files, 3 distinct copies)**

| File | Status | Is byte-identical to | Risk |
|---|---|---|---|
| `backend/static/index.html` | Archive copy | `Cosmic-nix-update1-12.html` | ⚠️ Duplicate — same content, different filename |
| `backend/static/Cosmic-nix-update1-12.html` | **Served at `/design`** | `backend/static/index.html` | ✅ This is the canonical served file |
| `backend/static/Cosmic-nix-update1-13.html` | Archive | Update 1-13 version | ⚠️ Superseded by 1-14 |
| `backend/static/Cosmic-nix-update1-14.html` | Archive | Update 1-14 version | ⚠️ Superseded by Cosmic Nix.html |
| `Cosmic Nix.html` | **Canonical design source** | — | ✅ Live, uncommitted |
| `backend/Cosmic Nix.html` | Copy of canonical | `Cosmic Nix.html` | ⚠️ Duplicate |

**Evidence of byte-identity:** `P00_06_DUPLICATES.md` line 20 states `backend/static/index.html` and `backend/static/Cosmic-nix-update1-12.html` are "byte-identical (same 1,272 L, same `#root` mount, same Babel JSX app)."

**Recommendation (Phase 01):** Keep `Cosmic-nix-update1-12.html` as the served file. Remove `backend/static/index.html` duplicate or convert to symlink. Archive old update1-13/14 versions or remove if superseded.

**Cluster B: Root design files (2 uncommitted files)**

| File | Status |
|---|---|
| `Cosmic Nix.html` | Canonical design source (uncommitted, `??` in git status) |
| `backend/Cosmic Nix.html` | Copy (uncommitted, `??` in git status) |

**Recommendation (Phase 01):** Keep one canonical design source. Remove the duplicate.

---

## 3. Legacy Frontend Code

### 3.1. `frontend/src/app_old.ts` — 1,888 lines

**Status:** ⚠️ **Legacy** — not imported by active `app.tsx`

| Property | Detail |
|---|---|
| File | `frontend/src/app_old.ts` |
| Lines | 1,888 |
| Role | Vanilla JS implementing timeline, node wiring, panels, transport |
| Imported by | Only `arch/cosmicSystems.ts` (string reference, not an import) |
| Imported by active app? | ❌ No |
| Import path reference in `cosmicSystems.ts` | `src/react/app.tsx (Timeline), src/engines/keyframeEngine.ts, src/react/react-entry.tsx` — references `react/app.tsx`, NOT `app_old.ts` |

**Evidence:** `P00_06_DUPLICATES.md` §1.4 line 46: "`frontend/src/app_old.ts` | 1,888 L | ⚠️ Legacy — not imported by `app.tsx`"

**Recommendation (Phase 01):** Remove string reference in `cosmicSystems.ts`, then delete file. **Verified unreferenced by any import.**

### 3.2. `frontend/src/react/app.tsx` — 1,100 lines (75,530 bytes on disk)

**Status:** ⚠️ **Old React App** — imported as side-effect only

| Property | Detail |
|---|---|
| File | `frontend/src/react/app.tsx` |
| Lines | 1,100 (as reported in P00-02) |
| Bytes on disk | 75,530 bytes (actual file is 75KB — discrepancy) |
| Role | Old pre-adoption React App (`App()` function with inline JSX) |
| Imported by | `frontend/src/app.tsx` line 23: `import './react/react-entry'` → `react-entry.tsx` → `import './app'` (side-effect) |
| Actually used? | ❌ No — the `App()` export is not rendered by the active entry |

**Import chain:**
```
frontend/src/app.tsx (line 23)
  → import './react/react-entry'
    → frontend/src/react/react-entry.tsx line 5
      → imports COSMIC_NIX_SYSTEMS from '../arch/cosmicSystems'
    → AND cosmicSystems.ts line 17
      → import './react/app' (side-effect only)
```

Wait — let me re-examine. `react-entry.tsx` does NOT import `react/app.tsx`. The side-effect import is in **`cosmicSystems.ts`**, not `react-entry.tsx`.

**Correct import chain:**
```
frontend/src/arch/cosmicSystems.ts (line 17)
  → import './react/app'   ← side-effect import, App() NOT used
```

**Evidence:** `P00_06_DUPLICATES.md` §2.1 lines 56-63: "Imported by: `src/arch/cosmicSystems.ts` (line 17): `import './react/app'` — this is a side-effect import, meaning the component definitions are loaded but the `App()` export is NOT used by the active rendering path."

**Recommendation (Phase 01):** Remove side-effect import in `cosmicSystems.ts` line 17, then delete `react/app.tsx` and `react/react-entry.tsx`. **Verified:** `App()` from `react/app.tsx` is not used — active `App()` is in `src/app.tsx` → `CosmicApp.tsx`.

### 3.3. `frontend/src/react/react-entry.tsx` — 2,621 bytes

**Status:** ⚠️ Side-effect import only

| Property | Detail |
|---|---|
| File | `frontend/src/react/react-entry.tsx` |
| Lines | 50 |
| Role | Global metadata initialization (window.__COSMIC_*__ globals) |
| Imported by | `frontend/src/app.tsx` line 23: `import './react/react-entry'` |
| Actually used? | ⚠️ Side-effect only — its exports are NOT consumed. It populates `window.__COSMIC_SYSTEMS__`, `window.__COSMIC_PREFS__`, `window.__COSMIC_PROJECT__`, etc. |

**Risk of removal:** Low — the window globals are not read by any known code path. But removing could break undocumented runtime introspection. **Recommendation:** Verify before removal (Phase 01).

---

## 4. Stale Worktree: `.git/worktrees/Bug_Fixes/`

A stale worktree checkout exists at `.git/worktrees/Bug_Fixes/`:

| File | Lines | Status |
|---|---|---|
| `app_old.ts` | 1,888 | Duplicate of `frontend/src/app_old.ts` |
| `frontend/static/index.html` | — | Old design copy |
| `react/app.tsx` | 1,100 | Duplicate of `frontend/src/react/app.tsx` |

**Evidence:** `P00_01_PROJECT_MAPPING.md` §4.1 line 115: "The stale `.worktrees/Bug_Fixes` checkout contains `app_old.ts` (1,888 L), `react/app.tsx` (1,100 L), and `frontend/static/index.html` — these are **not** in the main repo and are not current."

**Status:** These files exist **only in the stale worktree's isolated checkout**, not in the root repo's working tree (`git status` does not report them). They are safe to ignore — `git worktree prune` would remove them.

---

## 5. Embedded Repo: `cosmic-Nix/`

`cosmic-Nix/` is a **standalone git repository** embedded inside the working directory. It is:
- NOT tracked by root git (`git ls-files` returns 0 files for the path)
- Listed in `.gitignore` under "Worktrees (embedded git repos)"
- Own branch: `p00-baseline-reconstruction` · HEAD `09dc21a`
- A **pre-rename snapshot** — references old "Video Editor AI" naming
- Contains its own `backend/` and `frontend/` with OLD code

**Duplicate files in `cosmic-Nix/`:**

| File | Root repo equivalent | Status |
|---|---|---|
| `cosmic-Nix/frontend/index.html` | `frontend/index.html` | Stale, 6 CDN refs |
| `cosmic-Nix/backend/test_api.py` | `backend/test_api.py` | Stale (5,090 L vs active) |
| `cosmic-Nix/backend/static/index.html` | `backend/static/index.html` | Stale |
| `cosmic-Nix/backend/static/vite/index.html` | `backend/static/vite/index.html` | Stale |
| `cosmic-Nix/Cosmic Nix.html` | `Cosmic Nix.html` | Old design version |
| `cosmic-Nix/backend/Cosmic Nix.html` | `backend/Cosmic Nix.html` | Old design version |

**Evidence:** `P00_06_DUPLICATES.md` §1.2 lines 22-28: "`cosmic-Nix/frontend/index.html` | 2,642 L | Pre-rename version... Stale — 6 CDN refs"

**Verdict:** `cosmic-Nix/` is a stale, frozen copy. It should be archived. It is NOT an active build target.

---

## 6. Empty / Dead Directories

| Path | Status | Notes |
|---|---|---|
| `frontend/js/` | Empty | Safe to remove (P00_08 line 327) |
| `frontend/static/` | Empty | Safe to remove (P00_08 line 327) |
| `frontend/public/` | Empty in source, populated at build | Not dead — Vite uses `frontend/public/` as static source before build |

---

## 7. Competing CSS Palettes

| File | Palette tokens | Used by | Conflict? |
|---|---|---|---|
| `frontend/index.html` inline `<style>` | phoenix: `#0d0f12`, `#15181e`, `#242933`, `#6366f1`, `#38bdf8` | Cosmic workspace (active) | ⚠️ Yes — competes with variables.css |
| `frontend/src/styles.css` | phoenix (inline, 405 L) | Cosmic workspace | ⚠️ Same palette as index.html |
| `frontend/src/styles/variables.css` | `--bg-primary: #111111`, `--accent-blue: #60A5FA` | Crimson workspace panels | ⚠️ Different palette from phoenix |
| `frontend/tailwind.config.js` | `phoenix.*` palette | Build-time | ✅ Matches index.html |

**Evidence:** `P00_07_OFFLINE_AUDIT.md` §4.2 line 167: "Conflict note: `frontend/src/styles/variables.css` defines a competing CSS variable palette... The active one is whichever loads last."

**Recommendation (Phase 01):** Consolidate to a single token source. Either remove `variables.css` and use Tailwind `phoenix.*` utilities everywhere, or sync the `variables.css` values to match the phoenix palette.

---

## 8. `.orig` / Backup Files

| File | Status | Notes |
|---|---|---|
| `cosmic_nix_updater.py.orig` | Present (`??` in git status) | Python `.orig` file — likely from a merge conflict. Should be removed. |

**Evidence:** `git status` shows `cosmic_nix_updater.py.orig` as untracked (`??`).

---

## 9. Dead Backend Route Groups

Systems exist as Python modules but are **not exposed via API** (0 routes registered):

| Route prefix | System module | Status |
|---|---|---|
| `/api/node/` | — | Mentioned in routing code, 0 routes |
| `/api/project-templates/` | `system20_project_templates.py` | Module exists, 0 routes |
| `/api/knowledge-graph/` | `system21_knowledge_graph.py` | Module exists, 0 routes |
| `/api/pattern-recognition/` | `system22_pattern_recognition.py` | Module exists, 0 routes |
| `/api/trend-analysis/` | `system23_trend_analysis.py` | Module exists, 0 routes |
| `/api/suggestion/` | `system24_suggestion_engine.py` | Module exists, 0 routes |

**Evidence:** `P00_06_DUPLICATES.md` §2.3 lines 72-80; `P00_03_BACKEND_AUDIT.md` §3.1.

---

## 10. Redundancy Summary Table

| ID | Type | File(s) | Lines | Risk | Action (Phase 01) |
|---|---|---|---|---|---|
| R-01 | Duplicate design HTML | `backend/static/index.html` = `Cosmic-nix-update1-12.html` | 1,272 | LOW | Remove `index.html` copy or symlink |
| R-02 | Duplicate design source | `Cosmic Nix.html` = `backend/Cosmic Nix.html` | 93 KB | LOW | Keep one canonical, remove duplicate |
| R-03 | Legacy vanilla JS | `frontend/src/app_old.ts` | 1,888 | LOW | Remove import ref in `cosmicSystems.ts`, delete |
| R-04 | Legacy React app | `frontend/src/react/app.tsx` | 1,100 | MEDIUM | Remove side-effect import, delete file |
| R-05 | Side-effect import | `frontend/src/react/react-entry.tsx` | 50 | LOW | Verify globals unused, then remove |
| R-06 | Stale embedded repo | `cosmic-Nix/` (entire dir) | — | MEDIUM | Archive (it's untracked, safe to `git rm --cached`) |
| R-07 | Stale worktree | `.git/worktrees/Bug_Fixes/` | — | LOW | `git worktree prune` |
| R-08 | Empty dirs | `frontend/js/`, `frontend/static/` | — | LOW | Remove (verify no build-time use) |
| R-09 | Backup file | `cosmic_nix_updater.py.orig` | — | LOW | Remove |
| R-10 | Competing CSS | `frontend/src/styles/variables.css` | 4,137 B | MEDIUM | Consolidate palettes |
| R-11 | Dead route groups | 6 API prefixes with 0 routes | — | LOW | Wire modules or remove stubs |

---

## 11. Verified Safe-to-Remove Checklist

Items where the dependency chain has been verified (no active code imports them):

| Item | Verified? | Evidence |
|---|---|---|
| `frontend/src/app_old.ts` | ✅ Yes | Not imported by `app.tsx`; only string reference in `cosmicSystems.ts` |
| `frontend/src/react/app.tsx` `App()` export | ✅ Yes | Side-effect import only; active `App()` is in `src/app.tsx` |
| `frontend/js/` (empty dir) | ✅ Yes | No references found |
| `frontend/static/` (empty dir) | ✅ Yes | No references found |
| `cosmic_nix_updater.py.orig` | ✅ Yes | `.orig` is a merge artifact, never imported |
| `.git/worktrees/Bug_Fixes/` | ✅ Yes | Exists only in worktree, not in main working tree |

**Not safe to remove without verification:**
- `frontend/src/react/react-entry.tsx` — populates window globals; verify nobody reads them
- `frontend/src/styles/variables.css` — used by crimson panels; verify replacement before removal
- `backend/static/index.html` — needs to confirm `/design` route can serve only `Cosmic-nix-update1-12.html`
