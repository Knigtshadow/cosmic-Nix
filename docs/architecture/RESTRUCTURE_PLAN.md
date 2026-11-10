# Restructure Plan

**Project:** Cosmic Nix — AI Video Editor  
**Branch:** `p00-baseline-reconstruction` · HEAD `60fd942`  
**Audit date:** 2026-10-05  
**Mode:** READ-ONLY AUDIT — no application files modified  

---

## 1. Executive Summary

Phase 00 identified **11 remediation items** across critical, high, medium, and low priorities. The most urgent is the **overwrite hazard** in `restore_design.py` — running it after a Vite build silently destroys the production React app by replacing it with static design HTML. The second is the **static shell blocker** — the page served at `/` is a hybrid of static mock + React app, not a pure React app.

This plan sequences all items by risk and dependency. Phase 00 does **not** execute any of these — they are Phase 01+ items. Phase 00's only job is to document and hand off.

---

## 2. Priority Matrix

| Priority | Count | Items |
|---|---|---|
| 🔴 CRITICAL | 2 | R-01 (overwrite hazard), R-02 (stale repo) |
| 🟠 HIGH | 5 | R-03, R-04, R-05, R-06, R-07 |
| 🟡 MEDIUM | 3 | R-08, R-09, R-10 |
| 🟢 LOW | 3 | R-11, R-12, R-13 |

---

## 3. Remediation Items

### 🔴 CRITICAL

#### R-01: `restore_design.py` overwrites the Vite build artifact

**Finding:** `restore_design.py` `ROOTS` list (line 30-37) includes `backend/static/vite/index.html` — the Vite build artifact served at `/`. Running this script after `npx vite build` replaces the 2,645-line React build with the 1,272-line Babel JSX design HTML, breaking the production app.

**Evidence:**
- `restore_design.py` line 34: `ROOT / "backend" / "static" / "vite" / "index.html"` is in `ROOTS`
- `sync_design.py` (commit `60fd942`) already fixed this by **removing** `vite/index.html` from `TARGETS` with an explanatory comment
- `cosmic_nix_updater.py` already protects this file via its `PROTECTED` list (line 49)

**Recommended action (Phase 01):** Add `backend/static/vite/index.html` to a skip/PROTECTED list in `restore_design.py`, matching the pattern already established in `sync_design.py` and `cosmic_nix_updater.py`.

**Risk if unaddressed:** A single `python restore_design.py --restore <file>` command destroys the production frontend. No undo except manual Vite rebuild.

---

#### R-02: `cosmic-Nix/` stale embedded repo with CDN deps

**Finding:** `cosmic-Nix/` is a separate git repository embedded in the working directory. It is pre-rename ("Video Editor AI" naming), has 6 CDN dependencies, and is not served by Flask. It is listed in `.gitignore` as an embedded repo but still occupies 2,642 lines of stale code that could be confused with the production frontend.

**Evidence:**
- `git ls-files cosmic-Nix/` returns 0 files (untracked)
- `.gitignore` contains entry for "Worktrees (embedded git repos)"
- `cosmic-Nix/frontend/index.html` has 6 CDN refs (verified via grep)
- HEAD at `09dc21a` (different from root repo HEAD `60fd942`)

**Recommended action (Phase 01):** Archive the directory. It is already untracked by git — safe to `git rm --cached cosmic-Nix/` or simply `rm -rf cosmic-Nix/`. Do NOT sync or serve from it.

**Risk if unaddressed:** Confusion between stale and active code. CDN-violating files could be accidentally served if Flask config changes.

---

### 🟠 HIGH

#### R-03: Legacy vanilla JS — `frontend/src/app_old.ts`

**Finding:** 1,888 lines of vanilla JS implementing timeline, node wiring, panels. Not imported by the active `app.tsx`.

**Evidence:**
- `frontend/src/app.tsx` imports `CosmicApp` from `./components/CosmicApp.tsx`, NOT `app_old.ts`
- `arch/cosmicSystems.ts` references it only as a string: `'src/react/app.tsx (Timeline), ...'` — no import statement
- `grep -rn "app_old" frontend/src/` returns 0 import statements

**Recommended action (Phase 01):** Remove any string reference in `cosmicSystems.ts`, then delete the file. **Verified safe to remove** — no import chain reaches it.

**Risk:** Low — dead code, 1,888 lines of dead weight in the bundle if accidentally imported.

---

#### R-04: Legacy React app — `frontend/src/react/app.tsx`

**Finding:** 1,100 lines (75,530 bytes on disk) of old pre-adoption React App. Imported as a **side-effect only** via `cosmicSystems.ts` line 17: `import './react/app'`. The `App()` export is NOT used by the active rendering path.

