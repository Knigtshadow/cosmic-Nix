# Project truth and non-negotiable rules

## Purpose

Cosmic Nix is intended to become an offline-capable desktop creative application. The immediate phase is **baseline reconstruction and architecture audit**, not UI migration or redesign.

## Locked decisions

- The production UI target is React + TypeScript, built with Vite. The 2026-10-05 audit verified that this stack exists in the application checkout.
- Tauri is a desired desktop/runtime direction, but it was not present in the audited checkout. Adding it is an explicit architecture decision, not preservation work.
- Existing backend, media, AI, database, rendering, and integration behavior must be preserved until dependency analysis proves a change is safe.
- Core operation must not require internet access or a runtime CDN.
- Optional online capabilities must be isolated behind explicit provider/service boundaries and must not prevent the core app from starting.
- `Cosmic-nix-update1.html` is the authoritative design reference identified by the latest application audit. It is not a production frontend source.
- `Crimson and Cosmic - redesigned.html` and the synced files in `sources/` are earlier reference material only.
- Standalone HTML files may remain as reference and rollback material during migration. They must not overwrite the future React frontend.
- Do not delete or retire files solely because they appear old or duplicated. First trace references, generated status, ownership, and rollback value.

## Explicitly out of scope for the baseline phase

- Migrating the latest design into the app.
- Redesigning UI.
- Deleting legacy implementations.
- Rewriting working backend behavior.
- Installing frameworks merely because they appear in a plan.

## Conflict resolution

When a prior prompt conflicts with this file, preserve the narrower safety rule and the latest verified audit finding. When evidence in the application checkout conflicts with an assumption here, record the evidence and escalate the decision rather than silently changing the architecture.
