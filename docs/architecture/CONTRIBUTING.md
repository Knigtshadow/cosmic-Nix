# Cosmic Nix — Contributing Guide

## 1. Repository Layout

| Directory | Purpose |
|---|---|
| `frontend/` | React + TypeScript + Vite production frontend (authoritative UI) |
| `backend/` | Flask backend: API, SQLite, FFmpeg/ffprobe, AI layer, rendering |
| `updater/` | Active design-update / app-update system |
| `design/` | Approved design iterations (`current/`, `references/`, `archive/`) |
| `tools/` | Active build/tool scripts (`ui-update-engine/`, `sfx/`) |
| `docs/` | Documentation hierarchy (see below) |
| `archive/` | Historical work: `old-designs/`, `old-builds/`, `old-repositories/` |

## 2. Documentation Hierarchy (`docs/`)

```
docs/
├── architecture/      # Backends, panels, rendering, state, AI, workspace
├── design/             # DESIGN.md, CURRENT_DESIGN.md, design pipeline
├── implementation/    # Implementation notes
├── validation/        # BUILD.md, VALIDATION.md, test results
├── research/          # After Effects / FFmpeg / AI research
├── decisions/         # ARCHITECTURE.md, ARCHITECTURE.md, design decisions
├── hermes/            # START_HERE.md, MASTER_INSTRUCTIONS.md, ...
└── consolidation/     # Organize.md maps + final status
```

## 3. Git Workflow

- **Branching:** `main` = production; `feature/...` = features; `fix/...` = fixes; `docs/...` = docs; `archive/...` = historical cleanup.
- **Commits:** `git commit -m "scope: concise message"`.
- **Worktrees:** Review with `git worktree list`. Do NOT delete a worktree until its unique work is evaluated.
- **Rollback:** `archive/old-builds/` + `archive/old-repositories/` hold recovery paths. Preserved.

## 4. Design Updates

1. Approved design lands in `design/current/`.
2. `tools/ui-update-engine/` translates it into the React frontend.
3. Validation runs: `npm run build` (frontend), Flask startup, API contract checks.
4. Never replace the production React frontend with an HTML prototype.

## 5. File Hygiene

- Delete only proven-safe material. Classify uncertain items as `UNKNOWN` and keep until resolved.
- Remove gitignored temp/generated files only after git history is verified.
- Keep AE research and historical docs in `research/` / `archive/` — do not delete just because they're not source.

## 6. Validation Checklist

- Frontend: `npm run build` succeeds
- Backend: `python -m pytest` passes
- Startup: Flask serves `backend/static/index.html` at `/`
- Design update: HTML contains no `https?://` CDN references (offline rule)
- Rollback: `archive/` paths intact, git history preserved
