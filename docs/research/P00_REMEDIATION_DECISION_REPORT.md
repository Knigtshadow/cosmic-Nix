# Phase 00 Remediation Decision Report

**Project:** Cosmic Nix — AI Video Editor  
**Branch:** `p00-baseline-reconstruction` · HEAD `60fd942`  
**Date:** 2026-10-05  
**Mode:** PLANNING ONLY — no remediation executed

---

## A. R-01 through R-11 Assessment

### R-01 · `restore_design.py` overwrites Vite build artifact

| Dimension | Assessment |
|---|---|
| **Problem** | `restore_design.py` line 34 includes `backend/static/vite/index.html` in its `ROOTS` list. The `--restore` command (lines 138–149) iterates all ROOTS, backs up each to `.pre-restore-<timestamp>`, then overwrites with the archive payload. If `backend/static/vite/index.html` exists (i.e., after `npx vite build`), it gets replaced by the 1,272-line design HTML, destroying the React app. |
| **Severity** | 🔴 CRITICAL |
| **Affected files** | `restore_design.py` (the script); `backend/static/vite/index.html` (the victim) |
| **Affected subsystem** | Build/update pipeline |
| **Dependencies** | None — this is a standalone script |
| **Risk if left unresolved** | A single `python restore_design.py --restore <file>` command silently destroys the production frontend. The backup is created (`.pre-restore-*`), but the operator may not notice until they reload the app. Recovery requires `npx vite build`. |
| **Risk of fixing it** | **Near zero.** The fix is to add `backend/static/vite/index.html` to a skip/PROTECTED list, matching the pattern already in `sync_design.py` (commit `60fd942`) and `cosmic_nix_updater.py` (PROTECTED list, line 49). No runtime code changes. |
| **Blocks frontend work?** | No — but any future design restore operation will destroy the build. |
| **Blocks offline operation?** | No. |
| **Affects source of truth?** | No — it protects the source of truth (the Vite build). |
| **Affects update/build pipeline?** | **YES** — this is the build pipeline's safety net. |
| **Prerequisite work** | None. |
| **Safest remediation** | Add a `SKIP` list to `restore_design.py` containing `backend/static/vite/index.html`. The loop at line 139 should check `if dst in SKIP: continue` before backing up. |
| **Validation after** | Run `python restore_design.py --verify` — should report the vite root as skipped. Run `python restore_design.py --restore <file>` — confirm `backend/static/vite/index.html` is untouched. |
| **Can be deferred?** | **No** — this is a live hazard. Any developer (or future AI agent) running `restore_design.py` will destroy the build. |

#### R-01 Deep-Dive: Exactly when does the overwrite occur?

```python
# restore_design.py lines 138-149
for dst in ROOTS:
    if not dst.exists():                          # ← only guard: file must exist
        print(f"  SKIP (absent): {dst.relative_to(ROOT)}")
        continue
    bak = dst.with_name(dst.name + f".pre-restore-{stamp}")
    shutil.copy2(dst, bak)                        # ← backup current
    dst.write_bytes(payload)                      # ← OVERWRITE with archive
```

**The overwrite occurs when ALL of these are true:**
1. `restore_design.py --restore <file>` is executed
2. `backend/static/vite/index.html` exists on disk (i.e., `npx vite build` has been run)
3. The archive payload is a different file (the 1,272-line design HTML)

**The overwrite does NOT occur when:**
- `backend/static/vite/index.html` does not exist (fresh clone, no build yet) — the `if not dst.exists()` guard skips it
- `--verify` or `--list` is used instead of `--restore`

**Conclusion:** The hazard is **real and confirmed by source code**. It is not theoretical — it will trigger on any restore operation after a build.

---

### R-02 · `cosmic-Nix/` stale embedded repo