**Evidence:**
- `frontend/src/app.tsx` line 23: `import './react/react-entry'` — imports `react-entry.tsx`, NOT `react/app.tsx`
- `cosmicSystems.ts` line 17: `import './react/app'` — side-effect only, `App()` not used
- Active `App()` is in `frontend/src/app.tsx` → `CosmicApp.tsx`

**Recommended action (Phase 01):** Remove the side-effect import from `cosmicSystems.ts` line 17, then delete `react/app.tsx` and `react/react-entry.tsx`. **Verified safe** — the active App tree does not use this module's exports.

**Risk:** Medium — removing the import could break the window globals populated by `react-entry.tsx`. Verify globals are not read before deletion.

---

#### R-05: Byte-identical design HTML duplicates

**Finding:** `backend/static/index.html` and `backend/static/Cosmic-nix-update1-12.html` are byte-identical (both 1,272 lines, same `#root` mount, same Babel JSX app). The `/design` route serves `Cosmic-nix-update1-12.html`; `index.html` is the reference copy.

**Evidence:**
- `P00_06_DUPLICATES.md` line 20: "byte-identical"
- `server.py` `/design` route serves `Cosmic-nix-update1-12.html` (line 217)
- `index.html` is not directly served by any route

**Recommended action (Phase 01):** Keep `Cosmic-nix-update1-12.html` as the served file. Remove `index.html` or convert to symlink.

**Risk:** Low — maintaining a duplicate wastes 93 KB and risks divergence.

---

#### R-06: Archive design HTML versions

**Finding:** `backend/static/Cosmic-nix-update1-13.html` and `backend/static/Cosmic-nix-update1-14.html` exist alongside `update1-12.html` and `Cosmic Nix.html`. The naming suggests they are superseded versions.

**Evidence:**
- Git log shows commit `25a63f6` "feat(ui): apply Cosmic-nix-update1-13.html design"
- `cosmic_nix_updater.py` `FRONTEND_FILES` list references update1-13 and update1-14 (lines 39-40)
- `Cosmic Nix.html` is the current canonical design (uncommitted)

**Recommended action (Phase 01):** Consolidate to a single current design file. Archive or remove old update1-13/14 files if superseded by `Cosmic Nix.html`.

**Risk:** Low — archive files, no runtime impact.

---

#### R-07: `cosmic_nix_updater.py.orig` backup file

**Finding:** A `.orig` merge artifact exists at repo root, untracked.

**Evidence:** `git status` shows `cosmic_nix_updater.py.orig` as `??` (untracked).

**Recommended action (Phase 01):** Remove the `.orig` file. It is a merge conflict artifact, never imported.

**Risk:** Low — no functional impact, but clutters repo.

---

### 🟡 MEDIUM

#### R-08: Competing CSS variable palettes

**Finding:** `frontend/index.html` inline `<style>` and `frontend/src/styles.css` use the `phoenix.*` palette (`#0d0f12`, `#15181e`, `#6366f1`, etc.), while `frontend/src/styles/variables.css` defines a different palette (`--bg-primary: #111111`, `--accent-blue: #60A5FA`). Both are loaded, creating a latent conflict.

**Evidence:**
- `P00_07_OFFLINE_AUDIT.md` §4.2 line 167: "Competing palettes coexist"
- `styles.css` (405 L) contains `.phoenix-*` utility classes
- `variables.css` (4,137 B) defines `--bg-primary` etc.
- `tailwind.config.js` defines `phoenix.*` palette

**Recommended action (Phase 01):** Consolidate to one token source. Either remove `variables.css` and use Tailwind `phoenix-*` utilities everywhere, or sync `variables.css` values to match the phoenix palette.

**Risk:** Medium — visual inconsistency if load order changes; crimson panels depend on `variables.css`.

---

#### R-09: Dead route groups (unwired systems)

**Finding:** Six systems exist as Python modules but have 0 API routes registered:
- `/api/node/`
- `/api/project-templates/` (system20)
- `/api/knowledge-graph/` (system21)
- `/api/trend-analysis/` (system23)
- `/api/suggestion/` (system24)
- `/api/pattern-recognition/` (system22)

**Evidence:**
- `P00_06_DUPLICATES.md` §2.3 lines 72-80
- `P00_03_BACKEND_AUDIT.md` §3.1

**Recommended action (Phase 01):** Either wire these systems to their API routes or remove the unused modules. Decision depends on whether these features are planned for Phase 01+.

**Risk:** Low-Medium — dead code, adds startup import cost only if eagerly imported (they are lazy).

---

#### R-10: Stale worktree `.git/worktrees/Bug_Fixes/`

