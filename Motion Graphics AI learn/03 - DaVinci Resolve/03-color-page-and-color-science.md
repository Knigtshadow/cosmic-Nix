# Resolve 03 — Color Page & Color Science

> The grading page, the ACES pipeline, RCM, HDR, scopes, and LUTs. Sources: Blackmagic Design official docs (Resolve manual, Color Science reference), ACES documentation (oscars.org ACES), community colorist resources.

---

## 1. The Color Page Architecture

| Element | Detail |
|---------|--------|
| **Node graph per clip** | each clip has its own node stack (serial + parallel nodes) |
| **Serial nodes** | default chain: node 1 → node 2 → ... |
| **Parallel nodes** | node with multiple inputs, each a separate grading branch, merged by weights |
| **Node flags** | bypass, disable, soft-clip, highlight recovery |
| **Clip vs timeline grade** | Clip grade (per-clip) vs Timeline grade (local/remote groups) |
| **Versions** | A/B/C/D... per node — alternate grades, switchable |
| **Groups** | Local (within clip), Timeline (whole timeline), Pre-clip / Post-clip — apply grades across many clips |
| **Stills & Gallery** | saved stills (reference images); grab/apply stills; power grades |
| **Split screen / wipe** | compare two states side by side |

**Why this is the best grading UX ever made:** node graphs per clip + version system + stills = non-destructive, infinitely comparable color. Every grade is a node stack you can bypass, branch, version, or copy. Cosmic Nix's `LumetriNode.tsx` + node graph should adopt: per-clip node stack, versions (A-D), bypass flags, stills gallery.

---

## 2. Primary Color Correction (the wheels)

| Control | Detail |
|---------|--------|
| **Lift** | shadow tint/gain (raises floor) |
| **Gamma** | midtone tint/gain |
| **Gain** | highlight tint/gain |
| **Offset** | additive shift of entire signal (black point in some workflows) |
| **Contrast / Pivot** | global contrast with pivot |
| **Color Boost** | saturation |
| **Temperature** | warm/cool |
| **Tint** | green/magenta |
| **Log wheels** | same controls in logarithmic space (shadow/midtone/highlight grading, film-style) |
| **Master vs per-channel** | wheels operate on YRGB channels independently |

**The wheel parameter set** (lift/gamma/gain × offset) = 12 scalar values + contrast/pivot/boost/temp/tint. This is the complete primary-grade parameter vector — Cosmic Nix's LumetriNode should expose exactly this (PPro 03 §2 matches, since Lumetri borrowed it).

---

## 3. Curves

| Curve type | Axes |
|------------|------|
| Custom curves | YRGB master + per-channel |
| Hue vs Hue | rotate hues conditionally |
| Hue vs Sat | desaturate/saturate by hue |
| Hue vs Lum | brighten/darken by hue |
| Lum vs Sat | saturation by luminance |
| Sat vs Sat | saturation remapping |

All curves are spline-editable (cubic bezier), keyframeable per frame. Implementation: spline → 256-entry LUT texture (or per-channel LUTs) → GLSL lookup; hue-based curves need hue-aware LUTs (2D textures or analytic evaluation).

---

## 4. Qualifiers (the keying for color)

| Qualifier | Selects by |
|-----------|------------|
| HSL Qualifier | hue + saturation + luma ranges (the standard) |
| RGB Qualifier | R/G/B channel ranges |
| 3D Qualifier | 3D color-space selection (chroma+luma) |
| Luminance Qualifier | luma range only |

Qualifier controls: hue center/width/softness, saturation low/high/softness, luma low/high/softness, plus **cleanup** (denoise/blur matte, invert, combine with window).

**Secondary correction = qualifier → window/mask → correction** (hue/sat/lum shifts). This is the "selective color" workflow: grade a specific color (skin, sky) without a keyer. Implementation: the qualifier is a mask-generating shader; the correction applies within it. WebGL-friendly (render mask to texture, sample in correction shader).