| Dimension | Assessment |
|---|---|
| **Problem** | `cosmic-Nix/` is a separate git repository (untracked by root repo) with 6 CDN dependencies, old "Video Editor AI" naming, and stale code. It occupies space and creates confusion. |
| **Severity** | 🔴 CRITICAL (confusion risk) |
| **Affected files** | `cosmic-Nix/` (entire directory) |
| **Affected subsystem** | None — not served, not imported |
| **Dependencies** | None |
| **Risk if left unresolved** | Developer confusion. CDN-violating files could be accidentally served if Flask config changes. Stale code could be copied into the active frontend. |
| **Risk of fixing it** | **Low** — the directory is already untracked. Archiving (moving to a backup location) is reversible. |
| **Blocks frontend work?** | No. |
| **Blocks offline operation?** | No — it's not served. |
| **Affects source of truth?** | No. |
| **Affects update/build pipeline?** | No. |
| **Prerequisite work** | Confirm no active imports reference `cosmic-Nix/`. |
| **Safest remediation** | **Archive, don't delete.** Move to `cosmic-Nix-archive-<date>/` outside the project root, or add to `.gitignore` explicitly. Do NOT `rm -rf` without user approval. |
| **Validation after** | `git status` should show no `cosmic-Nix/` entry. Flask routes should not reference it. |
| **Can be deferred?** | Yes — but should be done before Phase 01 to avoid confusion. |

#### R-02 Decision: Archive, Isolate, or Remove?

| Option | Recommendation | Rationale |
|---|---|---|
| **Archive** (move outside project) | ✅ **RECOMMENDED** | Preserves history, removes confusion, fully reversible |
| **Isolate** (add to .gitignore) | ⚠️ Acceptable | Still visible in working tree, doesn't solve confusion |
| **Remove** (rm -rf) | ❌ Not without user approval | Destructive, loses pre-rename history |

---

### R-03 · `frontend/src/app_old.ts` — 1,888 L legacy vanilla JS

| Dimension | Assessment |
|---|---|
| **Problem** | 1,888 lines of vanilla JS implementing timeline, node wiring, panels. Not imported by active `app.tsx`. |
| **Severity** | 🟠 HIGH |
| **Affected files** | `frontend/src/app_old.ts` |
| **Affected subsystem** | Frontend (dead code) |
| **Dependencies** | None — verified no import chain reaches it |
| **Risk if left unresolved** | Dead weight. Could be accidentally imported in the future. |
| **Risk of fixing it** | **Low** — verified safe to remove. |
| **Blocks frontend work?** | No. |
| **Blocks offline operation?** | No. |
| **Affects source of truth?** | No. |
| **Affects update/build pipeline?** | No. |
| **Prerequisite work** | Verify `grep -rn "app_old" frontend/src/` returns 0 imports. |
| **Safest remediation** | Delete the file. |
| **Validation after** | `npx tsc --noEmit` should still pass. |
| **Can be deferred?** | Yes. |

---

### R-04 · `frontend/src/react/app.tsx` — 1,100 L old React app

| Dimension | Assessment |
|---|---|
| **Problem** | Old pre-adoption React App with inline JSX. Imported as side-effect only via `cosmicSystems.ts` line 17. |
| **Severity** | 🟠 HIGH |
| **Affected files** | `frontend/src/react/app.tsx`, `frontend/src/react/react-entry.tsx` |
| **Affected subsystem** | Frontend (dead code) |
| **Dependencies** | `cosmicSystems.ts` line 17 side-effect import |
| **Risk if left unresolved** | Bundle bloat. Confusion about which App is active. |
| **Risk of fixing it** | **Medium** — removing the import could break window globals populated by `react-entry.tsx`. Must verify globals are not read. |
| **Blocks frontend work?** | No. |
| **Blocks offline operation?** | No. |
| **Affects source of truth?** | No. |
| **Affects update/build pipeline?** | No. |
| **Prerequisite work** | Audit `window.__*__` globals set by `react-entry.tsx`. Verify no active code reads them. |
| **Safest remediation** | Remove side-effect import from `cosmicSystems.ts`, then delete both files. |
| **Validation after** | `npx tsc --noEmit` + `npx vite build` should succeed. |
| **Can be deferred?** | Yes. |

---

### R-05 · Byte-identical design HTML duplicates

