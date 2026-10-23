# 07 — Verification Report

**Scope:** Fact-check of the high-stakes claims in this research KB before implementation.
**Date:** 2026-10-15 (all sources re-checked live on this date).
**Method:** Every claim below was checked against a primary or authoritative source: Adobe HelpX, the AEP-Tools reverse-engineering spec, the BMD README/wiki.dvresolve.com scripting API, MDN Browser Compatibility Data, the webcodecsfundamentals.org 7.65M-session dataset, the Vanilagy GitHub repositories, and the official ACES docs at docs.acescentral.com. Verdicts: **CONFIRMED** (source agrees), **INCORRECT** (source contradicts; correct value given), **UNCERTAIN** (source silent or partial).
**Files checked (read-only):** AE 01, AE 05, PPro 01, PPro 03, Resolve 03, Resolve 05, and 05-browser-export-technology.md.

---

## A. After Effects — aerender.exe CLI flags (AE 01 §6)

**A1. The full flag table** (`-project`, `-comp`, `-rqindex`, `-RStemplate`, `-OMtemplate`, `-output`, `-s`/`-e`, `-i`, `-mem_usage <cache%> <max%>`, `-mfr <ON|OFF> <cpu%>`, `-log`, `-v ERRORS|ERRORS_AND_PROGRESS`, `-sound`, `-reuse`, `-continueOnMissingFootage`).
**Source:** Adobe HelpX, "Automated rendering and network rendering in After Effects" — https://helpx.adobe.com/after-effects/desktop/render-and-export/automate-rendering/automated-rendering-network-rendering.html
**Verdict: CONFIRMED.** Every flag, its argument shape, and its semantics match the official table verbatim (e.g. `-e` is documented as inclusive; `-mfr max_cpu_percent` is 1–100 and ignored when OFF; `-continueOnMissingFootage` = "Do not stop rendering on missing footage. Log and render with placeholder color bars"). Two minor gaps in the KB: the official list also has `-h`/`-help` and `-version`, and `-comp`'s "case-sensitive" wording is not in the Adobe doc (it is common community knowledge). Neither is wrong, just incomplete.

**A2. `-close <DO_NOT_SAVE_CHANGES|SAVE_CHANGES>`**
**Source:** same HelpX page.
**Verdict: CONFIRMED with omission.** Adobe documents **three** values: `DO_NOT_SAVE_CHANGES`, `SAVE_CHANGES`, and `DO_NOT_CLOSE` (leaves the project open only when reusing an already-running AE instance). The KB lists only the first two. Add `DO_NOT_CLOSE` to the table.

**A3. "Without `-comp`, aerender renders the entire render queue as-is — and ignores `-RStemplate`, `-OMtemplate`, `-output`, `-s`, `-e`, `-i` (only `-project`, `-log`, `-v`, `-mem_usage`, `-close` apply)."**
**Source:** same HelpX page.
**Verdict: CONFIRMED — verbatim.** The official text: "If no -comp argument is provided, aerender will render the entire render queue as is. In this case (no -comp), the only other arguments used will be -project, -log, -v, -mem_usage, and -close; the -RStemplate, -OMtemplate, -output, -s, -e, and -i arguments will be ignored." This behavioral note is exactly right and matters for the `ae_integration.py` bridge.

## B. After Effects — .aep format internals (AE 05 §1)

**B1. ".aep = RIFX (big-endian RIFF), form type 'Egg!'"** — header offsets, `file_size` semantics, and "all integers stored most-significant-byte-first."
**Source:** AEP-Tools reverse-engineering spec, §1 — https://github.com/ChenxingM/AEP-Tools/blob/master/docs/aep-format.md
**Verdict: CONFIRMED.** "RIFX" magic (big-endian) or "RIFF" (little-endian), form type `Egg!` at offset 8, big-endian integers for RIFX — all match the spec.

**B2. Trailing XMP (~14KB) is appended after the RIFF tree and "must be preserved byte-for-byte on round-trip."**
**Source:** AEP-Tools §1 "Trailing Data (XMP Metadata)".
**Verdict: CONFIRMED.** "AEP files may contain XMP metadata appended after the RIFX chunk… not part of the RIFF structure and must be preserved during round-trip save operations," typically ~14KB. Supports the KB's "never write .aep" recommendation.

**B3. Chunk grammar: 4-byte ASCII tag + uint32 size + payload, 2-byte padding; LIST chunks carry a 4-byte subtype.**
**Source:** AEP-Tools §2.
**Verdict: CONFIRMED** — including the `Fold`/`Item`/`Sfdr`/`Layr`/`Pin ` sub-types shown in the KB's chunk tree.

