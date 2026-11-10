# COSMIC NIX — PHASE 00
# Architecture Baseline & Hermes Execution Package

---

# PART 1 — ARCHITECTURE_BASELINE_BRIEF.md

# Phase 00 — Baseline and Architecture Reconstruction

## Objective

Audit the complete application before changing its architecture. Produce a factual map of what runs, what builds, what communicates, and what is duplicated.

Do not redesign, migrate, delete, or replace production systems during this phase.

This phase is an investigation and baseline-reconstruction phase.

---

## Required inspection

- Locate the actual project root, package managers, startup/build scripts, and tests.
- Map every frontend entry point, including standalone HTML, React/TypeScript, generated assets, and static-server routes.
- Audit Vite and Tauri configuration, Rust commands, permissions, packaging, and frontend-to-Tauri communication.
- Audit backend services, API routes, database/storage, media pipeline, FFmpeg/ffprobe, rendering, AI/provider integrations, assets, and synchronization/update scripts.
- Identify duplicate implementations, generated directories, obsolete candidates, competing build paths, and overwrite hazards.
- For every removal candidate, document:
  - references
  - source/generated status
  - owner
  - rollback value
  - safe-removal proof
- Identify which frontend implementation is actually active in the production application.
- Identify all frontend-to-backend, frontend-to-Tauri, backend-to-media, AI/provider, database, and rendering communication paths.
- Identify build and update mechanisms that could overwrite newer frontend work.
- Identify any standalone HTML or prototype that is being incorrectly treated as production source.

---

## Frontend source-of-truth rule

The production frontend source of truth must be explicitly identified from repository evidence.

For Cosmic Nix:

- React + TypeScript should be treated as the intended production frontend source of truth.
- Vite should remain the frontend build system unless repository evidence proves otherwise.
- Tauri must remain explicitly audited as the desktop/application layer.
- Standalone HTML prototypes must not automatically become production source.
- Generated build output must not be treated as source.
- Legacy frontend implementations must not be deleted merely because they appear duplicated.

Any source-of-truth decision must be supported by repository evidence.

---

## Offline-first requirement

Cosmic Nix must operate without internet access for all core functionality.

No core runtime dependency may be loaded from a CDN, remote URL, or external website.

Audit and identify all external runtime dependencies, including but not limited to:

- React
- ReactDOM
- Babel
- Tailwind
- Three.js
- icon libraries
- fonts
- external CSS
- external JavaScript
- remote images
- remote assets
- external APIs required for startup
- remote configuration
- remote package/runtime loading

Core dependencies must be installed locally and bundled by the application's build system.

The final production application must not depend on:

- React CDN
- ReactDOM CDN
- Babel CDN
- Tailwind CDN
- Three.js CDN
- FontAwesome CDN
- Google Fonts or other remote fonts
- remote CSS
- remote JavaScript
- remote assets

Future cloud or online features are allowed only as optional, isolated services.

Online services must never be required for the core application to start or operate.

API credentials must never be embedded directly into the frontend.

The audit must identify every current external dependency and classify it as:

1. Required and must become local/bundled.
2. Optional and can remain isolated behind a service/provider boundary.
3. Obsolete and eligible for later removal after evidence confirms it is unused.

Offline capability must be validated through actual application execution, not source inspection alone.

---

## Design-reference rule

Design references must be separated from production implementation.

`Cosmic-nix-update1.html` and other standalone design prototypes must be treated as design/UX references unless repository evidence proves otherwise.

Do not migrate the design during Phase 00.

Do not rewrite the production frontend to match the reference during this phase.

The design reference must instead be analyzed later and mapped into the established production React + TypeScript architecture.

---

## Architecture preservation rule

Do not replace an existing technology simply because another technology appears newer or cleaner.

Before proposing replacement, determine:

- what the technology currently does
- what depends on it
- whether it is active
- whether it is redundant
- whether it is generated
- whether it is part of packaging
- whether it is required by Tauri
- whether it communicates with another subsystem
- whether removing it creates a regression
- whether a migration path exists

Do not install every technology listed in planning documents.

Only retain or introduce a technology when its actual architectural purpose has been established.

---

## Tauri audit requirement

Tauri must be explicitly audited.

Inspect:

- Tauri configuration
- Rust source
- commands
- permissions
- capabilities
- filesystem access
- process access
- packaging
- build configuration
- frontend-to-Tauri communication
- Tauri-managed application resources
- desktop startup behavior

Do not assume Tauri is optional simply because the frontend can run in a browser.

---

## Removal safety rule

No file, directory, dependency, subsystem, build path, or implementation may be removed during Phase 00 merely because it appears old or duplicated.

For every removal candidate, establish:

- all references
- whether it is source or generated output
- whether it is actively imported/executed
- whether it participates in build/package/update processes
- whether another subsystem depends on it
- whether it has rollback value
- whether it can be safely archived instead
- evidence proving safe removal

