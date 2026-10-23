# PPro 04 — Export & Render Pipeline

> How Premiere delivers: AME, codecs, hardware encoding, round-trip formats, smart rendering, captions. Sources: Adobe HelpX (export guides, AAF export), community guides, local install.

---

## 1. Export Architecture

| Path | Detail |
|------|--------|
| Direct export (File → Export → Media) | single-shot export dialog |
| Adobe Media Encoder (AME) | dedicated app: queue, presets, watch folders, background rendering |
| Queue behavior | exports run in background; Premiere stays editable |
| Presets | system + user presets; browser-based preset library |
| Render engines | CPU vs GPU encode (NVENC/QuickSync/AMF) |

**AME's Watch Folder** — the automation loop: drop a project/sequence in a watched folder, AME renders automatically with the folder's preset. This is the batch-rendering architecture; the web analog is a **backend job queue watching a directory** (`system11_render.py` + `renders/`).

**Cosmic Nix mapping:** `ExportModal.tsx` → job submission → backend FFmpeg worker pool → status polling → download. The render queue UX should mirror AME: job list, preset library, progress, pause/cancel.

---

## 2. Codecs & Encoding Settings

### H.264 / H.265
| Setting | Options |
|---------|---------|
| Rate control | CBR, VBR 1-pass, VBR 2-pass |
| Target bitrate | 1–100+ Mbps |
| Quality targets | by resolution (YouTube presets) |
| Hardware encode | NVIDIA NVENC, Intel Quick Sync, AMD AMF (toggle in export settings; "Performance" vs "Software Encoding") |
| Profiles/levels | Baseline/Main/High (H.264); Main/Main10 (H.265) |
| Keyframe distance | GOP control |
| Bit depth / chroma | 8-bit 4:2:0 standard; 10-bit 4:2:0 (H.265 Main10) for HDR |

**NVENC on RTX 5050:** Premiere 2026 supports NVENC encode for H.264/H.265 — fast, quality slightly below x264 at same bitrate but good enough for delivery. Cosmic Nix's backend FFmpeg uses `h264_nvenc`/`hevc_nvenc` on this GPU.

### ProRes family (QuickTime)
| Codec | Use |
|-------|-----|
| ProRes 422 | standard mezzanine (10-bit 4:2:2) |
| ProRes 422 HQ | higher quality mezzanine |
| ProRes 422 LT | lighter (proxy-ish) |
| ProRes 422 Proxy | proxy tier |
| ProRes 4444 | alpha-capable (4:4:4:4) |
| ProRes 4444 XQ | highest quality + alpha |

### DNxHR / DNxHD
| Codec | Use |
|-------|-----|
| DNxHR LB/SQ/HQ/HQX/444 | Avid-compatible mezzanine tiers |
| DNxHD | legacy Avid HD |

### Other formats
- **CineForm** (GoPro) — intermediate
- **JPEG 2000 / IMF** — DCP and broadcast delivery (IMF = JPEG2000 essence + XML sidecars)
- **Uncompressed** — v210/10-bit/8-bit
- **Audio** — AAC, WAV (PCM), AIFF
- **Still/sequence** — JPEG, PNG, TIFF, Targa, GIF

---

## 3. Round-Trip Formats (sidecar interchange)

| Format | Direction | Purpose |
|--------|-----------|---------|
| **FCP XML 7** | out/in | Final Cut Pro round-trip (cuts, basic effects, speed) |
| **AAF** | out (and in for legacy) | Avid Media Composer handoff — full effects/metadata |
| **OMF** | legacy out | audio-only interchange (premiere era) |
| **EDL** (CMX3600) | out/in | timecode-only cut lists (the universal lowest common denominator) |
| **Marker list CSV** | out | review workflows |
| **Subtitle** | SRT in/out | captions |
| **XML (FCP7)** | both | the practical middle ground |

**EDL/CMX3600 essentials:** `TITLE: ...`, `FCM: NON-DROP FRAME`, then events: `<number> <reel> <channel> <transition> <source in> <source out> <record in> <record out>` — 8-column, 80-char lines. Every NLE speaks it; Cosmic Nix should read/write it — it's trivial and instantly interoperable.