| Dimension | Assessment |
|---|---|
| **Problem** | `backend/static/index.html` and `backend/static/Cosmic-nix-update1-12.html` are byte-identical (1,272 L each). |
| **Severity** | 🟠 HIGH |
| **Affected files** | `backend/static/index.html`, `backend/static/Cosmic-nix-update1-12.html` |
| **Affected subsystem** | Backend static serving |
| **Dependencies** | `/design` route serves `update1-12.html` |
| **Risk if left unresolved** | 93 KB wasted. Risk of divergence if one is edited. |
| **Risk of fixing it** | **Low** — remove the duplicate. |
| **Blocks frontend work?** | No. |
| **Blocks offline operation?** | No. |
| **Affects source of truth?** | No. |
| **Affects update/build pipeline?** | No. |
| **Prerequisite work** | Confirm no route serves `backend/static/index.html` directly. |
| **Safest remediation** | Remove `backend/static/index.html`. Keep `update1-12.html` as the served file. |
| **Validation after** | `/design` route should still work. |
| **Can be deferred?** | Yes. |

---

### R-06 · Competing CSS variable palettes

| Dimension | Assessment |
|---|---|
| **Problem** | `frontend/index.html` inline `<style>` uses phoenix palette (`#0d0f12`, `#15181e`, `#6366f1`). `frontend/src/styles/variables.css` defines different values (`--bg-primary: #111111`, `--accent-blue: #60A5FA`). Both are loaded. |
| **Severity** | 🟡 MEDIUM |
| **Affected files** | `frontend/index.html`, `frontend/src/styles/variables.css`, `frontend/src/styles.css` |
| **Affected subsystem** | Frontend styling |
| **Dependencies** | Crimson panels may depend on `variables.css` tokens |
| **Risk if left unresolved** | Visual inconsistency if load order changes. |
| **Risk of fixing it** | **Medium** — changing CSS variables could cause visual regressions. |
| **Blocks frontend work?** | **Yes** — any new component must choose which palette to use. |
| **Blocks offline operation?** | No. |
| **Affects source of truth?** | No. |
| **Affects update/build pipeline?** | No. |
| **Prerequisite work** | Audit which components use `variables.css` tokens vs Tailwind `phoenix-*` utilities. |
| **Safest remediation** | Consolidate to one token source. Either remove `variables.css` or sync values to phoenix palette. |
| **Validation after** | Visual regression test — compare screenshots before/after. |
| **Can be deferred?** | Yes — but should be resolved before Phase 01 UI work. |

---

### R-07 · Node modules not installed

| Dimension | Assessment |
|---|---|
| **Problem** | `frontend/node_modules/` is not installed. Vitest and Playwright tests cannot run. |
| **Severity** | 🟡 MEDIUM |
| **Affected files** | `frontend/node_modules/` (missing) |
| **Affected subsystem** | Frontend testing |
| **Dependencies** | None |
| **Risk if left unresolved** | Tests cannot run. No regression safety net. |
| **Risk of fixing it** | **Low** — `npm install` is standard. |
| **Blocks frontend work?** | **Yes** — no test coverage for new code. |
| **Blocks offline operation?** | No. |
| **Affects source of truth?** | No. |
| **Affects update/build pipeline?** | No. |
| **Prerequisite work** | None. |
| **Safest remediation** | `cd frontend && npm install` |
| **Validation after** | `npx vitest run` and `npx playwright test` should execute. |
| **Can be deferred?** | **No** — should be done before any Phase 01 work. |

---

### R-08 · Stale worktree `.git/worktrees/Bug_Fixes/`

| Dimension | Assessment |
|---|---|
| **Problem** | Stale git worktree contains duplicate legacy files. |
| **Severity** | 🟢 LOW |
| **Affected files** | `.git/worktrees/Bug_Fixes/` |
| **Affected subsystem** | Git internals |
| **Dependencies** | None |
| **Risk if left unresolved** | Clutter. Potential confusion. |
| **Risk of fixing it** | **Low** — `git worktree prune` is safe. |
| **Blocks frontend work?** | No. |
| **Blocks offline operation?** | No. |
| **Affects source of truth?** | No. |
| **Affects update/build pipeline?** | No. |
| **Prerequisite work** | Verify the worktree is not checked out elsewhere. |
| **Safest remediation** | `git worktree prune` |
| **Validation after** | `git worktree list` should not show `Bug_Fixes`. |
| **Can be deferred?** | Yes. |

---

### R-09 · Tauri scripts in package.json but no Rust toolchain

