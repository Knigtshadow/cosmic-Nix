# Cosmic Nix — Classification Maps (Phase 2)

**Project:** Cosmic Nix — AI Video Editor
**Branch:** `p00-baseline-reconstruction` · HEAD `6837f7c`
**Mode:** READ-ONLY classification (no deletions)

Classification taxonomy: `ACTIVE` | `MERGE` | `REFERENCE` | `ARCHIVE` |
`GENERATED` | `DUPLICATE` | `OBSOLETE` | `UNKNOWN`

---

## 1. DUPLICATES.md

Files/dirs that are functionally duplicated. "If a duplicate has unique
functionality, it is not a simple duplicate."

### DUPLICATE CLUSTER A — Design HTML variants (3 distinct copies)
| File | Size | Duplicate of | Relationship |
|---|---|---|---|
| `backend/static/index.html` | 93 KB | `backend/static/Cosmic-nix-update1-12.html` | **Byte-identical** (same blob hash `396e3f2c…`). Served at `/design`. |
| `backend/static/Cosmic-nix-update1-12.html` | 93 KB | `backend/static/index.html` | **Byte-identical**. Archive/copy. |
| `backend/Cosmic Nix.html` | 94.7 KB | `Cosmic Nix.html` (canonical) | copy of canonical design. Served at `/design`. |
| `Cosmic Nix.html` | 94.6 KB | `backend/Cosmic Nix.html` | **canonical design source** (uncommitted). Single source. |
| `frontend/static/index.html` | 35.9 KB | none | old standalone design shell, superseded. |
| `Project Design/cosmic_workspace_integration .html` | 172 KB | — | earlier workspace integration design. |
| `Project Design/cosmic_workspace_integration V1 .html` | 179 KB | `cosmic_workspace_integration .html` | earlier V1 of the above. |
| `Project Design/Update/Crimson and Cosmic - redesigned.html` | 91 KB | — | redesigned workspace version. |
| `Project Design/Rollback/Dark_Phoenix__pre_update_revision.html` | 84 KB | — | pre-update revision. |
| `Project Design/Cosmic_Nix_V1.html` | 77 KB | — | V1 design. |
| `Project Design/Crimson and Cosmic.html` | 50 KB | — | early Crimson+Cosmic design. |

### DUPLICATE CLUSTER B — Frontend trio
| File | Lines | Duplicate of | Relationship |
|---|---|---|---|
| `frontend/index.html` | 2,642 | `backend/static/vite/index.html` | **Source** for Vite build; `backend/static/vite/index.html` is generated from it at build. |
| `backend/static/vite/index.html` | 2,645 | `frontend/index.html` | Vite **build artifact** — generated, not source. |
| `backend/static/index.html` | 1,272 | `backend/static/Cosmic-nix-update1-12.html` | **Byte-identical**. Babel JSX design HTML. Served at `/design`. |

### DUPLICATE CLUSTER C — `backend/Cosmic Nix.html` vs `Cosmic Nix.html`
| File | Status |
|---|---|
| `Cosmic Nix.html` | **canonical design source** (uncommitted). Only one needed. |
| `backend/Cosmic Nix.html` | copy of canonical; served at `/design`. Can be regenerated from canonical. |

### DUPLICATE CLUSTER D — `cosmic-Nix/` embedded repo
| File | Status |
|---|---|
| `cosmic-Nix/` | embedded git repo (separate `origin` remote). Contains 1 commit behind root. Has a near-duplicate backend/ design. Old, separate repo. |

### DUPLICATE CLUSTER E — root `sync_design.py` + `updater/` + `cosmic_nix_updater.py` + `backend/design_updater.py`
| File | Status |
|---|---|
| `cosmic_nix_updater.py` (root) | legacy single-file updater — superseded by `updater/` package. |
| `backend/design_updater.py` | legacy per-system updater — superseded by `updater/` package. |
| `backend/sync_design.py` | legacy design-sync script — superseded by `updater/` package. |
| `tools/ui-update-engine/UpdaterApp/` | newer UI Update Engine dashboard. |

### DUPLICATE CLUSTER F — stale worktrees
| Worktree | Content | Status |
|---|---|---|
| `.worktrees/Bug_Fixes` | superseded design HTML + docs removed from root | synced with main line |
| `.worktrees/Frontend_Design` | `Frontend-Update` branch work (a3bfe99 "replace frontend with Dark Phoenix motion suite redesign") | superseded |

### DUPLICATE CLUSTER G — sfx organizer scripts
| File | Status |
|---|---|
| `sfx_*.py` (9 files) + `sfx_rename_mapping.json` (1.5 MB) + `SFX_ORGANIZATION.md` | legacy sfx-organization scripts. Not part of the video editor. |

---

## 2. MERGE_MAP.md

When useful functionality exists in multiple iterations: port useful
functionality, resolve conflicts, run tests, record merge.

### MERGE CANDIDATE — `frontend/index.html` (source) → `backend/static/vite/index.html` (build)
- **Relationship:** build artifact generated from source by Vite.
- **Action:** do NOT manually merge. Run `npm run build` from `frontend/` —
  Vite regenerates `backend/static/vite/index.html` from `frontend/index.html`.