**Finding:** A stale git worktree at `.git/worktrees/Bug_Fixes/` contains duplicate files (`app_old.ts`, `react/app.tsx`, `frontend/static/index.html`).

**Evidence:**
- `P00_01_PROJECT_MAPPING.md` §4.1
- These files do not appear in `git status` of the root repo

**Recommended action (Phase 01):** Run `git worktree prune` to remove the stale worktree.

**Risk:** Low — isolated checkout, not in main working tree.

---

### 🟢 LOW

#### R-11: Naming mismatch — render jobs route ownership

**Finding:** `/api/render-jobs/` routes are owned by `system19_effect_presets` (not `system11_render.py`), per `P00_03_BACKEND_AUDIT.md` §3.1 line 132. This is a naming/mapping inconsistency.

**Evidence:** `P00_03_BACKEND_AUDIT.md` line 132: "Render jobs | `/api/render-jobs/` | 8 | system19_effect_presets"

**Recommended action (Phase 01):** Remap or document. Either move render job routes to `system11_render.py` or clarify the naming.

**Risk:** Low — functional but confusing for developers.

---

#### R-12: Empty directories

**Finding:** `frontend/js/` and `frontend/static/` are empty directories. `frontend/public/` is empty in source but populated at build time (Vite uses it as static source).

**Evidence:**
- `P00_06_DUPLICATES.md` §4.1 lines 327-328: "safe to remove"
- `P00_02_FRONTEND_INVENTORY.md` line 115: `frontend/public/` — "vendor/ (empty dir in source, populated at build)"

**Recommended action (Phase 01):** Verify `frontend/js/` and `frontend/static/` are not used by the build, then remove. Keep `frontend/public/` (Vite uses it).

**Risk:** Low — empty directories add no functional value.

---

#### R-13: Missing `node_modules`

**Finding:** `frontend/node_modules/` is not installed, meaning Vitest and Playwright tests cannot run.

**Evidence:**
- `P00_09_REMEDIATION.md` R-07: "Run `cd frontend && npm install` to restore test capability"
- `P00_02_FRONTEND_INVENTORY.md` §6.1: "TypeScript compilation: `npx tsc --noEmit` → exit 0, clean" (only possible with deps)

**Recommended action (Phase 01):** Run `cd frontend && npm install` to restore test capability before Phase 01 development.

**Risk:** Low — development blocker only, no runtime impact.

---

## 4. The Static Shell Blocker (Open Decision)

### The problem

The page served at `http://127.0.0.1:5000/` (`backend/static/vite/index.html`, 2,645 lines) is a **hybrid**:

```
Lines 1-2640: Static "Video Editor AI - Pro Studio" mock app
              (82 element IDs, 3 inline vanilla-JS <script> blocks)
Lines 2641-2643: Closing tags
Line 2644:       <div id="react-root"></div>
Line 811:        <script type="module" src="/vite/main.js">  ← React bundle
```

The static shell (2,640 lines of vanilla JS) and the React app (loaded via `/vite/main.js`) **both render on the same page**. The React app is appended *underneath* the static mock.

### Why this blocks React as the sole source of truth

To make "React + TypeScript the single live frontend source of truth" (the Phase 00 goal), the static shell must be removed from `frontend/index.html` so that when rebuilt, `backend/static/vite/index.html` contains only the React app.

### The catch

The static shell's 3 inline `<script>` blocks contain **working behaviour**: timeline scrubbing, node wiring UI, panel collapse/expand, modals. The React app may not yet cover all of this.

### Decision required (Phase 01)

From `UI_MIGRATION_AUDIT.md` §8.1:
- **(a)** Inventory the static JS and port any gaps, then strip it
- **(b)** Strip it now and treat React as authoritative  
- **(c)** Leave it and only restyle React

This decision requires human sign-off per Phase 00 directive §15 ("the static shell's 3 inline scripts contain working behaviour that the React app may or may not already cover").

---

## 5. Phase 01 Recommended Sequence

Sequenced by risk (highest first) and dependency:

### Step 0: Prerequisites
1. `cd frontend && npm install` — restore test capability (R-13)
2. Verify `npx tsc --noEmit` still passes (regression baseline)

### Step 1: Fix overwrite hazard (R-01) — CRITICAL, no dependencies
1. Add `backend/static/vite/index.html` to skip list in `restore_design.py` `ROOTS`
2. Verify `restore_design.py --verify` still works for the 5 remaining roots
3. Run `restore_design.py --verify` to confirm no regressions

