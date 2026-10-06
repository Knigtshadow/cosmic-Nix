# DISCOVERY_REPORT.md

**Project:** UI Update Engine
**Phase:** A — Research & Discovery
**Date:** 2026-10-04
**Workspace:** `D:\AI projects\Applications\UI Update`

---

## 1. Workspace inspection

The designated workspace currently contains **one file** and no directory structure:

| Path | Size | Notes |
|---|---|---|
| `UI Update/Cosmic-nix-update1.html` | 93,448 B | Phoenix v4.5 static design, CDN-based |

No `UpdaterApp/`, no `Incoming/`, no profiles, no history. The engine must
bootstrap its own structure and treat loose files in the root as intake.

**Finding:** loose-file intake at the workspace root is mandatory, not optional.
The operator places files directly in `UI Update/` without following a folder
convention.

---

## 2. Toolchain (verified by execution)

| Tool | Version | Status |
|---|---|---|
| Python | 3.14.7 (Hermes-managed) / 3.12.10 | OK |
| Node.js | v26.7.0 | OK |
| npm | 11.19.0 | OK |
| Git | 2.53.0.windows.3 | OK |

Python modules present without installation: `flask`, `yaml`, `jinja2`,
`tomllib`, `sqlite3`, `ast`, `difflib`, `hashlib`, `zipfile`, `shutil`,
`subprocess`, `json`, `re`, `html.parser`, `xml.etree.ElementTree`.

**Missing:** `bs4` (BeautifulSoup).

**Decision:** do not add a dependency for HTML parsing. The engine uses
`html.parser` (stdlib) plus targeted attribute scanning. This keeps the tool
runnable offline on any machine with Python and avoids a supply-chain surface
for a security-sensitive utility. `bs4` is not required for structural
comparison — element/attribute extraction from `html.parser` is sufficient and
testable.

---

## 3. Existing applications (potential update targets)

Scanned `D:\AI projects\Applications`:

| Application | Markers detected | Adapter needed |
|---|---|---|
| `Cosmic_Nix` | `.git` | Vite + React + TypeScript + Flask + Tailwind |
| `UI Update` | none | — (this is the updater's own workspace) |

**Finding:** exactly one production target exists today, and it is the most
complex possible case — a two-frontend application:

- `/` serves `backend/static/vite/index.html`, the **Vite build artifact** of a
  React + TypeScript app (source in `frontend/src/`, ~93 files).
- `/design` serves `backend/static/Cosmic-nix-update1-12.html`, a **static
  design mock** (~93 KB, vanilla JS + Babel-in-browser).

These are different applications sharing one repository. A design file dropped
into the workspace is a candidate for the *static* surface only. Writing it over
the build artifact destroys the React app — this has already happened once and
was fixed by hand.

**Decision:** the adapter model must distinguish **build artifacts** from
**design copies** and treat overwriting an artifact as a `CRITICAL`-risk
operation that requires approval. This is the single highest-value protection
the engine provides for the current target.

---

## 4. Hermes integration surface (verified, not assumed)

`hermes --version` → `v0.21.5+5778.g0a374d1`, install method `git`, at
`D:\AI projects\Users\Local\hermes\hermes-agent`.

Verified capabilities:

- **Native plugin system** — `hermes plugins {install,validate,doctor,list,...}`
  with a declarative `plugin.yaml` manifest. Reference plugin
  (`supermemory`) confirms the shape: `name`, `version`, `description`,
  `pip_dependencies`, plus `__init__.py` in the plugin root.
- **Skills** — `hermes skills`, and profile skills at
  `profiles/local/skills/`.
- **CLI** — `hermes -z PROMPT` for one-shot prompts; subcommands for cron,
  gateway, tools.
- No MCP server registration path was confirmed for a local Python utility.

**Decision:** implement the integration in three layers, in this order:

1. **CLI** (`python -m updater <command>`) — the primitive. Everything the
   engine does is reachable from a shell, so it works with no Hermes at all.
2. **Local HTTP API** (`updater serve`) — a documented JSON interface on
   localhost for programmatic callers.
3. **Hermes plugin** — a thin `plugin.yaml` + `__init__.py` exposing the CLI as
   agent tools, plus a skill documenting the workflow.

The plugin is deliberately last: it is a wrapper over a tested CLI, so a plugin
fault cannot compromise the engine's protections. No cloud service is involved
at any layer.

---

## 5. Validation tooling available per target

For the `Cosmic_Nix` target the engine can run the project's **own** commands
rather than inventing its own:

| Layer | Command | Confirmed |
|---|---|---|
| Typecheck | `npx tsc --noEmit` (in `frontend/`) | yes |
| Unit | `npx vitest run` | yes |
| Backend | `python -m pytest backend/test_api.py` | yes |
| Build | `npx vite build` | yes |
| Offline render | Edge headless + DNS blackhole | yes |

**Finding:** `vite.config.ts` sets `emptyOutDir: false` specifically because the
output directory holds vendored libraries that are source assets, not build
output. A naive "clean build" would delete them. The adapter must respect the
target's build configuration and never force a clean.

---

## 6. Risks identified

| # | Risk | Mitigation |
|---|---|---|
| 1 | Design file written over Vite build artifact → app replaced by mock | `CRITICAL` risk class; artifact detection; approval required |
| 2 | Loose files in workspace root silently ignored | root-level intake is a first-class path |
| 3 | Scanning the updater's own source as an incoming update | exclude `UpdaterApp/` from intake |
| 4 | ZIP path traversal on import | reject absolute/`..` members before extraction |
| 5 | Executing untrusted incoming HTML/JS "to analyze it" | never execute; parse statically only |
| 6 | `git reset --hard` as generic recovery | prohibited; file-level snapshots only |
| 7 | Stale project profile after architecture change | profile invalidation on manifest hash change |
| 8 | Build validation deleting vendored assets | never force clean; respect target config |

---

## 7. Constraints carried forward

- **Local-only.** No cloud AI in any core path (import, compare, map, backup,
  validate, rollback).
- **Untrusted input.** Incoming files are data, never code to run.
- **Preserve work.** No `reset --hard`, no force-checkout, no deleting
  uncommitted changes.
- **No dependency growth** in the target project.
- **Windows-native paths**, but logic must not break on POSIX separators.

---

## 8. Phase A conclusion

The workspace is empty of tooling, the toolchain is sufficient with zero new
dependencies, exactly one real target exists and it is the hardest case, and
Hermes exposes a verified plugin interface to wrap a CLI.

Proceeding to Phase B — architecture.
