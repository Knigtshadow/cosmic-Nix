# 03 - Image Formats, LUT Formats & Color Math

**Web Platform Technology — for a local-first web video editor (Cosmic Nix).**
Covers the raster/LUT/color-basics formats the UI must ingest (still frames, EXR
render passes, LUTs, HDR) and how to decode + grade them in a browser/WebGL2 stack
with no CDN, no cloud API, on an RTX 5050 8GB GPU.

Sources: OpenEXR spec/site, Adobe Cube LUT 1.0 spec PDF, FFmpeg lut3d docs,
GitHub exrs-wasm README, pmndrs postprocessing `lut-3d.frag`, OpenColorIO ACES
configs README, ITU-R BT.709/BT.2020/IIRC-SRGB, Narkowicz 2016, Sobotka AgX,
deltatan's tonemapping reference.

---

## 1. OpenEXR — the working image of VFX

### 1.1 Channel model
Every EXR stores **one or more named channels**; each channel has a name, a data
type and separate x/y sampling rates. Real-world examples:

| Channel name | Meaning |
|---|---|
| `R G B A` | standard colour + alpha (sampling 1x1) |
| `Z` / `depth` | per-pixel linear depth (FLOAT, often subsampled) |
| `N` / `normal.x/y/z` | surface normals for lighting |
| `mv.x mv.y` | motion vectors for motion-paint/upsampling |
| `cy cy2` / `disco` | deep-composite sample data (variable samples per pixel) |

Supported channel data types (OpenEXR HDK):

| Type | Bits | Use |
|---|---|---|
| `HALF` | 16 | regular colour, half-float framebuffer |
| `FLOAT` | 32 | depth, normals, anything needing precision |
| `UINT` | 32 | discrete per-pixel data (object IDs, segmentation) |

EXR handles **multi-part** images and **arbitrary channel combinations** natively,
which is why it is the archive/render-pass format for the film pipeline.

### 1.2 Compression
| Method | Lossy? | Best for |
|---|---|---|
| `none` | no | data integrity (IDs, normals) |
| `RLE` | no | short rows, fast decode |
| `ZIPS` | no | small tiles (default for many) |
| `ZIP` | no | larger tiles |
| `PIZ` | no | noisy float data (photography, renders) |
| `PXR24` | lossy (32-bit float) | depth (lossy) |
| `DWAA` / `DWAB` | lossy | high-compression photo work |

### 1.3 What a browser can / cannot do
- **Can**: decode in-page via WebAssembly. `exrs` (Rust `exrs` crate compiled to
  `wasm32-unknown-unknown`) exposes a clean TS API: `init()`, then
  `decodeExr(bytes)`, `decodeRgbaExr(bytes)` → `{ width, height, interleavedRgbaPixels: Float32Array }`.
  Multiple layers, custom channel names, f16/f32/u32 precision, all compression
  methods supported. Result is a plain `Float32Array` you can upload as a
  WebGL2 `OES_texture_float`/`texture2D` (WebGL2 `texture3D` for true 3D).
- **Cannot**: read the binary in JS yourself — you need the WASM decoder, which is
  the standard path (TinyEXR WASM is a widely used alternative).
- **Perf note**: until WebAssembly threads exist, decode+encode of compressed
  files is single-threaded and slow on large files — keep EXR decode in a Web
  Worker and throttle/load proxies for big plates (bytestream + FFT-based
  preview).

### 1.4 Flow into WebGL (the Cosmic Nix pattern)
- Decode EXR → `Float32Array` per channel (`R,G,B` interleaved, or `getInterleavedPixels(['R','G','B','Z'])`).
- Upload each channel as its own WebGL2 texture (2D or 3D when WebGL2).
  - RGB → colour scene texture (linear half/float).
  - `Z` → depth texture (float) → `textureProj`/manual divide in shaders for
    SSAO, depth-of-field, occlusion.
  - `normals` → TBN/normal map in the lighting pass.
  - `motion vectors` → motion-blur advection pass.
