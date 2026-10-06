# P00-09 · Remediation Table & Action Priorities

**Phase:** 00 — Baseline Reconstruction (READ-ONLY AUDIT)  
**Branch:** `p00-baseline-reconstruction` · HEAD `16f2977`  
**Mode:** READ-ONLY — no application files were modified

---

## 1. Remediation summary

This table lists all findings from the P00-01 through P00-08 audits, prioritized for action before proceeding with Phase 01.

| ID | Priority | Category | Finding | Affected files | Status | Recommended action |
|---|---|---|---|---|---|---|
| R-01 | 🔴 CRITICAL | Safety | `restore_design.py` overwrites the Vite build artifact | `restore_design.py` | OPEN | Add `backend/static/vite/index.html` to a PROTECTED/skip list, matching the pattern in `sync_design.py` and `cosmic_nix_updater.py` |
| R-02 | 🔴 CRITICAL | Legacy | `cosmic-Nix/` separate git repo with CDN deps is embedded in working dir | `cosmic-Nix/` | OPEN | Archive via `git rm --cached cosmic-Nix/` (it is already untracked). Do NOT sync or serve. |
| R-03 | 🟠 HIGH | Obsolescence | `frontend/src/app_old.ts` — 1,888 L legacy vanilla JS | `frontend/src/app_old.ts` | OPEN | Remove import in `cosmicSystems.ts` line 17, then delete file |
| R-04 | 🟠 HIGH | Obsolescence | `frontend/src/react/app.tsx` — 1,100 L old inline JSX app | `frontend/src/react/app.tsx` | OPEN | Remove side-effect import in `cosmicSystems.ts`, then delete the file & `react-entry.tsx` |
| R-05 | 🟠 HIGH | Duplicate | `backend/static/index.html` and `Cosmic-nix-update1-12.html` are byte-identical | Both files | OPEN | Keep `update1-12.html` as the served file at `/design`. Remove `index.html` copy or symlink. |
| R-06 | 🟡 MEDIUM | Conflict | Competing CSS variable palettes | `frontend/index.html` vs `frontend/src/styles/variables.css` | OPEN | Consolidate to a single token source. Remove `variables.css` or sync values. |
| R-07 | 🟡 MEDIUM | Testing | Node modules not installed — tests not runnable | `frontend/node_modules/` | OPEN | Run `cd frontend && npm install` to restore test capability |
| R-08 | 🟢 LOW | Cleanup | Stale worktree at `.git/worktrees/Bug_Fixes/` | `.git/worktrees/` | OPEN | Prune with `git worktree prune` |
| R-09 | ⚪ NOTE | Architecture | Tauri scripts in package.json but no Rust toolchain | `frontend/package.json` | N/A | Tauri is declared aspirational. Remove scripts if not planned, or add `src-tauri/` + Rust toolchain. |
| R-10 | ⚪ NOTE | Testing | No node_modules means Vitest/Playwright can't run | `frontend/` | OPEN | Install deps before running tests. |
| R-11 | ⚪ NOTE | Testing | Backend tests use pytest but test count unknown | `backend/test_api.py` | — | Run `pytest backend/test_api.py` to get baseline. |
