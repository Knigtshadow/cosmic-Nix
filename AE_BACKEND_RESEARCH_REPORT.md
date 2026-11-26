# AE Backend — Deep Research Report & Implementation Brief

**Prepared for:** Gemini (implementation agent)
**Repo:** `D:/AI projects/Applications/Cosmic_Nix`
**Date:** 2026-11-12
**Supersedes:** `AE_BACKEND_DEEP_RESEARCH.md` (earlier draft; two claims corrected below)

> **How to use this document:** Sections 1–4 are *verified facts* (every command was executed on this machine; outputs quoted verbatim). Sections 5–8 are the recommended design and the concrete repair plan. **Do not re-derive Sections 1–4 — they are measured, not assumed.**

---

## 1. Environment (verified)

| Item | Value |
|---|---|
| OS | Windows 11 |
| AE version | Adobe After Effects 2026, internal **26.5** (`aerender version 26.5x89`) |
| Install dir | `E:/Adobe Apps/Adobe After Effects 2026/Support Files/` |
| `aerender.exe` | `E:\Adobe Apps\Adobe After Effects 2026\Support Files\aerender.exe` |
| `AfterFX.exe` | `E:\Adobe Apps\Adobe After Effects 2026\Support Files\AfterFX.exe` |
| Prefs dir | `C:\Users\amr22\AppData\Roaming\Adobe\After Effects\26.5\` |
| Node | v26.4.0 |
| FFmpeg | `ffmpeg` / `ffprobe` present on PATH |
| Test project | `D:\Graphic Design\AEJiuce\Analog Glitch\1\Analog Glitch 16.aep`, comp `Analog Glitch 16`, 3840×2160 |
| Test comp (JSX-generated) | `DirectComp` 640×360 @ 30 fps |
| Scratch dir | `C:\Users\amr22\AppData\Local\hermes\cache\scratch\aerender_test\` |

**Shell note (important for reproducing):** the terminal is git-bash/MSYS. Paths containing `\1\` or similar get mangled by MSYS path conversion. **Always pass native Windows paths with forward slashes (`C:/Users/...`) or quoted backslash literals (`'C:\Users\...'`), and never a bare `$VARIABLE` holding a backslash path.** Several early "Path is not valid" results in this investigation were caused by this, not by AE.

---

## 2. The AE 26.5 command-line truth table

Every row below is an executed command with its real output.

### 2.1 `aerender.exe` vs. JSX — the decisive fact

| # | Command | Result |
|---|---|---|
| A1 | `aerender -project <aep> -comp X -output out.avi -s 1 -e 1 -RStemplate "Best Settings" -OMtemplate "Lossless" -close DO_NOT_SAVE_CHANGES` | ✅ **24,898,644 bytes AVI**, real `PROGRESS:` lines on **stdout** |
| A2 | `aerender -project <jsx> -comp DirectComp …` | ❌ `aerender ERROR: No comp was found with the given name.` — **the JSX never ran** |
| A3 | `aerender -project <jsx>` (no `-comp`) | ❌ Nothing ran. `WARNING: -RStemplate argument ignored since no -comp or -rqindex provided.` (same for `-OMtemplate`, `-output`, `-s/-e`) |
| A4 | `aerender -r <jsx>` | ❌ `aerender SYNTAX ERROR: Illegal argument flag: -r` |
| A5 | `AfterFX.exe -noui -r <jsx>` | ✅ **Script executed** — comp built, queued, rendered → `direct_out.avi` (20,744,400 bytes) |
| A6 | `AfterFX.exe -r <jsx>` (no `-noui`) | ⚠️ Works, but opens a **full GUI window** per invocation |

**Conclusion (load-bearing):** `aerender.exe` **cannot execute JSX scripts**. It only opens `.aep` project files. `AfterFX.exe -noui -r <jsx>` is the **only** way to run a script. These are two different engines and the backend needs both.

> Note: `ae_render_pipeline.py:36` contains the comment `# -project : .aep or .jsx file`. That is **wrong for AE 26.5** and is the root cause of defect D3.

### 2.2 Templates

