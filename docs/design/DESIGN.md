# COSMIC NIX — Official Design

## 1. Design Principles

- **Cosmic Nix identity** — a professional video editor with a cosmic/spatial visual language, not a clone of Adobe After Effects.
- **Two workspaces, one application:**
  - **Cosmic Workspace** — spatial/immersive presentation, compact responsive UI, dark glassmorphism.
  - **Crimson Workspace** — focused professional editing (timeline, inspector, properties, effects).
- **Backend-first:** The Flask backend, SQLite, FFmpeg/ffprobe, rendering pipeline, and AI layer are authoritative. The design must never replace working functionality.
- **Offline-first:** Design HTML must never load from CDNs — all libs are vendored at `backend/static/vite/vendor/`.

## 2. Core Visual Identity

- Dark color scheme with cosmic gradient accents (deep space navy → crimson highlights).
- Glassmorphism panels with subtle transparency and sharp edges.
- Crimson accent color for workspace switching and active states.
- Compact responsive UI that adapts to panel/sub-panel layouts.

## 3. Workspace Architecture

### Cosmic Workspace
- Spatial presentation with layered, depth-aware panels.
- Workspace toggles (Cosmic ↔ Crimson).
- Gradient background, stars/wires as ambient background (non-rendered decorative elements).

### Crimson Workspace
- Professional editing interface:
  - Timeline / sequencer
  - Inspector / properties panel
  - Effects & effect controls
  - Masks / compositing
  - Animation / keyframes / graph editor
  - AI-native workflow triggers

## 4. Design Pipeline

```text
Approved Design (design/current/)
    ↓
Update Engine (tools/ui-update-engine/)
    ↓
React Frontend (frontend/src/)
    ↓
Validation (npm run build, Flask startup, API checks)
    ↓
Approved Build (dist/)
```

## 5. Current State & Historical References

- Latest approved design: `design/` (see `docs/design/CURRENT_DESIGN.md`).
- Historical iterations archived in `archive/old-designs/`, `design/archive/`, `design/references/`.
- Preexisting backend mods (server.py, render_engine.py, templates, cosmic-nix.js) are in `stash@{0}` and must be preserved.

## 6. Rules for Design Updates

1. The React frontend is the production source of truth — never replace it with an HTML prototype.
2. Design updates must merge into the React architecture, not replace it.
3. Preserve backend/API contracts, SQLite, FFmpeg/ffprobe, rendering, AI services, state management, timeline, effects, workspaces, updater, Tauri, tests, and existing working functionality.
4. Never discard backend functionality merely because a prototype omits it.
