# Cosmic Nix — consolidated execution guide

## 1. Mission

Build Cosmic Nix as an offline-capable creative video-editing application. Preserve real, working behavior while converging on one production frontend, verified backend integration, and a reversible migration path. English is required for newly authored code, UI text, tests, reports, commit messages, and documentation; retain original third-party material only where necessary.

## 2. Verified current baseline

The latest application audit (2026-10-05) establishes the following working baseline:

- The application contains a React + TypeScript + Vite frontend and a Flask/Python backend with SQLite, media/rendering, and AI-related systems.
- The intended design reference is `Cosmic-nix-update1.html`. It is a React 18 browser prototype using Babel and runtime CDNs; port its approved behavior into the application rather than using it as an entry point.
- The root route currently has a hybrid ownership problem: a static vanilla-JS shell renders alongside a React mount. This must be resolved before React can be the single live frontend.
- The audit found no Tauri configuration, Rust project, Tauri package, or Rust toolchain. Tauri is not an existing subsystem to preserve.
- The design prototype has runtime CDN, external font/image, and cloud-AI dependencies. They are not valid requirements for the offline core.

Treat older completion/status claims as historical records. Re-verify runtime behavior before relying on them.

## 3. Authority and boundaries

1. Verified source, configuration, and runtime evidence wins.
2. This guide and the specialized files in this folder define current execution policy.
3. Design prototypes express intent, not production architecture.
4. Do not modify research/reference directories merely to make implementation easier.
5. Do not reset, clean, rewrite history, delete data, or overwrite unrelated user work.

## 4. Phase order

1. **Baseline:** inspect Git/worktree state, startup paths, frontend/backend ownership, data flows, tests, assets, and updater scripts.
2. **Architecture decision:** resolve the static-root retirement plan and decide whether Tauri is in scope.
3. **Migration preparation:** make generated output, static shell, design references, and React source ownership explicit; quarantine overwrite paths.
4. **Incremental design port:** map one approved design area at a time into React/TypeScript without breaking services.
5. **Integration:** wire real APIs, persistence, media/rendering, and optional providers behind explicit contracts.
6. **Validation and release:** prove builds, core workflows, and offline behavior; then propose legacy retirement with evidence.

Do not skip ahead to UI migration while the static-shell ownership conflict is unresolved.

## 5. Implementation model

- Use dependency order: projects/compositions/assets/persistence; layers/properties/transforms; timeline/keyframes/interpolation; masks/compositing/effects; preview/render/export; audio/3D/AI; accessibility/performance.
- Keep a canonical time model, project/layer/track/effect/keyframe/render contracts, versioned APIs, and migration-safe database changes as documented in the existing architecture-contract record.
- Visible controls either perform real work or are clearly unavailable; never represent a mock action as a completed integration.
- Keep provider credentials out of browser code and source-controlled files. Online providers are optional and must fail gracefully.
- Treat AI Learn and After Effects research as evidence to map, not authority to implement blindly.

## 6. Offline and security policy

Core application startup and core editing must work with network access disabled. Production core may not require a CDN, remotely hosted font/style/script/image, or online AI provider. Bundle required frontend/runtime dependencies locally. Verify from an actual production build and network-blocked run; string searches alone are not sufficient.

## 7. Migration and updater policy

Before changing UI ownership, inventory `sync`, `restore`, `update`, packaging, and build-copy scripts. No automation may copy a standalone design file into the live frontend. Source and generated output must have distinct locations. Every migration needs a recorded rollback plan, dependency/reference analysis, and validation before files are retired.

## 8. Validation and reporting

For each meaningful change, run the actual applicable type check, build, unit/integration/E2E tests, API checks, data migration checks, visual checks, and offline checks. Record the exact command, scope, outcome, and known limitation. Distinguish structural parsing from browser/runtime validation. Do not claim a test passed if it was not run.

## 9. Stop and escalate

Stop for a user decision before irreversible deletion, data migration risk, credential/provider-data handling, production release, a new external service, or either unresolved item in `UNRESOLVED_DECISIONS.md`. Continue independently for safe, reversible, evidence-based work.
