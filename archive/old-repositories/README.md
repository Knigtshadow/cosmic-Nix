# Archive — Old Repositories

This directory contains historical/standalone git repositories.

**Contents:**

- `cosmic-Nix/` — embedded git repo (separate `origin` remote). 1 commit
  behind the root repo. Contains a near-duplicate backend/ design.
- `New/` — empty nested copy (contains only `.git`).

**Why archived:**

These are standalone git repositories. Deleting their history would be
irreversible. They serve as separate rollback points.

**Usage:** independent git repos. Either keep them as external repos or
archive in-tree.
