# Implementation guardrails

1. Complete and review Phase 00 before implementation or UI migration.
2. Preserve source identity and working behavior. Extend verified production code; do not replace it wholesale with a prototype.
3. Establish one live production frontend source of truth after the audit. Design HTML is reference material only.
4. Keep state, APIs, media operations, AI providers, and desktop integration behind explicit interfaces.
5. Make UI changes incrementally and reversibly. Keep a clear rollback path.
6. Do not add dependencies or framework migrations until the existing build and ownership model are known.
7. Separate visual prototype functionality from real application behavior; implement integrations only against verified local services/contracts.