- Server-side fallback: Python OpenEXR bindings / OpenImageIO decode for
  pre-processing (thumbnail generation, proxy, metadata extraction, colour
  conversion) before upload to the browser.

**Verdict: EXR is the recommended working format for render passes/depth/normals
in Cosmic Nix** because it is the only web-accessible float format with a real
browser decoder, and the RTX 5050's float16/float32 texture path handles it.

---

## 2. HDR still image formats
| Format | Type | Use | Browser notes |
|---|---|---|---|
| `.hdr` (Radiance) | 32-bit float, line-oriented | environment maps, HDRI | easy to parse by line, but no standard decoder |
| `.tif` / `.tiff` (float) | 32-bit float channels | high-quality stills, captures | needs TIFF reader; `exras`-family libs or server-side |
| `PFM` | 32-bit float, binary | single-channel (depth, height) | trivial to parse (magic `PF`/`Pf` + dims + binary data) |

Rule for a web app: **let the browser decode; pre-generate LDR previews for
sorting**. Upload raw EXR/PFM for analysis, fall back to JPEG/PNG preview for
the gallery view.

---

## 3. LUT file formats

### 3.1 `.cube` — Adobe / Iridas 3D LUT (de-facto standard)
Plain text. Required part is the grid; everything else has defaults.

**Header keywords**

| Keyword | Meaning |
|---|---|
| `TITLE "Name"` | display name (optional) |
| `LUT_1D_SIZE N` | 1D table length; N ∈ [2, 65536] |
| `LUT_3D_SIZE N` | 3D cube grid; N ∈ [2, 256] (FFmpeg accepts 2,17,32,33,64,128) |
| `DOMAIN_MIN rl gl bl` | input cube min; default `0 0 0` |
| `DOMAIN_MAX rh gh bh` | input cube max; default `1 1 1` |

**Data rows**

- 1D LUT: `N` rows, `R G B` floats, ascending sample order.
- 3D LUT: `N³` rows, one `R G B` triplet per input grid point.
- **Ordering is the gotcha**: *R varies fastest, then G, then B slowest*
  (innermost fast). The second line = one step of red with G/B at zero.
- Values are decimal floats in [0,1] (hex `0x` also accepted by some readers).
- `.cube` may also hold a 1D shaper followed by a 3D cube (1D first).

### 3.2 `.3dl` — Autodesk (Lustre / Flame)
- Integer output values, no explicit bit depth on the data rows (derived from
  header or max value 10/12/14/16-bit).
- **Blue varies fastest** — the exact opposite of `.cube`. Converting
  `.3dl` → `.cube` requires **transposing**, not copying.
- Optional `3DMESH Mesh <input> <out>` header; one line of input mesh points.

### 3.3 `.look` / `.ops` / ICC
- `.look` (DaVinci) and `.ops` (Baselight): include calibration/look data +
  LUTs; `.look` is the format Resolve's own grading engine writes.
- ICC profiles: device-independent, often used as 1D/curve transforms
  (precomputed into LUTs for realtime).

### 3.4 ffmpeg LUT filters
`ffmpeg -i in.mov -vf lut3d=file.cube -c:v libx264 out.mp4` accepts **both**
`.cube` and `.3dl`. `.cube` rows are `B` slowest → `R` fastest (matches the
Adobe spec); verify your reader's ordering on load.

---

## 4. Applying LUTs in shaders

### 4.1 WebGL 1 vs WebGL 2
- **WebGL 1**: no 3D textures → pack into a 2D texture. A `32×32×32` LUT
  becomes a `1024×32` texture; each row is one blue-slice of the cube. The
  shader picks the tile from the input blue channel, then samples `(red, green)`
  inside that tile. Works but indirect.
- **WebGL 2**: native `sampler3D` + `texture(lut, vec3(r,g,b))` → hardware
  trilinear interpolation. The recommended path for Cosmic Nix (RTX 5050 is
  WebGL 2).

### 4.2 Trilinear vs tetrahedral
Hardware trilinear (WebGL2 path) is fast but quantizes the fractional parts to 8
bits on common hardware, which shows as banding on small grids.