---

## 5. Power Windows & Tracking

| Window type | Detail |
|-------------|--------|
| Circular | radial window (center/size/rotation) |
| Linear | gradient band window |
| Polygonal | free polygon |
| Curve (custom) | bezier-drawn window |
| Gradient | radial/linear gradient falloff |

All windows support: softness (feather), invert, and **tracking** (track the window across frames):
- **Point tracker**: 1-point (position) and 2-point (position + scale/rotation) and 4-point (perspective) tracking
- **Planar tracker**: surface tracking (best for signs/screens)

**Implementation:** windows are mask textures generated per frame; tracked windows sample tracker transforms (server-side solved homographies). The mask math (soft edge, invert) is a shader; the tracking is the server-side OpenCV job.

---

## 6. Color Management — RCM vs YRGB Color Management

| | RCM (Resolve Color Management) | Legacy YRGB Color Management |
|---|---|---|
| Era | modern default (2015+) | pre-2015 |
| Model | timeline-wide ACES-like transforms; color science options | per-clip input LUT + timeline gamma |
| Input | per-clip Input Color Space assignment | manual input LUTs |
| Output | Output Color Space (per timeline/deliver) | output LUT + gamma |
| Gamut | wide-gamut native | Rec.709-centric |
| Recommended | yes | compatibility only |

### Color Science options (the RCM dropdown)

| Option | Meaning |
|--------|---------|
| DaVinci YRGB | legacy Rec.709 pipeline (no ACES) |
| DaVinci YRGB Color Managed | managed Rec.709 workflow |
| DaVinci ACES | ACES 1.x (ACES2065-1 working space, IDT/ODT) |
| DaVinci ACEScc | ACEScc working space (logarithmic ACES) |
| DaVinci ACEScct | ACEScct (log-toe hybrid) |
| DaVinci WG/AG | wide gamut variants |

---

## 7. The ACES Pipeline (the professional color standard)

```
Source (camera RGB, Rec.709, log, ...)
  → IDT (Input Transform): source → ACES2065-1 (AP0 primaries, linear)
  → [working space: ACES2065-1 / ACEScc / ACEScct]
  → LMT (Look Modification Transform): creative look
  → grading happens here (wheels/curves/nodes)
  → RRT+ODT (Reference Rendering Transform + Output Transform):
      ACES2065-1 → display space (Rec.709, P3, HDR PQ/HLG...)
  → Display
```

| Component | Detail |
|-----------|--------|
| **ACES2065-1** | the archival working space: AP0 primaries (very wide gamut), linear, 16-bit float |
| **ACEScc / ACEScct** | log-ish encodings of ACES2065-1 for grading (cct has a toe for shadows) |
| **IDT** | Input Device Transform: camera-specific (S-Log3 IDT, RED IPP2 IDT, etc.); converts camera space to ACES |
| **LMT** | Look Modification Transform: the creative look between IDT and grading |
| **RRT** | Reference Rendering Transform: ACES's "film rendering" — applies the ACES look to the graded image |
| **ODT** | Output Device Transform: ACES → display space (Rec.709 ODT, P3 ODT, PQ ODT...) |
| **ACES 1.x vs 2.0** | Resolve 19+ supports ACES 2.0 (newer transforms) |

