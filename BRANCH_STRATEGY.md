# Branch Strategy — Cosmic_Nix + AI Learn + SystemQC

## Cosmic_Nix (`D:\AI projects\Applications\Cosmic_Nix\`)
Current: `main` at 27d9722. Phases 3–12 complete.

### Feature branches to create:

| Branch | Purpose | Phase / Content |
|--------|---------|-----------------|
| `phase-9-react-adoption` | Port panels to React incrementally, shadcn/ui adoption | Phase 9 (deferred — the next step) |
| `ai-layer` | AI module wiring, ml_engine.py, backend AI routes, ai-client.ts | Phase 11 |
| `ae-vfx-integration` | AE2026 ExtendScript/JSX bridge, backend.dll surface, effect chain | AE Integration Prompt + Phase 4/5 VFX |
| `3d-scene` | Three.js viewport, 3d-viewport.ts, camera/lighting, 2D+3D bridge | Phase 5 |
| `performance` | GPU acceleration, virtualized-timeline.ts, proxy-cache.ts, caching routes | Phase 12 |
| `creative-engine` | compositor.ts, media-engine.ts, WebGL pipeline, FFmpeg proxy rendering | Phase 4 |

### Cleanup (prunable worktrees + stale branches):
- Prune 5 worktree dirs (AlphaNix_backend, agents/* — all on stale commit 287b8a4)
- Remove stale branches: AlphaNix_backend, agents/* (except those actively used)

---

## AI Learn (`D:\AI projects\AI learn\`)
15 numbered task folders + AI subfolder — each is a development session.

### Session → Branch mapping (if moved into Cosmic_Nix as docs):

| Folder | Session topic | Branch |
|--------|--------------|--------|
| `01 - Inventory` | System inventory | `learn/inventory` |
| `02 - System Map` | System architecture map | `learn/system-map` |
| `03 - Behavior` | Behavior analysis | `learn/behavior` |
| `03 - Behavior Research` | Behavior research (parallel) | `learn/behavior-research` |
| `04 - Creative Studio Architecture` | Creative Studio tech arch | `learn/creative-studio-arch` |
| `05 - Timeline` | Timeline system design | `learn/timeline` |
| `06 - Effects System` | Effects system | `learn/effects-system` |
| `06 - Timeline Implementation` | Timeline implementation | `learn/timeline-impl` |
| `07 - Audio Waveform Display` | Audio waveform | `learn/audio-waveform` |
| `08 - Keyframe Animation Engine` | Keyframe engine | `learn/keyframe-engine` |
| `08 - Transform System` | Transform system | `learn/transform-system` |
| `09 - Mask System` | Mask system | `learn/mask-system` |
| `09 - Undo Redo System` | Undo/redo | `learn/undo-redo` |
| `10 - Project Save Load System` | Save/load | `learn/project-save-load` |
| `11 - Audio System` | Audio system | `learn/audio-system` |
| `12 - Media Asset System` | Media assets | `learn/media-assets` |
| `13 - AI` | AI integration (folder) | `learn/ai` |
| `14 - Export Rendering` | Export/render | `learn/export-rendering` |
| `15 - UI UX` | UI/UX design | `learn/ui-ux` |

**AE Learning subfolder** (`13 - AI/AE_LEARNING/`): AE-specific learning — separate `learn/AE-learning` branch.

---

## SystemQC / Desktop AI (`D:\AI projects\Projects\Desktop ai\`)
Contains:
- `HERMES_COSMIC_DESKTOP_INSTRUCTIONS.md`
- `HERMES_COSMIC_DESKTOP_PROMPT.txt`

→ Branch: `desktop-ai/setup`

---

## Execution order:
1. Create all Cosmic_Nix feature branches (git branch)
2. Create all AI learn task branches  
3. Create desktop-ai/setup branch
4. Note: AI learn and SystemQC content live in separate folders — to fully consolidate into Cosmic_Nix, copy/link the docs into Cosmic_Nix's `Project Design/` or a new `sessions/` folder and commit.