**Tetrahedral interpolation** (the film-industry standard, `LUT_3D_SIZE` 33+)
splits the cube into 6 tetrahedra per cell, finds the tetrahedron for the input
`rgb`, computes barycentric weights, and interpolates 4 neighbouring sample
points. Result: far fewer visible artifacts at `33×33×33`.

Reference: pmndrs `lut-3d.frag` implements the full decision tree (T1–T6
tetrahedron selection + manual barycentric interpolation). Key GLSL structure:

```glsl
// WebGL 2, tetrahedral LUT sample
uniform mediump sampler3D lut;   // 32x32x32 or 64x64x64
uniform int  lutSize;            // 33, 65, 129 ...

vec3 applyLUT(vec3 rgb) {
    // scale to [0, lutSize-1]
    vec3 p  = floor(rgb * (float(lutSize) - 1.0));
    vec3 f  = rgb * (float(lutSize) - 1.0) - p;

    // tetrahedron determined by ordering of (r,g,b) after subtracting cell start
    // ... (T1..T6 mapping, then 4 texture fetches at tetrahedron corners) ...
    vec4 n1 = texture(lut, vec3(p + vec3(0,0,0)));
    vec4 n2 = texture(lut, vec3(p + vec3(1,0,0)));
    vec4 n3 = texture(lut, vec3(p + vec3(0,1,0)));
    vec4 n4 = texture(lut, vec3(p + vec3(0,0,1)));
    // barycentric weights from f
    vec4 w  = vec4(1.0 - f.x, f.x - f.y, f.y - f.z, f.z);
    return (w * mat4(n1, n2, n3, n4)).xyz;
}
```

**CPU-side resize strategy** (a real optimisation for small grids):
- Keep a 17³ TETRA LUT on the GPU for preview, and do a one-time 64³
  tetrahedral-upsampled LUT on the CPU (or a compute shader) for the final
  grade. Tet interpolation of a smaller LUT gives a larger effective resolution
  at a fraction of the bandwidth.

### 4.3 .cube loader (TypeScript)
```ts
export interface CubeLut { title: string; size: number; domainMin: [number,number,number]; domainMax: [number, number, number]; data: Float32Array; } // rows: R,G,B fastest
export function parseCube(text: string): CubeLut {
  const lines = text.split(/\r?\n/);
  let size = 33, dmin = [0,0,0], dmax = [1,1,1];
  let mode: '1d'|'3d' = '3d';
  const rows: [number, number, number][] = [];
  for (const raw of lines) {
    const t = raw.trim();
    if (!t || t.startsWith('#')) continue;
    const kw = t.split(/\s+/)[0].toUpperCase();
    if (kw === 'LUT_1D_SIZE') { mode = '1d'; size = parseInt(t.split(/\s+/)[1], 10); }
    else if (kw === 'LUT_3D_SIZE') { mode = '3d'; size = parseInt(t.split(/\s+/)[1], 10); }
    else if (kw === 'DOMAIN_MIN') { dmin = t.split(/\s+/).slice(1).map(Number) as [number, number, number]; }
    else if (kw === 'DOMAIN_MAX') { dmax = t.split(/\s+/).slice(1).map(Number) as [number, number, number]; }
    else if (mode === '3d' && rows.length < size*size*size) rows.push(t.split(/\s+/).map(Number) as [number, number, number]);
    else if (mode === '1d' && rows.length < size) rows.push(t.split(/\s+/).map(Number) as [number, number, number]);
  }
  if (rows.length !== (mode === '3d' ? size*size*size : size)) throw new Error(`Expected ${mode==='3d'?size*size*size:size} rows, got ${rows.length}`);
  return { title: 'Untitled', size, domainMin: dmin, domainMax: dmax, data: new Float32Array(rows.flat()) };
}
// sample (trilinear, WebGL2-friendly)
export function sampleCube(lut: CubeLut, rgb: [number,number,number], gl: WebGL2RenderingContext): [number,number,number] {
  const { size, domainMin, domainMax, data } = lut;
  const inv = [1/(domainMax[0]-domainMin[0]), 1/(domainMax[1]-domainMin[1]), 1/(domainMax[2]-domainMin[2])];
  const i = [ (rgb[0]-domainMin[0])*inv[0]*(size-1), (rgb[1]-domainMin[1])*inv[1]*(size-1), (rgb[2]-domainMin[2])*inv[2]*(size-1) ];
  const i0 = [Math.floor(i[0]), Math.floor(i[1]), Math.floor(i[2])];
  const f  = [i[0]-i0[0], i[1]-i0[1], i[2]-i0[2]];
  const off = (i0[2]*size + i0[1])*size + i0[0]; // R fastest, then G, then B (matches .cube row order)
  const base = (i0[2]*size + i0[1])*size + i0[0];
  // ... clamp, trilinear blend across 8 neighbours (indices base, base+1, base+size, base+size+1, ...)
  return [0,0,0]; // placeholder
}
```

