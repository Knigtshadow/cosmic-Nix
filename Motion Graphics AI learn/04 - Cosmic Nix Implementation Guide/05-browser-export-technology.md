# 05 — Browser Export Technology (WebCodecs Platform)

*Researched October 2026. Browser support data from MDN Browser Compatibility Data (last-modified dates Sep–Oct 2026) and the WebCodecs Fundamentals Codec Support Dataset (7.65M real user sessions, March 2026, updated October 2026). Sources at the end.*

This is the complete technical reference for how Cosmic Nix should export video **from the browser**, when it should, and when it must hand off to the Flask/FFmpeg backend instead. It covers WebCodecs (encode/decode), OffscreenCanvas + WebGL-in-worker rendering, in-browser muxing, MediaRecorder as fallback, WebGPU's 2026 maturity, and the export decision matrix for the RTX 5050 8GB / 16GB RAM target machine.

---

## 1. Platform Support Matrix (2025–2026)

| API | Chrome/Edge | Firefox | Safari | Status |
|---|---|---|---|---|
| `VideoEncoder` / `VideoDecoder` | 94+ | 130+ (desktop only; **no Android**) | 16.4+ | Not Baseline (limited availability) |
| `AudioEncoder` / `AudioDecoder` | 94+ | 130+ desktop | **26+** (older Safari lacks all audio encoding) | Not Baseline |
| `VideoFrame` (constructor) | 94+ | 130+ | 16.4+ | **Baseline 2024** (Sep 2024) |
| `VideoColorSpace` | 94+ | 130+ | 16.4+ | **Baseline 2024** |
| `OffscreenCanvas` + WebGL in worker | 69+ | 105+ | 16.4+ | **Baseline** (Mar 2023) |
| `MediaStreamTrackProcessor` | 94+ (partial) | **No** | 18+ (full) | Not Baseline |
| `VideoTrackGenerator` | **No** | **No** | **18+ only** | Experimental, Safari-only |
| `MediaRecorder` | 49+ | 71+ | 14.1+ | **Baseline** (Apr 2021) |
| `WebGPU` | 113+ | 141+ Windows (145+ macOS; Linux/Android pending) | 26+ | "Limited availability" — **not Baseline** |

Three consequences for Cosmic Nix (local-only, Chromium-family app):

