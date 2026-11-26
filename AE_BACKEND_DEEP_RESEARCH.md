# Deep Research: After Effects Backend in Cosmic_Nix

**Date:** 2026-11-12
**Target:** Adobe After Effects 2026 (internal version 26.5), Windows 11
**Install:** `E:/Adobe Apps/Adobe After Effects 2026/Support Files/` (`AfterFX.exe`, `aerender.exe`)
**Method:** every claim below was executed on this machine against `Analog Glitch 16.aep` (comp `Analog Glitch 16`, 3840×2160). Scratch dir: `…/hermes/cache/scratch/aerender_test/`.

---

## 1. Executive summary

There are exactly **two** ways to drive AE from the backend, and they are not interchangeable:

| | **Engine A — `aerender.exe`** | **Engine B — `AfterFX.exe -noui -r script.jsx`** |
|---|---|---|
| Input | an existing `.aep` project file | a JSX script |
| Builds comps from data? | ❌ No | ✅ Yes (full ExtendScript API) |
| GUI | none (true headless) | none, *only if* `-noui` is passed |
| Templates | `-RStemplate` / `-OMtemplate` by name | `om.applyTemplate(...)` / `rqItem.applyTemplate(...)` |
| Frame range | `-s` / `-e` / `-i` | script-controlled |
| Output format | any OM template, incl. **H.264 MP4** | any, script-controlled |
| Speed | fast (no UI, no plugin scan) | slower (full app boot, ~8–15 s) |
| Best for | re-rendering known comps, batch, queue | generating comps from timeline JSON |

**The decisive finding:** `aerender.exe` **cannot** run a JSX script — `-project <jsx>` fails with `Path is not valid`. Conversely `AfterFX.exe -noui -r <jsx>` **can** build and render in one shot. So a real backend needs **both**, behind one abstraction.

**Second decisive finding:** AE 26.5 ships a working H.264 output-module template. Direct MP4 out of aerender is real:

```
aerender.exe -project <aep> -comp "Analog Glitch 16" -output h264.mp4 \
  -s 1 -e 1 -RStemplate "Best Settings" \
  -OMtemplate "H.264 - Match Render Settings - 15 Mbps" \
  -close DO_NOT_SAVE_CHANGES
→ h264.mp4  66,022 bytes  codec_name=h264  3840x2160  +aac
```

No FFmpeg transcode step required. That is the reel deliverable path.

---

## 2. Verified AE 26.5 behaviour (empirical)

### 2.1 Command line

| Test | Result |
|---|---|
| `aerender -project aep -comp X -output out -s 1 -e 1 -RStemplate "Best Settings" -OMtemplate "Lossless" -close DO_NOT_SAVE_CHANGES` | ✅ 24.9 MB AVI (`t3.avi`) |
| Same + `-OMtemplate "H.264 - Match Render Settings - 15 Mbps"` | ✅ **66 KB h264 MP4** (`h264.mp4`) |
| `aerender … -RStemplate "Best Render Settings"` | ❌ `aerender ERROR: No render settings template was found with the given name.` |
| `aerender … -OMtemplate "PNG"` | ❌ `No output module template was found with the given name.` |
| `aerender … -OMtemplate "H.264"` | ❌ same — the bare name does not exist |
| `aerender … -noui` | ❌ `ERROR: Illegal argument flag: noui` — **aerender has no `-noui`** (it is already headless) |
| `aerender … -port localhost:12345` | ⚠️ **silently ignored** → render produced a 0-byte file and no error. Do not use. |
| `aerender -project <jsx>` | ❌ `Path is not valid` — aerender only opens `.aep` |
| `AfterFX.exe -noui -r <jsx>` | ✅ comp built + queued + rendered (`direct_out.avi` → `direct_out.mp4`) |
| `AfterFX.exe -r <jsx>` (no `-noui`) | ⚠️ works but opens a full GUI window per invocation |
| FFmpeg in PATH | ✅ `ffmpeg` / `ffprobe` present — AVI→MP4 fallback available |