---

## 5. 1D LUTs and curve LUTs
- A 1D LUT maps one channel independently (`R→R'`, `G→G'`, `B→B'`) — it cannot
  do cross-channel shifts (hue rotations are a classic failure).
- `.cube` files may put the 1D shaper first, then the 3D cube; ffmpeg applies
  them in file order.
- In shaders, 1D LUTs are a 1-row 2D texture (or a 1D `texture1D` in WebGL2).
- Curve LUTs (cdot/vectorscan-style) and ASC-CDL-style T/R/S matrices are the
  next layer up: they are **3×3 matrices + offsets** — exactly what a GPU
  `mat3` uniform + `texture()` chain does. Value `R = clamp(M * rgb + offset,
  0, 1)`.
- Recommendation: implement **linear RGB → graded RGB** as a uniform `mat3`
  channel in the shader graph, and promote a `.cube` to a mat3 only when the
  transform is colour-balance/tilt-only (cheap, per-frame-switchable).

---

## 6. Tone mapping — HDR → display

| Operator | Formula / shape | Character |
|---|---|---|
| **Reinhard** (2002) | `L / (1 + L)`; extended: `L·(1 + L/Lw²) / (1 + L)` | gentle, cheap, highlights can go milky |
| **ACES filmic (Narkowicz 2016)** | `clamp((x·(a·x+b)) / (x·(c·x+d)+e), 0, 1)`, `a=2.51, b=0.03, c=2.43, d=0.59, e=0.14` | S-curve with shoulder; the "cinematic" default; oversaturates bright colours slightly vs the true ACES fit |
| **Hable** (Unreal) | identical to ACES filmic, peak-aware white scaling | same S-curve; the real-time default |
| **AgX** (Sobotka, Blender default) | inset matrix → `log2` encode → polynomial sigmoid → outset matrix | **hue-stable**: desaturates gracefully toward white instead of neon primaries on overexposed highlights; the modern choice |

**Pattern**: exposure is a multiplicative knob applied **before** the curve
(±5 stops); white point sets how much headroom maps to white. Never just clamp —
clamping is the worst possible tone mapper (hard clips, blown highlights).

---

## 7. Colour spaces and matrices
- **BT.709** (sRGB primaries + sRGB transfer): the web/broadcast reference.
  sRGB and BT.709 share chromaticities and white point (D65); only the transfer
  function differs.
- **BT.2020**: UHD gamut. Matrix from BT.2020 RGB → BT.709 RGB (ITU-R BT.2407):
  ```
  out_r = 0.6370·r + 0.1446·g + 0.1689·b
  out_g = 0.2627·r + 0.6780·g + 0.0593·b
  out_b = 0.0193·r + 0.1192·g + 0.9505·b          (approx, per ITU-R BT.2407)
  ```
- **DCI-P3** (SMPTE RP 431-2): the digital-cinema gamut; primaries:
  Red `(0.680, 0.320)`, Green `(0.265, 0.690)`, Blue `(0.150, 0.060)`,
  White D65.