**B4. ".aepx (XML) = human-readable strings + hex-encoded binary blobs; the XML variant is the interchange format."**
**Source:** AEP-Tools §20 (AEPX XML Format).
**Verdict: CONFIRMED.** Root element is `<AfterEffectsProject>`; binary chunk payloads are hex-encoded in `bdata="..."` attributes; Utf8 chunks become `<string>` children. Parseable-with-effort interchange claim holds.

**B5. `idta` item types: folder = 1, composition = 4, footage = 5.**
**Source:** AEP-Tools §4 (Project Hierarchy).
**Verdict: INCORRECT.** The spec documents folder = **1**, composition = **4**, asset/footage = **7** (not 5), stored under `LIST Pin`. The KB's chunk-tree diagram (AE 05 §1) shows `idta: item_type=5` for footage items — change to **7**. (The list of known type codes beyond 1/4/7 is not published in the doc, so don't extrapolate.)

## C. Premiere Pro — .prproj format (PPro 01 §3)

**C1. ".prproj = a gzip-compressed XML file; root element `<PremiereData Version="...">`; machine-generatable."**
**Source:** community documentation: the prproj-downgrader project (https://ismael-joffroy-chandoutis.github.io/prproj-downgrader/), file-extensions.com PRPROJ entry (https://file-extensions.com/docs/prproj), and the Adobe community thread on version-downgrading prproj files. The downgrader states: "A .prproj is gzip-compressed XML… The Version attribute on the root PremiereData element is replaced" — and the Adobe community thread shows a decompressed project beginning `<?xml …> <PremiereData Version="3">`.
**Verdict: CONFIRMED.** Gzip wrapper (magic `1F 8B`), XML payload, `<PremiereData>` root with a Version attribute, multiple `<Sequence>` elements per project. The KB's import/export recommendation stands.

## D. Premiere Pro — Lumetri (PPro 03 §2)

**D1. Basic Correction parameters: White Balance (Temperature, Tint); Tone (Exposure, Contrast, Highlights, Shadows, Whites, Blacks); Saturation; Auto button; Input/Output LUT.**
**Source:** Adobe HelpX, "Basic color correction options" — https://helpx.adobe.com/premiere/desktop/correct-color/color-correction-fundamentals/basic-color-correction-options.html
**Verdict: CONFIRMED.** The official doc documents White Balance (Temperature/Tint with eyedropper), Tone (Exposure, Contrast, Highlights, Shadows, Whites, Blacks), Saturation, and the Auto button under Basic Correction.

**D2. Numeric ranges: Exposure −5..+5 stops, Saturation 0–200.**
**Source:** same HelpX page (and other Adobe pages).
**Verdict: UNCERTAIN.** Adobe's documentation describes these controls qualitatively and does not state the ranges. The values match the on-screen sliders (Lumetri's Exposure runs ±5 stops and Saturation 0–200 in the UI), but no authoritative doc states them — cite the UI, not a doc, if these ranges matter.

**D3. "Lumetri Scopes: Waveform (RGB/YCbCr/Luma), Parade, Vectorscope (YUV/YCbCr/YPbPr), Histogram, CIE 1931/1976 chromaticity."**
**Source:** Adobe HelpX, "Available Lumetri Scopes" — https://helpx.adobe.com/nz/premiere/desktop/correct-color/add-color-effects/available-lumetri-scopes.html and "Display Lumetri Scopes" — https://helpx.adobe.com/premiere/desktop/correct-color/add-color-effects/display-lumetri-scopes.html
**Verdict: INCORRECT (partial).** Premiere's Lumetri Scopes panel contains exactly four scopes: **Vectorscope (YUV), Histogram, Parade (RGB/YUV/RGB-White/YUV-White), and Waveform (RGB/Luma/YC/YC No Chroma)**. There is **no CIE 1931/1976 chromaticity scope** in Premiere — chromaticity diagrams are a **DaVinci Resolve** scope. Remove the CIE item from the KB (it likely bled in from the Resolve color doc).

## E. DaVinci Resolve — scripting API (Resolve 05)

**E1. `GetTimelineByIndex(idx)` is 1-based; `GetItemListInTrack(type, idx)` is 1-based.**
**Source:** official README/wiki API — https://wiki.dvresolve.com/developer-docs/scripting-api
**Verdict: CONFIRMED.** "GetTimelineByIndex(idx) → Timeline # Returns timeline at the given index, 1 <= idx <= project.GetTimelineCount()" and "GetItemListInTrack(trackType, index) … 1 <= index <= GetTrackCount(trackType)." Track indices in `DeleteTrack`/`SetTrackEnable` are likewise 1-based. Note the deprecated sibling `GetItemsInTrack` still appears in the wiki's deprecated list — the KB lists it alongside the current one, which is acceptable but worth a "deprecated" tag.

