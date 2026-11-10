# Archive — Old Builds

This directory contains build artifacts, update-engine runtime state, and
legacy build output.

**Contents:**

| Subdirectory | Contents |
|---|---|
| `old-designs/` | historical design iterations (see `old-designs/README.md`) |
| `old-designs/rollback/` | rollback design copies (see `old-designs/rollback/README.md`) |
| `old-designs/update/` | design-update documentation (see `old-designs/update/README.md`) |
| `old-repositories/` | nested/standalone repos (see `old-repositories/README.md`) |
| `frontend/static/` | old standalone design shell |
| `backend/backups/` | project auto-save crash-recovery copies |
| `ProjectProfiles/` | update-engine profiles |
| `Applied/`, `Processing/`, `Rejected/`, `Reports/`, `UpdateHistory/` | update-engine runtime state |
| `local-pull-requests/` | PR artifacts |
| `sfx-legacy/` | legacy sfx organizer scripts (see `sfx-legacy/README.md`) |

**Why archived:**

These are historical/auxiliary material. The production app uses
`frontend/` (React source) + `backend/static/vite/` (Vite build output,
served at `/`) + `backend/` (Flask server).

**Usage:** reference only. Do not delete without human approval.