### 2.2 Real template inventory (read from `…/AppData/Roaming/Adobe/After Effects/26.5/*Prefs*`)

**Render Settings templates**
- `Best Settings` ✅
- `Current Settings` ✅
- `Draft Settings` ✅
- `Multi-Machine Settings` ✅

**Output Module templates**
- `Lossless` ✅
- `Lossless with Alpha` ✅
- `H.264 - Match Render Settings - 5 Mbps` ✅ (note: prefs file shows a double space — `-  5 Mbps`)
- `H.264 - Match Render Settings - 15 Mbps` ✅
- `H.264 - Match Render Settings - 40 Mbps` ✅
- `Multi-Machine Sequence` ✅ (emits a numbered sequence, e.g. `frames[####].psd`; **0-byte output unless `-output` is a pattern**)
- `Photoshop` ✅

**Do not exist:** `Best Render Settings`, `Main Render Queue`, `Main Queue`, `Medium Resolution`, `Draft Quality`, `QuickTime`, `PNG Sequence`, `JPEG Sequence`, `TIFF Sequence`, bare `H.264`, bare `PNG`.

---

## 3. Current state of the Cosmic_Nix AE backend

Modules present:

| File | Role |
|---|---|
| `backend/ae_integration.py` | Flask blueprint, ~1,669 lines — `/api/ae/*` routes, JSX builders, render queue, effects/shaders/ML catalogues |
| `backend/ae_render_pipeline.py` | `build_jsx_from_timeline()`, `render_with_ae()`, CLI builders |
| `backend/ae_ppro_mcp.py` | stdio JSON-RPC bridge to the `ae-ppro-mcp` Node server (21 KB) |
| `frontend/src/api/aeApi.ts` | typed client for all of the above (402 lines) |

### 3.1 Confirmed defects (each one is a hard failure)

**D1 — Template defaults are invented names.**
`ae_integration.py:441-442`, `:559-560`, `:571-572`, `:627-628` and `ae_render_pipeline.py:160-161`, `:488-489` all default to:
```python
output_module_template = "Best Render Settings"   # ← not a real RS or OM template
render_template        = "Main Render Queue"      # ← not a real template
```
Verified: `-RStemplate "Best Render Settings"` → *No render settings template was found*. Every render through these routes fails on this machine.

**D2 — The parameter names are semantically swapped.**
`output_module_template` is passed to `-RStemplate`, and `render_template` to `-OMtemplate` (`ae_integration.py:_build_aerender_cli`, `ae_render_pipeline.py`). The mapping is only accidentally correct *because both values are wrong*. Any caller passing by name silently swaps formats.

**D3 — JSX handed to `-project`.**
`_build_aerender_cli(jsx_path, …)` puts a `.jsx` path into `-project`. Verified failure — aerender only opens `.aep`. `/api/ae/render/execute` cannot work as written.

**D4 — Hardcoded template catalogue is fabricated.**
`ae_integration.py:643-650` returns `["Main Render Queue", "Best Render Settings", "Medium Resolution", "Draft Quality", "Lossless"]` and `["Lossless", "Main Queue", "H.264", "QuickTime", "PNG Sequence", "JPEG Sequence"]`. Six of those nine do not exist. Any UI dropdown fed by `/api/ae/project/templates` will produce guaranteed failures.

**D5 — `/api/ae/render/templates` raises `NameError`.**
`ae_integration.py:834` calls `list_project_templates()`, but the only definition is `list_project_templates_ae` (`:639`). → HTTP 500.

**D6 — `ae-ppro-mcp` spawns AE without `-noui`.**
`dist/index.js` contains `spawn(exe, ["-r", normalizePath(scriptPath)], …)`. Every MCP tool call opens a full After Effects GUI window. A patched scratch copy with `["-noui", "-r", …]` was built and is ready to drop in.