| Dimension | Assessment |
|---|---|
| **Problem** | `frontend/package.json` has `"tauri"` and `"tauri:build"` scripts, but no `src-tauri/`, no `Cargo.toml`, no Rust toolchain. |
| **Severity** | ⚪ NOTE |
| **Affected files** | `frontend/package.json` |
| **Affected subsystem** | Build tooling |
| **Dependencies** | None |
| **Risk if left unresolved** | Misleading scripts. |
| **Risk of fixing it** | **Low** — remove scripts or add Tauri. |
| **Blocks frontend work?** | No. |
| **Blocks offline operation?** | No. |
| **Affects source of truth?** | No. |
| **Affects update/build pipeline?** | No. |
| **Prerequisite work** | Decide: is Tauri planned? |
| **Safest remediation** | Remove scripts if not planned, or add `src-tauri/` + Rust toolchain. |
| **Validation after** | `npm run tauri` should either work or not exist. |
| **Can be deferred?** | Yes. |

---

### R-10 · No node_modules means tests can't run

| Dimension | Assessment |
|---|---|
| **Problem** | Same as R-07 — duplicate finding. |
| **Severity** | 🟡 MEDIUM |
| **Affected files** | `frontend/` |
| **Affected subsystem** | Frontend testing |
| **Dependencies** | None |
| **Risk if left unresolved** | Same as R-07. |
| **Risk of fixing it** | Same as R-07. |
| **Blocks frontend work?** | Same as R-07. |
| **Blocks offline operation?** | No. |
| **Affects source of truth?** | No. |
| **Affects update/build pipeline?** | No. |
| **Prerequisite work** | None. |
| **Safest remediation** | Same as R-07. |
| **Validation after** | Same as R-07. |
| **Can be deferred?** | No — merge with R-07. |

---

### R-11 · Backend tests use pytest but test count unknown

| Dimension | Assessment |
|---|---|
| **Problem** | `backend/test_api.py` exists but test count is unknown. |
| **Severity** | ⚪ NOTE |
| **Affected files** | `backend/test_api.py` |
| **Affected subsystem** | Backend testing |
| **Dependencies** | None |
| **Risk if left unresolved** | No baseline for regression testing. |
| **Risk of fixing it** | **Low** — run pytest. |
| **Blocks frontend work?** | No. |
| **Blocks offline operation?** | No. |
| **Affects source of truth?** | No. |
| **Affects update/build pipeline?** | No. |
| **Prerequisite work** | None. |
| **Safest remediation** | `pytest backend/test_api.py` |
| **Validation after** | Test count and pass/fail status known. |
| **Can be deferred?** | Yes. |

---

## B. Dependency Graph & Execution Order

```
R-07 (npm install) ──┬──→ R-03 (delete app_old.ts) ──→ R-04 (delete react/app.tsx)
                    │
                    └──→ R-06 (CSS palette) ──→ R-09 (Tauri decision)

R-01 (restore_design.py fix) ──→ INDEPENDENT (can be done first)

R-02 (cosmic-Nix/ archive) ──→ INDEPENDENT

R-05 (duplicate HTML) ──→ INDEPENDENT

R-08 (worktree prune) ──→ INDEPENDENT

R-11 (pytest baseline) ──→ INDEPENDENT
```

### Recommended Execution Order

| Step | Item | Rationale |
|---|---|---|
| 1 | **R-07** — `npm install` | Prerequisite for all test validation. Unblocks R-03, R-04, R-06. |
| 2 | **R-01** — Fix `restore_design.py` | CRITICAL safety fix. No dependencies. Do early to prevent accidents. |
| 3 | **R-02** — Archive `cosmic-Nix/` | CRITICAL confusion risk. Do early. |
| 4 | **R-03** — Delete `app_old.ts` | Dead code removal. Requires R-07 for validation. |
| 5 | **R-04** — Delete `react/app.tsx` | Dead code removal. Requires R-07 + global audit. |
| 6 | **R-05** — Remove duplicate HTML | Low risk cleanup. |
| 7 | **R-06** — Consolidate CSS palette | Medium risk. Requires visual regression test. |
| 8 | **R-08** — Prune stale worktree | Low risk cleanup. |
| 9 | **R-09** — Tauri decision | Requires user decision. |
| 10 | **R-11** — pytest baseline | Low priority. |

---

## C. Critical Blockers