| # | Command | Result |
|---|---|---|
| B1 | `-RStemplate "Best Settings" -OMtemplate "Lossless"` | ✅ 24.9 MB AVI |
| B2 | `-RStemplate "Best Render Settings"` | ❌ `aerender ERROR: No render settings template was found with the given name.` |
| B3 | `-OMtemplate "H.264"` | ❌ `aerender ERROR: No output module template was found with the given name.` |
| B4 | `-OMtemplate "PNG"` | ❌ same error |
| B5 | `-RStemplate "Best Settings" -OMtemplate "H.264 - Match Render Settings - 15 Mbps"` | ✅ **`h264.mp4`, 66,022 bytes, `codec_name=h264`, 3840×2160, +aac`** |
| B6 | `-OMtemplate "Multi-Machine Sequence"` | ⚠️ Emits a numbered sequence; **0-byte output unless `-output` is a `frames[####].ext` pattern** |

### 2.3 Flags that do not work

| # | Flag | Result |
|---|---|---|
| C1 | `aerender … -noui` | ❌ `aerender ERROR: Illegal argument flag: noui` — aerender is already headless; this flag is for `AfterFX.exe` only |
| C2 | `aerender … -port localhost:19999` | ❌ **Silently kills the render.** Verified with a real Python socket listener: **no connection ever arrived**, and **no output file was produced** (control run without `-port` on the identical project/comp/templates produced 24.9 MB). **Do not pass `-port` to aerender.** |

### 2.4 Progress reporting

aerender writes progress to **stdout**, not to a socket. Verbatim from the control run:

```
PROGRESS:  0:00:00:01 (1): 1 Seconds
PROGRESS:  11/12/2026 1:17:22 PM: Finished composition "Analog Glitch 16".
PROGRESS:  Total Time Elapsed: 2 Seconds
```

`ae_render_pipeline.py` already has `_parse_progress_line()` (line ~446) and a stdout reader thread that calls it — **this mechanism works and should be kept.** The `-port` socket path (lines ~581–615) is dead weight and actively harmful.

---

## 3. Real template inventory (read from the live prefs)

Source: `C:\Users\amr22\AppData\Roaming\Adobe\After Effects\26.5\` — `Adobe After Effects 26.5 Prefs*.txt`, grepped for each candidate name.

**Render Settings templates (exist)**
- `Best Settings` ✅
- `Current Settings` ✅
- `Draft Settings` ✅
- `Multi-Machine Settings` ✅

**Output Module templates (exist)**
- `Lossless` ✅
- `Lossless with Alpha` ✅
- `H.264 - Match Render Settings - 5 Mbps` ✅ (prefs file literally contains a double space: `-  5 Mbps`)
- `H.264 - Match Render Settings - 15 Mbps` ✅
- `H.264 - Match Render Settings - 40 Mbps` ✅
- `Multi-Machine Sequence` ✅
- `Photoshop` ✅

**Do NOT exist** (verified by `grep -rlF` returning no matches, and/or by aerender erroring):
`Best Render Settings`, `Main Render Queue`, `Main Queue`, `Medium Resolution`, `Draft Quality`, `QuickTime`, `PNG Sequence`, `JPEG Sequence`, `TIFF Sequence`, bare `H.264`, bare `PNG`.

> **Caveat:** template names are **machine- and prefs-dependent**. Never hardcode them as the only option — probe at runtime (see §6.3) and fall back gracefully.

---

## 4. Architecture decision: two engines, one abstraction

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

**Recommended render flow (two-phase):**

```
POST /api/ae/render/execute
  { timeline | project, output_template, render_template, frame_range }
    │
    ├─ 1. validate templates against the probed inventory      → 400 on unknown
    ├─ 2. AeJobStore.create()                                  → job_id
    ├─ 3. build_jsx_from_timeline() → <jobs>/<id>/build.jsx
    ├─ 4. AfterFX.exe -noui -r build.jsx   → writes <id>.aep   (Engine B)
    ├─ 5. aerender -project <id>.aep -comp <name> -output out.mp4
    │        -s <1-based> -e <1-based>
    │        -RStemplate "Best Settings"
    │        -OMtemplate "H.264 - Match Render Settings - 15 Mbps"
    │        -close DO_NOT_SAVE_CHANGES                        (Engine A)
    ├─ 6. stream stdout → parse PROGRESS → job.progress
    ├─ 7. ffprobe → { codec, width, height, duration, bitrate }
    └─ 8. GET /api/ae/render/status/<id>                        (poll)
```

**Why two phases:** JSX generation and rendering are different failure domains. Separating them means a malformed timeline fails at step 3 in milliseconds without booting AE, and a render failure at step 5 carries aerender's own error text. It also lets the same generated `.aep` be re-rendered at 5 / 15 / 40 Mbps without re-running JSX.

**Why not skip aerender:** `AfterFX.exe -r` boots the entire application per render (~8–15 s). `aerender` boots lean and supports `-s/-e/-i` natively, so a 10-second reel renders in ~1–2 s once the project exists.

### 4.1 Reel preset mapping (default for this user's deliverables)

| Deliverable | RS template | OM template | Output |
|---|---|---|---|
| Master / mezzanine | `Best Settings` | `Lossless` | `.avi` (QuickTime) |
| **Reel / social MP4 (default)** | `Best Settings` | `H.264 - Match Render Settings - 15 Mbps` | `.mp4` h264 + aac |
| Low-bandwidth preview | `Best Settings` | `H.264 - Match Render Settings - 5 Mbps` | `.mp4` |
| Max quality | `Best Settings` | `H.264 - Match Render Settings - 40 Mbps` | `.mp4` |
| Alpha / overlay plate | `Best Settings` | `Lossless with Alpha` | `.mov` |
| Frame sequence | `Best Settings` | `Multi-Machine Sequence` | numbered sequence (requires `-output` pattern) |

---

## 5. Current codebase state and confirmed defects

Modules:

| File | Lines | Role |
|---|---|---|
| `backend/ae_integration.py` | ~1,669 | Flask blueprint — `/api/ae/*` routes, JSX builders, render queue, effects/shaders/ML catalogues |
| `backend/ae_render_pipeline.py` | ~810 | `build_jsx_from_timeline()`, `render_with_ae()`, CLI builders |
| `backend/ae_ppro_mcp.py` | ~500 | stdio JSON-RPC bridge to the `ae-ppro-mcp` Node server |
| `frontend/src/api/aeApi.ts` | 402 | typed client for all of the above |

Framework: **Flask** (`@app.route(...)` inside `ae_integration.py`).

### D1 — Template defaults are invented names (blocks every render)

`ae_integration.py:441-442`, `:559-560`, `:571-572`, `:627-628` and `ae_render_pipeline.py:160-161`, `:488-489` all default to:

```python
output_module_template = "Best Render Settings"   # ← not a real template (it's in the RS slot anyway)
render_template        = "Main Render Queue"      # ← not a real template
```

Also `ae_integration.py:588` (`_build_aerender_cli`): `rs_template="Best Render Settings"`.

Verified consequence: `aerender ERROR: No render settings template was found with the given name.`

### D2 — Parameter names are semantically swapped

`output_module_template` is passed to `-RStemplate`, and `render_template` to `-OMtemplate`.

`ae_render_pipeline.py:558-561`:
```python
    cmd += ["-RStemplate", output_module_template]
    cmd += ["-OMtemplate", render_template]
```

The mapping is only accidentally correct **because both values are wrong**. Any caller that passes by name silently swaps render settings with output module.

### D3 — JSX handed to `-project`

`ae_render_pipeline.py:542-543`:
```python
    cmd = [str(AE_AERENDER)]
    cmd += ["-project", str(jsx_path)]   # aerender treats .jsx as a script
```
The comment is false (see §2.1, tests A2–A4). `aerender` only opens `.aep`. **`/api/ae/render/execute` cannot work as written.**

### D4 — `-port` silently kills every render

`ae_render_pipeline.py:581-593` always appends:
```python
        cmd += ["-port", f"localhost:{port}"]
```
Verified: this produces **no output file and no error** (§2.3, C2). The socket accept then times out after 5 s (`client_sock = None`), so progress is also lost. **This alone breaks `render_with_ae()` end to end.**

### D5 — `/api/ae/render/templates` raises `NameError`

`ae_integration.py:834`:
```python
    @app.route("/api/ae/render/templates", methods=["GET"])
    def render_templates():
        """Return available AE render/output module templates."""
        return list_project_templates()
```
There is no `list_project_templates`; the only definition is `list_project_templates_ae` (`:639`). → **HTTP 500.**

### D6 — Template catalogue is fabricated

`ae_integration.py:643-650`:
```python
            rs_templates = [
                "Main Render Queue", "Best Render Settings", "Medium Resolution",
                "Draft Quality", "Lossless",
            ]
            om_templates = [
                "Lossless", "Main Queue", "H.264", "QuickTime",
                "PNG Sequence", "JPEG Sequence",
            ]
```
Of these 11 names, **8 do not exist** on this machine (see §3). Any UI dropdown fed by `/api/ae/project/templates` will produce guaranteed render failures.

### D7 — `ae-ppro-mcp` spawns AE without `-noui`

`…/_Projects/ae-ppro-mcp/dist/index.js` contains:
```js
const child = spawn(exe, ["-r", normalizePath(scriptPath)], {
```
Every MCP tool call opens a full After Effects GUI window. A patched scratch copy is already built and verified at:
`C:\Users\amr22\AppData\Local\hermes\cache\scratch\ae_mcp_patched\dist\index.js`
with the line changed to:
```js
const child = spawn(exe, ["-noui", "-r", normalizePath(scriptPath)], {
```

### D8 — `-close SAVE_CHANGES` on a JSX "project"

`ae_render_pipeline.py:570`: `cmd += ["-close", "SAVE_CHANGES"]`. Harmless for `.aep` renders that already exist, but it will attempt to write back to whatever `-project` points at. Use `DO_NOT_SAVE_CHANGES` for generated projects.

### D9 — `-log` uses a relative path

`ae_render_pipeline.py:566`: `log_path = jsx_path.parent / f"render_{timestamp}.log"`. Works because `cwd` is set to the JSX dir, but it litters the job dir and can collide on fast successive renders. Make it absolute under the job dir.

### Defect summary

| # | Severity | Symptom |
|---|---|---|
| D4 `-port` | **Critical** | render produces nothing |
| D1/D2 templates | **Critical** | `No render settings template was found` |
| D3 JSX→`-project` | **Critical** | `No comp was found` / script never runs |
| D5 NameError | **High** | HTTP 500 on `/api/ae/render/templates` |
| D6 fabricated list | **High** | UI offers templates that cannot work |
| D7 no `-noui` | **Medium** | GUI window per MCP call |
| D8/D9 | **Low** | write-back / log hygiene |

---

## 6. Implementation plan

### Phase 0 — Repair the render path (mechanical, highest value)

**0.1 Create a single source of truth for templates.** Add to `ae_render_pipeline.py`:

```python
RS_TEMPLATES = ["Best Settings", "Current Settings", "Draft Settings", "Multi-Machine Settings"]
OM_TEMPLATES = [
    "Lossless",
    "Lossless with Alpha",
    "H.264 - Match Render Settings - 5 Mbps",
    "H.264 - Match Render Settings - 15 Mbps",
    "H.264 - Match Render Settings - 40 Mbps",
    "Multi-Machine Sequence",
    "Photoshop",
]
DEFAULT_RS = "Best Settings"
DEFAULT_OM = "H.264 - Match Render Settings - 15 Mbps"
```

Import and use these in `ae_integration.py` (do not duplicate literals).

**0.2 Un-swap the parameter names.** In `ae_integration.py` and `ae_render_pipeline.py`, make:
- `render_settings_template` → `-RStemplate`
- `output_module_template` → `-OMtemplate`

Update `frontend/src/api/aeApi.ts` to match. Keep old names as deprecated aliases if the frontend ships in lockstep is not guaranteed.

**0.3 Remove `-port`.** Delete the socket block in `render_with_ae()` (`ae_render_pipeline.py:581-615`) and rely on the existing stdout `PROGRESS:` parsing (`_parse_progress_line`, already wired to `on_progress`).

**0.4 Fix the JSX/`-project` mismatch.** Split into two steps:
```python
# Engine B — generate the project
jsx_cmd = [str(AE_AFTERFX), "-noui", "-r", str(jsx_path)]
# Engine A — render it
render_cmd = [str(AE_AERENDER), "-project", str(project_path), "-comp", comp_name,
              "-output", str(output_path), "-s", str(start_frame + 1),
              "-e", str(end_frame + 1), "-RStemplate", rs, "-OMtemplate", om,
              "-close", "DO_NOT_SAVE_CHANGES"]
```

**0.5 Fix `/api/ae/render/templates`** → `return list_project_templates_ae()`.

**0.6 Replace the fabricated template lists** with `RS_TEMPLATES` / `OM_TEMPLATES`, and add a `source` field (`"probed" | "fallback"`) so the UI can label them.

**0.7 Patch `ae-ppro-mcp`** with the `-noui` change (§D7), or have the backend pass `-noui` itself if it spawns the server.

### Phase 1 — Job store + progress

**1.1 `AeJobStore`** — SQLite (or JSON if the repo avoids SQLite) with columns:
`id, status, progress, comp_name, output_path, log_path, error, probe_json, created_at, updated_at`.
Status enum: `queued | running | done | failed`.

**1.2 Progress streaming.** Parse aerender stdout lines:
- `PROGRESS:  HH:MM:SS:FF (n): X Seconds` → percent
- `PROGRESS:  <date>: Finished composition "NAME".` → done
- `aerender ERROR: …` → failed, capture the message
- `PROGRESS:  Total Time Elapsed: N Seconds` → finalize

**1.3 Probe.** On completion run `ffprobe -v quiet -print_format json -show_format -show_streams <output>` and store the result. Expose via `GET /api/ae/render/status/<id>`.

### Phase 2 — Timeline → comp generation

Harden `build_jsx_from_timeline()` against known AE 26.5 ExtendScript constraints (already documented in project memory):
- `addCompItem` is unavailable → nest comps via `addSolid()` + `replaceSource()`, then rename the layer to the comp name.
- Build shape layers inside the `'ADBE Vectors Group'`.
- Set keyframes **before** trimming.
- Position layers with `inPoint=0`, `outPoint=dur`, `startTime=t0` — set `startTime` **after** `inPoint`, or the offset is doubled.
- Avoid reserved words (`new`, `short`, `isComp`) — they raise `SyntaxError`.
- Keep each JSX batch small; long scripts time out and AE's "second script running" dialog blocks.

Add the reel preset: **1080×1920**, safe-zone guides, caption track binding.

### Phase 3 — Frontend

- Render queue panel: job list, live progress bar, log tail, preview thumbnail from `ffprobe`.
- Template dropdowns fed by the corrected `/api/ae/project/templates`, with probed-vs-fallback labelling.

### 6.3 Runtime template probing (do not hardcode blindly)

Because template names are prefs-dependent, probe on first use:

```
AfterFX.exe -noui -r probe.jsx
```
where `probe.jsx` writes `app.project.renderQueue.items[1].outputModule(1).templates` and the RS templates to a JSON file. Cache the result for the session; fall back to `RS_TEMPLATES` / `OM_TEMPLATES` if the probe fails, and label the source in the API response.

---

## 7. Risks and pitfalls

| Risk | Mitigation |
|---|---|
| Concurrent renders corrupt AE's single prefs file | Serialize all AE launches through the job store — never two processes |
| AE licence / first-run dialogs block headless | Pre-activate AE once interactively; always pass `-close DO_NOT_SAVE_CHANGES` |
| Project version mismatch (`must be converted from version 13.5`) | Informational only — AE converts in memory, original untouched |
| `Multi-Machine Sequence` → 0-byte output | Only use with an `-output` pattern; never a reel preset |
| JSX `SyntaxError` on reserved words | Documented in project memory; keep the generator conservative |
| Long JSX scripts time out | One job = one small script |
| `-port` on aerender | **Never pass it** — silently kills the render |
| `-noui` on aerender | **Never pass it** — illegal flag |
| MSYS path mangling in git-bash | Use `C:/…` forward-slash or quoted `'C:\…'` literals; never bare `$VAR` with backslashes |
| `-OMtemplate` names with double spaces | Copy names verbatim from the prefs grep, do not normalise whitespace |

---

## 8. Evidence index

All artifacts under `C:\Users\amr22\AppData\Local\hermes\cache\scratch\aerender_test\`:

| Artifact | What it proves |
|---|---|
| `ctrl.avi` (24,898,644 B) | Baseline render works **without** `-port`; real `PROGRESS:` on stdout |
| `h264.mp4` (66,022 B) | Direct H.264 via `-OMtemplate "H.264 - Match Render Settings - 15 Mbps"` |
| `direct.jsx` / `direct_out.avi` (20,744,400 B) | `AfterFX.exe -noui -r <jsx>` builds + renders a comp from scratch |
| `jsxp.log` / `jsxp2.log` / `r3.log` | `aerender` cannot run JSX (A2, A3, A4) |
| `porttest.py` output | `-port` produces no file and no socket connection |
| `t1.log`, `t2.log`, `t3.log`, `t4.log` | Template name acceptance / rejection |
| `…/scratch/ae_mcp_patched/dist/index.js` | Patched MCP server with `-noui` |
| `…/AppData/Roaming/Adobe/After Effects/26.5/*Prefs*.txt` | Authoritative template inventory |

---

## 9. Immediate next action

**Phase 0 is six small edits and turns a render path that currently always fails into one that works.** It requires no new architecture and no dependency changes. Recommended order: **0.3 → 0.1 → 0.2 → 0.4 → 0.5 → 0.6 → 0.7** (fix the silent killer first, then the template names, then the JSX mismatch).

After Phase 0, verify end-to-end with the exact command from §2.1 row A1 plus the H.264 OM template from row B5.
