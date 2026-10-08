# Workflow and project management

## Phase order

`p00-baseline-reconstruction` → restructure proposal → validation of the plan → approved UI migration → functional implementation → final build.

## Workspace terms from prior planning

The following work areas were named in the referenced conversation: `p00-baseline-reconstruction`, `Bug_Fixes`, `Backend`, `Final_Build`, `Frontend Design`, and `Implementation`. Their actual branch/folder meanings are unverified and must be mapped in Phase 00 before use as hard boundaries.

## Change-management rules

- One decision has one canonical home in `INSTRUCTIONS/`.
- Record contradictions and unknowns in `00_MASTER/UNRESOLVED_DECISIONS.md`, rather than duplicating instructions.
- Start each work item by naming scope, affected runtime layer, validation plan, rollback path, and whether it may touch production sources.
- Keep design, architecture, implementation, security, validation, and migration concerns separate; cross-reference rather than copy rules.
- Escalate material choices (design authority, provider/data sharing, data migration, deletion, and production release) to the user.
