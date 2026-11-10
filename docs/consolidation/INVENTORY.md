# Cosmic Nix — Complete Inventory (Phase 1)

**Project:** Cosmic Nix — AI Video Editor
**Branch:** `p00-baseline-reconstruction` · HEAD `6837f7c`
**Mode:** READ-ONLY inventory (no deletions)

---

## 1. FRONTEND

### Active implementation (source of truth)
| Path | Role |
|---|---|
| `frontend/` | React + TypeScript + Vite source |
| `frontend/src/main.tsx` | React entry |
| `frontend/src/app.tsx` | App shell (panels + timeline + inspector + AI) |
| `frontend/src/components/` | UI components (CosmicWorkspace, CrimsonWorkspace, Timeline, Inspector, etc.) |
| `frontend/src/stores/` | Zustand state stores |
| `frontend/src/rendering/` | WebGL compositor, Three.js 3D viewport, shader pipeline, effects |
| `frontend/src/ai/` | AI client + AI panel |
| `frontend/src/api/` | API client |
| `frontend/src/engines/` | project/media/keyframe/waveform/folder engines |
| `frontend/index.html` | HTML design shell (2,642 L, source for Vite build) |
| `frontend/vite.config.ts` | Vite config (`base: '/vite/'`, `outDir: '../backend/static/vite'`, `emptyOutDir: false`) |
| `frontend/package.json` | deps: react ^19.3, react-dom, three, gsap, xstate, zustand, @dnd-kit, interactjs; dev: vite, vitest, playwright, typescript |
| `frontend/src/public/vendor/` | ALL runtime libs vendored locally (offline) |

### Build artifact (served at `/`)
| Path | Role |
|---|---|
| `backend/static/vite/index.html` | Vite build output (995 B), served at `/` |
| `backend/static/vite/main.js` | built JS |
| `backend/static/vite/main.css` | built CSS |
| `backend/static/vite/react-vendor.js` | vendor chunk |
| `backend/static/vite/three-vendor.js` | vendor chunk |
| `backend/static/vite/vendor/` | vendored libs (react, react-dom, babel, tailwind, three, fontawesome, fonts, lucide) |

### Design HTML copies (Babel JSX, NOT production)
| Path | Size | Status |
|---|---|---|
| `backend/static/index.html` | 93 KB | identical to `Cosmic-nix-update1-12.html`; served at `/design` |
| `backend/static/Cosmic-nix-update1-12.html` | 93 KB | byte-identical to `index.html`; served at `/design` |
| `backend/static/Cosmic-nix-update1-13.html` | — | archive (superseded) |
| `backend/static/Cosmic-nix-update1-14.html` | — | archive (superseded) |
| `Cosmic Nix.html` | 94.6 KB | canonical design source (uncommitted) |
| `backend/Cosmic Nix.html` | 94.7 KB | served at `/design`; copy of canonical |
| `frontend/static/index.html` | 35.9 KB | old standalone design shell |

### Stale / nested concerns
| Path | Status |
|---|---|
| `cosmic-Nix/` (separate embedded repo) | NEW copy, branch `p00-baseline-reconstruction`, 1 commit behind origin, branched from a slightly older commit; contains `ARCHITECTURE_AUDIT.md`, `ARCHITECTURE_BASELINE_BRIEF.md`, `ARCHITECTURE_CHANGES.md`, `AE2026_INTEGRATION_PROMPT.md`, `AE2026_KNOWLEDGE.md` |
| `New/` | empty nested copy (contains only `.git`) |
| `frontend/js/video-library.js` | legacy JS (small) |
| `frontend/static/` | old standalone design shell + vendor |

## 2. BACKEND

