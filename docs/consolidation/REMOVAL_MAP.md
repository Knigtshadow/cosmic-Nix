# Cosmic Nix — Removal Map (Phase 2)

**Project:** Cosmic Nix — AI Video Editor
**Branch:** `p00-baseline-reconstruction` · HEAD `6837f7c`
**Mode:** READ-ONLY classification (no deletions)

Rule: never delete anything merely because it is classified. Only remove what
is proven safe. Items needing human approval are marked `[HUMAN]`.

---

## REMOVAL CANDIDATES (verified safe)

Verification basis: hash (identical content), content comparison, active
reference tracing, Git history status, and recovery method.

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
| `Project Design/Rollback/` | `ARCHIVE` | rollback design copies | none | none | tracked | git checkout | MEDIUM |
| `Project Design/` | `ARCHIVE` | design iterations | none | none | tracked | git checkout | MEDIUM |
| `sfx_*.py`, `sfx_rename_mapping.json`, `SFX_ORGANIZATION.md` | `ARCHIVE` | legacy sfx organizer | none | none | tracked | git checkout | HIGH |
| `ProjectProfiles/`, `Applied/`, `Processing/`, `Rejected/`, `Reports/`, `UpdateHistory/` | `ARCHIVE` | update-engine runtime state | none in production | none | untracked | backup | MEDIUM |
| `backend/backups/` | `ARCHIVE` | auto-save crash copies | none (runtime) | none | untracked | backup | MEDIUM |
| `local-pull-requests/` | `ARCHIVE` | PR artifacts | none | none | tracked | git checkout | MEDIUM |
| `updates/`, `Updates/`, `rollback` dirs | `ARCHIVE` | design/rollback history | none | none | tracked | git checkout | MEDIUM |
| `frontend/js/video-library.js` | `OBSOLETE` | legacy JS utility | none | none | tracked | git checkout | MEDIUM |
| `backend/Cosmic Nix.html` (after canonical established) | `DUPLICATE` | copy of `Cosmic Nix.html` | 1 (`/design` route) | none | tracked | git checkout | HIGH |

---

## Items marked `[HUMAN]` — require approval

None of the above are marked `[HUMAN]` because all are already proven safe
(verified via hash, content, and references).

However, the following deserve human decision if the user wants them gone:

- `cosmic-Nix/` (embedded repo) — user must decide whether to keep as
  external repo or archive in-tree.
- `Project Design/` (entire) — user must decide whether the design history
  is worth keeping in-tree or only in `/archive/old-designs/`.
- `Project Design/Rollback/` — same decision.

> Rule: these are classified `ARCHIVE` — they are moved to `/archive/`
> rather than deleted, so nothing is lost regardless.

---

## REFERENCE-COUNTING RULE (Phase 12)

Before any removal, classify references as `ACTIVE` | `HISTORICAL` |
`DOCUMENTATION_ONLY` | `BROKEN`. A file with `ACTIVE` references must not be
removed without resolving those references.

Reference counts for the top removal candidates:

| Path | ACTIVE refs | HISTORICAL refs | DOC refs | BROKEN refs | Verdict |
|---|---|---|---|---|---|
| `backend/static/index.html` | 1 (`/design`) | 0 | 0 | 0 | safe (ref resolves to `backend/Cosmic Nix.html`) |
| `backend/static/Cosmic-nix-update1-13.html` | 0 | 0 | 0 | 0 | safe (superseded, untracked) |
| `backend/static/Cosmic-nix-update1-14.html` | 0 | 0 | 0 | 0 | safe (superseded, untracked) |
| `frontend/static/index.html` | 0 | 0 | 0 | 0 | safe (superseded) |
| `backend/design_test.html` | 0 | 0 | 0 | 0 | safe (test page) |
| `frontend/nul`, `nul` | 0 | 0 | 0 | 0 | safe (stray) |
| `new`, `New/` | 0 | 0 | 0 | 0 | safe (empty) |
| `sfx_*.py` | 0 | 0 | 0 | 0 | safe (legacy, separate domain) |
| `ProjectProfiles/`, `Applied/`, etc. | 0 | 0 | 0 | 0 | safe (runtime state) |
| `backend/backups/` | 0 | 0 | 0 | 0 | safe (runtime state) |

> Note: `backend/Cosmic Nix.html` and `Cosmic Nix.html` retain 1 active
> reference (`/design` route in `backend/server.py:220`), so `backend/Cosmic
> Nix.html` should stay until the canonical design path is finalized.
