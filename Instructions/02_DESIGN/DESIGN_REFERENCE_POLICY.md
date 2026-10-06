# Design-reference policy

## Current locally available references

- `sources/Crimson and Cosmic.html` — synced, read-only reference.
- `sources/Cosmic_Nix_V1.html` — synced, read-only reference.
- `Crimson and Cosmic - redesigned.html` — local redesigned prototype/reference.

The referenced conversation calls `Cosmic-nix-update1.html` the newest design. That file is not present in this mirror, so it cannot be treated as verified or copied into this instruction set. It is tracked as U-03.

## What the available redesign expresses

The local redesigned prototype conveys a Cosmic/Crimson creative-editor direction: a node/cosmos workspace, composition preview, assets, inspector views, timeline/graph/property-key/marker surfaces, effects, masks/compositing, animation controls, and AI-oriented UI affordances. Preserve this terminology and visual intent when a later migration is authorized.

## Migration rule

Translate approved design behavior into the verified production UI architecture. Do not make a standalone HTML prototype a production entry point, do not bulk-copy its scripts, and do not allow design-sync tooling to overwrite the chosen UI source.

## Responsive and interaction baseline

When implementation is authorized, retain the compact editor structure, independently operable panels, shared timeline state, responsive layout, and the existing distinction between design surfaces and functional integrations. Validate browser interactions rather than assuming prototype handlers are production-ready.