| Path | Role |
|---|---|
| `backend/server.py` | Flask monolith (339 routes), single-file source of truth |
| `backend/config.py` | paths/settings (DESIGN_FILE_DIR, GPU, ML, project presets) |
| `backend/database.py` | SQLite layer, `projects.db` |
| `backend/system1_project_mgr.py` | project CRUD + versioning + auto-save + crash recovery |
| `backend/system2_media_import.py` | media importer, asset browser, drag-drop |
| `backend/system3_timeline.py` | timeline tracks, clips, playhead |
| `backend/system4_compositor.py` | compositor engine |
| `backend/system4a_composition.py` | composition model |
| `backend/system5_effects_vfx.py` | effects + VFX |
| `backend/system6_color_grading.py` | color grading |
| `backend/system6a_layer_model.py` | layer model |
| `backend/system7_audio_mixer.py` | audio mixer |
| `backend/system8_transitions.py` | transitions |
| `backend/system9_text_graphics.py` | text/graphics |
| `backend/system10_graph_editor.py` | graph editor |
| `backend/system11_render.py` | render |
| `backend/system12_playback.py` | playback |
| `backend/system13_ui_config.py` | UI config |
| `backend/system14_project_format.py` | project format |
| `backend/system15_performance.py` | performance |
| `backend/system16_testing.py` | testing |
| `backend/system17_speech.py` | speech |
| `backend/system18_gpu_acceleration.py` | GPU acceleration |
| `backend/system19_effect_presets.py` | effect presets |
| `backend/system20_project_templates.py` | project templates |
| `backend/system21_knowledge_graph.py` | knowledge graph |
| `backend/system22_pattern_recognition.py` | pattern recognition |
| `backend/system23_trend_analysis.py` | trend analysis |
| `backend/system24_suggestion_engine.py` | suggestion engine |
| `backend/system25_self_improvement.py` | self-improvement |
| `backend/ae_integration.py` | AE 2026 bridge + routes |
| `backend/ae_render_pipeline.py` | AE render pipeline |
| `backend/render_engine.py` | FFmpeg render |
| `backend/ml_engine.py` | ONNX/Whisper ML engine |
| `backend/effects_engine.py` | effects engine |
| `backend/config/preferences.json` | config |
| `backend/config/ui_prefs.json` | UI prefs |
| `backend/requirements.txt` | Python deps |
| `backend/SETUP.md` | setup doc |
| `backend/README.md` | readme |
| `backend/test_api.py`, `backend/test_project_mgr.db`, `backend/test_results.json` | tests/artifacts |

### Design HTML in backend/static (non-Vite)
| Path | Status |
|---|---|
| `backend/static/index.html` (93 KB) | byte-identical to `Cosmic-nix-update1-12.html`; served at `/design` |
| `backend/static/Cosmic-nix-update1-12.html` (93 KB) | identical; served at `/design` |
| `backend/static/Cosmic-nix-update1-13.html` | archive |
| `backend/static/Cosmic-nix-update1-14.html` | archive |
| `backend/static/vite/index.html` | protected Vite build artifact, served at `/` |

## 3. UPDATER

| Path | Role |
|---|---|
| `cosmic_nix_updater.py` (root) | legacy single-file updater (superseded) |
| `updater/__init__.py`, `__main__.py`, `cli.py`, `config.py`, `store.py`, `history.py`, `models.py`, `security.py`, `report.py`, `validate.py`, `pipeline.py`, `analysis.py`, `intake.py`, `mapping.py`, `planner.py`, `apply.py`, `backup.py`, `api.py` | new UI Update Engine (analysis → intake → mapping → planner → apply → backup → validate) |
| `updater/adapters/react_vite.py` / `static_design.py` / `base.py` | adapters |
| `updater/_selftest.py` | self-test |
| `tools/ui-update-engine/` | dashboard workspace (Incoming/Processing/Applied/Rejected/Reports/UpdateHistory/ProjectProfiles) |
| `tools/ui-update-engine/UpdaterApp/` | the UpdaterApp package (dashboard frontend + plugins) |
| `backend/design_updater.py` | legacy per-system updater (superseded) |
| `backend/sync_design.py` | legacy design-sync script (superseded) |

## 4. AI SYSTEMS

| Path | Role |
|---|---|
| `frontend/src/ai/ai-client.ts` | AI client |
| `frontend/src/ai/ai-panel.tsx` | AI panel |
| `backend/ml_engine.py` | ONNX ML engine |
| `backend/ae_integration.py` | AE 2026 AI/render bridge |
| `backend/system21_knowledge_graph.py` | AI knowledge graph |
| `backend/system22_pattern_recognition.py` | pattern recognition |
| `backend/system23_trend_analysis.py` | trend analysis |
| `backend/system24_suggestion_engine.py` | suggestion engine |
| `backend/system25_self_improvement.py` | self-improvement |
| `frontend/src/app.tsx` AI wiring | AI-native workflow hooks |