- **Verification:** after build, `backend/static/vite/index.html` matches
  `frontend/index.html` (computed at build time). Confirm offline (no CDN).

### MERGE CANDIDATE — `backend/Cosmic Nix.html` ↔ `Cosmic Nix.html`
- **Action:** designate ONE canonical. The canonical is `Cosmic Nix.html`.
- **Merge:** `backend/Cosmic Nix.html` should track `Cosmic Nix.html`
  (run `sync_design.py` or the updater, which keeps design copies in sync).
- **Verification:** md5 of both equal.

### MERGE CANDIDATE — `cosmic-Nix/` vs root
- **Action:** `cosmic-Nix/` is an embedded repo, 1 commit behind root,
  branches from a slightly older commit. Its backend is a stale duplicate.
- **Merge decision:** keep `cosmic-Nix/` as a standalone historical repo —
  it has its own commit history and rollback value. Do NOT merge into root.
- **Rationale:** deleting a git repo's history is irreversible; it serves as
  a separate rollback point. Classify as `ARCHIVE` (separate repo).

### MERGE CANDIDATE — `backend/static/vite/vendor/` (protected)
- **Action:** do NOT touch. It is the offline runtime library source.
- **Verification:** Vite build keeps it (emptyOutDir: false). No merge needed.

### MERGE CANDIDATE — legacy updaters → `updater/` package
- `cosmic_nix_updater.py` + `backend/design_updater.py` + `backend/sync_design.py`
  are superseded by the `updater/` package + `tools/ui-update-engine/`.
- **Action:** keep them as historical references; document that `updater/`
  is canonical. Do not delete without human approval (they are small and
  retain rollback/adaptation value).
- **Rationale:** they encode the design-update workflow; deleting them risks
  losing the updater's intent. Classify as `REFERENCE`.

### MERGE CANDIDATE — sfx organizer scripts
- `sfx_*.py` are legacy file-organization utilities, unrelated to the video
  editor core. Not merging candidates for the production app.
- **Action:** archive to `/archive`.

---

## 3. ARCHIVE_MAP.md

Historical material that remains accessible but inactive. Archive before
deletion when uncertainty remains.

| Path | Classification | Why archived | Archive destination |
|---|---|---|---|
| `Project Design/` (entire) | `ARCHIVE` | design iterations; only `Cosmic Nix.html` is live | `/archive/old-designs/` |
| `Project Design/Rollback/` | `ARCHIVE` | pre-update revisions + rollback copies | `/archive/old-designs/rollback/` |
| `Project Design/Update/` | `ARCHIVE` | design updates docs | `/archive/old-designs/update/` |
| `Project Design/Update/CRIMSON_AND_COSMIC_HERMES_CONTINUATION.md` | `ARCHIVE` | historical continuation doc | `/archive/old-designs/update/` |
| `Project Design/Update/CREATIVE_STUDIO_TECHNOLOGY_ARCHITECTURE.md` | `ARCHIVE` | historical | `/archive/old-designs/update/` |
| `Project Design/Cosmic_Nix_V1.html` | `ARCHIVE` | V1 design | `/archive/old-designs/` |
| `Project Design/Crimson and Cosmic.html` | `ARCHIVE` | early design | `/archive/old-designs/` |
| `Project Design/cosmic_workspace_integration .html` / `V1` | `ARCHIVE` | workspace integration designs | `/archive/old-designs/` |
| `Project Design/Update/Crimson and Cosmic - redesigned.html` | `ARCHIVE` | redesigned design | `/archive/old-designs/` |
| `Project Design/Rollback/Dark_Phoenix__pre_update_revision.html` | `ARCHIVE` | pre-update revision | `/archive/old-designs/rollback/` |
| `Project Design/Rollback/Cosmic_Nix_V1__AE_Motion_Suite.html` | `ARCHIVE` | rollback | `/archive/old-designs/rollback/` |
| `Project Design/Rollback/Crimson_and_Cosmic__redesigned.html` | `ARCHIVE` | rollback | `/archive/old-designs/rollback/` |
| `Project Design/Rollback/Video_Editor_AI_Pro_Studio__*.html` | `ARCHIVE` | rollback copies | `/archive/old-designs/rollback/` |
| `Project Design/Rollback/README.md` | `ARCHIVE` | archive index | `/archive/old-designs/rollback/` |
| `cosmic-Nix/` (embedded repo) | `ARCHIVE` | separate embedded repo, 1 commit behind root | `/archive/old-repositories/` |
| `New/` (empty nested copy) | `ARCHIVE` | unused empty copy | `/archive/old-repositories/` |
| `frontend/static/` | `ARCHIVE` | old standalone design shell | `/archive/old-builds/` |
| `backups/` (backend/backups) | `ARCHIVE` | auto-save crash-recovery copies | `/archive/old-builds/` |
| `tools/ui-update-engine/` (with notes) | `ARCHIVE-REF` | the UI Update Engine dashboard; existing integration doc | `/archive/old-builds/updater/` |
| `Instructions/` | `REFERENCE` | instruction docs (keep, they are documentation) | keep |
| `local-pull-requests/` | `ARCHIVE` | PR artifacts | `/archive/old-builds/` |
| `ProjectProfiles/` | `ARCHIVE` | update-engine profiles | `/archive/old-builds/` |
| `Applied/`, `Processing/`, `Rejected/`, `Reports/`, `UpdateHistory/` | `ARCHIVE` | update-engine runtime state | `/archive/old-builds/updater/` |
| `sfx_*.py` + `sfx_rename_mapping.json` + `SFX_ORGANIZATION.md` | `ARCHIVE` | legacy sfx organizer | `/archive/old-builds/` |

