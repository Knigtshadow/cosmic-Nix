# RESEARCH_IMPLEMENTATION_MAP.md

**Project:** Cosmic Nix — AI Video Editor
**Last Updated:** 2026-10-03 (P00 complete)

---

## Research Sources

| Source | Path | Files | Status |
|--------|------|-------|--------|
| AI Learn | `D:\AI projects\AI learn` | 154 files (73 in .git, 81 tracked) | Inventoried |
| UI Update | `D:\AI projects\Applications\UI Update` | 1 file (`Cosmic-nix-update1.html`, 93,448 bytes) | Inventoried |
| Attachment | `Cosmic-nix-update1-9.html` | 93,283 bytes (CDN original of deployed design) | Verified |

**Note:** The attachment `Cosmic-nix-update1-9.html` is the CDN original of the currently
deployed design. The deployed form uses local `/vite/vendor/` paths instead of CDN URLs.
Content is otherwise identical (1273 lines, same title, same features).

---

## AI Learn Research Phases (top-level directories)

| Directory | Files | Topic |
|-----------|-------|-------|
| `01 - Inventory` | 3 | Project inventory |
| `02 - System Map` | 4 | System architecture |
| `03 - Behavior` | 4 | Behavior research |
| `03 - Behavior Research` | 2 | Behavior research (alt) |
| `04 - Creative Studio Architecture` | 7 | Architecture design |
| `05 - Timeline` | 9 | Timeline system |
| `06 - Effects System` | 4 | Effects |
| `06 - Timeline Implementation` | 4 | Timeline implementation |
| `07 - Audio Waveform Display` | 3 | Waveform display |
| `08 - Keyframe Animation Engine` | 11 | Keyframe animation |
| `08 - Transform System` | 1 | Transform system |
| `09 - Mask System` | 1 | Mask system |
| `09 - Undo Redo System` | 5 | Undo/redo |
| `10 - Project Save Load System` | 5 | Project save/load |
| `11 - Audio System` | 4 | Audio system |
| `12 - Media Asset System` | 6 | Media assets |
| `13 - AI` | 3 | AI features |
| `13 - Layer Switches Modes & Visibility` | 4 | Layer switches |

**Total:** 81 tracked research files across 18 topic directories.

---

## Implementation Status by Capability

| Capability | Research Source | Frontend | Backend | Status |
|------------|----------------|----------|---------|--------|
| Project Management | `10 - Project Save Load System/` | `projectEngine.ts` | `server.py` | Implemented |
| Timeline | `05 - Timeline/` | `TimelineShell.tsx` | `timelineStore.ts` | Implemented |
| Keyframes | `08 - Keyframe Animation Engine/` | `propertyStore.ts` | API | Partial |
| Compositing | `04 - Creative Studio Architecture/` | `compositor.ts` | — | Implemented |
| Color Grading | `04 - Creative Studio Architecture/` | `LumetriNode.tsx` | — | Implemented |
| Audio | `11 - Audio System/` | `AudioMixer.tsx` | — | Implemented |
| Transitions | `06 - Effects System/` | `effect-chain.ts` | `system8_transitions.py` | Implemented |
| Text & Graphics | `04 - Creative Studio Architecture/` | `system9_text_graphics.py` | — | Partial |
| Render & Export | `04 - Creative Studio Architecture/` | `RenderQueue.tsx` | `render_engine.py` | Implemented |
| AI Features | `13 - AI/` | `ai-panel.ts` | `ml_engine.py` | Implemented |
| 3D Scene | `04 - Creative Studio Architecture/` | `3d-viewport.ts` | — | Implemented |
| Undo/Redo | `09 - Undo Redo System/` | `undoStore.ts` | — | Implemented |
| Media Assets | `12 - Media Asset System/` | `MediaLibrary.tsx` | `system2a_asset_registry.py` | Implemented |
| Layer Model | `13 - Layer Switches Modes & Visibility/` | `workspaceStore.ts` | `system6a_layer_model.py` | Implemented |
| Effects | `06 - Effects System/` | `EffectsPanel.tsx` | `system8_transitions.py` | Implemented |

---

## Evidence Classification

| Classification | Count | Notes |
|----------------|-------|-------|
| Documented | 15 | Research docs exist and describe the feature |
| Observed | 8 | Feature verified in running code/tests |
| Inferred | 3 | Feature described but not yet verified live |
| Unknown | 0 | — |
| Needs verification | 2 | Keyframes, Text & Graphics |

---

## Key Design Decisions

1. **Canonical design:** `Cosmic Nix.html` at repo root is the single source of truth.
2. **Deployed form:** Uses local `/vite/vendor/` paths (not CDN) for offline reliability.
3. **Sync mechanism:** `sync_design.py` pushes canonical → all served locations.
4. **Rollback:** `restore_design.py` + `Project Design/Rollback/` archive (6 prior designs).
5. **Time model:** Continuous seconds (not frame-based) — see P08 roadmap for details.
6. **Waveform:** Mock generator, not production decoded audio (documented limitation).