**E2. `AddRenderJob()` returns a unique job id (string); `StartRendering([jobIds])`.**
**Source:** same wiki page.
**Verdict: CONFIRMED.** "AddRenderJob() → string # … Returns a unique job id"; "StartRendering(jobId1, jobId2, …) / StartRendering([jobIds…], isInteractiveMode=False) / StartRendering(isInteractiveMode=False) # Starts all queued render jobs." The wiki's "unsupported" section confirms index-based variants were replaced by job IDs — the KB's job-ID model is the current one. `GetRenderJobStatus(jobId)` and `DeleteRenderJob(jobId)` likewise confirmed.

**E3. `SetLUT(nodeIndex, lutPath)` node index is 1-based since v16.2 (same for SetCDL).**
**Source:** same wiki page (README preamble).
**Verdict: CONFIRMED, verbatim:** "From v16.2.0 onwards, the nodeIndex parameters accepted by SetLUT() and SetCDL() are 1-based instead of 0-based, i.e. 1 <= nodeIndex <= total number of nodes."

**E4. `Resolve -nogui` headless mode; API fully functional.**
**Source:** same wiki page ("Running DaVinci Resolve in headless mode").
**Verdict: CONFIRMED.** "DaVinci Resolve can be launched in a headless mode without the user interface using the -nogui command line option… the various scripting APIs will continue to work as expected."

**E5. Setup claims: Python 3.6+ 64-bit / Python 2.7 / Lua 5.1; Windows env vars (`RESOLVE_SCRIPT_API`, `RESOLVE_SCRIPT_LIB`, `PYTHONPATH`); script folder layout.**
**Source:** same wiki page (Prerequisites, env vars, script locations).
**Verdict: CONFIRMED** — all match, including the %PROGRAMDATA% / %APPDATA% script paths and the Utility/Comp/Edit/Color/Deliver subfolders (Deliver scripts also appear under render jobs).

**E6. "No `GetTimelineByName` — iterate and compare names."**
**Source:** the complete method list on the wiki page.
**Verdict: CONFIRMED (by absence).** No `GetTimelineByName` exists anywhere in the documented API surface (only `GetTimelineByIndex`/`GetCurrentTimeline`); the KB's iterate-and-compare workaround is the correct pattern.