1. **WebCodecs encode is viable on desktop Chrome/Edge and Safari, dead on Firefox Android.** For a desktop-first local editor this is acceptable — gate the feature on `'VideoEncoder' in window && self.isSecureContext`.
2. **Firefox desktop supports WebCodecs from v130 (Oct 2024)** — encode works there; only AAC audio encoding is missing (see §6).
3. **The Chrome best-practice guidance is explicit: move frame/chunk callbacks into a worker.** Callbacks fire multiple times per second and will starve the main thread otherwise ([developer.chrome.com](https://developer.chrome.com/docs/web-platform/best-practices/webcodecs)).

---

## 2. WebCodecs API in Depth

### 2.1 The object model

| Layer | Video | Audio |
|---|---|---|
| Raw | `VideoFrame` | `AudioData` |
| Encoded | `EncodedVideoChunk` | `EncodedAudioChunk` |
| Encode | `VideoEncoder` | `AudioEncoder` |
| Decode | `VideoDecoder` | `AudioDecoder` |

A `VideoFrame` is pixel data bound to GPU memory plus metadata (`timestamp`/`duration` in **microseconds**). An `EncodedVideoChunk` is compressed bytes with a `type` of `"key"` or `"delta"`. All time values are microseconds even though `framerate` is fps and `bitrate` is bits/sec.

**Processing model:** `configure()`, `encode()`, `decode()`, `flush()` are asynchronous queue appenders; `reset()` and `close()` synchronously purge. `encode()` returns immediately — treat the encoder as a pipeline you continuously feed, not an awaitable task ([webcodecsfundamentals.org](https://webcodecsfundamentals.org/basics/encoder/)).

### 2.2 Codec strings (fully specified, never `"h264"`)

| Codec string | Family / Profile | Max res | Encoder support* |
|---|---|---|---|
| `avc1.42001f` | H.264 Baseline | 720p | 99.63% |
| `avc1.4d0034` | H.264 Main | 4K | 98.9% |
| `avc1.42003e` | H.264 Baseline | 8K | 86.8% |
| `avc1.64003e` | H.264 High | 8K | 85.9% |
| `vp09.00.30.08.00` | VP9 L3 | 720p | 99.98% |
| `vp09.00.50.08.00` | VP9 L5 | 4K | 99.97% |
| `av01.0.12M.08` | AV1 P0 8-bit | 4K | 87.8% |
| `hvc1.1.6.L150.B0` | HEVC Main | 4K | 77.1% |

*\*Across 7.65M device-sessions ([dataset](https://webcodecsfundamentals.org/datasets/codec-analysis-2026/)).*

Key empirical findings for codec choice:
- **VP9 Profile 0 is now more universal than H.264 Baseline** (99.99% vs 99.63% encoder support) — nobody supports AV1 without also supporting VP9.
- **AV1 encoding = ~87%** and only for **Profile 0, 8-bit**. 10-bit AV1 decodes at 91% but encodes at only ~8%.
- **HEVC is Safari's codec** (86.7% decode) but nearly absent on Edge (57%) and Firefox.
- **For an MP4 master file: `avc1.4d0034` (Main, 4K-capable) is the pragmatic pick**; `avc1.42001f` if you need 720p Baseline compat.
- Codec string anatomy: `avc1.4d0034` = `avc1` family + `4d` profile (hex) + `00` constraints + `34` level (5.2 → 4K).

### 2.3 Configuration: bitrate, latencyMode, hardware acceleration

```ts
const config: VideoEncoderConfig = {
  codec: 'avc1.4d0034',
  width: 1920, height: 1080,
  bitrate: 6_000_000,              // bits/sec — see table below
  framerate: 30,
  latencyMode: 'quality',          // 'quality' (default, for files) | 'realtime' (streaming; may drop frames)
  bitrateMode: 'variable',         // 'constant' | 'variable' (default) | 'quantizer'
  hardwareAcceleration: 'no-preference', // | 'prefer-hardware' | 'prefer-software'
  alpha: 'discard',                // 'keep' only when encoding alpha (VP9/WebM or HEVC alpha)
};
```

- **`hardwareAcceleration` is a hint, not a command** — the W3C spec explicitly says user agents may ignore it, and "most authors will be best served by using the default of `no-preference`" ([W3C](https://www.w3.org/TR/webcodecs/)). The W3C-recommended strategy: *prioritize hardware at higher resolutions with fallback to software if hardware init fails.*
- **`latencyMode: 'quality'` for export files; `'realtime'` only for live capture.**
- Recommended bitrates (30/60 fps): 1080p = 4.5–6 / 6–9 Mbps; 720p = 2–4 / 3–6 Mbps; 4K = 13–20 / 20–30 Mbps ([webcodecsfundamentals.org](https://webcodecsfundamentals.org/basics/encoder/)). A quick formula: `pixels × fps × factor`, factor 0.08 = "good", 0.10 = "high".
- **Encoding is dramatically slower than decoding** — 1080p30 H.264 benchmarks: MacBook M4 Chrome 200 fps encode vs 1200 fps decode; iPhone 16 Pro **Safari only 12 fps** encode; a low-end Windows netbook 11 fps. Safari encode performance is historically the weak spot.

### 2.4 Keyframes and error handling

```ts
// First frame MUST be a key frame. Then every Nth (typical 30–60, or ~every 5s).
encoder.encode(frame, { keyFrame: frameIndex % 150 === 0 }); // 30fps → keyframe / 5s
frame.close();  // ALWAYS close after encode — see §6
```

Error handling pattern — always install the `error` callback; decoders/encoders fail on corrupted input and stop:

```ts
const encoder = new VideoEncoder({
  output(chunk, meta) { muxer.addChunk(chunk, meta); },
  error(e) {
    console.error('Encoder failed:', e.message);
    // state is now 'closed' — surface to UI, do not silently continue
  },
});
// Pre-flight the whole config; probe candidates highest→lowest quality:
const { supported } = await VideoEncoder.isConfigSupported(config);
```

### 2.5 Complete TypeScript sketch — WebGL canvas → MP4-ready H.264 chunks

This is the production-shaped pattern: probe configs, worker-hosted encoder, backpressure-gated feed loop, muxer output, flush + finalize.

```ts
// export/WebglExporter.ts — main thread
import { Output, BufferTarget, Mp4OutputFormat, EncodedVideoPacketSource,
         EncodedPacket, Quality } from 'mediabunny';

export async function exportCanvas(
  canvas: HTMLCanvasElement, totalFrames: number, fps: number
): Promise<Blob> {
  // 1. Negotiate codec: candidates highest quality first
  const candidates = ['avc1.4d0034', 'avc1.42001f'];
  let codec = candidates[0];
  for (const c of candidates) {
    const { supported } = await VideoEncoder.isConfigSupported({
      codec: c, width: canvas.width, height: canvas.height,
      bitrate: estimateBitrate(canvas.width, canvas.height, fps),
      framerate: fps,
    });
    if (supported) { codec = c; break; }
  }

  // 2. Muxer target (Mediabunny — see §3)
  const output = new Output({
    format: new Mp4OutputFormat(), target: new BufferTarget(),
  });
  const videoSource = new EncodedVideoPacketSource('avc');
  output.addVideoTrack(videoSource);
  await output.start();

  // 3. Encoder in worker; chunk callback feeds the muxer
  const encoder = new VideoEncoder({
    output(chunk, meta) {
      videoSource.add(EncodedPacket.fromEncodedChunk(chunk), meta);
    },
    error(e) { throw new Error(`encode failed: ${e.message}`); },
  });
  encoder.configure({
    codec, width: canvas.width, height: canvas.height,
    bitrate: estimateBitrate(canvas.width, canvas.height, fps),
    framerate: fps, latencyMode: 'quality',
  });

  // 4. Render-and-feed loop with backpressure (queue limit ~10–20)
  const ENCODE_QUEUE_LIMIT = 10;
  for (let i = 0; i < totalFrames; i++) {
    renderFrameAt(canvas, i, fps);                    // your WebGL compositor draw
    while (encoder.encodeQueueSize >= ENCODE_QUEUE_LIMIT) {
      await new Promise((r) => encoder.addEventListener('dequeue', r, { once: true }));
    }
    const frame = new VideoFrame(canvas, {
      timestamp: Math.round((i / fps) * 1e6),          // microseconds
      // colorSpace is inherited as sRGB from the canvas — see §6 pitfall
    });
    encoder.encode(frame, { keyFrame: i % (fps * 5) === 0 });
    frame.close();                                     // free VRAM immediately
  }

  // 5. Drain and finalize
  await encoder.flush();
  encoder.close();
  await output.finalize();
  return new Blob([output.target.buffer], { type: 'video/mp4' });
}

function estimateBitrate(w: number, h: number, fps: number) {
  return w * h * fps * 0.08; // "good" quality factor
}
```

---

## 3. OffscreenCanvas + WebGL-in-Worker

`OffscreenCanvas` is Baseline since March 2023 and the sanctioned way to render without blocking the UI. Two patterns:

**A. `transferControlToOffscreen()`** — hand the visible canvas's rendering to a worker permanently:

```ts
// main.ts
const offscreen = document.querySelector('canvas')!.transferControlToOffscreen();
worker.postMessage({ canvas: offscreen }, [offscreen]); // transfer ownership

// render-worker.ts
onmessage = ({ data: { canvas } }) => {
  const gl = canvas.getContext('webgl2');  // WebGL2 works in workers
  function render() { /* draw */ requestAnimationFrame(render); }
  requestAnimationFrame(render);           // rAF exists in workers
};
```

**B. Standalone `new OffscreenCanvas(w, h)`** for offscreen render passes, then one of:
- `convertToBlob()` → still frames / proxy thumbnails (async, returns `Blob`);
- `transferToImageBitmap()` → `ImageBitmap` for zero-copy display via `ImageBitmapRenderingContext.transferFromImageBitmap()`.

**For export, the worker-owned encoder pattern is the one that matters:** the WebGL2 context lives in a render worker, each rendered frame is wrapped in a `VideoFrame` and posted (transferable) to an encode worker hosting the `VideoEncoder` + muxer. `VideoFrame` objects are transferable between workers — `postMessage({ frame }, [frame])` moves the reference, and the receiver owns the `close()` responsibility. Chrome's own demo runs exactly this shape: capture canvas → worker → encode H.264 ([developer.chrome.com](https://developer.chrome.com/docs/web-platform/best-practices/webcodecs)).

---

## 4. In-Browser Muxing

**WebCodecs does not mux.** Encoded chunks are raw bytes; a container library places them correctly.

### 4.1 mp4-muxer / webm-muxer — DEPRECATED (July 2025)

Both Vanilagy libraries are **officially deprecated** in favor of **Mediabunny** ([mp4-muxer](https://github.com/Vanilagy/mp4-muxer), [webm-muxer](https://github.com/Vanilagy/webm-muxer)). No maintenance, no bug fixes. Do **not** start new work on them; existing code migrates to Mediabunny in ~10 minutes per the migration guides.

### 4.2 Mediabunny — the current recommendation

```ts
import { Output, BufferTarget, Mp4OutputFormat, WebMOutputFormat,
         EncodedVideoPacketSource, EncodedPacket, Quality } from 'mediabunny';

const output = new Output({
  format: new Mp4OutputFormat({ fastStart: 'fragmented' }), // fragmented = append-only/streamable
  target: new BufferTarget(),
});
const src = new EncodedVideoPacketSource('avc');
output.addVideoTrack(src);
await output.start();
// ... feed: src.add(EncodedPacket.fromEncodedChunk(chunk), meta)
await output.finalize();  // output.target.buffer is the file
```

Mediabunny also offers higher-level sources that hide WebCodecs entirely: `CanvasSource` (drives encoding straight from a canvas with `new Quality('high')`), `AudioBufferSource` (AAC), `MediaStreamVideoTrackSource` (VP9/Opus live capture — "basically MediaRecorder, but less sucky"), `StreamTarget` for direct-to-disk via the File System Access API, and full demuxing/transcode/conversion APIs. WebM output supports alpha transparency (`codec: 'vp9', alpha: 'keep'`).

### 4.3 MediaRecorder — the fallback, and when it's acceptable

Baseline since April 2021, records a `MediaStream` to a `Blob` (`video/webm` or `video/mp4` MIME). Limitations for an editor:
- **Real-time pacing enforced** — recording is driven by wall-clock, so slower-than-realtime render passes produce dropped/garbled output.
- **Coarse control**: bitrate via constructor hint, no per-frame keyframe insertion, no `latencyMode`, no codec-string precision.
- **Firefox quirks** and Safari MP4-via-MediaRecorder gaps historically.
- **Acceptable when:** capturing a live preview stream, screen/camera capture, quick "record what you see" exports, or as a last-resort path on browsers without WebCodecs (Firefox Android). **Not acceptable for deterministic, timeline-accurate exports.**

### 4.4 MediaStreamTrackProcessor + MediaStreamTrackGenerator

The modern Insertable Streams capture path: `MediaStreamTrackProcessor` breaks a track into a `ReadableStream` of `VideoFrame`s; pipe through a `TransformStream` (your filter/effect) and either encode them or re-emit via `VideoTrackGenerator` (whose track can be transferred back to the main thread for playback). **Reality check per MDN (Sep 2026):** `MediaStreamTrackProcessor` is Chrome/Edge partial since 94, **Firefox: no**, Safari full since 18 — and `VideoTrackGenerator` is **Safari 18+ only, nowhere else**. Browsers also disagree on whether these live on the main thread or workers only. Treat this path as progressive enhancement, not a dependency.

---

## 5. WebGPU Status in 2026

MDN still classifies WebGPU as **"Limited availability" — explicitly not Baseline** (page last modified Sep 2026), despite every engine now shipping it: Chrome/Edge 113, Firefox 141 (Windows, Jul 2025) / 145 (macOS) with **Linux and Android still pending**, Safari 26 (Sep 2025, all Apple OSes). Firefox on Linux/Android and Safari < 26 are the gaps. Sub-features like `featureLevel: 'compatibility'` are Chrome-146-only.

**Verdict for Cosmic Nix compute effects:** WebGL2 (Baseline, universal) remains the production compositor target through 2026. WebGPU's compute shaders (WGSL) are the right *architecture* for ML-assisted effects and heavy compute passes — design effect modules behind a backend interface (`WebGL2Renderer` now, `WebGPURenderer` behind the same interface when your minimum browser floor allows). WebGPU-in-worker (`navigator.gpu` on `WorkerNavigator`) is supported, so a compute worker is viable later. Don't migrate the compositor yet: MDN's non-Baseline status plus Firefox Linux/Android gaps means a WebGL2 fallback is mandatory regardless.

---

## 6. Export Strategy Matrix for Cosmic Nix

Hardware reality: **RTX 5050 8GB VRAM, 16GB system RAM, Chromium-family local app, Flask + FFmpeg backend with NVENC available.**

| Scenario | Path | Why |
|---|---|---|
| ≤1080p, ≤~10 Mbps, timeline ≤ ~2–3 min, browser has WebCodecs | **In-browser WebCodecs + Mediabunny** | Zero upload, instant file; H.264 `avc1.4d0034` + AAC (or Opus/WebM) |
| 4K, or >~10 Mbps, or long timelines | **Backend FFmpeg (NVENC)** | 4K frames = ~24MB VRAM each; browser queue + compositor + encoder will OOM an 8GB card mid-export; NVENC is 5–200× faster and bounded |
| Deterministic quality / client deliverables (fixed CRF, broadcast presets, x264) | **Backend FFmpeg** | Browser encoders give bitrate hints only; no CRF, no preset control |
| Any timeline on a non-WebCodecs browser (Firefox Android) | **Backend FFmpeg** | WebCodecs simply absent |
| Live preview capture / "record viewport" | **MediaRecorder** (or Mediabunny MediaStream sources) | Real-time only, but correct use case |
| Proxy/scratch renders for preview | **In-browser WebCodecs VP9** or canvas thumbnails | Fast, disposable, no master-quality need |
| Transparent/alpha deliverables | **WebM (VP9 alpha in-browser) or backend ProRes 4444** | MP4 H.264 discards alpha (`alpha: 'discard'` default) |

**Decision table (recommended rule):**

```ts
function chooseExportPath(opts: { width, height, bitrateMbps, frames, hasWebCodecs }): 'browser' | 'backend' {
  if (!opts.hasWebCodecs) return 'backend';
  const pixels = opts.width * opts.height;
  if (pixels >= 3840 * 2160) return 'backend';            // 4K+ → NVENC always
  if (opts.bitrateMbps > 10) return 'backend';            // high-bitrate masters
  if (opts.frames > 30 * 180) return 'backend';           // >3 min @30fps → memory risk
  return 'browser';
}
```

**When NVENC wins outright:** 4K anything, long exports, or any encode where the browser must simultaneously composite (WebGL render + encode compete for the same 8GB GPU). NVENC presets `p1` (fastest) → `p7` (highest quality), `p4` default; GeForce cards support only ~3 concurrent encode sessions — never run parallel exports. Hardware encoders need **+15–30% bitrate vs libx264** to match perceptual quality, and `-cq 19` ≈ high quality, `-cq 23` ≈ standard web ([FFmpeg NVENC guide](https://trac.ffmpeg.org/wiki/Encode/H.264)).

---

## 7. Known Pitfalls (with fixes)

| Pitfall | Detail | Fix |
|---|---|---|
| **Frame pacing** | Browser encoders enforce real-time-ish pacing; a render pass slower than wall-clock drops frames under `latencyMode: 'realtime'` | Use `latencyMode: 'quality'`, drive timestamps from the *timeline* (`i / fps * 1e6`), never wall-clock |
| **Encoder queue backpressure** | Feeding 30fps into a 10fps encoder grows `encodeQueueSize` unbounded → crash | Gate on `encodeQueueSize` (limit ~10–20) and await the `dequeue` event; Chrome's live demo drops frames above queue > 2 |
| **4K memory spikes on 8GB GPU** | One 4K `VideoFrame` ≈ 24MB VRAM; 1080p ≈ 8MB. A few hundred queued frames = OOM | Close frames immediately; hard queue limits; route 4K to backend NVENC; use Streams API `highWaterMark` for automatic backpressure |
| **VideoFrame lifecycle** | Forgetting `frame.close()` leaks VRAM — "not a performance optimization, code just won't work without it" | Close after *every* use; remember close() is the last operation on a frame |
| **Flush is mandatory** | The last few chunks may never emit without it | Always `await encoder.flush()` then `close()` before `finalize()` |
| **Decode warmup** | Decoders need 3–5 chunks before the first frame appears | Don't wait on first output to judge liveness; feed ahead |
| **Color space tagging** | Canvas frames default to **sRGB** primaries/transfer; most H.264 video is BT.709. Mismatched tagging = washed/dark output in players | When constructing from raw buffers, set `colorSpace: { primaries: 'bt709', transfer: 'bt709', matrix: 'bt709', fullRange: true }`; read `VideoFrame.colorSpace` / `VideoColorSpace.toJSON()` and carry it through the muxer's track metadata |
| **AAC in WebCodecs** | AAC (`mp4a.40.2`) encoding: **not in Firefox on any platform, not on desktop Linux in any browser**, Safari needs 26+ for `AudioEncoder` at all (~92% encode support) | Probe with `AudioEncoder.isConfigSupported()`; fall back to **Opus in WebM** (97%) or route audio to the backend FFmpeg mux |
| **Codec configs aren't portable** | Same settings fail across devices/resolutions | Probe candidates with `isConfigSupported()` highest→lowest; never hardcode one config |
| **Firefox Android** | Zero WebCodecs | Feature-detect (`'VideoEncoder' in window && isSecureContext`) and hand off to backend |
| **Secure context** | WebCodecs requires HTTPS/localhost | Fine for a local app; note for any remote deployment |

---

## 8. Bottom Line for Cosmic Nix

Ship a **hybrid export architecture**: in-browser WebCodecs (worker-hosted encoder + Mediabunny muxer, H.264/VP9) for short, ≤1080p, browser-capable timelines — instant, offline, zero server load — with an automatic, transparent handoff to the **Flask/FFmpeg NVENC backend** for 4K, high-bitrate, long, or deterministic-quality exports. Keep the compositor on WebGL2 (Baseline) with a WebGPU-compatible effect interface for the future. Use MediaRecorder only for live preview capture. Respect the three non-negotiables of every WebCodecs pipeline: **close every frame, gate the encode queue, and always flush.**

---

## Sources

- MDN — WebCodecs API: https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API
- MDN — VideoEncoder.configure(): https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder/configure
- MDN — VideoEncoder.encodeQueueSize: https://developer.mozilla.org/en-US/docs/Web/API/VideoEncoder/encodeQueueSize
- MDN — Codec selection: https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Codec_selection
- MDN — VideoFrame constructor: https://developer.mozilla.org/en-US/docs/Web/API/VideoFrame/VideoFrame
- MDN — VideoColorSpace: https://developer.mozilla.org/en-US/docs/Web/API/VideoColorSpace
- MDN — MediaStreamTrackProcessor: https://developer.mozilla.org/en-US/docs/Web/API/MediaStreamTrackProcessor
- MDN — VideoTrackGenerator: https://developer.mozilla.org/en-US/docs/Web/API/VideoTrackGenerator
- MDN — OffscreenCanvas: https://developer.mozilla.org/en-US/docs/Web/API/OffscreenCanvas
- MDN — MediaRecorder: https://developer.mozilla.org/en-US/docs/Web/API/MediaRecorder
- MDN — WebGPU API: https://developer.mozilla.org/en-US/docs/Web/API/WebGPU_API
- W3C — WebCodecs spec (Hardware Acceleration §7.9): https://www.w3.org/TR/webcodecs/
- Chrome for Developers — Video processing with WebCodecs: https://developer.chrome.com/docs/web-platform/best-practices/webcodecs
- WebCodecs Fundamentals — VideoEncoder: https://webcodecsfundamentals.org/basics/encoder/
- WebCodecs Fundamentals — Why WebCodecs is harder than it looks: https://webcodecsfundamentals.org/intro/reality-check/
- WebCodecs Fundamentals — VideoFrame / memory: https://webcodecsfundamentals.org/basics/video-frame/
- WebCodecs Fundamentals — Codec analysis 2026 (7.65M sessions): https://webcodecsfundamentals.org/datasets/codec-analysis-2026/
- WebCodecs Fundamentals — EncodedAudioChunk (AAC/Opus): https://webcodecsfundamentals.org/audio/encoded-audio-chunk/
- Vanilagy — mp4-muxer (deprecated → Mediabunny): https://github.com/Vanilagy/mp4-muxer
- Vanilagy — webm-muxer (deprecated → Mediabunny): https://github.com/Vanilagy/webm-muxer
- Mediabunny — Quick start: https://mediabunny.dev/guide/quick-start
- FFmpeg Wiki — Encode/H.264 (NVENC presets p1–p7): https://trac.ffmpeg.org/wiki/Encode/H.264
- NVIDIA Video Codec SDK benchmarks: https://developer.download.nvidia.com/designworks/video-codec-sdk/Video-Benchmark-Ada-July-2023.pdf
- W3C GPU for the Web Community Group: https://github.com/WebGPU-Cross-Platform-Graphics
