# Cosmic Nix UI Update Engine

This is the preserved, project-local copy of the UI Update workspace. The
original remains at `D:\AI projects\Applications\UI Update`.

## Safe workflow

1. Place a design reference in `Incoming/Designs/` and use `UpdaterApp` to
   inspect it and create a plan.
2. For this React + TypeScript + Vite project, treat that plan as review input.
   Port approved changes into `frontend/src/`; do not copy the HTML into React.
3. Run the project commands from `frontend/`: `npm run lint`, `npm run test:run`,
   and `npm run build`.
4. The generated directory `backend/static/vite/` is protected build output.
   Never edit or restore a standalone design into it.

The adapter intentionally returns `plan_only_requires_code_change` for React
projects. It records and validates an update but cannot overwrite application
source, Vite configuration, or generated files.
