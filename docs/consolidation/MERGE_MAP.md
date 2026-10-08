# Cosmic Nix — Merge Map (Phase 2)

**Project:** Cosmic Nix — AI Video Editor
**Branch:** `p00-baseline-reconstruction` · HEAD `6837f7c`
**Mode:** READ-ONLY classification (no deletions)

Merge rule: when useful functionality exists in multiple iterations, port
useful functionality, resolve conflicts, run tests, record merge. Never merge
an entire historical project over the current project merely because one
appears newer.

---

## MERGE CANDIDATE — `frontend/index.html` (source) → `backend/static/vite/index.html` (build)

- **Relationship:** build artifact generated from source by Vite at
  `frontend/vite.config.ts` (`outDir: '../backend/static/vite'`,
  `emptyOutDir: false`).
- **Action:** do NOT manually merge. Run `npm run build` from `frontend/` —
  Vite regenerates `backend/static/vite/index.html` from `frontend/index.html`.
- **Verification:** after build, `backend/static/vite/index.html` matches
  `frontend/index.html` (computed at build time). Confirm offline (no CDN).
- **Risk:** low. This is the canonical frontend source-of-truth path.

---

## MERGE CANDIDATE — `backend/Cosmic Nix.html` ↔ `Cosmic Nix.html`

- **Action:** designate ONE canonical. The canonical is `Cosmic Nix.html`
  (uncommitted, 94.6 KB, live design source).
- **Merge:** `backend/Cosmic Nix.html` (94.7 KB) should track `Cosmic Nix.html`
  (run `sync_design.py` or the updater, which keeps design copies in sync).
- **Verification:** md5 of both equal (e.g. `backend/Cosmic Nix.html` =
  `Cosmic Nix.html`).
- **Risk:** low. Historical sync tool has already kept them in sync.

---

## MERGE CANDIDATE — `cosmic-Nix/` vs root

- **Action:** `cosmic-Nix/` is an embedded git repo (separate `origin` remote
  = GitHub cosmic-Nix.git), 1 commit behind root, branches from a slightly
  older commit. Its backend is a stale duplicate.
- **Merge decision:** keep `cosmic-Nix/` as a standalone historical repo —
  it has its own commit history and rollback value. Do NOT merge into root.
- **Rationale:** deleting a git repo's history is irreversible; it serves as
  a separate rollback point. Classify as `ARCHIVE` (separate repo).
- **Risk:** MEDIUM — the user must decide whether to keep it as external repo
  or archive in-tree.

---

## MERGE CANDIDATE — `backend/static/vite/vendor/` (protected)

- **Action:** do NOT touch. It is the offline runtime library source
  (react, react-dom, babel, tailwind, three, fontawesome, fonts, lucide).
- **Verification:** Vite build keeps it (`emptyOutDir: false`).
- **Risk:** do not merge/touch without discussion.

---

## MERGE CANDIDATE — legacy updaters → `updater/` package

- `cosmic_nix_updater.py` (root) + `backend/design_updater.py` +
  `backend/sync_design.py` are superseded by the `updater/` package +
  `tools/ui-update-engine/`.
- **Action:** keep them as historical references; document that `updater/`
  is canonical. Do not delete without human approval (small, retain
  rollback/adaptation value).
- **Rationale:** they encode the design-update workflow.
- **Risk:** MEDIUM — but classified `REFERENCE`, so they are not deleted.

---

## MERGE CANDIDATE — sfx organizer scripts

- `sfx_*.py` (9 files) + `sfx_rename_mapping.json` (1.5 MB) +
  `SFX_ORGANIZATION.md` are legacy file-organization utilities, unrelated
  to the video editor core.
- **Action:** archive to `/archive`.
- **Risk:** low.

---

## MERGE CANDIDATE — stale worktrees

- `.worktrees/Bug_Fixes` and `.worktrees/Frontend_Design`:
  - `Bug_Fixes` (b41f294) = "remove obsolete design files, old server version,
    and unused utility scripts" — synced with main line. No unique functionality.
  - `Frontend_Design` (8e81fe4) = `Frontend-Update` branch (a3bfe99), a
    "Dark Phoenix motion suite redesign" — superseded, not merged.
- **Action:** archive both worktrees (or remove). Their unique work is
  either fully synced or superseded.
- **Risk:** LOW (both worktrees' work is evaluated; no unique functionality).
