# Cosmic Nix — Archive Map (Phase 2)

**Project:** Cosmic Nix — AI Video Editor
**Branch:** `p00-baseline-reconstruction` · HEAD `6837f7c`
**Mode:** READ-ONLY classification (no deletions)

Rule: archive before deletion when uncertainty remains. Archived material
remains accessible but inactive.

---

## Archive categories and destinations

### archive/old-designs/
Historical design iterations that are not the active design.

| Path | Contents |
|---|---|
| `Project Design/Cosmic_Nix_V1.html` | V1 design reference |
| `Project Design/Crimson and Cosmic.html` | early Crimson+Cosmic design |
| `Project Design/cosmic_workspace_integration .html` | workspace integration design |
| `Project Design/cosmic_workspace_integration V1 .html` | workspace integration V1 |
| `Project Design/Update/Crimson and Cosmic - redesigned.html` | redesigned workspace version |

### archive/old-designs/rollback/
Pre-update revision and rollback design copies.

| Path | Contents |
|---|---|
| `Project Design/Rollback/Dark_Phoenix__pre_update_revision.html` | pre-update revision |
| `Project Design/Rollback/Cosmic_Nix_V1__AE_Motion_Suite.html` | AE motion suite rollback |
| `Project Design/Rollback/Crimson_and_Cosmic__redesigned.html` | redesigned rollback |
| `Project Design/Rollback/Video_Editor_AI_Pro_Studio__backend.html` | backend rollback copy |
| `Project Design/Rollback/Video_Editor_AI_Pro_Studio__bugfixes_branch.html` | bugfixes rollback copy |
| `Project Design/Rollback/Video_Editor_AI_Pro_Studio__original_rollback.html` | original rollback |
| `Project Design/Rollback/README.md` | archive index |

### archive/old-designs/update/
Design-update documentation (reference material — preserve per Rule 5).

| Path | Contents |
|---|---|
| `Project Design/Update/CRIMSON_AND_COSMIC_HERMES_CONTINUATION.md` | historical continuation doc |
| `Project Design/Update/CREATIVE_STUDIO_TECHNOLOGY_ARCHITECTURE.md` | tech architecture context |
| `Project Design/Update/Crimson and Cosmic - redesigned.html` | redesigned design |

### archive/old-repositories/
Nested/embedded repos that are historical, not active.

| Path | Contents |
|---|---|
| `cosmic-Nix/` | embedded git repo (separate `origin` remote), 1 commit behind root |
| `New/` | empty nested copy (contains only `.git`) |

### archive/old-builds/
Build artifacts, update-engine runtime state, and legacy build output.

| Path | Contents |
|---|---|
| `frontend/static/` | old standalone design shell |
| `backend/backups/` | project auto-save crash-recovery copies |
| `ProjectProfiles/` | update-engine profiles |
| `Applied/`, `Processing/`, `Rejected/`, `Reports/`, `UpdateHistory/` | update-engine runtime state |
| `local-pull-requests/` | PR artifacts |

### archive/old-builds/updater/
Legacy/Unified updater and sync tools that are superseded by `updater/` package.

| Path | Contents |
|---|---|
| `tools/ui-update-engine/` (with notes) | UI Update Engine dashboard |
| `cosmic_nix_updater.py` (root) | legacy single-file updater |
| `backend/sync_design.py` | legacy design-sync script |
| `backend/design_updater.py` | legacy per-system updater |

### archive/old-builds/sfx-legacy/
Legacy sfx file-organization scripts (unrelated to video editor core).

| Path | Contents |
|---|---|
| `sfx_*.py` (9 files) | legacy sfx organizer scripts |
| `sfx_rename_mapping.json` | sfx rename mapping (1.5 MB) |
| `SFX_ORGANIZATION.md` | sfx organization doc |

---

## Archive README files

Every archive category gets a short README explaining what it contains and
why it was archived. These will be created when the archive directories are
populated:

- `/archive/old-designs/README.md`
- `/archive/old-designs/rollback/README.md`
- `/archive/old-designs/update/README.md`
- `/archive/old-repositories/README.md`
- `/archive/old-builds/README.md`
- `/archive/old-builds/updater/README.md`
- `/archive/old-builds/sfx-legacy/README.md`

---

## What we deliberately keep in-tree

| Category | Reason |
|---|---|
| `Cosmic Nix.html` (canonical design) | live design source; NOT in `/archive` |
| `backend/Cosmic Nix.html` | served at `/design`; regenerable from canonical |
| `Project Design/` (NOT archived) | kept as reference material (Rule 5) |
| `Instructions/` | instruction documentation — keep |
| `backend/backups/` | runtime auto-save; keep until proven obsolete |
| `ProjectProfiles/`, `Applied/`, `Processing/`, `Rejected/`, `Reports/`, `UpdateHistory/` | update-engine runtime state; keep as runtime state |

> Rule 5: AE research and design history are reference material, not
> disposable clutter. `Project Design/` and the AE research docs are kept
> as reference material, not deleted.