**D7 — No log-based progress.**
`render_with_ae()` returns on process exit; aerender writes `PROGRESS:` lines to stdout that are currently discarded, so the UI cannot show real progress.

---

## 4. Recommended architecture

```
                    ┌─────────────────────────────────────┐
  React / Electron  │  /api/ae/*                          │
  aeApi.ts  ───────►│  AeRouter                           │
                    └──────────────┬──────────────────────┘
                                   │
              ┌────────────────────┼────────────────────┐
              ▼                    ▼                    ▼
      ┌───────────────┐   ┌───────────────┐   ┌────────────────┐
      │ AerenderEngine│   │  JsxEngine    │   │ AeMcpBridge    │
      │ (Engine A)    │   │  (Engine B)   │   │ (live session) │
      │ .aep → media  │   │ JSON → .aep   │   │ inspect/edit   │
      │ batch/queue   │   │ → media       │   │ patched -noui  │
      └───────────────┘   └───────────────┘   └────────────────┘
              │                    │                    │
              └────────────────────┴────────────────────┘
                                   ▼
                        AeJobStore (SQLite/JSON)
                        jobs: queued | running | done | failed
                                   ▼
                        AeProbe (ffprobe metadata)
```

### 4.1 Job flow (recommended)

```
POST /api/ae/render/execute
  { timeline | project, output_template, render_template, frame_range }
    │
    ├─ 1. validate templates against AE_TEMPLATE_INVENTORY  (fail fast, 400)
    ├─ 2. AeJobStore.create()            → job_id
    ├─ 3. build_jsx_from_timeline()      → <scratch>/jobs/<id>/build.jsx
    ├─ 4. AfterFX.exe -noui -r build.jsx → writes <id>.aep  (+ optional direct render)
    ├─ 5. aerender -project <id>.aep -comp <name> -output out.mp4
    │        -RStemplate "Best Settings"
    │        -OMtemplate "H.264 - Match Render Settings - 15 Mbps"
    │        -close DO_NOT_SAVE_CHANGES
    ├─ 6. stream PROGRESS lines → job.progress
    ├─ 7. ffprobe → { codec, width, height, duration, bitrate }
    └─ 8. GET /api/ae/render/status/<id>   (poll)
```

**Why the two-phase split:** JSX generation and rendering are different failure domains. Separating them means a broken timeline fails in step 3 (fast, no AE launch), and a broken render fails in step 5 with aerender's own error text. It also lets the same generated `.aep` be re-rendered at different qualities without re-running JSX.

**Why not skip aerender:** `AfterFX.exe -r` boots the whole app per render (~8–15 s). aerender boots leaner and supports `-s/-e/-i` natively, so a 10-second reel renders in ~1–2 s once the project exists.

### 4.2 Reel preset mapping

| Deliverable | RS template | OM template | Output |
|---|---|---|---|
| Master/mezzanine | `Best Settings` | `Lossless` | `.avi` (QuickTime) |
| **Reel / social MP4** | `Best Settings` | `H.264 - Match Render Settings - 15 Mbps` | `.mp4` h264+aac |
| Low-bandwidth preview | `Best Settings` | `H.264 - Match Render Settings - 5 Mbps` | `.mp4` |
| Max quality | `Best Settings` | `H.264 - Match Render Settings - 40 Mbps` | `.mp4` |
| Alpha/overlay plate | `Best Settings` | `Lossless with Alpha` | `.mov` |
| Frame sequence | `Best Settings` | `Multi-Machine Sequence` | numbered sequence (needs `-output` pattern) |

For the standing reel policy (Arabic captions, Hacen Beirut Poster font, safe zones), the **15 Mbps** preset is the default.

---

## 5. Implementation plan