- sRGB→XYZ matrix (BT.709): `X=0.4124R+0.3576G+0.1805B`, `Y=0.2126R+0.7152G+0.0722B`,
  `Z=0.0193R+0.1192G+0.9505B`; inverse (7-decimal digits):
  `[3.2406255, -1.5372080, -0.4986286]`, `[-0.9689307, 1.8757561, 0.0415175]`,
  `[0.0557101, -0.2040211, 1.0569959]`.
- **Windows/WCS display pipeline** pattern:
  `SourceRGBtoXYZ × XYZtoXYZAdjust × XYZtoTargetRGB` — always go through an
  absolute colour space (CIEXYZ) to avoid matrix-order mistakes.

### 7.1 The ACES transform family (what Resolve and modern DI use)
ACES = Academy Color Encoding System, scene-referred, camera-agnostic:
1. **IDT** — camera-specific Input Device Transform (ARRI LogC, Sony S-Log3,
   RED IPP2, etc.) → scene-linear **ACES2065-1** (`AP0` primaries). CLF
   (Common LUT Format) is the exchange container for camera IDTs.
2. **LMT** — optional Look Modification Transform (film emulation, directorial
   look) in ACES space.
3. **RRT** — Reference Rendering Transform: fixed, canonical
   scene-linear → display-referred (`OCES`).
4. **ODT** — Output Device Transform → final display space:
   Rec.709/sRGB (web), P3-D65, Rec.2020 ST2084 (HDR 1000 nits), DCI-P3.

**Colourspace family** (from colour-science OCIO configs): `ACES2065-1`,
`ACEScg` (AP1, the compositing working space), `ACEScc`, `ACEScct`,
`ACESproxy` (on-set preview). **Rule**: deliver VFX plates in `ACEScg` or
`ACES2065-1`, never `ACEScc`/`ACEScct` (those are colour-correction items only).

**Working pattern for Cosmic Nix**: store a `.ocio` config per project, support
the usual IDT/ODT selection per clip (isolate each camera's IDT), and ship the
ACES 1.3 OCIO config from
`https://github.com/colour-science/OpenColorIO-Configs` for offline use.

---

## 8. Free ACES / film-look LUTs (offline, legal)
- **oscars.org ACES downloads** — official ACES toolkits, configs, and
  reference LUTs (ACES 1.3 / 2.0 compatibility); the authoritative offline
  source. (`https://www.oscars.org/aces`)
- **colour-science OpenColorIO-Configs** — the reference implementation of the
  ACES transforms (git) — the ground truth for IDT/ODT matrices.
- **Film emulation / movie LUT packs** — ship a curated offline set
  (e.g. "Cinematic", "Teal & Orange", "Film Stock emulations") with fixed
  licensing per pack; never bundle Adobe/Lustre proprietary LUTs without a
  license.
- **Licensing**: LUTs are intellectual property of their creator. Offer them as
  toggles with an "About / license" row, and keep the repo free of proprietary
  binaries.

---

## 9. Quick decision table for Cosmic Nix

| Need | Format | Path |
|---|---|---|
| Render passes, depth, normals, HDR stills | `.exr` (FLOAT/HALF, PIZ/ZIP) | `exrs` WASM in a worker + WebGL2 `OES_texture_float` |
| Accessing arbitrary channels by name | `.exr` | `decodeExr` → `layer.getInterleavedPixels(['Z'])` |
| Colour grading that just switches looks | `.cube` | TS parser → `Float32Array` → WebGL2 `sampler3D` / tetrahedral shader |
| Filmic / cinematic grade variation | `.cube` 33³ | CPU tetrahedral upscale of a 17³ source LUT |
| HDR tone mapping | — | `filmic_aces` (Narkowicz) for now; `agx` when hue stability is needed |
| Working pipeline references | ACES | OCIO 1.3 config from colour-science repo (offline download) |
| Preview thumbnails | JPEG/PNG | browser decode; EXR/float for analysis |

---

*Last verified: October 2026 · Sources cited inline · Written for Cosmic Nix
(local-first, offline, WebGL2, RTX 5050).*
