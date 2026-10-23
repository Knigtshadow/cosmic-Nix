# AE 05 — File Formats & Interchange

> .aep internals, supported footage containers, output formats, alpha handling, Dynamic Link. Sources: Adobe HelpX project types (https://helpx.adobe.com/after-effects/desktop/work-with-projects/after-effects-projects/projects.html), AEP-Tools reverse-engineering docs (https://github.com/ChenxingM/AEP-Tools/blob/master/docs/aep-format.md), boltframe parser Kaitai spec (https://pkg.go.dev/github.com/boltframe/aftereffects-aep-parser), local install (XMP DLLs, FFmpeg-derived avcodec/avformat).

---

## 1. The .aep Project Format — Internals

### Container: RIFX (big-endian RIFF), form type "Egg!"

```
Offset  Size  Field
0       4     "RIFX"        (52 49 46 58) — big-endian RIFF magic
4       4     file_size     uint32, total payload minus 8, big-endian
8       4     "Egg!"        (45 67 67 21) — After Effects form type
12      ...   chunk tree    nested LIST/data chunks
+8+size ...  XMP metadata   appended trailing data (typically ~14KB), NOT part of the RIFF tree
```

**Why big-endian:** historical — CoSA (the original AE developer) used RIFX; the trade-off is all integers stored most-significant-byte-first, opposite of AVI/WAV's little-endian RIFF.

### Chunk grammar

Every chunk: `[4-byte ASCII tag][uint32 big-endian size][payload]`, padded to 2-byte boundaries. `LIST` chunks carry a 4-byte subtype then child chunks.

```
RIFX "Egg!"
├── LIST "Fold"            ← project root folder
│   ├── LIST "Item"        ← folder item (idta: item_type=1)
│   │   ├── idta           item type
│   │   ├── Utf8           name
│   │   └── LIST "Sfdr"    ← sub-folder children
│   ├── LIST "Item"        ← composition item (idta: item_type=4)
│   │   ├── idta / Utf8    type + name
│   │   └── LIST "Layr"    ← layers
│   ├── LIST "Item"        ← footage item (idta: item_type=5)
│   │   ├── Utf8           name
│   │   └── "Pin "         ← asset pin / container
│   └── ...
├── version chunks         AE version that wrote the file
└── [XMP trailing data]    create/modify dates, AE version, footage list — outside the tree
```

**Key facts:**
- `.aep` (binary RIFX) is the primary format — compact, fast to load.
- `.aepx` (XML) = "save a copy / automation intermediate": human-readable strings + hex-encoded binary blobs. **The XML variant is the interchange format** — worth supporting in Cosmic Nix for AE project round-trips.
- Chunk payload semantics (comps, layers, keyframe streams, expressions) are **undocumented and private** — only AE can fully interpret. The container grammar is standard RIFF; the meaning is not public.
- **Trailing XMP must be preserved byte-for-byte on round-trip** (AEP-Tools documents this; naive re-serializers corrupt metadata).

**Implication for Cosmic Nix:** full .aep read/write is a large reverse-engineering project with no spec. The pragmatic path: (a) define a native JSON project format (see §6), (b) support **import of .aepx** (XML — parseable) for opening AE projects, (c) never write .aep (risk of corruption); delegate final AE renders through aerender instead.

---

## 2. Footage Container Formats (import)

| Container | Codecs/Notes |
|-----------|--------------|
| **QuickTime/MOV** | H.264, HEVC, ProRes (422/422 HQ/422 LT/4444/4444 XQ), Animation, PNG/JPEG in MOV, GoPro CineForm, DNxHR |
| **MP4/M4V** | H.264, HEVC, AAC |
| **AVI** | legacy, mostly uncompressed/DV |
| **Windows Media** | legacy |
| **EXR** | OpenEXR (float, multi-channel: depth, motion vectors, normals — the VFX workhorse) |
| **Image sequences** | PNG/JPEG/TIFF/DNA/Cineon/DPX numbered sequences |
| **Photoshop PSD** | layers imported as separate comp layers (or flattened); layer styles preserved |
| **Illustrator AI** | vector paths → shape layers; continuous rasterization |
| **PDF** | pages → comps/layers |
| **Cinema 4D** | via Cineware plugin (.c4d scenes) |
| **Camera RAW** | DSLR formats (ARW/CR2/NEF) as sequences |
| **Audio** | WAV/AIFF/MP3/AAC — waveforms + edit points |

**Import behavior notes:**
- Alpha: straight vs premultiplied is a per-footage interpretation setting; PSD layers carry their own alpha semantics.
- Interpret footage: frame rate, alpha interpretation (straight/premultiplied/ignore), field order, pixel aspect, color management profile — per-footage, overridable per-instance.
- 3D channels: EXR depth/motion-vector/normal channels drive 3D effects (Fog 3D, Depth of Field).

**Web mapping:** HTML5 video element + WebCodecs for decode; EXR needs a JS decoder (exr-js exists) or server-side decode to float textures — the 3D-channel EXR path is beyond a first implementation; PNG/JPEG sequences map to texture atlases directly.

---

## 3. Output Module Formats (export)

| Format | Use |
|--------|-----|
| **QuickTime** | ProRes 422/4444 (10-bit 4:2:2/4:4:4:4), ProRes HQ, Animation (lossless RGB), H.264, HEVC, HAP (GPU-friendly playback codec) |
| **PNG sequence** | lossless, alpha |
| **TIFF** | with layers (Photoshop-compatible), LZW |
| **Photoshop PSD** | layered output |
| **OpenEXR** | float, multi-channel, HDR |
| **Cineon** | film log |
| **JPEG** | web delivery |
| **MPEG (H.262)** | broadcast legacy |
| **WAV/AIFF** | audio-only |
| **Video for Windows (AVI)** | legacy |

**Output module settings:** format, codec, channels (RGB/RGB+Alpha/Alpha), depth (8/16/32 bpc), color (millions/millions+), resize, crop, audio codec/rate, "render at half resolution" quick preview, "skip existing files" (resume renders).

**Cosmic Nix parity target:** the `ExportModal.tsx` should support at minimum: MP4/H.264, WebM/VP9, ProRes 422 (via FFmpeg), PNG sequence, EXR. ProRes matters because AE/Premiere round-trips expect it — Cosmic Nix should emit ProRes for its "professional handoff" path.

---

## 4. Alpha Channel Handling

| Concept | AE behavior |
|---------|-------------|
| **Straight alpha** | color channels are unmodified; alpha controls visibility; edges can fringe |
| **Premultiplied alpha** | color channels are pre-multiplied by alpha (black where transparent); standard for compositing intermediates |
| **Interpret Footage** | per-footage setting; common fix for dark/light edges on import |
| **Remove Color Matting** | strips the matte color baked into semi-transparent edges |
| **Preserve Transparency** (layer toggle) | limits effect spread to the layer's own alpha region |
| **Shy/Guide layers** | excluded from render |

**The compositing golden rule:** composite in premultiplied space, deliver straight (or vice versa with explicit conversion). The shader catalog confirms: `FastBoxBlurPremultiplyKernel`, `InvertPackedAlpha`, `CopyAlpha` — AE's pipeline premultiplies before blur, composites, then unpremultiplies on output.

**Cosmic Nix check:** `compositor.ts` should premultiply on layer texture upload, composite in premultiplied space, and unpremultiply only at the canvas boundary. Getting this wrong is the #1 cause of "halo" artifacts in web compositors.

---

## 5. Dynamic Link (AE ↔ Premiere ↔ Audition)

- **Architecture:** a shared in-process bridge (`dynamiclinkmanager.exe` in Premiere, similar in AE) — Premiere holds an AE comp as a special clip; AE renders it live on demand; no file round-trip.
- **What it preserves:** comp structure, expressions, effects — the comp is *live* in both apps.
- **Cost:** the linked AE instance runs alongside Premiere (memory + CPU); heavy comps stall the Premiere timeline.
- **Round-trip:** edits flow both directions; the comp renders at the timeline's frame rate/size.
- **Audio:** Audition links similarly for audio cleanup.

**Cosmic Nix analog:** everything is already one application — the "dynamic link" is just the scene graph shared between timeline and compositor. But the *pattern* matters for the render pipeline: nested sequences/pre-comps must render in context (inherit resolution/rate from the final target), and the render engine should be able to render "any comp in any context" — exactly what `aerender -comp` does.

---

## 6. Media Cache & Sidecar Files

| File | Purpose |
|------|---------|
| `Adobe After Effects Disk Cache/` | rendered frame cache (previz frames) |
| `Media Cache/` / `Media Cache Files/` | decoded waveform peaks, conformed audio, thumbnails, index databases |
| `.xmp` sidecars | some metadata for RAW/sidecar workflows |
| Conformed audio cache | WAV-ized audio for editing performance |

**Reuse for Cosmic Nix:** `rendering/proxy-cache.ts` already caches proxies; add (a) waveform peaks cached as JSON, (b) decoded-frame cache keyed by `footageId:time:res` — the cache-invalidation contract matters more than the cache.

---

## 7. Camera Tracker & 3D Interchange

- **3D Camera Tracker** exports solve data (camera + nulls) — importable into other apps.
- **Tracker data** round-trips with Mocha (Boris) via a data format.
- **Maxon Cineon/Cinema 4D**: .c4d scenes render through Cineware with full camera/lights/materials.

**Cosmic Nix:** camera tracking isn't in the current stack (no tracker module) — the AI engine could own this later (feature tracking → camera solve → null rig). Lower priority than effects/expressions/color.

---

## 8. Summary — Format Decisions for Cosmic Nix

| Decision | Recommendation |
|----------|----------------|
| Native project format | **JSON** (`.cnxproj`) — human-readable, diffable, AI-writable; store in SQLite `projects.db` (already exists) |
| Interchange with AE | support `.aepx` import (XML, parseable); never write `.aep` |
| Pro render handoff | generate `.aep` via scripted AE + aerender (bridge exists) — output ProRes |
| Footage ingest | MP4/MOV/WebM/PNG-seq/EXR (server-side EXR decode to float texture) |
| Export | MP4 (H.264/H.265), WebM (VP9), ProRes 422 (FFmpeg), PNG sequence, EXR |
| Alpha contract | premultiplied internal, straight at delivery boundary |
| Cache | proxy-cache exists; add waveform peaks + conformed audio JSON |
