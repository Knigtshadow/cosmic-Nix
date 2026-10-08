# Cosmic Nix — P01 Feature/Evidence Record

**Phase:** P01 — Shared contracts and foundations
**Record created:** 2026-10-06
**Mode:** Evidence-based, implementation ready

## Capabilities in scope (P01)

| Capability | Contract | Canonical source of truth |
|---|---|---|
| Project CRUD | CRUD over `projects` entity | `backend/server.py` + `backend/database.py` |
| Entity model | Canonical entity shapes (Project, Track, Clip, Layer, Composition, Marker, Effect, Keyframe, RenderJob, ML Result) | `backend/database.py` schema (P00 audit) |
| Time model | Canonical: `seconds` (float64) for math, `frames` (integer) for display | ADR-001, `ARCHITECTURE_CONTRACTS.md` |
| Serialization | Versioned JSON contracts for all entities | `backend/database.py` |
| Commands/undo | Undo/redo command boundary | `frontend/src/stores/undoStore.ts` |
| API/event contract | REST contract: entities, errors, pagination, media references | `backend/server.py` routes |
| Error semantics | No stack traces, actionable errors, HTTP status mapping | `backend/server.py` error handlers |

## Data model (established in P00)

- Database: SQLite 3 (`backend/projects.db`), `check_same_thread=False`
- Row factory: `sqlite3.Row` (dict-like)
- Tables: projects, tracks, clips, transitions, effects, keyframes, markers, render_jobs, ml_results, thumbnails, system_settings, project_versions (12 tables)

## Time model (canonical)

```
seconds (float64)   ← canonical math/duration, no accumulation drift
frames (integer)    ← display/scrubbing, derived from fps
```

## Acceptance criteria (P01)

1. All 12 database tables exist and are queryable with the canonical schema.
2. TypeScript compiles clean (`npx tsc --noEmit` exit 0).
3. Frontend tests pass (vitest run).
4. Backend tests pass (pytest test_api.py → 9/9).
5. Flask server starts and serves `/api/health`.
6. No runtime CDN: `grep -oE 'https?://' backend/static/vite/index.html` = 0.
7. Every database table has a `SELECT *` query returning valid dict rows.

## Rollback

None needed — P01 is foundational, no destructive changes.
