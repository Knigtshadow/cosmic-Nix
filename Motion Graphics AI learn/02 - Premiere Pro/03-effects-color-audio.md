# PPro 03 — Effects, Color & Audio

> Premiere's effect system, the Lumetri engine (full parameter breakdown), masking, Essential Graphics, and the audio stack. Sources: Adobe HelpX (Essential Sound, Mercury GPU lists), Lumetri Color documentation, local install (Lumetri plugin presence).

---

## 1. Effects Architecture

| Type | Detail |
|------|--------|
| Fixed effects | Motion, Opacity, Time Remapping, Volume — present on every clip, non-removable |
| Standard effects | applied from Effects panel (GPU or CPU) |
| Effect stacking | ordered list per clip; render top-to-bottom |
| Effect masking | per-effect masks (see §3) |
| Effect presets | save/load presets + bins of presets |
| Render/replace | bake effects for performance |
| GPU acceleration | per-effect GPU support list (Mercury); non-GPU effects fall back to CPU |

**Effects live per clip instance** — unlike AE (per layer). The timeline store model (see PPro 02) matches.

### Standard effect categories (complete-ish list)

| Category | Effects |
|----------|---------|
| Adjust | Channel Mixer, Convolution Kernel, Extract, Lighting Effects, ProcAmp, Shadow/Highlight, Shock Absorber (audio) |
| Blur & Sharpen | Camera Blur, Compound Blur, Directional Blur, Gaussian Blur, Gaussian Sharpen, Radial Blur, Sharpen, Unsharp Mask |
| Channel | Alpha Adjust, Arithmetic, Blend, Calculations, Channel Combiner, Compound Arithmetic, Invert, Set Matte, Solid Composite |
| Color Correction | Brightness & Contrast, Broadcast Colors, Fast Color Corrector, Leave Color, Luma Corrector, Luma Curve, RGB Color Corrector, RGB Curves, Three-Way Color Corrector, Video Limiter, **Lumetri Color** |
| Distort | Bend, Corner Pin, Lens Distortion, Magnify, Mirror, Transform, Turbulent Displace, Twirl, Wave Warp |
| Generate | 4-Color Gradient, Cell Pattern, Circle, Ellipse, Eyedropper Fill, Grid, Lens Flare, Paint Bucket, Write-on |
| Image Control | Black & White, Color Balance (HLS), Color Match, Color Pass, Color Replace, Equalize, Gamma Correction, Hue/Saturation/Lightness, Tint, White Balance |
| Keying | Alpha Adjust, Blue Screen Key, Chroma Key, Color Key, Difference Matte, Image Matte Key, Luma Key, Non Red Key, Remove Matte, Track Matte Key, Ultra Key |
| Noise & Grain | Dust & Scratches, Median, Noise, Noise Alpha, Noise HLS |
| Obsolete | Basic 3D, Better 3D, Explode, ... (kept for compat) |
| Perspective | Basic 3D, Bevel Alpha, Bevel Edges, Drop Shadow, Radial Shadow, Transform (3D) |
| Stylize | Brush Strokes, Color Emboss, Emboss, Find Edges, Mosaic, Posterize, Replicate, Roughen Edges, Solarize, Strobe Light, Texturize, Threshold |
| Time | Echo, Posterize Time |
| Transition | (cross dissolve etc. — also effects) |
| Utility | Cineon Converter |
| Video Transitions | Block Dissolve, Center Peel, Dip to Black/White, Dissolve family (Additive, Cross, Dip, Film, Non-Additive), Iris (Circle/Diamond/Cross/Star/Square/Round), Page Peel, Slide, Split, Wipe family (Band, Barn, Checker, Clock, Gradient, Insert, Paint Splatter, Pinwheel, Radial, Random Blocks/Ink/Slice, Spiral, Wedge, Zig-Zag) |
| Audio effects | see §6 |

**Cosmic Nix mapping:** `EffectsPanel.tsx` (Crimson) should organize effects by these exact categories; the shader library implements by frequency (color correction > blur > keying > generate > stylize). GPU status per effect is the Mercury ladder (see PPro 01 §2).

---

## 2. Lumetri Color — Full Parameter Breakdown

The flagship color engine (SpeedGrade lineage). Six sections:

### Basic Correction
| Control | Range |
|---------|-------|
| White Balance | Temperature (-100..+100), Tint |
| Tone | Exposure (-5..+5 stops), Contrast, Highlights, Shadows, Whites, Blacks |
| Saturation | 0–200 |
| Input LUT | .cube/.look LUT application |
| Output LUT | display LUT |
| Auto button | auto white balance + exposure |

### Creative
Look (preset list), Intensity (0–100), Adjustments: Temperature, Tint, Exposure, Contrast, Blacks, Whites, Highlights, Shadows, Saturation, plus Faded Film, Sharpen, Vibrance, Split Toning (Highlight/Shadow Hue+Saturation), Color Wheels: Shadow/Highlight Tint; Vignette: Amount, Midpoint, Roundness, Feather.

### Curves
RGB curves (master + per-channel), Hue vs Hue/Sat/Lum curves, Lum vs Sat, Sat vs Sat curve; parametric (drags to smooth); secondary curve pinning.

### Color Wheels & Matches
| Wheel | Midtone/Shadow/Highlight with Lift/Gamma/Gain per-wheel |
|-------|--------------------------------------------------------|
| Temperature | per-shadow/midtone/highlight |
| Match | sample-based matching to a reference frame |

### HSL Secondary
Key (qualifier) settings: Hue/Sat/Lum keying with tolerance/softness/edge refinement; Correction: Hue/Sat/Lum/Sat remap, Denoise, Blur, Saturation.