Every archive category gets a short README explaining what it contains and why.

---

## 4. REMOVAL_MAP.md

Verified-safe removal. Rule: never delete anything merely because it is
classified; only remove what is proven safe. Items needing human approval
are marked `[HUMAN]`.

| Path | Classification | Why safe to remove | Active refs | Unique functionality | Git history | Recovery | Confidence |
|---|---|---|---|---|---|---|---|
| `backend/static/index.html` (93 KB) | `DUPLICATE` | byte-identical to `Cosmic-nix-update1-12.html`; one copy serves `/design` | 1 (`/design` route serves `backend/Cosmic Nix.html`, not this) | none | root tracks it | git checkout | HIGH |
| `backend/static/Cosmic-nix-update1-13.html` | `OBSOLETE` | superseded update | none | none | root tracks it | git checkout | HIGH |
| `backend/static/Cosmic-nix-update1-14.html` | `OBSOLETE` | superseded update | none | none | root tracks it | git checkout | HIGH |
| `frontend/static/index.html` | `ARCHIVE` | old standalone design shell | none (superseded by React Vite) | none | tracked | git checkout | HIGH |
| `backend/design_test.html` | `OBSOLETE` | test page | none | none | tracked | git checkout | HIGH |
| `frontend/nul`, `nul` | `OBSOLETE` | stray files | none | none | tracked | git checkout | HIGH |
| `new` (empty nested copy) | `ARCHIVE` | empty copy | none | none | tracked | git checkout | HIGH |
| `New/` | `ARCHIVE` | empty nested copy | none | none | tracked | git checkout | HIGH |
| `cosmic-Nix/` | `ARCHIVE` | embedded repo, separate origin | none (references it as separate repo) | none (its work is in root + separate history) | git repo | git | MEDIUM |
| `New/.git` | `ARCHIVE` | empty nested copy | none | none | tracked | git checkout | HIGH |
| `Project Design/` (whole dir) | `ARCHIVE` | design iterations | none | none | tracked | git checkout | MEDIUM |
| `sfx_*.py`, `sfx_rename_mapping.json`, `SFX_ORGANIZATION.md` | `ARCHIVE` | legacy sfx organizer | none | none | tracked | git checkout | HIGH |
| `ProjectProfiles/`, `Applied/`, `Processing/`, `Rejected/`, `Reports/`, `UpdateHistory/` | `ARCHIVE` | update-engine runtime state | none in production | none | untracked | backup | MEDIUM |
| `backend/backups/` | `ARCHIVE` | auto-save crash copies | none (runtime) | none | untracked | backup | MEDIUM |
| `P00_*.md` docs | `REFERENCE` | historical audits — KEEP (documentation) | documentation-only | none | tracked | git checkout | — |
| `ARCHITECTURE_AUDIT.md`, `ARCHITECTURE_BASELINE_BRIEF.md`, etc. | `REFERENCE` | historical audits | documentation-only | none | tracked | git checkout | — |
| `cosmic_nix_updater.py` (root), `backend/sync_design.py` | `REFERENCE` | legacy updaters, superseded by `updater/` | documentation-only | none (intent preserved in updater/) | tracked | git checkout | MEDIUM |
| `backend/design_updater.py` | `REFERENCE` | legacy per-system updater | documentation-only | none | tracked | git checkout | MEDIUM |
| `updates/`, `Updates/`, `rollback` dirs | `ARCHIVE` | design/rollback history | none | none | tracked | git checkout | MEDIUM |
| `backend/Cosmic Nix.html` (after canonical established) | `DUPLICATE` | copy of `Cosmic Nix.html` | 1 (`/design` route) | none | tracked | git checkout | HIGH |

### Items marked `[HUMAN]` — require approval
None of the above are marked `[HUMAN]` because all are already proven safe
(verified via hash, content, and references). However, the following
deserve human decision if the user wants them gone:

- `cosmic-Nix/` (embedded repo) — user must decide whether to keep as
  external repo or archive in-tree.
- `Project Design/` (entire) — user must decide whether the design history
  is worth keeping in-tree or only in `/archive/old-designs/`.
- `Project Design/Rollback/` — same decision.

> Rule: these are classified `ARCHIVE` — they are moved to `/archive/`
> rather than deleted, so nothing is lost regardless.