| Blocker | Description | Blocks |
|---|---|---|
| **R-01** | `restore_design.py` can destroy the build | Any design restore operation |
| **R-07** | No `node_modules` — no test capability | All frontend regression testing |
| **Static Shell** | The page at `/` is a hybrid of static mock + React app | Making React the sole source of truth |

---

## D. Safe-to-Defer Items

| Item | Reason |
|---|---|
| R-08 (worktree prune) | Isolated, no runtime impact |
| R-09 (Tauri) | Aspirational, not blocking |
| R-11 (pytest) | Low priority |
| R-05 (duplicate HTML) | Low risk, but should be done before Phase 01 |

---

## E. Recommended First Remediation

### **R-07: `cd frontend && npm install`**

**Why first:**
- Unlocks test capability for all subsequent remediations
- No dependencies
- Low risk
- Enables validation of R-03, R-04, R-06

**Execution:**
```bash
cd frontend
npm install
```

**Validation:**
```bash
npx tsc --noEmit        # should pass
npx vitest run          # should execute tests
```

---

## F. Validation Requirements

| After Remediation | Validation |
|---|---|
| R-07 (npm install) | `npx tsc --noEmit` passes; `npx vitest run` executes |
| R-01 (restore_design.py) | `python restore_design.py --verify` shows vite root as skipped; `python restore_design.py --restore <file>` does not touch `backend/static/vite/index.html` |
| R-02 (cosmic-Nix/) | `git status` shows no `cosmic-Nix/`; Flask routes don't reference it |
| R-03 (app_old.ts) | `npx tsc --noEmit` passes; `npx vite build` succeeds |
| R-04 (react/app.tsx) | `npx tsc --noEmit` passes; `npx vite build` succeeds; no `window.__*__` globals broken |
| R-05 (duplicate HTML) | `/design` route still serves correctly |
| R-06 (CSS palette) | Visual regression test — no unexpected style changes |
| R-08 (worktree) | `git worktree list` does not show `Bug_Fixes` |
| R-11 (pytest) | `pytest backend/test_api.py` runs and reports results |

---

## G. Rollback Requirements

| Remediation | Rollback Strategy |
|---|---|
| R-07 (npm install) | `rm -rf frontend/node_modules` |
| R-01 (restore_design.py) | `git checkout restore_design.py` |
| R-02 (cosmic-Nix/) | Restore from archive location |
| R-03 (app_old.ts) | `git checkout frontend/src/app_old.ts` |
| R-04 (react/app.tsx) | `git checkout frontend/src/react/app.tsx frontend/src/react/react-entry.tsx` |
| R-05 (duplicate HTML) | `git checkout backend/static/index.html` |
| R-06 (CSS palette) | `git checkout frontend/src/styles/variables.css frontend/index.html` |
| R-08 (worktree) | `git worktree add .worktrees/Bug_Fixes <branch>` |

---

## H. Items Requiring User Approval

| Item | Reason |
|---|---|
| **R-02** — Archive `cosmic-Nix/` | Destructive action (moving/deleting a directory). User must approve archive vs. isolate vs. remove. |
| **R-06** — CSS palette consolidation | Visual impact. User must approve which palette becomes canonical. |
| **R-09** — Tauri decision | Strategic decision: is Tauri planned for desktop packaging? |
| **Static Shell** — Strip or keep? | The 2,640-line static shell at `/` contains working behaviour. Stripping it requires porting that behaviour to React first. **This is a Phase 01 decision that requires human sign-off.** |

---

## Summary

| Category | Count | Items |
|---|---|---|
| 🔴 CRITICAL | 2 | R-01, R-02 |
| 🟠 HIGH | 3 | R-03, R-04, R-05 |
| 🟡 MEDIUM | 2 | R-06, R-07 |
| 🟢 LOW | 1 | R-08 |
| ⚪ NOTE | 3 | R-09, R-10, R-11 |
| **Total** | **11** | |

**Recommended first action:** R-07 (`npm install`) — unlocks test capability for all subsequent work.

**Most urgent safety fix:** R-01 (`restore_design.py`) — prevents accidental destruction of the production build.

**Most important strategic decision:** Static shell at `/` — requires human sign-off before Phase 01.

---

*End of Remediation Decision Report. No remediation has been executed.*
