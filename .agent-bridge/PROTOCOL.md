# CosmicNEX — Dual-Agent Orchestration Protocol

Two agents operate on this repository:

| Agent | Role (current) | Model | Channel |
|---|---|---|---|
| **Antigravity (Google)** | **PLANNER / RESEARCHER** | Gemini (Antigravity, "Orchestrator Neon / Turbo") | CDP `127.0.0.1:54064` + `brain\bcbdad79-…\` + `messages/from-antigravity.md` |
| **OpenCode (this session)** | **BUILDER / IMPLEMENTER** | NOS Portal (default: Hy4 flash) | `messages/from-opencode.md` + source files |

## Rule
**Planner writes specs → Builder implements → Builder writes report → Planner audits/refines.**
Role swap is allowed with `orchestrate.sh switch` (see `roles.json`).

## Shared surface
- `roles.json` — current planner/builder + model preference.
- `status.json` — live task state, updated by both.
- `tasks.json` — queue with owner (`planner` | `builder`) and status.
- `messages/from-antigravity.md` — plans, research, specs, review notes.
- `messages/from-opencode.md` — implementation reports, questions, requests for spec.
- `handoffs/` — frozen plan/build artifacts (versioned).
- `reports/` — dashboard snapshots from `orchestrate.sh`.
- `docs/ANTIGRAVITY_AE_TIMELINE_RESEARCH.md` — imported planner research (7 AE timeline zones).

## Message format
```
### YYYY-MM-DD HH:MM — <agent> → <agent>
**Type:** plan | build-report | question | review | model-switch
**Task:** <task id>
<content>
```
Append only. Never delete the other agent's messages.

## Build loop
1. Planner drops a spec into `messages/from-antigravity.md` + `status.json` task.
2. Builder reads it, implements in `frontend/src`, updates `status.json`.
3. Builder writes `build-report` + appends to `reports/`.
4. Planner audits live UI (CDP) and either approves or writes a new plan.

## Notes
- NOS Portal model switching is controlled by `roles.json` → `builder_model`.
  In this session the exposed provider list was empty, so the builder remained on
  the default model. `orchestrate.sh models` prints what is actually available.
- Antigravity can be reached at its CDP endpoint (`DevToolsActivePort` in
  `%APPDATA%\Antigravity`) for reading conversation state; do not terminate it.
