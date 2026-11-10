# 02 — Tracking & Stabilization Technology (Local Computer Vision)

*Researched October 2026. Grounded in OpenCV 4.13/5.0 API docs, FFmpeg `vid.stab` docs, the Boris FX Mocha 2026 user guide, the DIS optical-flow paper (Kroeger et al., ECCV 2016), and measured WebAssembly-vs-native OpenCV benchmarks. Source URLs at the end.*

Scope: the **local implementation technology** behind the four tracking features Cosmic Nix needs. Feature-level behaviour of AE's Warp Stabilizer / mocha, Premiere's mask tracking, and Resolve's Point/Planar tracker is covered in folders `01`–`03`; this file answers "what do we actually *run*".

---

## 1. Point Tracking — KLT Sparse Optical Flow

### 1.1 The algorithm

LK closes the system with a 3×3 patch — 9 equations, 2 unknowns, least-squares solved into a 2×2 normal matrix, the same structure-tensor product Harris corner detection uses. That is *why corners are the points that track well*. Plain LK fails on large motion; the **pyramid** fixes it by downsampling so large motion becomes small motion, solved coarse-to-fine. Hence `PyrLK` ([OpenCV Optical Flow tutorial](https://docs.opencv.org/4.13.0/d4/dee/tutorial_optical_flow.html)).

### 1.2 `calcOpticalFlowPyrLK` — signature and defaults

```
cv.calcOpticalFlowPyrLK(prevImg, nextImg, prevPts, nextPts, status, err,
                        winSize=Size(21,21), maxLevel=3,
                        criteria=TermCriteria(COUNT+EPS, 30, 0.01),
                        flags=0, minEigThreshold=1e-4)
```

| Parameter | Default | Controls | Cosmic Nix guidance |
|---|---|---|---|
| `winSize` | 21×21 | LK search window per point | 15–21 at 1080p; smaller = less blur-sensitivity, weaker on large motion |
| `maxLevel` | 3 | Pyramid depth (0 = single-level LK) | **3–5 for 1080p**; 0 only for sub-10px motion |
| `criteria` | 30 iters / 0.01 eps | Convergence of the iterative solve | Keep default; 30 iterations is generous and cheap |
| `minEigThreshold` | 1e-4 | Rejects near-singular local gradient matrices | Leave alone — this is your aperture-problem filter |
| `flags` | 0 | `OPTFLOW_USE_INITIAL_FLOW` / `LK_GET_MIN_EIGENVALS` | `OPTFLOW_USE_INITIAL_FLOW` when warm-starting from a predicted position |

`status[i] == 1` means point *i* was found; `err[i]` is the residual. **Always drop `status == 0` points before doing any math** — silently averaging lost points is the most common cause of drifting tracks.

### 1.3 Feature selection with `goodFeaturesToTrack` (Shi-Tomasi)

```
cv.goodFeaturesToTrack(image, corners, maxCorners, qualityLevel, minDistance,
                       mask=noArray(), blockSize=3, useHarrisDetector=false, k=0.04)
```

Harris scores corners by `R = λ₁λ₂ − k(λ₁+λ₂)²`; Shi & Tomasi (1994, *Good Features to Track*) replaced it with **`R = min(λ₁, λ₂)`**, which tracks better empirically. The function rejects everything below `qualityLevel`, sorts survivors by quality descending, and greedily returns the N strongest at least `minDistance` apart ([OpenCV Shi-Tomasi tutorial](https://docs.opencv.org/4.13.0/d4/d8c/tutorial_py_shi_tomasi.html)).

| Parameter | Recommended | Why |
|---|---|---|
| `maxCorners` | 200–1000 | 200 for 2D motion estimation, 500+ for homography, >2000 buys almost nothing |
| `qualityLevel` | 0.01–0.05 | Relative to the strongest corner; 0.01 is the doc example |
| `minDistance` | 10–30 px at 1080p | Enforces spatial spread — clustered corners bias the motion estimate |
| `mask` | quad interior | **The planar-tracking hook** — restrict detection to the user's selected region |

### 1.4 Accuracy vs speed

| Lever | Faster | More accurate |
|---|---|---|
| Point count | 100 | 500–1000 |
| `winSize` | 15×15 | 25×25 |
| `maxLevel` | 2 | 4–5 |
| Re-detect features | every 15 frames | never |

Tracked features slide, die, or cluster on one moving object. The standard mitigation is **re-detection every ~15 frames**, re-seeding from `goodFeaturesToTrack` on the current frame. Re-detecting every frame costs a full corner-detection pass per frame — the biggest CPU line item in a naive implementation.

---

## 2. Planar Tracking — Homography

### 2.1 The math

A homography is a 3×3 matrix (8 DOF) mapping a plane in one image to the same plane in another. It needs **4+ correspondences** minimum — 4 points give exactly 8 equations for 8 unknowns, so 4 is degenerate for robustness and **5–20 well-spread points** is the working range ([OpenCV feature-homography tutorial](https://docs.opencv.org/4.13.0/d1/de0/tutorial_py_feature_homography.html)).

```
H, mask = cv2.findHomography(srcPoints, dstPoints, cv2.RANSAC, ransacReprojThreshold=3.0)
```

`RANSAC` is what makes this usable on real footage: it samples minimal 4-point sets, keeps the model with the most inliers, and **returns an inlier mask** — a free quality signal, since `mask.sum() / len(mask)` is your per-frame confidence. Default threshold 3 px; loosen to 5 px on noisy or motion-blurred footage. Guard collinear points, corner-clustered points, and near-edge-on planes; `findHomography` still returns *something*, so always check the inlier ratio.

### 2.2 How mocha-style planar trackers actually work

Mocha's documented architectural claim: **"There Are No Point Trackers."** It tracks a user-defined *plane*; splines are search areas, not the track ([Mocha 2026 User Guide](https://borisfx.com/documentation/mocha/2026.0.0/)):

1. **Spline = search region, not the track.** *"The spline movement is not the tracking data."* Moving the spline does not change recorded motion.
2. **Majority-pixel consensus.** The tracker searches the detail inside the spline in the next frame and discards motion that doesn't conform to the majority — draw loosely, and outliers are rejected automatically.
3. **Motion model is user-selectable**: Translation, Scale, Rotation, Shear, Perspective, Mesh. Documented shear-vs-perspective distinction: shear is warping in two corners (a torso rotating slightly), perspective is significant rotation away from the viewer (a truck's front turning a corner).
4. **Occlusion handling via exclusion zones** — a second spline inside the first subtracts a region (the flower on the table). The tracked matte is outer spline minus inner ones.
5. **GPU or CPU** — GPU by default, falling back to CPU.

That majority-consensus behaviour is functionally a robust estimator over a dense patch population — the same job RANSAC does on sparse correspondences, over regions rather than point pairs.

### 2.3 Screen-replacement pipeline

```
1. User draws a quad around the screen (frame N)
2. cv2.goodFeaturesToTrack(gray, mask=quadInterior)   → seed points inside the quad
3. for each subsequent frame:
     calcOpticalFlowPyrLK(prev, curr, prevPts, currPts, status, err)
     keep only status==1 correspondences
     H, inliers = findHomography(prevPts, currPts, RANSAC, 3.0)
     H_cumulative = H_cumulative @ H                      # accumulate to reference frame
     confidence = inliers / kept_points
4. Output per-frame 3x3 H
```

Accumulating relative homographies is essential — a per-frame-only homography drifts without bound over a few hundred frames. Then invert: placing a replacement image *into* the screen needs `H⁻¹`, mapping screen→destination. The compositor's corner-pin node consumes the four transformed corners, i.e. `cv2.perspectiveTransform(quadCorners, H_inverse)`.

**Re-seeding matters most here**: when the screen slides partly out of frame, the inlier count collapses. Re-run `goodFeaturesToTrack` inside the *predicted* (H-projected) quad, not the original one.

---

## 3. Camera Stabilization

### 3.1 2D stabilization

Four stages:

1. **Estimate global motion per frame** — for handheld shake, `estimateAffinePartial2D(prev, curr, RANSAC)` (translation + rotation + uniform scale) is the right model; a homography can be fooled by perspective-looking noise.
2. **Accumulate** into an absolute camera path.
3. **Smooth the path** — quality lives almost entirely here. A moving-average or Gaussian low-pass over the translation/rotation/scale curves extracts intentional motion (a pan) from noise (the shake). The residual is the correction.
4. **Warp each frame by the inverse correction, then crop/zoom to hide the invalid border.**

OpenCV's `videostab` module exposes exactly this decomposition, worth mirroring ([OpenCV Global Motion Estimation](https://docs.opencv.org/5.0/extra_modules/videostab_motion.html)):

| `videostab` element | Role |
|---|---|
| `MotionModel`: `MM_TRANSLATION`, `MM_SIMILARITY`, `MM_AFFINE`, `MM_HOMOGRAPHY` | Motion model, per-frame |
| `estimateGlobalMotionRansac(p0, p1, model, RansacParams)` | Robust per-frame fit; returns RMSE + inlier count |
| `estimateGlobalMotionLeastSquares(...)` | Non-robust refit on the inliers |
| `GaussianMotionFilter(radius, stdev)` | The smoothing stage |
| `ensureInclusionConstraint(M, size, trimRatio)` | Clamp the crop so we never sample outside the frame |
| `estimateOptimalTrimRatio(M, size)` | Derive the minimal crop guaranteeing no border |

**Crop-to-hide-shake is the honest limitation of 2D stabilization.** Correcting shake shifts the frame, pulling in empty pixels at the edge. Options: crop in (a 10% correction on 1080p costs ~10% of the frame), zoom in (same cost), or fill the border (looks wrong). This is why *every* consumer stabilizer has a "smoothness" slider trading how much the camera may pan against how much you must crop. Budget **~8–15% zoom/crop for moderate shake** and state it in the UI.

### 3.2 3D stabilization

3D stabilization recovers camera *pose* rather than an image-space transform, removing rotation on all three axes and separating parallax from pan. It needs calibrated intrinsics plus a structure-from-motion solve over many frames. **Out of scope for Cosmic Nix** — materially more code, needs calibration, and produces rolling-shutter-adjacent artifacts needing their own correction pass. Ship 2D only.

### 3.3 FFmpeg `vid.stab` — the zero-effort backend path

The pragmatic answer, available in any FFmpeg built with `--enable-libvidstab`. Two passes:

```
# Pass 1 — analyze (writes transforms.trf)
ffmpeg -i input.mp4 -vf vidstabdetect=shakiness=5:accuracy=15:result=transforms.trf -f null -
# Pass 2 — apply
ffmpeg -i input.mp4 -vf vidstabtransform=smoothing=10:optzoom=2,unsharp=5:5:0.8:3:3:0.4 out.mp4
```

`vidstabdetect` ([FFmpeg docs](https://ayosec.github.io/ffmpeg-filters-docs/8.0/Filters/Video/vidstabdetect.html)):

| Option | Range | Default | Meaning |
|---|---|---|---|
| `shakiness` | 1–10 | 5 | How shaky / how fast the camera is assumed to be |
| `accuracy` | 1–15 | 15 | Detection accuracy; **15 is already the default** |
| `stepsize` | — | 6 | Search step; region around the minimum scanned at 1 px resolution |
| `mincontrast` | 0–1 | 0.3 | Fields below this local contrast are discarded |
| `tripod` | frame no. / 0 | 0 | Compare all frames against a reference frame for a locked-off look |
| `fileformat` | `ascii` / `binary` | `binary` | `binary` is ~40% smaller |
| `show` | 0–2 | 0 | Visualize fields + transforms for debugging |

`vidstabtransform` ([FFmpeg docs](https://ayosec.github.io/ffmpeg-filters-docs/8.0/Filters/Video/vidstabtransform.html)):

| Option | Values | Default | Meaning |
|---|---|---|---|
| `smoothing` | int | 10 | Frames used for low-pass = `value*2+1` (10 → 21 frames). **Larger = smoother, but limits legitimate camera acceleration** |
| `optalgo` | `gauss` / `avg` | `gauss` | Camera-path optimization |
| `optzoom` | 0/1/2 | 1 | 0=none, 1=optimal static zoom, 2=adaptive zoom (no borders ever visible) |
| `zoomspeed` | 0–5 | 0.25 | Max zoom % per frame (only with `optzoom=2`) |
| `crop` | `keep` / `black` | `keep` | Border handling |
| `interpol` | `no`/`linear`/`bilinear`/`bicubic` | `bilinear` | `bicubic` is slower and sharper |
| `maxshift` / `maxangle` | px / radians | -1 (no limit) | Clamp the correction magnitude |

Two documented gotchas: **always follow with `unsharp`** (FFmpeg states this explicitly — resampling softens the image), and `vidstabdetect` writes only *relative translation and rotation*, so it is a similarity-model stabilizer, not a homography one.

---

## 4. Optical Flow for Retiming

### 4.1 The three algorithms OpenCV offers

| Algorithm | Type | Speed | Accuracy | Best for |
|---|---|---|---|---|
| **Farneback** (`calcOpticalFlowFarneback`) | Dense, polynomial expansion | Slowest of the three | Medium | Genuinely dense per-pixel field, when you have time |
| **DIS** (`DISOpticalFlow`) | Dense, inverse search + variational refinement | **10–600 Hz on one CPU core at 1024×436** | Medium-high | **The default for Cosmic Nix** |
| **TV-L1** (`createOptFlow_DualTVL1`) | Dense, total-variation + L1 | Slowest, most accurate | Highest | Final renders where quality beats throughput |

**Farneback**: `calcOpticalFlowFarneback(prev, next, flow, pyrScale=0.5, levels=3, winsize=15, iterations=3, polyN=5, polySigma=1.2, flags=0)` — approximates each pixel neighbourhood by a quadratic polynomial and finds the displacement maximizing similarity. Simple, dense, slow ([OpenCV Optical Flow tutorial](https://docs.opencv.org/4.13.0/d4/dee/tutorial_optical_flow.html)).

**DIS** (Kroeger, Timofte, Dai, Van Gool — ECCV 2016) is the important one: inverse search for patch correspondences (inspired by Baker & Matthews' inverse compositional image alignment), dense displacement field creation via multi-scale patch aggregation, then variational refinement. Measured on the paper's benchmarks ([arXiv:1603.03590](https://arxiv.org/pdf/1603.03590v1)):

| DIS operating point | Rate (single CPU core) | Avg. EPE (Sintel) |
|---|---|---|
| DIS @ 600 Hz | 600 Hz | 1.89 |
| DIS @ 300 Hz | 300 Hz | 1.52 |
| DIS @ 10 Hz | 10 Hz | 0.66 |

*(at 1024×436)*. OpenCV exposes `PRESET_ULTRAFAST`, `PRESET_FAST`, `PRESET_MEDIUM` ([DISOpticalFlow class](https://docs.opencv.org/4.6.0/de/d4f/classcv_1_1DISOpticalFlow.html)) mapping to that ladder. The paper claims 1–2 orders of magnitude speedup over state-of-the-art at comparable quality. 1080p is ~4–8× the paper's pixel count, so **~40–150 Hz** for FAST/MEDIUM on one core of an i7-14600HX — real-time capable and cheap enough for render time.

**TV-L1** minimizes a total-variation-regularized L1 data term; L1 is far more robust to lighting changes and outliers than L2, which is exactly the failure mode that ruins flow-based retiming. Defaults: `tau=0.25, lambda=0.15, theta=0.3, nscales=5, warps=5, epsilon=0.01, innerIterations=30, outerIterations=10, scaleStep=0.8` ([DualTVL1OpticalFlow](https://docs.opencv.org/3.4.16/dc/d47/classcv_1_1DualTVL1OpticalFlow.html)). It is the accuracy fallback for final renders.

### 4.2 Motion-vector interpolation for slow motion

To synthesize frame *t* between A (t=0) and B (t=1):

1. Compute forward flow `F(A→B)` and backward flow `B(B→A)`.
2. Scale both by *t* for an initial warped position.
3. Forward-warp A by `t·F`, backward-warp B by `(1−t)·B_rev`, blend by *t*.
4. Fill the holes the warps expose — nearest-neighbour, a second blend, or inpainting.

The artifact every method produces and must be designed around: **holes at occlusion boundaries.** When a foreground object moves, the background it reveals has no source pixels in the warped frame. This is the core quality gap between naive optical-flow retiming and commercial implementations.

FFmpeg's `minterpolate` is a ready-made reference ([FFmpeg Filters](https://ffmpeg.org/ffmpeg-filters.html#minterpolate)):

| Option | Values | Meaning |
|---|---|---|
| `mi_mode` | `dup` / `blend` / `mci` | Duplicate, cross-fade, or **motion-compensated interpolation** |
| `mc_mode` | `obmc` / `aobmc` | Overlapped block MC; `aobmc` weights window coefficients adaptively by neighbouring motion-vector reliability **specifically to reduce oversmoothing** |
| `me_mode` | `bidir` / `bilat` | Bidirectional or bilateral motion estimation |
| `fps` | rational | Target output frame rate |

`aobmc`'s adaptive weighting is FFmpeg's answer to the hole/oversmoothing problem and a good model for our seam handling.

### 4.3 How the commercial tools compare conceptually

| Tool | Approach | Implication |
|---|---|---|
| **AE Pixel Motion Blur** | Shutter simulation: samples along the motion path over a virtual shutter interval, driven by the layer's own motion | Analytic when motion is *generated by AE* — no flow needed; recorded footage needs estimated vectors |
| **Resolve Optical Flow (Fusion)** | A node producing **forward (Vector) and backward (BackVector) channels**, consumed by `Vector Motion Blur`, `SmoothMotion`, or a retime node | Flow is a *first-class data channel*, not a black box. Matches the JSON-transforms contract we want |
| **Resolve Studio Motion Estimation** | `Better` (accurate, slow) vs `Faster` (real-time); documented guidance: **"For final renders, always use the Better setting"** | The same two-tier preview/render split Cosmic Nix needs |
| **Premiere Optical Flow** | Same concept — estimate vectors, retime, regenerate vectors after the retime | Resolve's docs are explicit: **recalculate vectors after any retime**, or the blur follows stale motion |

The recurring architectural lesson: **motion vectors are computed once and reused, and must be recomputed after any retime.**

---

## 5. Where to Run the CV — Browser vs Server

### 5.1 Measured WebAssembly-vs-native performance

The decisive number. IT-Jim ran `calcOpticalFlowPyrLK()` for **400 points, same parameters, same laptop**, native vs browser ([IT-JIM, *Computer Vision in a Web Browser*](https://www.it-jim.com/blog/computer-vision-in-a-web-browser-practical-examples/)):

| Platform | Time (400 points, one frame pair) |
|---|---|
| Native C++ (desktop) | ~1 ms |
| **WASM, Chrome** | **~24 ms** |
| **WASM, Firefox** | **~90 ms** |

That is **24–90× slower than native** for the same sparse KLT call. The author's summary: the browser is slow "like a Raspberry Pi 1" for CV, and the default `opencv.js` WASM build (Emscripten 2.0.10) is single-threaded. The same source reports browser WebGL GPU inference at ~15× slower than native CPU and ~50× slower than CUDA.

Broader benchmarks agree on direction: a Linköping University thesis found the **mean slowdown of OpenCV.js at ~2.0× native**, some benchmarks within 10–20% ([diva-portal](https://www.diva-portal.org/smash/get/diva2:1764648/FULLTEXT02.pdf)). The gap between 2× and 24–90× is explained by *which* functions you call — simple per-pixel loops vectorize well in Wasm; functions internally threaded natively lose all that parallelism in a single-threaded Wasm build. `calcOpticalFlowPyrLK` is documented as **"parallelized with TBB for better performance"** natively — hence the cliff.

### 5.2 Practical 1080p budget

| Task | Native Python (i7-class, est.) | OpenCV.js WASM, Chrome (est.) | Verdict |
|---|---|---|---|
| `goodFeaturesToTrack` × 500 | 3–8 ms | 60–150 ms | Server |
| `calcOpticalFlowPyrLK` × 500 | 5–15 ms | 120–350 ms | Server |
| `findHomography` × 10 pts | <1 ms | 10–20 ms | Server |
| DIS FAST, 1080p | 7–25 ms | 150–400 ms | Server |
| DIS MEDIUM, 1080p | 25–70 ms | 500 ms–1.4 s | Server (render only) |
| TV-L1, 1080p | 300–800 ms | 6–15 s | Server, final render only |
| Farneback, 1080p | 200–500 ms | 4–10 s | Avoid entirely |

*(WASM figures extrapolated from the measured 24× penalty; native figures are order-of-magnitude estimates, not benchmarks.)*

**Conclusion: run the CV on the Python backend.** The browser's role is limited to what WebGL is already good at — displaying the transform, drawing the quad, scrubbing the result. A 24–90× penalty on the core tracking call is not recoverable by frontend engineering.

### 5.3 The data contract

Tracking is an **analysis** operation, not a render operation: analyze once on the server, ship compact JSON, consume it in the compositor. A 30-second 30 fps clip is 900 frames — tiny.

```json
{
  "schema": "cosmic-nix.track.v1",
  "kind": "planar",
  "sourceClipId": "clip_8f3a",
  "frameSize": [1920, 1080],
  "model": "homography",
  "referenceFrame": 0,
  "frames": [
    { "frame": 0, "matrix": [1,0,0, 0,1,0, 0,0,1], "confidence": 1.0 },
    { "frame": 1, "matrix": [1.002,0.01,-3.4, -0.008,0.998,1.7, 0.00001,0,1], "confidence": 0.94 }
  ]
}
```

Contract rules:

- **Row-major 3×3, 9 floats**, identity at the reference frame. A 2×3 affine is *not* enough for corner-pin — perspective needs the third row. Always send 3×3.
- **`confidence` per frame** from `inliers / total_points`. The frontend surfaces low-confidence frames; the backend re-tracks those ranges.
- **`model`** distinguishes `affine-partial` / `affine` / `homography` so the consumer knows what it can legally do.
- **Absolute, not relative.** Matrices relative to `referenceFrame`, already accumulated. Per-frame deltas force the client to redo accumulation and multiply any drift.
- The frontend's `layer-quad.ts` builds a **column-major** 3×3 `Float32Array` — **transpose on ingest** and the conventions line up.

---

## 6. Recommended Architecture for Cosmic Nix

### 6.1 What runs where

| Feature | Where | Why |
|---|---|---|
| Quad / spline drawing, corner-pin editing | **Frontend** | Pure interaction; WebGL already does this |
| Transform application to layers | **Frontend** (`layer-quad.ts` + compositor) | Per-frame render work, GPU-resident |
| Interactive preview tracking | **Backend**, cached | 24–90× Wasm penalty makes real-time browser tracking unviable |
| Planar tracking (screen replacement) | **Backend** Python OpenCV | KLT + `findHomography` RANSAC |
| Point tracking (masks/windows) | **Backend** Python OpenCV | Same kernel, different mask + output |
| Camera stabilization | **Backend** FFmpeg `vid.stab` | Zero new code; already in the FFmpeg the render engine uses |
| Optical-flow retiming | **Backend** OpenCV DIS (preview) / TV-L1 (render) | Two-tier quality, mirrors Resolve's Better/Faster split |
| Motion-blur shading | **Frontend** WebGL shader | Given vectors, blurring is GPU-friendly |

### 6.2 The backend job pattern

The backend already has the shape: `system2_media_import.py` for asset intake, `render_engine.py` / `system11_render.py` for FFmpeg orchestration, `system18_gpu_acceleration.py` for device selection. Add a tracking job following the same pattern:

```
POST /api/track/jobs
  { clipId, kind: "planar"|"point"|"stabilize"|"retime",
    quad: [[x,y]×4], range: [inFrame, outFrame],
    quality: "preview"|"render", params: {...} }
  → 202 { jobId, estimatedSeconds }

GET  /api/track/jobs/{jobId}   → { status, progress, result? }
GET  /api/track/jobs/{jobId}/result  → the JSON track document
```

Inside the job:

1. Decode the range via the render engine's FFmpeg path, **downscaling to a 960×540 proxy for `preview` quality** — ~4× faster and plenty accurate; re-run at full res for `render`.
2. Run the algorithm (KLT + RANSAC, `vid.stab`, or DIS).
3. Accumulate to the reference frame; compute per-frame confidence.
4. Persist the JSON in the project's media cache, keyed by a hash of `(clipId, quad, range, params)` — **identical requests must hit the cache**, since users re-scrub constantly.
5. Return the document.

Stabilization short-circuits this: shell out to the two-pass `vid.stab` command and return the *rendered* clip, since the correction is baked in. Expose `smoothing` and `optzoom` as user-facing smoothness/crop controls mapped straight onto the filter options.

### 6.3 Compositor integration

`layer-quad.ts` is the natural seam. It currently exposes a static unit quad (`-0.5..0.5` positions, `0..1` texcoords) plus `createTranslationMatrix` / `createScaleMatrix` / `createRotationMatrix` / `multiplyMat3` — a **transform-node** model, where geometry stays a unit quad and a matrix moves it.

Corner-pin needs a different geometry path: **per-vertex positions instead of a matrix**, since a homography is not expressible as a 2D affine. The tracked quad's four corners go directly into the vertex buffer:

```ts
// New: corner-pin node — write tracked corners straight into the position attribute
function updateQuadCorners(gl, posBuffer, corners: [number,number][]) {
  gl.bindBuffer(gl.ARRAY_BUFFER, posBuffer);
  gl.bufferData(gl.ARRAY_BUFFER,
    new Float32Array(corners.flatMap(([x,y]) => [x, y])), gl.DYNAMIC_DRAW);
}
```

Register a `corner-pin` node type in `Compositor` and `shader-pipeline.ts`'s `buildShaderProgram(effectName)` alongside the existing effects. The tracked matrix arrives per-frame from the JSON document; transform-based layers keep the existing `mat3` path. Both coexist.

### 6.4 Realistic quality expectations

| Capability | Cosmic Nix (this plan) | mocha / commercial |
|---|---|---|
| Flat screen, good contrast, moderate motion | **Very close** | Marginal gain |
| Occlusion (hand passes over screen) | Weak — needs re-seeding + reference-frame jumps | AdjustTrack / manual keyframes |
| Motion blur on the tracked plane | Degrades noticeably | Handles via preprocessing |
| Off-screen exit/re-entry | Needs extrapolation | Documented "Extrapolate Track" |
| Non-planar / curved surfaces | **Not supported** (homography can't model it) | PowerMesh |
| Stabilization | **Matches vid.stab** (same underlying algorithm) | Comparable |
| Optical-flow slow motion | Good with DIS; holes at occlusion edges | Better hole-filling |

Be explicit in the UI about the two hard limits: **homography assumes a plane**, and **occlusion needs user intervention**. Mocha ships entire subsystems (AdjustTrack, extrapolation, preprocessing with blur/denoise/flicker-removal) for these — surface confidence and let users fix bad ranges rather than pretend they don't exist.

---

## 7. Prioritized Implementation Order

| # | Feature | Effort | Why here |
|---|---|---|---|
| 1 | **2D stabilization via FFmpeg `vid.stab`** | **S (2–3 days)** | Zero CV code. Two filter invocations + a job endpoint. Highest value-per-line; unblocks the job/JSON pattern |
| 2 | **Track data contract + job infrastructure** | **S (3–4 days)** | JSON schema, cache keying, progress polling. Every later feature reuses it |
| 3 | **Point tracking (KLT + `goodFeaturesToTrack`)** | **M (1 week)** | Simplest CV kernel; teaches the seed/track/confidence loop. Powers mask tracking |
| 4 | **Corner-pin compositor node** | **M (4–5 days)** | Extend `layer-quad.ts` to dynamic per-vertex positions. Needed before planar tracking can be *seen* |
| 5 | **Planar tracking (screen replacement)** | **L (2 weeks)** | #3 + `findHomography` RANSAC + accumulation + re-seeding. The headline feature |
| 6 | **Optical-flow retiming, DIS preview tier** | **L (2 weeks)** | New algorithm family; hole-filling is the real work |
| 7 | **TV-L1 render tier + quality selector** | **S (3 days)** | Drop-in swap once #6 works; exposes the Better/Faster split |
| 8 | **3D stabilization** | **—** | **Explicitly out of scope.** SfM + calibration, poor ROI on this hardware |

**Total to full feature parity: ~7–8 weeks** of the six in-scope items. Items 1–4 are the critical path (~3 weeks) and deliver visible value independently — stabilization ships alone, and corner-pin + point tracking together already enable basic screen replacement before homography lands.

---

## Sources

- OpenCV — Optical Flow tutorial (LK theory, `calcOpticalFlowPyrLK`, `calcOpticalFlowFarneback`): https://docs.opencv.org/4.13.0/d4/dee/tutorial_optical_flow.html
- OpenCV — Shi-Tomasi Corner Detector & Good Features to Track: https://docs.opencv.org/4.13.0/d4/d8c/tutorial_py_shi_tomasi.html
- OpenCV — Feature Matching + Homography (`findHomography`, 4+ points): https://docs.opencv.org/4.13.0/d1/de0/tutorial_py_feature_homography.html
- OpenCV — Object Tracking API (`DenseOpticalFlow`, `DISOpticalFlow`, `FarnebackOpticalFlow`, `SparsePyrLKOpticalFlow`): https://docs.opencv.org/4.13.0/dc/d6b/group__video__track.html
- OpenCV — `DISOpticalFlow` class (presets `PRESET_ULTRAFAST/FAST/MEDIUM`): https://docs.opencv.org/4.6.0/de/d4f/classcv_1_1DISOpticalFlow.html
- OpenCV — `DualTVL1OpticalFlow` (TV-L1 defaults): https://docs.opencv.org/3.4.16/dc/d47/classcv_1_1DualTVL1OpticalFlow.html
- OpenCV — Global Motion Estimation (`videostab`: `MotionModel`, `estimateGlobalMotionRansac`, `GaussianMotionFilter`, `ensureInclusionConstraint`): https://docs.opencv.org/5.0/extra_modules/videostab_motion.html
- OpenCV — JS Lucas-Kanade tutorial (`calcOpticalFlowPyrLK` JS defaults): https://docs.opencv.org/3.4.19/db/d7f/tutorial_js_lucas_kanade.html
- FFmpeg — `vidstabdetect` filter documentation: https://ayosec.github.io/ffmpeg-filters-docs/8.0/Filters/Video/vidstabdetect.html
- FFmpeg — `vidstabtransform` filter documentation: https://ayosec.github.io/ffmpeg-filters-docs/8.0/Filters/Video/vidstabtransform.html
- FFmpeg — Filters documentation (`minterpolate`, `mi_mode`, `mc_mode`, `me_mode`): https://ffmpeg.org/ffmpeg-filters.html#minterpolate
- Boris FX — Mocha 2026 User Guide (planar tracker internals, spline/track relationship, motion model, exclusion zones, tracking parameters): https://borisfx.com/documentation/mocha/2026.0.0/
- Kroeger, Timofte, Dai, Van Gool — *Fast Optical Flow using Dense Inverse Search* (DIS), ECCV 2016: https://arxiv.org/pdf/1603.03590v1
- DIS reference implementation: https://github.com/tikroeger/OF_DIS
- IT-JIM — *Computer Vision in a Web Browser: Practical Examples* (measured Wasm-vs-native KLT benchmark): https://www.it-jim.com/blog/computer-vision-in-a-web-browser-practical-examples/
- Linköping University — *Performance Evaluation of Digital Image Processing on the Web* (OpenCV.js mean ~2.0× slowdown): https://www.diva-portal.org/smash/get/diva2:1764648/FULLTEXT02.pdf
- UNLP / SAIV — *Measuring OpenCV.js performance with Wasm execution engine*: https://sedici.unlp.edu.ar/bitstream/handle/10915/89186/Documento_completo.pdf-PDFA.pdf
- Mozilla Hacks — *Experimenting with WebAssembly and Computer Vision*: https://hacks.mozilla.org/2017/09/bootcamps-webassembly-and-computer-vision/
- DaVinci Resolve Club — *Motion Blur in DaVinci Resolve* (Optical Flow / Vector Motion Blur, Better vs Faster): https://davinciresolveclub.com/davinci-resolve-motion-blur
- Blackmagic Design — Fusion Optical Flow / SmoothMotion node reference: https://github.com/LevyBytes/AI-SKILL-davinci-resolve/blob/main/references/optical-flow-and-stereoscopic-nodes.md