**AAF via `AAFCOAPI.dll`** — full-fidelity effects round-trip to Avid; complex to write, rarely needed; read-side import matters more.

---

## 4. Smart Rendering & Render-and-Replace

| Feature | Detail |
|---------|--------|
| Render and Replace | bakes a clip's effects to an intermediate; timeline becomes fast |
| Pre-render sequence | renders whole sequence (or range) to preview files |
| Smart rendering | if codec matches output settings, stream-copy unchanged segments (no re-encode) |
| GPU-accelerated render | export uses GPU where effects support it |
| Preview files | cached previews in scratch; reused by export if settings match |

**Smart rendering is the performance feature to steal:** if a segment is unmodified (no effects, source codec = output codec), copy packets instead of re-encoding. FFmpeg equivalent: `-c copy` for passthrough segments + concat demuxer. Cosmic Nix's `system11_render.py` should segment the render: untouched segments stream-copy, affected segments filter-render. Huge speedup on 16GB machines.

---

## 5. Captions

| Workflow | Detail |
|----------|--------|
| Import | SRT, SCC, MCC, STL |
| Transcribe | AI speech-to-text (2023+) — auto-transcribe to captions |
| Edit | caption panel (text + timecodes + styling) |
| Burn-in | export with captions burned into image |
| Sidecar | export SRT/SCC/MCC alongside video |
| Broadcast closed captions | CEA-608/708 embedded in output |

**Cosmic Nix mapping:** `system17_speech.py` exists (speech system) — the caption pipeline: speech-to-text (whisper.cpp local) → SRT → caption panel → FFmpeg `subtitles` filter (burn) or sidecar mux. Fully local-first feasible.

---

## 6. Headless Export (PProHeadless.exe)

`PProHeadless.exe` renders projects without the UI — limited vs AME but scriptable:

- Batch: project + sequence + preset + destination
- Used for automated render farms
- **Less capable than AME** — no queue, no watch folders; the documented automation path is ExtendScript + AME CLI

**The practical automation stack:**
1. ExtendScript script: open project, set sequence, queue export (AME)
2. AME command line: render the queue
3. PProHeadless: fallback for UI-free batch

**Cosmic Nix mapping:** the backend IS the headless renderer — `server.py` endpoints + FFmpeg workers replace all three. No bridge needed.

---

## 7. Render Order & Bottleneck Analysis

Premiere's render order per frame: **decode → conform (frame rate/field) → effects (per clip, in order) → composite (track order) → transforms (motion/opacity) → output**. Bottleneck analysis:

| Bottleneck | Symptom | Fix |
|------------|---------|-----|
| Decode (codec) | stutter on scrub, CPU-bound | proxies, hardware decode |
| Effects (CPU) | GPU meter low, CPU pegged | GPU-enabled effects, render-and-replace |
| Composite complexity | many overlapping tracks | flatten/nest |
| Disk (scratch on NAS) | preview files slow to write | local SSD scratch |
| Memory | RAM preview fails | proxies, close apps |
| Encode | export slow | NVENC hardware encode |

**Cosmic Nix's bottleneck discipline:** the same ladder applies — preview ladder (PPro 01 §2), proxy-first editing, NVENC encode, local cache. `system18_gpu_acceleration.py` monitors GPU; `system15_performance.py` the general performance layer.

---

## 8. Deliverables Matrix (what to implement)

| Priority | Feature | Implementation |
|----------|---------|----------------|
| P1 | MP4 H.264 (VBR 2-pass or CRF) | FFmpeg libx264 |
| P1 | MP4 H.265 NVENC | FFmpeg hevc_nvenc (RTX 5050) |
| P1 | WebM VP9 | FFmpeg libvpx-vp9 |
| P2 | ProRes 422 (mezzanine + AE round-trip) | FFmpeg prores_ks |
| P2 | PNG sequence export | FFmpeg image2 |
| P2 | Smart rendering (stream-copy untouched) | segment analysis + concat |
| P2 | Captions: SRT in, burn + sidecar out | whisper.cpp (system17) + subtitles filter |
| P3 | EDL read/write | trivial text format — interop win |
| P3 | FCP XML read/write | XML grammar (public) |
| P4 | IMF/JPEG2000 | broadcast tier, defer |
