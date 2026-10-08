# Implementation-ready baseline

Cosmic Nix is ready for incremental implementation in its existing React + TypeScript + Vite frontend. Work belongs in `frontend/src/`; `backend/static/vite/` is build output and is never edited directly.

## Safe implementation loop

1. Make one focused change in `frontend/src/` or the relevant backend module.
2. Run `npm run lint`, `npm run test:run`, and `npm run build` from `frontend/`.
3. Visually inspect the built UI before accepting a frontend change.
4. Keep core workflows offline; isolate optional online providers behind service boundaries.

## Updater app

The local updater app is available as `python -m updater` from this project root. It stores its intake, plans, backups, and reports in this project, can inspect incoming designs, create integration plans, record backups, validate plans, and expose a localhost API with `python -m updater serve`. With the server running, open `http://127.0.0.1:8765/app` for its dashboard.

For this React/Vite project it is deliberately plan-only: it cannot overwrite application source, configuration, or generated artifacts. Approved UI work is implemented manually in React/TypeScript after review.

## Decisions still requiring owner approval

- Whether to introduce Tauri.
- How and when to retire the legacy static shell.
- Any database migration, production release, or external service adoption.
