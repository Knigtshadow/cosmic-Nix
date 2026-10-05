# Fullstack_Setup.md
# COSMIC NIX — Full-Stack Setup, Research Integration & Implementation Runbook

**Research source:** `D:\AI projects\AI learn`  
**Updated frontend design reference:** `D:\AI projects\Applications\UI Update`  
**Production destination:** The existing Cosmic Nix project, to be located and verified independently.  
**Required output language:** English.

## 1. Mission

Inspect the existing Cosmic Nix application, audit the After Effects research in AI Learn, inspect the updated frontend design reference, and implement research-supported capabilities across the real frontend, backend, persistence, and rendering/media systems.

This is an execution task, not a planning-only task. Do not create a replacement project, static mockup, fake data flows, or disconnected controls.

## 2. Directory authority and boundaries

### AI Learn
`D:\AI projects\AI learn`

Treat this as the research and knowledge source. Inspect it recursively for phase research, technical notes, feature specifications, architecture recommendations, UI/UX findings, prototypes, progress trackers, and prior implementation mappings. Verify what is actually complete. Preserve existing findings, avoid duplicate research, and do not use this directory as the production code destination.

### UI Update
`D:\AI projects\Applications\UI Update`

Treat this as the updated frontend design reference. Inspect recursively for HTML, CSS, JS/TS, screenshots, images, SVGs, icons, fonts, prototypes, component examples, and multiple design versions. Identify the intended version and map its layouts, panels, interactions, states, and assets to the existing frontend. Do not overwrite the reference files.

### Cosmic Nix
Locate the actual existing Cosmic Nix production project independently. Do not assume it is inside either reference directory. Verify its root through repository metadata, manifests, entry points, application source, and existing documentation. If multiple candidates exist, inspect Git remotes and contents before choosing. Do not modify an uncertain directory.

### Connected tools
If access is available and authorized, use Figma to inspect designs and prototypes, Canva for supporting moodboards and visual exploration, and GitHub to inspect the actual repository, branches, issues, pull requests, history, and relevant implementation examples. Never claim access or results that you have not verified.

## 3. Strict English-only policy

All newly generated or modified project-authored content must be professional English. This includes:

- Documentation, Markdown, research summaries, technical specifications.
- UI labels, buttons, menus, tooltips, notifications, and application error messages.
- Source-code comments and identifiers.
- API descriptions, tests, test names, validation reports.
- Agent-authored logs, progress reports, commit messages, issue/PR text.
- Text embedded in generated visual assets.

Do not generate Chinese text or use Chinese-language templates. Preserve original third-party source material in its original language when necessary for research integrity, but write all summaries and implementation outputs in English.

Before saving generated files or finalizing UI changes, inspect generated content for unintended Chinese text and correct project-authored output. Do not silently rewrite raw third-party tool output when it is needed to diagnose a failure.

### Provider thought/status language limitation
Distinguish project content controlled by the agent from model-provider internal reasoning/status and external tool output. English-only instructions can govern project files, UI strings, reports, and agent-authored explanations, but may not control a provider's internal thought display or every third-party status string.

If Chinese appears in a thought/status panel:
1. Determine whether it is provider-generated, agent-authored, or raw tool output.
2. Inspect available provider/model language preferences.
3. Inspect terminal locale and environment settings if relevant.
4. Set supported language preferences to English.
5. Test a fresh user-facing report/status generation.
6. Do not claim the issue is fixed unless verified.
7. Never hide build errors or suppress diagnostics merely to make output appear English.

If the provider offers no control over internal reasoning/status language, document that limitation and continue enforcing English for all controllable project outputs.

## 4. Phase 0 — Protect and reconstruct current state

Before editing:
1. Verify the Cosmic Nix root.
2. Inspect Git status, current branch, remotes, recent commits, and uncommitted changes.
3. Identify user changes and preserve them.
4. Inspect package manifests and lockfiles.
5. Identify frontend/backend entry points and frameworks.
6. Identify database technology, schemas, and migrations.
7. Discover real test, lint, type-check, and build commands.
8. Inspect configuration without printing secrets.
9. Record current application behavior, known failures, and incomplete features.

Never discard uncommitted changes, run destructive reset/clean commands, rewrite Git history, delete useful research, or overwrite unrelated files. Use reversible checkpoints/branches where appropriate and permitted. Back up data before risky schema changes. Never expose credentials in logs or reports.

Create or update `IMPLEMENTATION_PROGRESS.md` with the verified starting state.

