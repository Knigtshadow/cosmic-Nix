# AE 02 — Effects & Plugins Catalog

> The complete built-in effects catalog, the .aex plugin SDK architecture, and the 272-GPU-shader inventory. Sources: Adobe HelpX effect list (https://helpx.adobe.com/my_en/after-effects/desktop/apply-effects-and-animation-presets/effects-and-animation-presets/effect-list.html), local install inventory (383 `.aex` files, 272 `.csod` shader libraries), project doc `docs/research/AE2026_KNOWLEDGE.md`.

---

## 1. Built-in Effects by Category (complete)

Effects live in `Support Files/Plug-ins/Effects/` as `.aex` plugins — even "built-in" effects are plugins to the same SDK.

### 3D Channel
Extract 3D data: 3D Camera Tracker, 3D Glasses, Depth of Field, Depth Matte, EXtractoR, Fog 3D, ID Matte, IDentifier

### Audio
Backwards, Bass & Treble, Delay, Flange & Chorus, High-Low Pass, Modulator, Parametric EQ, Reverb, Stereo Mixer, Tone

### Blur & Sharpen
Bilateral Blur, Box Blur, Camera Lens Blur, Camera-Shake Deblur, Channel Blur, Compound Blur, Directional Blur, Fast Box Blur, Gaussian Blur, Lens Blur, Radial Blur, Radial Shadow Blur, Reduce Interlace Flicker, Sharpen, Smart Blur, Unsharp Mask

### Channel
Alpha Levels, Arithmetic, Blend, Calculations, Channel Combiner, Compound Arithmetic, Minimax, Remove Color Matting, Set Channels, Set Matte, Shift Channels, Solid Composite

### CCA (CycoreFXHD-style)
CC Blobbylize, CC Bubbles, CC Drizzle, CC Flo Motion, CC HexTile, CC Kaleida, CC Mr. Mercury, CC Page Turn, CC Particle Systems II, CC Particle World, CC Pixel Polly, CC Rainfall, CC scatterize, CC Slant, CC Smear, CC Snowfall, CC Split, CC Split2, CC Star Burst, CC Threads, CC Time Blend FX, CC Toner, CC Vector Blur, CC Cylinder

### Color Correction
Auto Color, Auto Contrast, Auto Levels, Black & White, Brightness & Contrast, Broadcast Colors, CC Color Neutralizer, Change Color, Change to Color, Channel Mixer, Color Balance, Color Balance (HLS), Color Link, Color Stabilizer, Colorama, Curves, Equalize, Exposure, Gamma/Pedestal/Gain, Gradient Ramp, Hue/Saturation, Leave Color, Levels, Levels (Individual Controls), Lumetri Color, Photo Filter, PS Arbitrary Map, Selective Color, Shadow/Highlight, Tint, Tritone, Vibrance

### Distort
Bezier Warp, Bulge, Corner Pin, Displacement Map, Liquify, Magnify, Mesh Warp, Mirror, Offset, Optics Compensation, Polar Coordinates, Reshape, Ripple, Rolling Shutter Repair, Smear, Spherize, Transform, Turbulent Displace, Twirl, Warp, Wave Warp, **CC Glass, CC Lens, CC Power Pin, CC Slant, CC Blobbylize, CC Bend It, CC Bender, CC Flo Motion, CC Jaws, CC Page Turn, CC Pixel Polly, CC Ribbon Wipe, CC Scale Wipe, CC Threads, CC Twister, CC WarpoMatic**

### Expression Controls
Angle Control, Checkbox Control, Color Control, Layer Control, Point Control, Slider Control

### Generate
4-Color Gradient, Advanced Lightning, Audio Spectrum, Audio Waveform, Beam, CC Glue Gun, CC Light Burst, CC Light Rays, CC Light Sweep, Cell Pattern, Checkerboard, Circle, Ellipse, Eyedropper Fill, Fill, Fractal, Grid, Lens Flare, Paint Bucket, Radio Waves, Scribble, Stroke, Vegas, Write-on

### Keying
Advanced Spill Suppressor, CCSimple Wire Removal, Color Difference Key, Color Key, Color Range, Difference Matte, Extract, Inner/Outer Key, Key Cleaner, Keylight (1.2), Linear Color Key, Luma Key, Spill Suppressor

### Matte
Matte Choker, Simple Choker

### Noise & Grain
Add Grain, Dust & Scratches, Fractal Noise, Match Grain, Median, Noise, Noise Alpha, Noise HLS, Noise HLS Auto, Remove Grain

### Obsolete (legacy, kept for compat)
3D Glasses (old), Basic 3D, Basic Text, Lightning, Path Text

### Perspective
3D Camera Tracker, Basic 3D, Bevel Alpha, Bevel Edges, CC Cylinder, CC Sphere, CC Spotlight, Drop Shadow, Radial Shadow, Transform (3D-aware)

### Simulation
Card Dance, Caustics, Foam, Particle Playground, Shatter, Wave World

### Stylize
Brush Strokes, Cartoon, Color Emboss, Emboss, Find Edges, Glow, Mosaic, Motion Tile, Posterize, Roughen Edges, Scatter, Strobe Light, Texturize, Threshold, Write-on, **CC Burn Film, CC Glass, CC Kaleida, CC RepeTile, CC Vignette**

### Synthetic Aperture CF Color Finesse
CF Color Finesse 3, CF Color Neutralizer

### Text
Numbers, Timecode

### Time
CC Force Motion Blur, CC Wide Time, Echo, Faux Motion Blur, Frame Difference, Offset Frame, Posterize Time, Time Difference, Time Displacement, Timewarp, Temporal Blur, Trails

### Transition
Block Dissolve, Card Wipe, Gradient Wipe, Iris Wipe, Linear Wipe, Radial Wipe, Venetian Blinds, **CC Glass Wipe, CC Grid Wipe, CC Image Wipe, CC Jaws, CC Light Wipe, CC Line Sweep, CC Radial ScaleWipe, CC Scale Wipe, CC Twister, CC WarpoMatic**

### Utility
Apply Color LUT, Cineon Converter, Color Profile Converter, Comp Calculator, Gain, HDR Compander, HDR Highlight Compression

---

## 2. The .aex Plugin SDK (AEGP API)

**What a plugin is:** a compiled `.aex` file registering with AE via the **AEGP** (After Effects General Plug-in) C API. Both effects and *anything scriptable* plug into the same suites architecture.

### API surface structure

| Layer | Contents |
|-------|----------|
| **Suites** | Versioned C interfaces (`SPBasicSuite` root): `AEGP_CompSuite`, `AEGP_LayerSuite`, `AEGP_EffectSuite`, `AEGP_KeyframeSuite`, `AEGP_RenderSuite`, `AEGP_CollectionSuite`, `PF_Cmd` |
| **PF (Effects) API** | Effect entry point `PF_EffectMain`, parameter definitions (`PF_ParamDef`), custom UI/arb data, `PF_InData`/`PF_OutData` per-frame context, smart render (`PF_PreRender`/`PF_SmartRender`) |
| **Render pipeline hooks** | Pre-render (declare dependencies), Smart Render (GPU-accelerated frame processing), frame checkout/checkin |
| **Custom UI** | Effects can host custom parameter UIs (sliders, angle dials, color wheels, custom controls) |
| **Command system** | `AEGP_Command`, menu registration, custom keyframes/markers |

**The critical 2020s+ capability:** the **Smart Render API** — effects declare what they need (input frames, params) per frame, and AE's GPU backend (`.csod` shader dispatch via `AeCompute.dll`) can execute the effect on GPU without CPU round-trips. That's how GPU acceleration is implemented per effect.

**Web analog:** Cosmic Nix's `shader-pipeline.ts` + `effect-chain.ts` already implement a simplified smart-render (effects are GLSL fragment chains); the full arb-data/custom-UI dimension doesn't exist on the web and shouldn't.

---

## 3. The GPU Shader Inventory (272 .csod libraries, 225+ entrypoints)

Verified from the local install `Support Files/PTX/HLSL/`. Each `.csod` directory = one compiled HLSL shader library with an `Entrypoints.json` listing kernel functions. The **complete catalog with implementation hints is already maintained in the project skill `video-effects-shader-reference`** — the summary:

| Group | Count | Key entrypoints |
|-------|-------|-----------------|
| Color Correction | 28 | `RGBColorCorrectorKernel`, `Curves`, `Levels`, `HueSatKernel`, `ColorMatchKernel`, `Rec709toPQKernel` |
| Color Conversion | 20 | `PixelFormatConvert_*` (444/422/420, YUV bi-planar), `TransferKernel`, `ACEOptRGBtoRGBKernel` (3-stage: RGB→RGB, Model→ICC, ICC→Model) |
| Blur & Sharpen | 12 | `VerticalRecursiveGaussianRGBAF32_kernel` + `HorizontalRecursiveGaussianRGBAF32_kernel` (**separable gaussian = the gold standard**), `FastBoxBlurKernel` (preview), `DirectionalBlur_Shear*`, `BilateralBlurKernel`, `UnsharpMaskKernel` |
| Keying | 7 | `UltraKey` (chroma keyer), `fxKeyerKernel`, `TrackMatte`, `SetMatte_Channel_*` (10 kernels — matte from any channel) |
| Stylize/Distortion | 24 | `SpherizeKernel`, `TwirlKernel`, `WaveWarpLow/HighQualityKernel`, `GlowKernel`, `CornerPinGPUCore`, `TransformWithMotionBlur` |
| Noise & Texture | 4 | **`AEFX_FractalNoise` — 19 kernels**: FracBASIC, FracTURB-SHARP, FracTURB-BASIC, FracTURB-SMO, FracDYN-STD/PRO/TWI, FracEXTRA-SMEA/SWIR/MAX/ROCK/CLOU/TERR/SCAL, FracSMALLBUMPS, FracSTRING, FracDELTAS |
| Convolution | 14 | `ConvolveH`/`ConvolveV` (separable), median 3×3/5×5/7×7 H+V, `fxSobelOperatorKernel`, Kuwahara 5×5/7×7, `fxBloomH`/`fxBloomV` |
| Scopes | 6 | `WaveformKernel`, `VectorscopeKernel`, `RGBParadeScopeKernel`, `IrHistogramKernel` |
| VR/360° | 11 | `VRProject2DGPU`, `VRRotateSphereGPU`, `VRChromaticAberrationGPU`, `VRDenoiseGPU` |
| Optical Flow | 4 | `OpticalFlowKernelsFlow`, `...Filter`, `...Image`, `...Debug` |
| Transitions/Compositing | 13 | `CompositeKernel`, `CrossDissolveKernel`, `COMPOP_FADE`, `COMPOP_LUT3D`, `COMPOP_LUT3D_TetrahedralInterpolation` |
| Adjustment/Utility | 24 | `AdjustmentLayerKernel`, `SolidFillKernel`, `CropKernel`, `Posterize`, `Threshold`, `TimeCode`, `FindMax` |
| 3D/Texture | 9 | `Basic3D`, `TextureConv*`, `TextureComputeMeanFromSummedAreaTable` |
| AI/Computational | 3 | `MLStabilizer`, `DigitalGlitchGPU`, `RemoveFlickerSource` |
| Test/Benchmark | 17 | kernel launch/memory benchmarks (not for production) |

**Naming patterns:** `*H`+`*V` = separable (two 1D passes); `*_NVIDIA`/`*_AMD` = vendor-optimized; `ACEOpt*` = Adobe Color Engine; `COMPOP_*` = compositing ops; `PrColor*` = Premiere color pipeline.

### What this means for Cosmic Nix

1. **Gaussian blur reference:** implement the separable recursive gaussian (`VerticalRecursiveGaussianRGBAF32` + Horizontal) for render quality; use box blur for preview. The `shader-pipeline.ts` should expose both with a quality toggle.
2. **Color pipeline is 3-stage:** RGB→RGB (working space) → Model→ICC (working→profile) → ICC→Model (profile→working). Implement the same three-stage structure for accurate color.
3. **19 fractal noise types** — the WebGL implementation needs Perlin/Simplex noise + the FracBASIC/FracTURB/FracDYN variants to match AE; most common three cover 90% of use.
4. **Separable convolution everywhere possible** — any effect with H/V variants is O(2n) instead of O(n²).
5. **The scopes** (waveform/vectorscope/parade/histogram) are cheap to implement in WebGL and high-value for a color workflow — no equivalents exist in Cosmic Nix yet.

---

## 4. Third-Party Plugin Families (from local install)

| Family | Count/Detail | Function |
|--------|--------------|----------|
| **CycoreFXHD** | 76 effects (BallAction, Bender, BendIt, Blobbylize, BlockLoad, Bubbles, BurnFilm, ColorNeutralizer, ColorOffset, Composite, CrossBlur, Cylinder, Drizzle, Environment, FloMotion, ForceMB, Glass, GlassWipe, GlueGun, Griddler, GridWipe, Hair, HexTile, ImageWipe, Jaws, Kaleida, Kernel, Lens, LightBurst, LightRays, LightSweep, LightWipe, LineSweep, MrMercury, MrSmoothie, Overbrights, PageTurn, ParticleSystems/II/LE, PixelPolly, Plastic, PowerPin, PW, RadialBlur, RadialFastBlur, RadialScaleWipe, Rain, Rainfall, RepeTile, RipplePulse, ScaleWipe, Scatterize, SimpleWireRemove, Slant, Smear, Snow, Snowfall, Sphere, Split, Split2, Spotlight, StarBurst, Threads, Threshold, ThresholdRGB, Tiler, TimeBlend, TimeBlendFX, Toner, Twister, VectorBlur, Vignette, WarpoMatic, WideTime) | Classic VFX suite |
| **Keylight** | 1 | Industry-standard chroma keyer (green screen) — licensed to Foundry |
| **mochaAE** | — | Boris FX planar tracking + rotoscoping |
| **Cineware by Maxon** | — | Cinema 4D scene integration |
| **Sapphire/others** | not installed | Common third-party suites (GenArts/Boris) |

**Implication:** 383 installed `.aex` plugins = the effect universe AE covers. Cosmic Nix will realistically implement ~80–150 effects natively (WebGL shader chain) and delegate exotic ones to the `aerender` bridge. The catalog above is the prioritization checklist — implement by category frequency: Color Correction > Distort > Blur > Generate > Stylize > Keying > Simulation > 3D Channel.