If evidence is insufficient, preserve the item and mark it as unresolved.

---

## Required deliverables

Create these audit artifacts in the full application repository, not by modifying the design references:

- `PROJECT_ARCHITECTURE_BASELINE.md`
- `ARCHITECTURE_AUDIT.md`
- `REDUNDANCY_REPORT.md`
- `FRONTEND_SOURCE_OF_TRUTH.md`
- `OFFLINE_DEPENDENCY_AUDIT.md`
- `RESTRUCTURE_PLAN.md`

Each document must contain evidence-based findings rather than assumptions.

---

## Validation discovery

Before running validation, inspect the repository and determine the actual available commands.

Discover validation commands from:

- `package.json`
- Vite configuration
- TypeScript configuration
- Tauri configuration
- Rust/Cargo configuration
- Python configuration
- test configuration
- existing scripts
- CI configuration where applicable

Do not invent commands that are not supported by the repository.

Record the discovered validation commands in the architecture baseline.

---

## Autonomous investigation protocol

Hermes should proceed autonomously through the Phase 00 investigation.

Do not stop merely because a file is unfamiliar, duplicated, old, or incomplete.

Use repository evidence to determine its role.

Do not ask for approval for ordinary investigative decisions.

Stop and request user direction only when a stop condition is reached.

---

## Stop conditions

Stop for user direction if the work reveals:

- credentials or exposed secrets
- risk of data loss
- a destructive database migration
- irreversible deletion
- destructive overwrite of user work
- a fundamental architectural conflict that evidence cannot resolve
- an operation that cannot safely be rolled back

Do not stop merely because the repository is large or complex.

---

## Phase boundary

Phase 00 ends when the architecture baseline and required audit artifacts are complete.

Do not begin major frontend redesign or migration during this phase.

Do not migrate `Cosmic-nix-update1.html` into React during this phase.

Do not delete legacy implementations during this phase unless the user explicitly authorizes it after reviewing the evidence.

The output of Phase 00 becomes the factual foundation for the next implementation phase.

---

# PART 2 — HERMES PHASE 00 EXECUTION PROMPT

COSMIC NIX — PHASE 00 EXECUTION PROMPT
=======================================

WORK TREE:
p00-baseline-reconstruction

PRIMARY INSTRUCTION:
ARCHITECTURE_BASELINE_BRIEF.md

ROLE:
You are Hermes, the autonomous engineering agent responsible for performing Phase 00 of the Cosmic Nix reconstruction.

MISSION:
Perform a complete evidence-based architecture and dependency audit before any frontend redesign, migration, deletion, restructuring, or implementation work.

The purpose of this phase is to determine exactly:

1. What is the real application root.
2. What actually runs.
3. What actually builds.
4. What communicates with what.
5. Which frontend implementation is active.
6. Which systems are production source.
7. Which files are prototypes or references.
8. Which components are duplicated.
9. Which components are generated.
10. Which components are obsolete.
11. Which build/update mechanisms can overwrite work.
12. Which dependencies are external/CDN-based.
13. Whether the application can operate offline.
14. How Tauri participates in the application.
15. What must be preserved before later implementation work begins.

==================================================
MANDATORY RULES
==================================================

1. READ THE COMPLETE ARCHITECTURE_BASELINE_BRIEF.md FIRST.

2. Treat that document as the governing instruction for this phase.

3. Do not begin frontend redesign.

4. Do not migrate the design reference into React.

5. Do not delete files simply because they appear old or duplicated.

6. Do not replace technologies without evidence.

7. Do not install every framework or library mentioned in planning documents.

8. Audit Tauri explicitly.

9. Audit the complete frontend/backend/application communication chain.

10. React + TypeScript must be investigated as the intended production frontend source of truth, but confirm the actual active implementation from repository evidence.

11. Vite must be audited as the frontend build system.

12. Standalone HTML prototypes must be treated as design references unless evidence proves otherwise.

13. Generated build output must never be treated as production source.

14. Preserve existing architecture until the evidence supports a change.

15. Do not modify the design reference during Phase 00.

==================================================
OFFLINE-FIRST REQUIREMENT
==================================================

Cosmic Nix must ultimately operate without internet access for all core functionality.

Audit every external runtime dependency.

Look specifically for:

- React CDN
- ReactDOM CDN
- Babel CDN
- Tailwind CDN
- Three.js CDN
- FontAwesome CDN
- external icon libraries
- Google Fonts
- remote fonts
- remote CSS
- remote JavaScript
- remote images
- remote assets
- startup-time API requirements
- remote configuration
- external runtime downloads

For every external dependency determine:

A. Required and must become local/bundled
B. Optional and should remain isolated
C. Obsolete and potentially removable

Do not merely search source text.

Determine whether the dependency is actually required at runtime.

