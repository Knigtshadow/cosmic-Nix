# Cosmic Nix — Rollback Archive

Preserved prior designs, kept so the live design can be reverted at any time.

The live/deployed design is **Creative Studio - Dark Phoenix Motion Suite & Cosmos**
(93,283 bytes, sha256 `34129ef19092dc9d`), present at every frontend root.

## Archived designs

| File | Size | Design |
|---|---|---|
| `Cosmic_Nix_V1__AE_Motion_Suite.html` | 91,183 | Cosmic Nix - AE Motion Suite (V1) — documented rollback design |
| `Video_Editor_AI_Pro_Studio__backend.html` | 179,289 | Video Editor AI - Pro Studio |
| `Video_Editor_AI_Pro_Studio__bugfixes_branch.html` | 114,455 | Video Editor AI - Pro Studio (bug-fixes branch variant) |
| `Video_Editor_AI_Pro_Studio__original_rollback.html` | 135,869 | Video Editor AI - Pro Studio (pre-existing root rollback) |
| `Dark_Phoenix__pre_update_revision.html` | 84,299 | Dark Phoenix, previous revision (superseded by live) |

## Restoring a previous design

Use the restore script — it backs up the current files before overwriting, so the
operation is itself reversible:

```bash
cd "D:/AI projects/Applications/Cosmic_Nix"
python restore_design.py --list
python restore_design.py --restore "Project Design/Rollback/Cosmic_Nix_V1__AE_Motion_Suite.html"
```

Then reload `http://localhost:5000/` in the browser.

## Frontend roots kept in sync

Every one of these holds an identical copy of the live design:

```
Cosmic Nix.html                              (repo root — renders standalone)
backend/Cosmic Nix.html
backend/static/index.html                    (served by Flask at /)
backend/static/vite/index.html               (served by Flask at /vite)
.worktrees/bug-fixes/Cosmic Nix.html
.worktrees/frontend-update/Cosmic Nix.html
```

## Asset-path caveat

Only `Cosmic Nix.html` at the repository root resolves the `/vite/vendor/...`
asset paths standalone, because `backend/static/vite/vendor/` sits beside it.
The other roots render blank/unstyled if opened directly from disk — they are
correct when served from `http://localhost:5000/`.

If you need a copy that renders standalone anywhere, rewrite its six asset
references back to the CDN originals (React, ReactDOM, Babel, Tailwind,
Three.js, Font Awesome) — this is exactly the difference between the
`Cosmic-nix-update1-9.html` source and the deployed form.