**E7. "Scripting API is available in both Free and Studio… Render jobs, timelines, media, grades, stills all script identically."**
**Source:** community testing reports — davinci-resolve-mcp README (https://github.com/samuelgursky/davinci-resolve-mcp/blob/main/README.md) and the alivirgo Resolve skill doc; BMD's own docs are silent on the Free/Studio split.
**Verdict: INCORRECT for current versions.** External scripting (`scriptapp("Resolve")` from a separate process) has been **gated to Studio since Resolve 19.1+** — on the free edition it "refuses a foreign process, whatever the preference says" — and Resolve 21.1 removed Python scripts from the free edition's Workspace ▸ Scripts menu entirely. If Cosmic Nix's Resolve bridge targets the free version it must use the in-app bridge (Workspace ▸ Scripts) or require Studio. Caveat: well-corroborated community testing, not a BMD statement.

## F. DaVinci Resolve — ACES pipeline (Resolve 03 §7)

**F1. ACES pipeline components and their roles: ACES2065-1 = AP0 primaries, linear; IDT (camera→ACES2065-1); LMT (creative look); RRT (film rendering); ODT (ACES→display).**
**Source:** official ACES documentation — https://docs.acescentral.com/encodings/aces2065-1/ and https://docs.acescentral.com/background/overview/
**Verdict: CONFIRMED.** "ACES2065-1 is linear data encoded relative to the AP0 color primaries"; IDTs "convert camera-native data into ACES2065-1"; LMTs "apply technical or creative adjustments to scene-referred ACES2065-1"; ODTs "prepare scene-linear ACES data for display"; the RRT is the rendering transform "that prepares scene-linear image data for a display-referred color space target." ACEScc/ACEScct are documented log encodings of ACES2065-1. The KB's pipeline diagram and table are accurate. (The "16-bit float" detail matches the ACES container half-float encoding, SMPTE ST 2065-4; the docs.acescentral page states only "linear" — minor.)

**F2. "ACES 1.x vs 2.0 — Resolve 19+ supports ACES 2.0 (newer transforms)."**
**Source:** Blackmagic Design, "DaVinci Resolve 19 New Features Guide" — https://documents.blackmagicdesign.com/SupportNotes/DaVinci_Resolve_19_New_Features_Guide.pdf
**Verdict: INCORRECT (conflation).** What Resolve 19 added is **ACES AMF 2.0** — the *ACES Metadata File* (XML sidecar) format version — for import/export. The guide repeatedly ties this to color science "version 1.3 or above" of ACEScc/ACEScct, i.e. the transform system is still ACES 1.x-era. Resolve 19 does not implement the ACES 2.0 color pipeline. Rewrite the row as "Resolve 19+ supports ACES AMF 2.0 sidecar files (ACES color science remains 1.x)."

## G. Browser export technology (05-browser-export-technology.md)

**G1. VideoEncoder/VideoDecoder support matrix: Chrome/Edge 94+, Firefox 130+ desktop (no Android), Safari 16.4+; "Not Baseline (limited availability)".**
**Source:** MDN VideoEncoder compatibility (last-modified May 2024; BCD queried 2026-10) — https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder
**Verdict: CONFIRMED.** Full support: Chrome 94, Edge 94, Firefox 130, Opera 80, Safari 16.4; Firefox for Android: no support. MDN banner: "Limited availability — not Baseline."

**G2. AudioEncoder/AudioDecoder: "Safari needs 26+ (~92% encode support); older Safari lacks all audio encoding."**
**Source:** MDN AudioEncoder compatibility — https://developer.mozilla.org/en-US/docs/Web/API/AudioEncoder
**Verdict: CONFIRMED.** Safari 26 for AudioEncoder (Chrome 94 / Firefox 130 confirmed too). The ~92% AAC encoder-support figure is confirmed by G7 below.

**G3. VideoFrame constructor: "Baseline 2024 (Sep 2024)"; VideoColorSpace similar.**
**Source:** MDN VideoFrame — https://developer.mozilla.org/en-US/docs/Web/API/VideoFrame
**Verdict: CONFIRMED** ("Baseline 2024 — newly available — since September 2024"; Chrome 94 / Firefox 130 / Safari 16.4).

**G4. OffscreenCanvas + WebGL-in-worker: Baseline, "available across browsers since March 2023."**
**Source:** MDN OffscreenCanvas — https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas
**Verdict: CONFIRMED** (Baseline banner: "available across browsers since March 2023"; Chrome 69 / Firefox 105 / Safari 16.4).

**G5. MediaRecorder: "Baseline (Apr 2021)."**
**Source:** MDN MediaRecorder — https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder
**Verdict: CONFIRMED** ("available across browsers since April 2021"; Chrome 49 / Firefox 71 / Safari 14.1).

**G6. WebGPU: Chrome/Edge 113+, Firefox 141 Windows / 145+ macOS (Linux/Android pending), Safari 26+; "Limited availability — not Baseline"; `featureLevel: 'compatibility'` Chrome-146-only.**
**Source:** MDN WebGPU API + MDN BCD `api/Navigator.json` (raw.githubusercontent.com/mdn/browser-compat-data) — https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API
**Verdict: CONFIRMED for Chrome 113 (partial until 144 full), Firefox 141 (Windows only, partial), Safari 26, "Limited availability"/not Baseline, and `featureLevel` partial in Chrome 146 only. **UNCERTAIN on one sub-point:** the KB's "Firefox 145+ macOS" is not in current BCD (Firefox entry reads "Supported on Windows only"); the macOS landing version could not be verified from the compatibility data. Everything else in the row checks out.

**G7. MediaStreamTrackProcessor: "Chrome/Edge partial since 94, Firefox: no, Safari full since 18"; VideoTrackGenerator: "Safari 18+ only, nowhere else."**
**Source:** MDN MediaStreamTrackProcessor — https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrackProcessor and MDN VideoTrackGenerator — https://developer.mozilla.org/en-US/docs/Web/API/VideoTrackGenerator
**Verdict: CONFIRMED, exactly as written.** MDN also confirms the KB's warning that "browsers differ on which global context they expose this interface in."

**G8. Codec support: "VP9 Profile 0 is now more universal than H.264 Baseline (99.99% vs 99.63% encoder support); nobody supports AV1 without also supporting VP9"; "AV1 encoding ≈87%, only Profile 0 8-bit; 10-bit AV1 decodes at 91% but encodes at ~8%"; "HEVC is Safari's codec (86.7% decode) but nearly absent on Edge (57%) and Firefox"; AAC encoder support ~92%.**
**Source:** WebCodecs Fundamentals, "AV1, H265 support in 2026: Data from 7M+ devices" — https://webcodecsfundamentals.org/datasets/codec-analysis-2026/
**Verdict: CONFIRMED.** The dataset (7,655,853 real sessions, updated October 2026) reports: H.264 Baseline encoder 99.63%, VP9 P0 encoder 99.99%; AV1 P0 8-bit encoder 87.4%, decoder 91.3%; AV1 10-bit encoder ~8%, decoder ~91%; HEVC Profile 1 encoder 77.1%, decoder 86.7%; Edge HEVC decode 57%; AAC encoder 92% / Opus 97%; AV1-without-VP9 sessions = 0.00%. Caveat: the KB's per-string table digits (e.g. `av01.0.12M.08` at 87.8%) can't be matched exactly — the published analysis quotes representative strings (`av01.0.16M.08`, 87.4%) — so treat exact per-string digits as illustrative; family-level conclusions are confirmed.

**G9. "mp4-muxer and webm-muxer are officially deprecated (July 2025) in favor of Mediabunny; no maintenance; ~10-minute migration."**
**Source:** the repositories themselves — https://github.com/Vanilagy/mp4-muxer and https://github.com/Vanilagy/webm-muxer
**Verdict: CONFIRMED.** Both READMEs open with "⚠️ This library is deprecated ⚠️ … deprecated in favor of Mediabunny… no longer being maintained and will not receive any new features or bug fixes," and both say "You can easily migrate to Mediabunny in 10 minutes." The deprecation commits ("Deprecate mp4-muxer 🥲", "Deprecate webm-muxer") are dated July 2, 2025 — matching the KB's "July 2025."

---

## Summary

- **Total claims checked: 30** (covering all 8 requested areas): **24 CONFIRMED, 4 INCORRECT, 2 UNCERTAIN** (one confirmed claim — WebGPU — carries an uncertain sub-point; verdicts per claim are inline above).
- **Corrections the user should apply to the KB:**
  1. **AE 05 §1 chunk tree:** footage/asset `idta` item type is **7**, not 5 (AEP-Tools §4).
  2. **PPro 03 §2 Lumetri Scopes:** remove "CIE 1931/1976 chromaticity" — Premiere's Lumetri Scopes are Vectorscope, Histogram, Parade, Waveform only; chromaticity scopes are Resolve's.
  3. **Resolve 03 §7 table:** "Resolve 19+ supports ACES 2.0" is a conflation — Resolve 19 supports the **ACES AMF 2.0 sidecar file format**; the ACES transform system remains 1.x (per BMD's own Resolve 19 New Features Guide).
  4. **Resolve 05 §4:** "Scripting API available in both Free and Studio" is outdated — external scripting is Studio-gated since 19.1+, and Resolve 21.1 dropped Python from the free Scripts menu; plan the Resolve bridge for Studio or the in-app bridge.
  5. **Minor:** add `DO_NOT_CLOSE` to the aerender `-close` values (AE 01 §6); mark `GetItemsInTrack` as deprecated (Resolve 05 §2); treat the Lumetri Exposure/Saturation ranges and per-string codec-support digits as UI-observed rather than doc-sourced.
- **Everything else — the entire aerender flag table and its no-`-comp` semantics, the RIFX/Egg!/XMP chunk-format claims, .aepx interchange, .prproj-as-gzipped-XML, the Resolve API method names and 1-based indices, `-nogui`, the WebCodecs browser matrix, the codec-support statistics, the muxer deprecation, and the ACES IDT/ODT/RRT/LMT pipeline — is accurate and safe to build on.**

## Sources

Every source URL is cited inline at the claim it verifies. For convenience, the full set: Adobe HelpX (aerender automated rendering; Lumetri basic correction options; Lumetri scopes ×2), AEP-Tools aep-format spec (GitHub), wiki.dvresolve.com scripting API (BMD README), MDN Browser Compatibility Data (VideoEncoder, AudioEncoder, VideoFrame, OffscreenCanvas, MediaRecorder, WebGPU API, MediaStreamTrackProcessor, VideoTrackGenerator — plus raw BCD `api/Navigator.json` for Navigator.gpu versions), webcodecsfundamentals.org codec-analysis-2026 dataset, Vanilagy mp4-muxer and webm-muxer GitHub repos, docs.acescentral.com (ACES2065-1 encoding and ACES System overview), BMD DaVinci Resolve 19 New Features Guide (PDF), and community sources for .prproj format and the Resolve free-edition scripting gate. Exact URLs appear inline above.