## 5. MEDIA SYSTEMS

| Path | Role |
|---|---|
| `backend/system2_media_import.py` | media import |
| `backend/system12_playback.py` | playback |
| `backend/system7_audio_mixer.py` | audio mixing |
| `frontend/src/engines/mediaEngine.ts` | media engine |
| `backend/uploads/` | uploaded video storage |
| `backend/demo_test/` | demo videos |
| `backend/thumbnails/` | thumbnail cache |

## 6. RENDERING

| Path | Role |
|---|---|
| `frontend/src/rendering/three-3d.ts` | Three.js 3D viewport |
| `frontend/src/rendering/compositor.ts` | WebGL compositor |
| `frontend/src/rendering/shader-pipeline.ts` | shader pipeline |
| `frontend/src/rendering/effects/effect-chain.ts` | effect chain |
| `frontend/src/rendering/layer-quad.ts` | layer quad |
| `frontend/src/rendering/proxy-cache.ts` | proxy cache |
| `backend/render_engine.py` | FFmpeg render engine |
| `backend/system4_compositor.py` | backend compositor engine |
| `backend/system11_render.py` | backend render |
| `backend/system18_gpu_acceleration.py` | GPU acceleration (RTX 5050 NVENC) |
| `backend/ae_render_pipeline.py` | AE 2026 render pipeline |

## 7. EFFECTS

| Path | Role |
|---|---|
| `backend/system5_effects_vfx.py` | effects + VFX |
| `backend/system6_color_grading.py` | color grading |
| `backend/system8_transitions.py` | transitions |
| `backend/system19_effect_presets.py` | effect presets |
| `backend/effect_presets/test_preset.json` | preset |
| `frontend/src/engines/keyframeEngine.ts` | keyframe engine |
| `frontend/src/engines/folderEngine.ts` | folder engine |
| `frontend/src/rendering/effects/effect-chain.ts` | effect chain |
| `frontend/src/components/cosmic/LumetriNode.tsx` | Lumetri node |
| `frontend/src/components/cosmic/CompNode.tsx` | comp node |
| `frontend/src/components/cosmic/TransformNode.tsx` | transform node |
| `frontend/src/components/cosmic/MediaNode.tsx` | media node |
| `frontend/src/components/cosmic/PreviewNode.tsx` | preview node |

## 8. TIMELINE

| Path | Role |
|---|---|
| `backend/system3_timeline.py` | timeline tracks/clips/playhead |
| `frontend/src/engines/keyframeEngine.ts` | keyframe engine |
| `frontend/src/rendering/virtualized-timeline.ts` | virtualized timeline |
| `frontend/src/components/Timeline.tsx` | timeline component |
| `frontend/src/components/crimson/TimelineShell.tsx` | timeline shell |

## 9. STATE MANAGEMENT

| Path | Role |
|---|---|
| `frontend/src/stores/appStore.ts` | app store |
| `frontend/src/stores/editor-store.ts` | editor store |
| `frontend/src/stores/editor-machine.ts` | XState state machine |
| `frontend/src/stores/layerPropertyStore.ts` | layer property store |
| `frontend/src/stores/preferencesStore.ts` | preferences store |
| `frontend/src/stores/propertyStore.ts` | property store |
| `frontend/src/stores/selectionStore.ts` | selection store |
| `frontend/src/stores/timelineStore.ts` | timeline store |
| `frontend/src/stores/undoStore.ts` | undo store |
| `frontend/src/stores/workspaceStore.ts` | workspace store |

## 10. DATABASE

| Path | Role |
|---|---|
| `backend/projects.db` | SQLite project database |
| `backend/database.py` | SQLite layer |
| `backend/system1_project_mgr.py` | project manager (CRUD + versioning) |

## 11. TESTS