## 5. Phase 1 — Audit AI Learn

Read existing research before conducting duplicate research. For each relevant capability, record:

- Research document and section.
- After Effects feature/workflow.
- Verified knowledge and evidence.
- Dependencies and related systems.
- Limitations and unresolved questions.
- Universal capability abstraction.
- Existing Cosmic Nix implementation.
- Missing frontend/backend/data/rendering work.
- Tests required.
- Confidence/evidence status.

Use evidence labels: **Documented**, **Observed**, **Inferred**, and **Unknown**. Do not invent proprietary Adobe internals. Focus on observable behavior, documented APIs, workflows, file formats, and capabilities.

Create or update `RESEARCH_IMPLEMENTATION_MAP.md`.

## 6. Phase 2 — Audit UI Update design

Identify the intended design version and inspect:
- Workspace/page layout and hierarchy.
- Toolbar, navigation, panels, timeline, preview, asset browser, inspectors.
- Dialogs, menus, popovers, contextual actions.
- Typography, spacing, colors, borders, shadows, icons.
- Responsive, hover, focus, active, selected, disabled, and loading states.
- Fonts and asset dependencies.

Create a design-to-code mapping: reference file/component, existing application component, required change, dependencies, and validation. Implement the design in the existing application. A screenshot alone is not a complete behavior specification. If the design reference is missing or ambiguous, document that and continue independent work without claiming exact design implementation.

## 7. Phase 3 — Architecture assessment

Inspect frontend framework/routing, components/design system, state management, API client, backend services, database, asset storage, media processing, rendering, background jobs, auth/security, logging, and existing extension mechanisms.

Preserve the current stack unless a concrete requirement justifies a change. Do not install technologies merely because they are popular. Record current architecture, problems, alternatives, risks, and migration/rollback plans in `ARCHITECTURE_CHANGES.md`.

## 8. Phase 4 — Feature registry

Create or update `FEATURE_REGISTRY.md`. Each entry must include a stable ID, feature name, research references, evidence status, dependencies, data requirements, frontend status, backend status, persistence status, rendering/media status, tests, limitations, and next action.

Statuses:
1. Not researched
2. Researching
3. Research completed
4. Needs verification
5. Architecture designed
6. Prototype created
7. Implementation in progress
8. Implemented
9. Testing
10. Validated
11. Blocked

A component or endpoint existing does not mean a feature is implemented. A feature is validated only after its intended workflow passes relevant tests.

## 9. Phase 5 — Dependency-aware implementation

Use the research audit and real project state to select work. The following is a dependency guide, not a claim that every capability has already been researched.

### Foundation
Projects, compositions, assets, persistence, application state, commands, error handling.

### Layers and properties
Layer entities/types, ordering, visibility, locking, relationships, transforms, coordinate spaces, property graph, inspector bindings.

### Timeline and animation
Time/frame-rate model, tracks, playhead, zoom, scroll, snapping, selection, keyframes, interpolation, easing, graph editor where justified, markers.

### Visual systems
Shapes, paths, typography, text animation, masks, mattes, alpha, compositing, blend modes, effect registry, parameters, processing order.

### Advanced capabilities
Expressions and safe evaluation, 3D scene/cameras/lights, audio, scripting, extensibility, rendering, export.

### Application experience
Workspaces, shortcuts, contextual actions, command search, undo/redo, history, accessibility, responsive behavior, performance, AI-readable capability model.

For every task: **Research → Specify → Model → Design → Implement → Integrate → Test → Inspect → Document.** Do not begin a feature before its essential dependencies are understood. Parallelize only independent work.

## 10. Backend requirements

Implement domain logic and services according to the existing architecture. Possible responsibilities include project, composition, layer, property, animation, timeline, asset/media, effects, rendering/export, and history/command services. These are logical boundaries, not a mandate for microservices.

Validate external input, enforce existing authorization, separate business logic from UI, use transactions where appropriate, process long-running media/render jobs asynchronously, support progress/cancellation where feasible, provide structured errors, and preserve data integrity on partial failure.

## 11. Database and persistence

Inspect the current database before changes. Determine whether schemas adequately represent projects, compositions, layers, properties, keyframes/curves, effects, assets/metadata, dependencies, markers, render jobs, history, and settings.

Use stable IDs and explicit relationships. For every schema change: justify it, inspect existing data, create a safe migration, preserve records, test migration/rollback where supported, and validate reads/writes. Do not expose secrets.