**Implementation for Cosmic Nix (web):**
1. IDT/ODT/RRT are **mathematical transforms** (3×3 matrices + transfer functions + gamut clipping) — implementable as GLSL (the ACEOptRGBtoRGB pattern from AE's shader catalog)
2. Or pre-baked as **3D LUTs** (.cube) — one texture lookup per transform; the pragmatic path
3. ACES reference transforms are downloadable from oscars.org/aces — ship the .cube files offline (the offline rule)
4. Working space ACEScc = log encoding (the `Linearize`/`Delinearize` shaders in the catalog)

**Priority:** color management is a P2 but *underpins* every color feature — without a defined pipeline, grades are wrong in subtle ways. Adopt: input space per clip (Rec.709 default), ACEScc internal, Rec.709/P3 output, all via 3D LUTs + log shaders. The LUT pipeline also gives free "film looks" (Creative LUTs).

---

## 8. HDR

| Feature | Detail |
|---------|--------|
| HDR10 | PQ (Perceptual Quantizer, SMPTE ST 2084) + wide gamut (Rec.2020), static metadata |
| HLG | Hybrid Log-Gamma (BBC/NHK) — broadcast HDR, no metadata |
| Dolby Vision | dynamic per-frame metadata (CMv4.0 in Resolve 19); Studio only |
| Tone mapping | SDR→HDR / HDR→SDR mapping in the pipeline |
| Scopes HDR mode | scopes switch to PQ/HLG nits scales |
| Wide gamut | Rec.2020 timeline support |

**Implementation:** PQ/HLG transfer functions are shader math (the `Rec709toPQKernel` in the AE catalog); the HDR pipeline is: wide-gamut internal → tone map → PQ encode. Deliver as H.265 Main10. This is a P3+ feature — defer past the core color pipeline.

---

## 9. Scopes

| Scope | Shows |
|-------|-------|
| Waveform | luma/RGB levels across the frame (x = frame position, y = value) |
| Parade | RGB waveforms side by side |
| Vectorscope | chroma distribution (hue/sat as polar plot); targets for skin/primaries |
| Histogram | value distribution |
| CIE chromaticity | 1931/1976 color gamut plot (color science validation) |

**WebGL implementation (cheap!):**
1. Render the graded frame to an offscreen texture
2. Downsample to e.g. 256×256 (mipmap or render-to-small)
3. `readPixels` (or compute-in-shader accumulation) → build scope image
4. Draw scope as a 2D canvas overlay
5. Update at ~15fps (scopes don't need 60fps)

This is genuinely small code and a **massive professional credibility feature** — no web editor ships scopes. It belongs in the same effort tier as the effects it validates (P1).

---

## 10. LUTs

| Format | Detail |
|--------|--------|
| .cube | Adobe IRIDAS text format (most common; 17×17×17, 33×33×33 grids) |
| .3dl | Autodesk Lustre format |
| .itx | Autodesk Lustre text |
| .look | Scratch/Adobe SpeedGrade |
| .vlt | Autodesk |
| 1D LUTs | per-channel curves (tone/gamma only) |
| 3D LUTs | full color transform via tetrahedral interpolation (the `COMPOP_LUT3D_TetrahedralInterpolation` kernel) |
| DCTL | DaVinci Color Transform Language — GPU shader code for custom transforms (see below) |

**DCTL (DaVinci Color Transform Language):** a CUDA-like shading language for writing custom color transforms directly on Resolve's GPU — the "write your own ODT/IDT" escape hatch. The web equivalent: users write GLSL fragments as custom color nodes — Cosmic Nix's `shader-pipeline.ts` can expose a "custom shader" node taking GLSL source. (That's a power feature; later priority.)

---

## 11. Color Page Takeaways for Cosmic Nix

1. **Node graph per clip + versions + bypass** — the grading data model; `LumetriNode.tsx` + node store should adopt it
2. **Wheels (lift/gamma/gain/offset) + curves (RGB + hue-based)** — the parameter spec for the color node
3. **Qualifiers + power windows with tracking** — selective color = qualifier mask + window mask + correction
4. **ACES via 3D LUTs + log shaders** — ship the official .cube transforms offline; ACEScc internal working space; PQ/HLG for HDR (later)
5. **Scopes in WebGL** — cheapest high-value feature in the entire KB; build early (P1)
6. **Stills & gallery** — saved reference frames for compare; the grab/apply still workflow
7. **LMT + creative LUTs** — the "film look" system is just LUT application between grade and output