| Path | Role |
|---|---|
| `frontend/src/test/api-client.test.ts` | API client unit tests |
| `frontend/src/test/app-mount.test.tsx` | app mount test |
| `frontend/src/test/undoStore.test.ts` | undo store test |
| `frontend/vitest.config.ts` | vitest config |
| `frontend/e2e/workspace.spec.ts` | Playwright E2E |
| `frontend/playwright.config.ts` | playwright config |
| `frontend/postcss.config.js` / `frontend/tsconfig.json` / `frontend/tailwind.config.js` | build config |
| `backend/test_api.py` | backend API tests |

## 12. TOOLS

| Path | Role |
|---|---|
| `tools/ui-update-engine/` | UI Update Engine dashboard workspace |
| `tools/ui-update-engine/UpdaterApp/` | UpdaterApp package |
| `tools/ui-update-engine/COSMIC_NIX_INTEGRATION.md` | integration doc |
| `backend/sync_design.py` | legacy design-sync script |
| `backend/design_updater.py` | legacy per-system updater |

## 13. DOCUMENTATION (at root)

| Path | Role |
|---|---|
| `ARCHITECTURE_AUDIT.md` | architecture audit |
| `ARCHITECTURE_BASELINE_BRIEF.md` | architecture baseline |
| `ARCHITECTURE_CHANGES.md` | architecture changes |
| `ARCHITECTURE_CONTRACTS.md` | API contracts |
| `FRONTEND_SOURCE_OF_TRUTH.md` | frontend SoT matrix |
| `P00_02_FRONTEND_INVENTORY.md` | frontend inventory |
| `P00_03_BACKEND_AUDIT.md` | backend audit |
| `P00_04_DATABASE.md` | database audit |
| `P00_05_COMMUNICATION.md` | communication |
| `P00_06_DUPLICATES.md` | duplicates |
| `P00_07_OFFLINE_AUDIT.md` | offline audit |
| `P00_08_SOURCE_OF_TRUTH.md` | source of truth |
| `P00_09_REMEDIATION.md` | remediation |
| `P00_PROJECT_MAPPING.md` | project mapping |
| `P00_REMEDIATION_DECISION_REPORT.md` | remediation decision report |
| `PROJECT_ARCHITECTURE_BASELINE.md` | project architecture baseline |
| `REDUNDANCY_REPORT.md` | redundancy report |
| `MIGRATION_PLAN.md` | migration roadmap |
| `IMPLEMENTATION_PLAN.md` | implementation plan |
| `IMPLEMENTATION_PROGRESS.md` | implementation progress |
| `IMPLEMENTATION_READY.md` | ready marker |
| `BRANCH_STRATEGY.md` | branch strategy |
| `FEATURE_REGISTRY.md` | feature registry |
| `BLOCKERS_AND_LIMITATIONS.md` | blockers |
| `DESIGN_FIX_COMPLETE.md` | design fix complete |
| `UI_UX_IMPLEMENTATION.md` | UI/UX implementation |
| `UI_MIGRATION_AUDIT.md` | UI migration audit |
| `OFFLINE_DEPENDENCY_AUDIT.md` | offline dependency audit |
| `STARTUP_FIX.md` | startup fix |
| `UPDATE_COMPLETE.md` | update complete |
| `UPDATE_STATUS.md` | update status |
| `README.md`, `README_UPDATER.md` | readmes |
| `SFX_ORGANIZATION.md`, `sfx_*.py`, `sfx_*.json` | sfx organizer scripts (legacy) |
| `create_github_pr.ps1` | GitHub PR helper |
| `fix_chrome.py` | chrome fix helper |
| `RESTRUCTURE_PLAN.md` | restructure plan |
| `AE2026_KNOWLEDGE.md` (128 KB) | AE 2026 knowledge base |
| `AE2026_INTEGRATION_PROMPT.md` | AE integration prompt |
| `Cosmic NIX_AE_BLUEPRINT.md` | AE blueprint |
| `IDEA.md` | project idea |
| `RESEARCH_IMPLEMENTATION_MAP.md` | research implementation map |
| `INSTRUCTIONS/` | instruction docs (FLAT: 00_MASTER, 01_ARCHITECTURE, ...) |

## 14. AE RESEARCH (PRESERVE)