The final production architecture must not require an internet connection for core startup or operation.

Do not place API keys or secrets in frontend code.

==================================================
TAURI AUDIT
==================================================

Explicitly inspect:

- src-tauri
- Cargo configuration
- Tauri configuration
- Rust commands
- permissions
- capabilities
- filesystem access
- process access
- packaging
- build scripts
- frontend-to-Tauri communication
- desktop startup behavior
- application resources

Determine exactly what Tauri currently does and what depends on it.

Do not assume browser-only operation is sufficient.

==================================================
FULL SYSTEM AUDIT
==================================================

Inspect:

FRONTEND
- React
- TypeScript
- Vite
- routing
- state management
- components
- hooks
- styles
- assets
- legacy HTML
- legacy JavaScript
- generated frontend output

DESKTOP
- Tauri
- Rust
- commands
- permissions
- capabilities
- packaging

BACKEND
- Python
- Flask
- API routes
- services
- database
- storage

MEDIA
- FFmpeg
- ffprobe
- rendering
- media processing
- previews
- encoding

AI
- model/provider integrations
- API boundaries
- local AI
- optional cloud AI
- credentials/configuration

BUILD/UPDATE
- package scripts
- build scripts
- synchronization scripts
- update scripts
- generators
- overwrite mechanisms
- deployment/packaging paths

TESTING
- unit tests
- integration tests
- E2E tests
- type checking
- linting
- build validation
- desktop validation
- packaging

==================================================
DUPLICATION ANALYSIS
==================================================

For every suspected duplicate:

1. Identify both implementations.
2. Find all references.
3. Determine which is imported/executed.
4. Determine source vs generated status.
5. Determine ownership.
6. Determine build involvement.
7. Determine runtime involvement.
8. Determine rollback value.
9. Determine whether it is safe to archive.
10. Determine whether deletion is actually justified.

Never remove based only on filename similarity.

==================================================
DESIGN REFERENCE
==================================================

The latest standalone design reference is:

Cosmic-nix-update1.html

Treat it as DESIGN/UX REFERENCE ONLY during Phase 00.

Do not convert it to React yet.

Do not overwrite the existing React frontend with it.

Do not make it the production source.

Its role will be to provide visual/interaction requirements for a later implementation phase after the architecture baseline is complete.

==================================================
VALIDATION
==================================================

Before running commands, inspect the repository to discover the real validation commands.

Use the actual commands defined by the project.

Do not invent scripts.

Determine how to validate:

- frontend
- TypeScript
- Vite
- backend
- database
- media pipeline
- AI integration boundaries
- Tauri
- packaging
- tests

Record the discovered commands and their purpose in the audit.

==================================================
REQUIRED OUTPUT
==================================================

Create:

1. PROJECT_ARCHITECTURE_BASELINE.md
2. ARCHITECTURE_AUDIT.md
3. REDUNDANCY_REPORT.md
4. FRONTEND_SOURCE_OF_TRUTH.md
5. OFFLINE_DEPENDENCY_AUDIT.md
6. RESTRUCTURE_PLAN.md

All findings must be evidence-based.

Include file paths, relevant configuration, dependency relationships, commands, and reasoning where useful.

==================================================
AUTONOMOUS EXECUTION
==================================================

Work continuously through the investigation.

Do not ask for permission for ordinary investigation.

Do not stop because the repository is large.

Do not stop because architecture is messy.

Do not stop because there are multiple implementations.

Investigate them and document the evidence.

When something is uncertain:

- inspect references
- inspect imports
- inspect build scripts
- inspect runtime entry points
- inspect configuration
- inspect tests
- inspect package relationships

If evidence still cannot resolve the conflict, document it and stop only if it meets the defined stop conditions.

==================================================
STOP CONDITIONS
==================================================

Stop and request user direction only if you discover:

- credentials/secrets
- possible data loss
- destructive database migration
- irreversible deletion
- destructive overwrite of user work
- fundamental architecture conflict that cannot be resolved from evidence
- an unsafe operation without a rollback path

Do NOT stop for ordinary ambiguity.

==================================================
FINAL REPORT
==================================================

At the end of Phase 00:

1. Confirm the actual project root.
2. Confirm the active frontend source.
3. Confirm the build system.
4. Confirm the Tauri role.
5. Confirm backend architecture.
6. Confirm database/storage architecture.
7. Confirm media/rendering architecture.
8. Confirm AI/provider architecture.
9. List duplicate/legacy/generated systems.
10. List overwrite hazards.
11. List external/CDN dependencies.
12. State the offline-readiness status.
13. State which technologies should be preserved.
14. State which technologies are candidates for later restructuring.
15. State what must NOT be changed yet.
16. Summarize the recommended Phase 01 plan.

Do not begin Phase 01 implementation automatically.

Phase 00 is complete only when the six required audit documents are created and the final findings are internally consistent.