### Phase 0 — Repair the render path (highest value, smallest change)
1. Replace all template defaults with the verified inventory. Introduce a single source of truth:
   ```python
   # ae_render_pipeline.py
   RS_TEMPLATES = ["Best Settings", "Current Settings", "Draft Settings", "Multi-Machine Settings"]
   OM_TEMPLATES = ["Lossless", "Lossless with Alpha", "H.264 - Match Render Settings - 5 Mbps",
                   "H.264 - Match Render Settings - 15 Mbps", "H.264 - Match Render Settings - 40 Mbps",
                   "Multi-Machine Sequence", "Photoshop"]
   DEFAULT_RS = "Best Settings"
   DEFAULT_OM = "H.264 - Match Render Settings - 15 Mbps"
   ```
2. **Un-swap the parameter names** (`output_module_template` ↔ `render_template`) across `ae_integration.py` and `ae_render_pipeline.py`, updating `aeApi.ts` to match.
3. Fix `/api/ae/render/templates` → call `list_project_templates_ae()`.
4. Fix `_build_aerender_cli` to take a **project path**, not a JSX path; add the JSX step before it.
5. Patch `ae-ppro-mcp` to spawn with `-noui` (scratch copy already built at `…/scratch/ae_mcp_patched`).

### Phase 1 — Job store + progress
6. `AeJobStore` (SQLite) with `status`, `progress`, `log_tail`, `output_path`, `probe`.
7. Stream aerender stdout; parse `PROGRESS:  HH:MM:SS:FF (n): X Seconds` and `PROGRESS: Finished composition "…"`; surface errors (`aerender ERROR: …`).
8. `ffprobe` on completion → metadata JSON.

### Phase 2 — Timeline → comp generation
9. Harden `build_jsx_from_timeline()` against the ExtendScript constraints already documented in memory (no `addCompItem`; nest via `addSolid()` + `replaceSource()`; keyframes before trimming; `inPoint=0/outPoint=dur/startTime=t0`).
10. Add the reel preset: 1080×1920, safe-zone guides, caption track binding.

### Phase 3 — Frontend
11. Render queue panel (job list, live progress bar, log tail, preview via `ffprobe` thumbnail).
12. Template dropdowns fed by the corrected `/api/ae/project/templates`.

---

## 6. Risks and pitfalls

| Risk | Mitigation |
|---|---|
| AE licence / first-run dialogs block headless | Pre-activate AE once interactively; use `-close DO_NOT_SAVE_CHANGES`; never `-reuse` on a machine with a locked prefs file |
| Concurrent renders corrupt the single AE prefs | Never run two `AfterFX.exe`/`aerender` processes concurrently — serialize via the job store |
| `Multi-Machine Sequence` produces 0-byte files | Only use with an `-output` pattern; not a reel preset |
| Project version mismatch (`must be converted from version 13.5`) | Informational only — AE converts in memory, original untouched. Keep `-close DO_NOT_SAVE_CHANGES` |
| JSX `SyntaxError` on reserved words (`new`, `short`, `isComp`) | Already documented in memory; keep the JSX generator conservative |
| Long JSX scripts time out / AE shows "second script running" | Keep JSX batches small; one job = one script |
| MCP bridge opens GUI windows | `-noui` patch (Phase 0.5) |
| `-port` silently breaks renders | Do not pass `-port` to aerender |

---

## 7. Evidence index

| Artifact | Path |
|---|---|
| Baseline AVI render (24.9 MB) | `…/scratch/aerender_test/t3.avi` |
| **Direct H.264 MP4 (66 KB, 3840×2160)** | `…/scratch/aerender_test/h264.mp4` |
| JSX-driven build+render (AVI→MP4) | `…/scratch/aerender_test/direct.jsx`, `direct.log`, `direct_out.avi`, `direct_out.mp4` |
| aerender help / flag probes | `…/scratch/aerender_test/*.log` |
| Patched MCP server (`-noui`) | `…/scratch/ae_mcp_patched/dist/index.js` |
| Template inventory source | `…/AppData/Roaming/Adobe/After Effects/26.5/Adobe After Effects 26.5 Prefs*.txt` |