### Vignette
Amount, Midpoint, Roundness, Feather.

### Lumetri Scopes (built-in scopes)
Waveform (RGB/YCbCr/Luma), Parade, Vectorscope (YUV/YCbCr/YPbPr), Histogram, CIE 1931/1976 chromaticity.

**SpeedGrade lineage:** Lumetri absorbed Direct Link SpeedGrade panels (wheels, curves, HSL secondary, vignette) — the "Color" panel set is literally the colorist workflow inside Premiere.

**Web mapping:** Cosmic Nix has `LumetriNode.tsx` (Cosmic workspace!) — the parameter model should follow this exact breakdown: basic correction (temp/tint/exposure/contrast/highlights/shadows/whites/blacks), creative (looks + adjustments), curves (RGB + hue-based), wheels (shadow/mid/high × lift/gain/gamma), HSL secondary (qualifier + correction), vignette, plus the scopes. Scopes are a WebGL render-to-texture readback — cheap and high-value (see AE 06).

---

## 3. Effect Masking (15 mask tools)

Every effect supports masks. Tools: Ellipse, Rectangle, 4-Point Polygon, 5-Point Polygon, 6-Point Polygon, Free Draw Bezier (mask via pen tool), plus: Mask Expansion, Mask Feather, Mask Opacity, Inverted toggle, Mask Tracking (2D point tracking of a mask), Mask Path keyframes, and **Auto Mask (face/object tracking)** in 2026.

| Control | Detail |
|---------|--------|
| Mask modes | replace: clip stays inside mask area (matted) |
| Feather | uniform + per-vertex feather |
| Expansion | grow/shrink mask |
| Invert | inside/outside |
| Opacity | mask strength |
| Tracking | point-track the mask shape over time |
| Auto masking | subject/face auto-track (AI-assisted, 2026-era) |

**Web mapping:** mask tools per effect = polygon/ellipse path + feather shader. The compositor needs a mask sampling path per effect instance. `effect-chain.ts` should carry masks per effect. This is a significant but essential feature — effect masking is table-stakes for grading workflows.

---

## 4. Essential Graphics & MOGRT

| Concept | Detail |
|---------|--------|
| Essential Graphics panel | browse/apply templates |
| Template types | .mogrt files (Motion Graphics Templates) — contain comps from AE |
| Editing a template | edit parameters exposed by the template author; expressions recompute |
| Creating templates | author in AE → Export Motion Graphics Template |
| Roll/Crawl | text animation built-ins |
| Type tool | vertical text, area text, path text |

**MOGRT round-trip:** Premiere renders templates through a lightweight AE runtime; text/fonts must be installed; fonts missing → fallback rendering.

**Cosmic Nix mapping:** `system20_project_templates.py` should define a `.cnxgt`-style template: comp JSON + exposed-control schema + expression bundle. The template author workflow: mark properties "exposed" in the UI → export JSON → the render pipeline (or aerender bridge) instantiates with data. Same idea as AE's Essential Graphics, JSON-native (see AE 04 §4).

---

## 5. Audio Effects (summary)

| Category | Effects |
|----------|---------|
| Amplitude | Amplify, Channel Volume, Dynamics Processing, Hard Limiter, Multiband Compressor, Single-band Compressor, Expander/Gate, Normalize |
| Delay & Echo | Analog Delay, Delay, Multitap Delay |
| Filter & EQ | FFT Filter, Graphic EQ (10/20/30-band), Notch/Hum Filter, Parametric EQ, Scientific Filter |
| Modulation | Chorus, Flanger, Phaser |
| Noise Reduction | DeNoise, DeHum, DeEsser, Spectral Noise Reduction |
| Reverb | Convolution Reverb, Reverb, Studio Reverb, Surround Reverb |
| Special | Distortion, Guitar Suite, Pitch Bender, Pitch Shifter, Vocal Enhancer |
| Utility | Invert, Remove DC Offset, Swap Channels |

---

## 6. Essential Sound & Loudness

| Feature | Detail |
|---------|--------|
| Essential Sound panel | tag clips (Dialogue/Music/SFX/Ambience) → one-click repair (reduce noise/reverb), clarity (EQ presets), ducking |
| Auto Ducking | music ducks under dialogue automatically |
| Loudness | loudness compliance workflows; **EBU R128 / ATSC A/85** measurement in the audio meters; Loudness Radar plugin (momentary/short-term/integrated true-peak) |
| Audio track mixer | track-by-track gain/pan/mute/solo |
| Clip mixer | clip-level gain/volume keyframes |
| Remix | AI-assisted auto-edit to duration (2023+) |
| Enhance Speech | AI dialogue cleanup |

**Web mapping:** audio mixing panel exists (`crimson/AudioMixer.tsx`). Loudness compliance (EBU R128 true-peak -1dBTP, integrated -23 LUFS) is a backend FFmpeg `loudnorm` filter — one render pass with measurement. The `waveformEngine.ts` exists for waveforms; add loudness readout.

---

## 7. Takeaways for Cosmic Nix

1. **Lumetri parameter model is the color spec** — copy its sections verbatim into `LumetriNode.tsx`; the existing node is the right UI, it needs the full parameter tree + curves.
2. **Scopes are the cheapest high-value win** — waveform/parade/vectorscope/histogram in WebGL (see AE 06 P1).
3. **Effect masking is mandatory** — per-effect ellipse/rect/polygon masks + feather + tracking.
4. **Audio: Essential Sound tagging + auto-duck + loudnorm** — the AI tagging layer (systems 21–25) can classify clips; ducking is a backend gain automation; loudness is FFmpeg.
5. **Effects per clip instance** — verify timeline store semantics.
6. **J/K/L + source monitor** — the professional feel layer.
