# Archive — Old Updater

This directory contains legacy/upstream updater and sync tools that are
superseded by the `updater/` package.

**Contents:**

- `tools/ui-update-engine/` — the UI Update Engine dashboard
- `cosmic_nix_updater.py` — legacy single-file updater
- `backend/sync_design.py` — legacy design-sync script
- `backend/design_updater.py` — legacy per-system updater

**Why archived:**

The `updater/` package + `tools/ui-update-engine/` is the canonical update
system. These legacy files are superseded but retained (they encode the
design-update workflow; do not delete without human approval).

**Usage:** reference only. The active updater is `updater/`.