| Path | Role |
|---|---|
| `AE2026_KNOWLEDGE.md` (128 KB) | AE 2026 knowledge base |
| `AE2026_INTEGRATION_PROMPT.md` | AE integration prompt |
| `Cosmic NIX_AE_BLUEPRINT.md` | AE blueprint |
| `AE2026_INTEGRATION_PROMPT.md` | integration prompt |
| `backend/ae_integration.py` | AE integration module |
| `backend/ae_render_pipeline.py` | AE render pipeline |
| `Instructions/04_SECURITY/SECURITY_AND_OFFLINE_POLICY.md` | security policy |
| `Instructions/05_VALIDATION/VALIDATION_AND_ACCEPTANCE.md` | validation policy |

## 15. DESIGN FILES / ITERATIONS

| Path | Role |
|---|---|
| `Project Design/Cosmic_Nix_V1.html` | V1 design |
| `Project Design/Crimson and Cosmic.html` | Crimson+Cosmic design |
| `Project Design/cosmic_workspace_integration .html` | cosmic workspace integration |
| `Project Design/cosmic_workspace_integration V1 .html` | cosmic workspace integration V1 |
| `Project Design/Update/Crimson and Cosmic - redesigned.html` | redesigned |
| `Project Design/Update/CREATIVE_STUDIO_TECHNOLOGY_ARCHITECTURE.md` | tech architecture |
| `Project Design/Update/CRIMSON_AND_COSMIC_HERMES_CONTINUATION.md` | hermes continuation |
| `Project Design/Rollback/` | rollback copies + `README.md` |
| `Cosmic Nix.html` | canonical design source (uncommitted, live) |
| `backend/Cosmic Nix.html` | served at `/design` |
| `backend/static/index.html` + `Cosmic-nix-update1-12.html` | identical (93 KB), served at `/design` |
| `frontend/index.html` | React Vite design shell |

## 16. NESTED REPOSITORIES

| Path | Status |
|---|---|
| `cosmic-Nix/` | embedded git repo (separate remote `origin` = GitHub cosmic-Nix.git) |
| `local-remote.git/` | local bare repo (push target) |
| `New/.git` | empty nested copy |
| `.worktrees/Bug_Fixes/.git` | worktree |
| `.worktrees/Frontend_Design/.git` | worktree |

## 17. GENERATED / RUNTINE MATERIAL

| Path | Size | Status |
|---|---|---|
| `backend/node_modules` | 206M | venv deps |
| `backend/venv/` | 156M | Python venv |
| `frontend/node_modules` | 206M | npm deps |
| `frontend/venv/` | 14M | Python venv |
| `backend/static/vite/main.js`, `main.css`, `main.js.map` | build output | generated by `vite build` |
| `backend/static/vite/react-vendor.js`, `three-vendor.js` | generated | by `vite build` |
| `backend/static/vite/index.html` | 995 B | generated |
| `backend/static/vite/vendor/` | vendored libs | protected runtime libs |
| `backend/__pycache__/`, `*.pyc` | compiled | rebuildable |
| `backend/.pytest_cache/` | test cache | rebuildable |
| `frontend/test-results/` | test artifacts | rebuildable |
| `backend/server.log`, `server_restart.log` | logs | runtime |
| `backend/uploads/VID-20260913-WA0069.mp4` | uploaded video | runtime |
| `backend/thumbnails/` | thumbnails | generated |

## 18. RELEASE PACKAGES / ROLLBACK

| Path | Status |
|---|---|
| `Project Design/Rollback/` | rollback copies |
| `backend/backups/` | project auto-save copies |
| `tools/ui-update-engine/Backups/` | update-engine backup dir |
| `local-remote.git/` | local bare repo (push target) |
| `git stash` | backend WIP (`stash@{0}`) |

## 19. GIT STATE SUMMARY

- `origin` (GitHub) unreachable from this environment; `gh` auth broken.
- `local-origin` = `local-remote.git` (local bare repo).
- Current branch `p00-baseline-reconstruction` is 4 commits ahead of
  `local-origin/p00-baseline-reconstruction` (4 local commits unpushed).
- Worktrees: `Bug_Fixes` (b41f294), `Frontend_Design` (8e81fe4).