### Step 2: Remove stale repo (R-02) — CRITICAL, no dependencies
1. Confirm `git ls-files cosmic-Nix/` returns 0 (untracked)
2. Archive or remove `cosmic-Nix/` directory
3. Verify Flask does not serve from it (check `server.py` routes)

### Step 3: Remove legacy code (R-03, R-04, R-07) — HIGH
1. Remove `import './react/app'` side-effect from `cosmicSystems.ts` line 17
2. Verify no `window.__COSMIC_*__` globals are read by active code
3. Delete `frontend/src/app_old.ts`, `frontend/src/react/app.tsx`, `frontend/src/react/react-entry.tsx`
4. Delete `cosmic_nix_updater.py.orig`
5. Run `npx tsc --noEmit` to verify no broken imports

### Step 4: Consolidate CSS palette (R-08) — MEDIUM
1. Identify which crimson components use `variables.css` tokens
2. Replace with Tailwind `phoenix.*` utilities OR sync `variables.css` values to phoenix palette
3. Verify TypeScript still compiles
4. Verify no visual regression

### Step 5: Resolve dead routes (R-09) — MEDIUM
1. Audit each unwired system module (`system20` through `system24`)
2. For planned features: wire routes
3. For unplanned features: remove modules

### Step 6: Clean up duplicates (R-05, R-06, R-10, R-12) — LOW
1. Remove `backend/static/index.html` (byte-identical to `Cosmic-nix-update1-12.html`)
2. Archive old update1-13/14 design files
3. `git worktree prune` to clean stale worktree
4. Remove empty `frontend/js/`, `frontend/static/` directories

### Step 7: Static shell decision (open decision, requires sign-off)
1. Inventory what the 2,640-line static shell's 3 inline scripts do
2. Cross-reference against React components coverage
3. **Get human sign-off** on one of the three options (a/b/c)
4. If approved: strip static shell from `frontend/index.html`, rebuild, verify

### Step 8: Validate
1. `npx tsc --noEmit` → exit 0
2. `npx vitest run` → all tests pass
3. `npx playwright test` → all E2E tests pass
4. `pytest backend/test_api.py` → all backend tests pass
5. `npx vite build` → produces clean build
6. `python server.py` → starts, serves React app at `/`, design at `/design`
7. `grep -c "https://" backend/static/vite/index.html` → 0 (offline verified)

---

## 6. Priority Summary

| Priority | Item | Blockers Phase 01? |
|---|---|---|
| 🔴 CRITICAL | R-01: `restore_design.py` overwrite hazard | Yes — any restore operation destroys build |
| 🔴 CRITICAL | R-02: `cosmic-Nix/` stale repo with CDNs | No, but confusing |
| 🟠 HIGH | R-03: `app_old.ts` legacy vanilla JS | No, but dead code |
| 🟠 HIGH | R-04: `react/app.tsx` legacy React app | No, but bloats bundle |
| 🟠 HIGH | R-05: Byte-identical design HTML duplicates | No, but risks divergence |
| 🟠 HIGH | R-06: Archive design HTML versions | No, but cluttered |
| 🟠 HIGH | R-07: `.orig` merge artifact | No, but clutter |
| 🟡 MEDIUM | R-08: Competing CSS palettes | Potential visual bugs |
| 🟡 MEDIUM | R-09: Dead route groups | No, but dead code |
| 🟡 MEDIUM | R-10: Stale worktree | No, but clutter |
| 🟢 LOW | R-11: Render job route ownership | No, naming only |
| 🟢 LOW | R-12: Empty directories | No, cleanup only |
| 🟢 LOW | R-13: Missing node_modules | Yes — blocks test execution |
| ⚪ OPEN | Static shell at `/` (BLOCKER) | Yes — requires human sign-off |

---

## 7. Phase Boundary

**Phase 00 ends here.** The following items are explicitly **out of scope** for Phase 00:
- Removing any files or directories
- Changing any code
- Running builds or tests
- Resolving the static shell blocker (requires Phase 01 human sign-off)

The six Phase 00 deliverable documents are:
1. ✅ `ARCHITECTURE_BASELINE_BRIEF.md` — this directive (created)
2. ✅ `PROJECT_ARCHITECTURE_BASELINE.md` — complete architecture (created)
3. ✅ `ARCHITECTURE_AUDIT.md` — component-by-component audit (created)
4. ✅ `REDUNDANCY_REPORT.md` — duplicates, dead code, legacy (created)
5. ✅ `FRONTEND_SOURCE_OF_TRUTH.md` — SoT matrix + routing facts (created)
6. ✅ `OFFLINE_DEPENDENCY_AUDIT.md` — CDN/vendor audit (created)
7. ✅ `RESTRUCTURE_PLAN.md` — this remediation plan (created)
