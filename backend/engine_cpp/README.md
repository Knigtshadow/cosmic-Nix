# cosmic_engine - native frame engine

Node-API addon that applies a fused colour/blur/grain pipeline to RGBA8 frames on the GPU (CUDA) and falls back to a bit-compatible multi-threaded CPU path when no CUDA device is available.

```js
const engine = require('./backend/engine_cpp');
console.log(engine.getDeviceInfo());            // { backend: 'cuda' | 'cpu', device: {...}, ... }

const pixels = Buffer.alloc(1920 * 1080 * 4);   // RGBA8, processed in place
const { backend, elapsedMs } = await engine.renderFrameAsync(pixels, frameNumber, {
  width: 1920, height: 1080,
  exposure: 0.5, contrast: 1.1, saturation: 1.2, vignette: 0.3, grain: 0.2, blur: 1.5,
});
```

See [index.d.ts](index.d.ts) for every option and its range. `backend: 'cuda'` fails instead of falling back; `'cpu'` forces the reference path.

## Build

Requirements: Node 18+, Visual Studio Build Tools with the **Desktop development with C++** workload (Windows) or gcc/clang, and optionally the CUDA Toolkit (12.x recommended; 12.8+ for RTX 50-series).

```
npm install
npm run build        # node-gyp rebuild
npm test
```

* `scripts/detect-cuda.js` runs at configure time. It uses `CUDA_PATH` (falling back to the standard install locations and `PATH`); if `nvcc` or a host compiler is missing the addon is built **CPU-only** with a warning. `COSMIC_DISABLE_CUDA=1` forces this.
* `scripts/build-cuda.js` runs as a gyp action and compiles `src/cuda_pipeline.cu` with `nvcc -arch=all-major` (override with `COSMIC_CUDA_ARCH`, extra flags via `COSMIC_NVCC_FLAGS`). On Windows it imports the `vcvars64.bat` environment itself, so a plain terminal works.
* The CUDA runtime is linked dynamically (`cudart`), so `cudart64_*.dll` must be resolvable; `index.js` adds the toolkit's `bin` directories to `PATH` automatically.

### Electron

Rebuild against Electron's ABI after `npm install` in the app: `npx node-gyp rebuild --runtime=electron --target=<electron version> --dist-url=https://electronjs.org/headers`, and list `backend/engine_cpp/**` under `asarUnpack` in the electron-builder config so the `.node` file stays outside `app.asar`.

## Layout

| File | Purpose |
| --- | --- |
| `src/engine_main.cpp` | Node-API bindings, argument validation, backend selection, async worker |
| `src/cuda_pipeline.cu` | CUDA kernels (separable Gaussian blur, fused grade) and context management |
| `src/cpu_pipeline.cpp` | CPU reference / fallback implementation |
| `src/color_ops.h` | Per-pixel maths shared by CPU and CUDA |
| `src/pipeline.h` | Shared parameter structs and the cross-TU interface (no STL types) |