## 12. Frontend requirements

Implement the UI Update reference in the existing frontend. Use current conventions, reusable components, and design tokens. Keep business logic in services/hooks/stores. Connect controls to real state and actions. Implement loading, empty, error, disabled, selected, hover, and focus states. Ensure keyboard behavior and responsive panel/timeline resizing. Avoid fake controls, hardcoded production demo data, unnecessary dependencies, and unverified success messages.

For each visible control, identify its action and state effect. If it is not implemented, clearly mark it unavailable or omit it.

## 13. End-to-end integration

Every feature must follow a real path:

**User action → UI control → application command/state → API/service → domain logic → persistence or processing → response/event → UI update.**

Example: creating a layer must create a valid entity, insert it into the correct composition, display it in the timeline, update the inspector, persist project state, and participate in undo where supported.

Test invalid input, missing assets, stale state, failed requests, interrupted jobs, and reload/recovery where relevant.

## 14. Rendering and media

Design a coherent rendering pipeline rather than isolated drawing shortcuts. Separate interactive viewport rendering, preview, frame evaluation, effects processing, compositing, caching, final rendering, encoding/export, and background jobs where appropriate.

Evaluate Canvas, WebGL, WebGPU, Three.js, Web Workers, and WebAssembly against actual requirements and browser support. Measure before choosing or migrating. Do not claim native After Effects rendering parity without verification.

## 15. Undo/redo and command model

Investigate and improve command/history consistency for predictable commands, undo/redo, grouped transactions, validation-before-mutation, reversible changes, clear history labels, and recovery. Do not add a superficial undo button that cannot restore actual state.

## 16. Validation gates

Discover real project commands; do not assume scripts exist. Run applicable:
- Unit, integration, API, and end-to-end tests.
- Type checks and linting.
- Production build.
- Database migration checks.
- UI/visual inspection against UI Update.
- Responsive and performance checks.

Record exact commands and actual results in `VALIDATION_REPORT.md`. Never report a test as passed unless it was run. Do not conceal warnings or failures.

Test applicable end-to-end workflows: project create/open/save; composition create/configure; asset import; layer create/select/reorder/hide/lock; property/transform editing; keyframe editing; preview; effect application; save/reload; undo/redo; missing media/error handling; render/export job lifecycle.

## 17. Visual QA

Compare the running UI with the supplied design. Inspect geometry, hierarchy, panel alignment, typography, spacing, icons, colors, contrast, resize/scroll behavior, interaction states, timeline usability, and responsive behavior. Use Figma or screenshots where available. Record deviations and fix high-impact mismatches without damaging functional behavior.

## 18. Autonomous execution

The user authorizes autonomous continuation through normal tasks. Do not stop after writing a plan or finishing one feature.

For each cycle:
1. Read progress and feature registry.
2. Inspect Git/worktree state.
3. Select the next dependency-ready task.
4. Read relevant research and code.
5. Implement a bounded change.
6. Run relevant tests.
7. Inspect behavior.
8. Fix regressions.
9. Update documentation/status.
10. Continue.

Ask for intervention only for genuine blockers such as missing credentials/permissions, uncertain project root, destructive irreversible actions, unacceptable production-data risk, or an unresolved ambiguity that cannot be safely inferred. Continue independent work while blocked.

## 19. Required records

Update existing equivalents rather than duplicating:
- `RESEARCH_IMPLEMENTATION_MAP.md`
- `FEATURE_REGISTRY.md`
- `IMPLEMENTATION_PROGRESS.md`
- `ARCHITECTURE_CHANGES.md`
- `UI_UX_IMPLEMENTATION.md`
- `VALIDATION_REPORT.md`
- `BLOCKERS_AND_LIMITATIONS.md`

At the end of each substantial cycle report verified project root, research/design files inspected, mapped features, frontend/backend/database changes, changed files, exact tests and results, limitations, blockers, and next task. All reports must be English.

## 20. Definition of done

A feature is complete only when its behavior is supported by research, observation, or an explicitly documented product decision; dependencies and data models are coherent; UI is connected to real logic; backend/persistence work where required; edge cases are addressed; relevant tests were run; actual UI was inspected; and documentation is updated.

The overall mission is complete only when planned research-supported capabilities are implemented or every remaining gap is explicitly documented.

**Preserve the existing Cosmic Nix application. Use AI Learn as the research source, UI Update as the design reference, and turn verified knowledge into real, testable, integrated functionality.**
