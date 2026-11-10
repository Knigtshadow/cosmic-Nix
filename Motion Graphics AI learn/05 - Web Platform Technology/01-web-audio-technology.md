# Web Platform Technology: The Web Audio API for a Professional Mixer

Research for Cosmic Nix. Covers the Web Audio node graph, AudioWorklet custom DSP, a Fairlight-style bus mixer, browser decode/encode paths, EBU R128 metering, and waveform peaks — mapped onto the existing `AudioMixer.tsx` and `waveformEngine.ts`.

---

## 1. The Web Audio Node Graph

Everything runs inside an `AudioContext` — an audio-processing graph of linked `AudioNode` modules ([MDN: AudioContext](https://developer.mozilla.org/en-US/docs/Web/API/AudioContext)). MDN recommends **one** reused context, serving several sources and pipelines concurrently. `OfflineAudioContext` ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/OfflineAudioContext)) renders the same graph without an output device — the tool for export and analysis passes.

Every node carries `channelCount`, `channelCountMode` (`max` | `clamped-max` | `explicit` | `discrete`) and `channelInterpretation` (`speakers` | `discrete`) ([MDN: channelCount](https://developer.mozilla.org/en-US/docs/Web/API/AudioNode/channelCount)), governing up/down-mixing at connection time — the mechanism behind the multi-format buses in §3.

| Node | Role | Key parameters | Baseline |
| --- | --- | --- | --- |
| `GainNode` | Volume / fader | `gain` (a-rate `AudioParam`) | July 2015 ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/GainNode)) |
| `BiquadFilterNode` | EQ / filters | `type`, `frequency`, `Q`, `gain`, `detune` | July 2015 ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/BiquadFilterNode)) |
| `DynamicsCompressorNode` | Compressor | `threshold`, `knee`, `ratio`, `attack`, `release`, `reduction` | July 2015 ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/DynamicsCompressorNode)) |
| `ConvolverNode` | Reverb / IR | `buffer`, `normalize` | ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/ConvolverNode)) |
| `PannerNode` | 3D spatialisation | `panningModel`, `distanceModel`, `positionX/Y/Z`, `orientationX/Y/Z` | ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/PannerNode)) |
| `StereoPannerNode` | Stereo L/R pan | `pan` (a-rate, −1…+1) | April 2021 ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/StereoPannerNode)) |
| `WaveShaperNode` | Saturation | `curve` (`Float32Array`), `oversample` (`none`/`2x`/`4x`) | ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/WaveShaperNode)) |
| `DelayNode` | Delay | `delayTime` (a-rate) | ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/DelayNode)) |
| `AnalyserNode` | FFT / time meters | `fftSize`, `frequencyBinCount`, `minDecibels`, `maxDecibels`, `smoothingTimeConstant` | ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/AnalyserNode)) |

**GainNode** has one input and one output with identical channel counts; `gain` is a-rate ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/GainNode)). MDN is explicit: setting `.value` directly applies gain instantly and causes "unaesthetic clicks" — automation must use `AudioParam` methods. This is the central constraint of the mixer design.

**BiquadFilterNode** `type` selects the algorithm ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/BiquadFilterNode)):

| `type` | Behaviour | `frequency` | `Q` | `gain` |
| --- | --- | --- | --- | --- |
| `lowpass` | 12 dB/oct resonant lowpass | cutoff | resonance | — |
| `highpass` | 12 dB/oct resonant highpass | cutoff | resonance | — |
| `bandpass` | band-pass | centre | bandwidth | — |
| `lowshelf` | low shelf | corner | shape | shelf dB |
| `highshelf` | high shelf | corner | shape | shelf dB |
| `peaking` | parametric peak/notch | centre | bandwidth | boost/cut dB |
| `notch` | band-reject | centre | bandwidth | — |
| `allpass` | phase shift | centre | bandwidth | — |

All four AudioParams are a-rate, so EQ is automatable. A 3-band strip is one `lowshelf` + one `peaking` + one `highshelf`, and the `peaking` stage's `frequency` is directly keyframable.

**DynamicsCompressorNode** ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/DynamicsCompressorNode)):

| Parameter | Definition | Rate |
| --- | --- | --- |
| `threshold` | dB above which compression starts | k-rate |
| `knee` | dB range where the curve transitions smoothly | k-rate |
| `ratio` | dB of input change per 1 dB of output change | k-rate |
| `attack` | seconds to reduce gain by **10 dB** | k-rate |
| `release` | seconds to increase gain by **10 dB** | k-rate |
| `reduction` | current gain reduction, dB (read-only meter) | — |

Two hard limitations versus a hardware compressor: **(1) no sidechain and no lookahead** — a Fairlight bus compressor ducking music under dialogue cannot be built from this node; **(2) attack/release are 10 dB-relative, not time-constant**, and are k-rate rather than automatable per-sample. `reduction` is the only feedback path (pollable for the GR meter). Anything needing a real sidechain, lookahead, or a limiter belongs in an `AudioWorklet`.

The remaining nodes:

- **`ConvolverNode`** convolves against a mono/stereo IR in `buffer`; `normalize` (default `true`) scales to unity gain ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/ConvolverNode)). Reverb lives on an aux send, never inline.
- **`PannerNode`** does full 3D HRTF/equal-power spatialisation with distance models and 3D position/orientation vectors ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/PannerNode)) — right for game audio, wrong for a video editor's channel strip.
- **`StereoPannerNode`** is the strip panner: a low-cost equal-power panning algorithm on a single `pan` AudioParam, −1…+1 ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/StereoPannerNode)). MDN introduced it explicitly as the simpler alternative to `PannerNode`. Use this one.
- **`WaveShaperNode`** applies a non-linear `Float32Array` curve with `2x`/`4x` `oversample` to reduce aliasing ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/WaveShaperNode)). Bus saturation = `oversample = '4x'` behind a drive gain.
- **`DelayNode`** delays by `delayTime` seconds; a feedback gain creates comb/echo effects for a stereo delay send.
- **`AnalyserNode`** passes audio unchanged while exposing FFT data, with `frequencyBinCount = fftSize / 2` ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/AnalyserNode)). Use `getFloatFrequencyData`/`getFloatTimeDomainData`, not the `getByte*` variants — those quantise to 8 bits and are useless for a professional meter. The node works with its output unconnected, so meters can be tapped anywhere.

---

## 2. AudioWorklet: Custom DSP

`AudioWorklet` runs custom processing code **on a dedicated Web Audio rendering thread** for very low-latency DSP ([MDN: AudioWorklet](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorklet)). It replaces `ScriptProcessorNode`, which MDN marks deprecated ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/ScriptProcessorNode)) because it runs on the main thread and stalls the UI.

Architecture ([MDN: AudioWorkletProcessor](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletProcessor), [AudioWorkletNode](https://developer.mozilla.org/en-US/docs/Web/API/AudioWorkletNode)):

- Processor code lives in a **separate file**, loaded via `await ctx.audioWorklet.addModule(url)`, running in `AudioWorkletGlobalScope`. Each main-thread `AudioWorkletNode` has one processor instance on the render thread.
- Declaring a static `parameterDescriptors` getter creates real `AudioParam`s in `AudioWorkletNode.parameters` — **these are the automatable parameters** and the correct way to expose a worklet's controls to the timeline.
- `port` on both sides is a `MessagePort` for asynchronous control messages (coefficient updates, preset loads).
- A thrown error fires `processorerror`, after which the node **outputs silence for its entire lifetime**. Validate state in the constructor and return `false` rather than throwing.
- Baseline since **April 2021**, but requires a **secure context** (HTTPS).

Chrome puts the render-quantum budget at roughly **3 ms per block at 44.1 kHz**; any allocation or GC spike inside `process()` risks a glitch ([Chrome for Developers: Audio worklet design pattern](https://developer.chrome.com/blog/audio-worklet-design-pattern)). That article also documents the WebAssembly pattern — instantiate a WASM module inside the worklet as the DSP kernel, removing both JIT and GC overhead for heavy algorithms.

**TypeScript build note.** `addModule()` takes a URL, so the worklet file must be emitted as a standalone script, not bundled into the app chunk (a `public/` asset or a dedicated Vite build step). Importing the processor from your TS module does not register it in the worklet scope.

### TypeScript sketch: sidechain compressor as an AudioWorklet

```ts
// sidechain-compressor-processor.ts — runs in AudioWorkletGlobalScope
interface Opts { processorOptions: { lookaheadMs?: number } }

class SidechainCompressorProcessor extends AudioWorkletProcessor {
  static parameterDescriptors = [
    { name: 'threshold',  defaultValue: -24, minValue: -100, maxValue: 0,    automationRate: 'k-rate' },
    { name: 'ratio',      defaultValue: 4,   minValue: 1,    maxValue: 20,   automationRate: 'k-rate' },
    { name: 'attackMs',   defaultValue: 10,  minValue: 0.1,  maxValue: 500,  automationRate: 'k-rate' },
    { name: 'releaseMs',  defaultValue: 150, minValue: 10,   maxValue: 5000, automationRate: 'k-rate' },
    { name: 'makeupGain', defaultValue: 0,   minValue: -24,  maxValue: 24,   automationRate: 'k-rate' },
  ];

  private readonly lookaheadSamples: number;
  private readonly lookahead: Float32Array[] = [];
  private writeIdx = 0;
  private grDb = 0;                                   // gain reduction, mirrored to main thread

  constructor(options: Opts) {
    super();
    const ms = options.processorOptions?.lookaheadMs ?? 5;
    this.lookaheadSamples = Math.max(1, Math.floor((ms / 1000) * sampleRate));
    for (let c = 0; c < 2; c++) this.lookahead.push(new Float32Array(this.lookaheadSamples)); // allocate once
    this.port.onmessage = (e) => { if (e.data?.type === 'reset') { this.writeIdx = 0; this.grDb = 0; } };
  }

  process(inputs: Float32Array[][], outputs: Float32Array[][], parameters: Record<string, Float32Array>): boolean {
    try {
      const main = inputs[0];
      const key  = inputs[1] ?? main;                 // input 1 = sidechain key; fall back to main
      const out  = outputs[0];
      const blockSize = out[0].length;
      const threshold = parameters.threshold[0], ratio = parameters.ratio[0];
      const atk = Math.exp(-1 / (parameters.attackMs[0]  * 0.001 * sampleRate));  // one-pole coeffs
      const rel = Math.exp(-1 / (parameters.releaseMs[0] * 0.001 * sampleRate));
      const makeup = parameters.makeupGain[0];

      for (let i = 0; i < blockSize; i++) {
        let env = 0;                                   // 1. envelope from the sidechain key
        for (let c = 0; c < key.length; c++) env = Math.max(env, Math.abs(key[c][i]));

        for (let c = 0; c < out.length; c++) {         // 2. apply current GR, buffer for lookahead
          out[c][i] = main[c][i] * Math.pow(10, (makeup - this.grDb) / 20);
          this.lookahead[c][this.writeIdx] = main[c][i];
        }
        this.writeIdx = (this.writeIdx + 1) % this.lookaheadSamples;

        const envDb = 20 * Math.log10(env + 1e-9);     // 3. static curve + smoothing
        const over  = envDb - threshold;
        const target = over > 0 ? over * (1 - 1 / ratio) : 0;
        const coeff  = target > this.grDb ? atk : rel;
        this.grDb = target + (this.grDb - target) * coeff;
      }
      return true;                                     // true = stay scheduled; false = go silent
    } catch { return false; }
  }
}
registerProcessor('sidechain-compressor', SidechainCompressorProcessor);
```

`process()` **never allocates** (all buffers pre-allocated in the constructor), and returning `false` puts the node in silence rather than crashing the render thread.

### Worklet vs stock nodes

| Task | Choice | Why |
| --- | --- | --- |
| Fader, pan, EQ, delay, reverb send | Stock nodes | Native, automatable, zero maintenance |
| Compressor with sidechain / lookahead | AudioWorklet | `DynamicsCompressorNode` has neither |
| LUFS / true-peak metering | AudioWorklet | Needs blocked gating + Float32 stream access |
| Mid/Side, correlation, width | AudioWorklet or offline | `AnalyserNode` does FFT, not stereo maths |
| Any per-block state (envelopes, peak-hold) | AudioWorklet | `AnalyserNode` exposes no stateful processing |
| Rapid prototyping | Stock nodes | Faster to wire; refactor when it breaks |

Rule of thumb: **stock nodes first; worklet when the algorithm needs state, a sidechain, or precision stock nodes don't offer.**

---

## 3. A Fairlight-Style Mixer in Web Audio

Fairlight's topology is hierarchical: per-clip gain → **track channel strip** → **submix bus** → **master bus**. Aux sends are parallel taps off the strip, not inserts.

```
AudioBufferSourceNode (per clip)
  └─ GainNode          clipGain      ← clip-level keyframable volume
       └─ GainNode          stripGain    ← track fader
            ├─ StereoPannerNode           ← track pan
            │    ├─ GainNode  sendReverb ─→ [ConvolverNode] ─→ submix bus
            │    └─ GainNode  sendDelay  ─→ [DelayNode]     ─→ submix bus
            └─ BiquadFilterNode chain     ← lowshelf/peaking/highshelf EQ
                 └─ GainNode  submixFade ─→ SUBMIX BUS GainNode
                                             └─ BiquadFilterNode (bus EQ)
                                                  └─ GainNode masterFade
                                                       └─ AnalyserNode (meter tap)
                                                            └─ ctx.destination
```

- **Track bus** = strip gain + `StereoPannerNode` + EQ chain, terminating in one connection to the submix.
- **Submix bus** = a `GainNode` (+ bus EQ/compressor). Every track connects to the *same* node; Web Audio sums multiple connections into one input automatically — exactly the summing behaviour a bus needs.
- **Aux sends** = extra outputs into a send `GainNode` → effect → submix. Send gain is the per-track level; pre/post-fader depends on whether the tap sits before or after `stripGain`.
- **Master** = final `GainNode` with a meter tap and an optional bus limiter.

### Flexible bus formats

Up/down-mixing happens at connection time using the destination's `channelCount`, `channelCountMode`, `channelInterpretation` ([MDN: channelCount](https://developer.mozilla.org/en-US/docs/Web/API/AudioNode/channelCount); rules in [MDN: Basic concepts behind Web Audio API](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Basic_concepts_behind_Web_Audio_API)). For a 5.1 bus:

```ts
const bus51 = ctx.createGain();
bus51.channelCount = 6;
bus51.channelCountMode = 'explicit';    // never up/down-mix this node — pass discrete channels
bus51.channelInterpretation = 'discrete';
```

`explicit` forces the node's `channelCount` exactly — required when channel identity must survive (5.1, dual-mono stems). `speakers` applies a speaker-layout downmix (5.1 → 2.0 by weighting); `discrete` does a channel-preserving sum.

**Recommendation: stereo everywhere for v1.** Every strip is a stereo bus; a mono clip up-mixes on connect. Add `explicit`/`discrete` 5.1 buses only for a real 5.1 deliverable, since discrete buses break the moment any node in the chain applies speaker downmixing.

### Gain automation: the clip-level keyframeable volume pattern

MDN is unambiguous that direct `gain.value` assignment clicks; automation must use `AudioParam` methods ([MDN: GainNode](https://developer.mozilla.org/en-US/docs/Web/API/GainNode), [AudioParam](https://developer.mozilla.org/en-US/docs/Web/API/AudioParam)). The scheduler runs from `requestAnimationFrame`, never `setInterval`:

```ts
type Keyframe = { time: number; value: number };   // seconds, linear gain

function scheduleClipVolume(gain: GainNode, keyframes: Keyframe[], now: number): void {
  const p = gain.gain;
  p.cancelScheduledValues(now);                      // 1. clear stale automation
  p.setValueAtTime(keyframes[0].value, Math.max(now, keyframes[0].time)); // 2. anchor before any ramp

  for (let i = 1; i < keyframes.length; i++) {
    const prev = keyframes[i - 1], cur = keyframes[i];
    if (cur.time <= prev.time) continue;
    // exponentialRampToValueAtTime can neither start from nor reach 0 — linear can.
    if (prev.value <= 0 || cur.value <= 0) p.linearRampToValueAtTime(cur.value, cur.time);
    else p.exponentialRampToValueAtTime(cur.value, cur.time); // perceptually even fades
  }
}
```

Three hard rules, each a common click source:

1. **`cancelScheduledValues(now)`** before re-scheduling, or old events layer on new ones. `cancelAndHoldAtTime` preserves the value mid-ramp.
2. **A ramp needs a preceding anchor.** `linearRampToValueAtTime` interpolates from the previous event's value; with no `setValueAtTime` first, it ramps from an indeterminate value.
3. **`exponentialRampToValueAtTime` cannot target or pass through 0** — use `linear` for any fade to silence.

`AudioParam` methods are sample-accurate and immune to main-thread jank, which is why timing-critical work belongs in the audio thread rather than React state ([MDN: best practices](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices)). Drive the mixer from keyframes in the timeline store; only the *scheduling* touches Web Audio.

### Known pitfalls

| Pitfall | Symptom | Mitigation |
| --- | --- | --- |
| **Autoplay policy** | Context stuck `suspended`, no audio | Create/resume the context **inside a user-gesture handler**; verify `ctx.state === 'running'` ([MDN best practices](https://developer.mozilla.org/en-US/docs/Web/API/Web_Audio_API/Best_practices); [Chrome autoplay](https://developer.chrome.com/blog/web-audio-autoplay)) |
| **Node count / leak** | Gradual slowdown, dropped audio | Disconnect and drop every `AudioBufferSourceNode` on `onended`; graph-referenced nodes are never GC'd |
| **Sample-rate mismatch** | Wrong pitch/speed, or an unrequested resample | `decodeAudioData` **resamples to the context's rate** ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData)); treat `AudioBuffer.sampleRate` as authoritative for timeline maths |
| **Main-thread timing** | Drifting automation, glitches | All scheduling via `AudioParam` on the render thread; the main thread only computes the next keyframe window |
| **Clicks on edits** | Pops on cut/move | ≥5 ms fade in/out at every clip boundary via the pattern above |
| **Worklet silence on error** | Track permanently silent after one exception | Listen for `processorerror`; validate processor state; return `false` instead of throwing |

---

## 4. Audio Decoding and Encoding in the Browser

### Decoding: `decodeAudioData`

`BaseAudioContext.decodeAudioData()` takes a complete-file `ArrayBuffer` and resolves with an `AudioBuffer` of decoded PCM, **resampled to the context's sample rate** ([MDN](https://developer.mozilla.org/en-US/docs/Web/API/BaseAudioContext/decodeAudioData)). It only works on complete file data, not fragments. Modern browsers decode WAV, MP3, M4A/AAC, OGG/Vorbis, FLAC and Opus through it.

Two operational notes: pass a **copy** (`arrayBuffer.slice(0)`) because some browsers detach the underlying buffer on decode, breaking a second read (this defensive-copy practice is documented in a production browser LUFS implementation, [AudioLab](https://audiolab.tools/insights/building-mixlab-analyzer)); and `getChannelData(i)` gives per-channel `Float32Array` PCM — the input to both peak extraction (§6) and offline LUFS (§5). Decode in a Web Worker owning an `OfflineAudioContext` so long files don't block the UI.

### Encoding: WebCodecs `AudioEncoder`

`WebCodecs` exposes `AudioEncoder`/`AudioDecoder` with `isConfigSupported()` for feature detection and `configure()` taking a fully-specified codec string ([MDN: configure](https://developer.mozilla.org/en-US/docs/Web/API/AudioEncoder/configure); [MDN: Codec selection](https://developer.mozilla.org/en-US/docs/Web/API/WebCodecs_API/Codec_selection)). MDN flags `AudioEncoder.isConfigSupported` as **Limited availability — not Baseline**.

| Codec | Chrome/Edge | Firefox | Safari |
| --- | --- | --- | --- |
| Opus | Supported | Supported | Supported |
| FLAC | Supported | Supported | Supported |
| AAC | Supported | **Not supported** | **Safari 26+ only** |

The AAC row is the critical gap for a video editor: **Firefox has no AAC encoder, and Safari only gained it in 26+.** With an FFmpeg backend already in place, do not attempt AAC delivery in the browser.

### When to route through the FFmpeg backend

- **AAC** in MP4/MOV — no reliable browser path.
- **Broadcast-grade R128 normalisation** — `loudnorm` two-pass is the standard implementation (§5).
- **Muxing audio with video into a delivery container** — browsers cannot mux.
- **Heavy filter chains** (loudnorm + deesser + limiter) where the 8 GB RTX 5050's budget is better spent on WebGL compositing.

Stay in the browser for **decoding, metering, waveform peaks, and loudness measurement** — all read-only, fast on CPU, and they preserve the local-only, no-upload promise.

---

## 5. EBU R128 Loudness Measurement in the Browser

Loudness (LUFS) is not RMS in dBFS. It requires perceptual weighting plus gating, per ITU-R BS.1770-4 ([ITU-R BS.1770-4](https://www.itu.int/dms_pubrec/itu-r/rec/bs/R-REC-BS.1770-4-201510-S!!PDF-E.pdf)) and EBU R128 / Tech 3341 ([EBU Tech 3341](https://tech.ebu.ch/docs/tech/tech3341v2_0.pdf)).

### The BS.1770 K-weighting chain

Two cascaded biquads: a **pre-filter** high-shelf at ≈1681 Hz approximating the head-related transfer function, and an **RLB** high-pass at ≈38 Hz modelling low-frequency rolloff. At 48 kHz the spec publishes coefficients directly ([ITU-R BS.1770-4](https://www.itu.int/dms_pubrec/itu-r/rec/bs/R-REC-BS.1770-4-201510-S!!PDF-E.pdf)):

| Stage | b0 | b1 | b2 | a1 | a2 |
| --- | --- | --- | --- | --- | --- |
| Pre-filter (high shelf) | 1.53512485958697 | −2.69169618940638 | 1.19839281085285 | −1.69065929318241 | 0.73248077421585 |
| RLB (high-pass) | 1.0 | −2.0 | 1.0 | −1.99004745483398 | 0.99007225036621 |

For other rates, re-derive with RBJ high-shelf and high-pass using the same prototypes (f0 = 1681.974450955533 Hz, gain ≈ 3.999843853973347 dB, Q ≈ 0.7071752369554196) — the derivation path is in [AudioLab's write-up](https://audiolab.tools/insights/building-mixlab-analyzer). The `a` coefficients are the negatives of the spec's `A` values, matching direct form I: `y[n] = b0·x[n] + b1·x[n−1] + b2·x[n−2] − a1·y[n−1] − a2·y[n−2]`.

In a live graph these are simply `BiquadFilterNode`s (`highshelf` + `highpass`) — fine for a momentary meter, but a live graph only ever gives the *streaming* measurement. **Integrated** loudness — the delivery number — needs the whole buffer, hence offline processing on decoded PCM.

### Gating (EBU Tech 3341)

| Measure | Window | Gated | Update |
| --- | --- | --- | --- |
| Momentary (M) | 400 ms sliding rectangular | No | — |
| Short-term (S) | 3 s sliding rectangular | No | ≥10 Hz |
| Integrated (I) | 400 ms blocks, 75% overlap (100 ms hop) | Yes | ≥1 Hz |

The gate ([EBU Tech 3341](https://tech.ebu.ch/docs/tech/tech3341v2_0.pdf)):

1. Compute mean square per 400 ms block over the K-weighted channels (channel mean-squares summed before the log).
2. **Absolute gate:** discard blocks below **−70 LUFS**.
3. **Relative threshold** = −0.691 + 10·log₁₀(mean of surviving mean-squares) − 10.
4. **Relative gate:** discard blocks below that threshold.
5. Integrated = −0.691 + 10·log₁₀(mean of the twice-gated blocks). An incomplete final block is discarded.

The −0.691 offset aligns channel-summed mean-square with reference levels; for stereo, L and R mean-squares are summed before the log. **LRA** (EBU Tech 3342) uses the short-term 3 s series: gate at −70 LUFS absolute and at (integrated − 20 LU), sort, take the 95th minus 10th percentile.

### True peak

Sample-domain peak misses inter-sample peaks. The standard mitigation is **4× oversampling** before peak measurement (192 kHz at a 48 kHz base) — which is also why FFmpeg's `loudnorm` upsamples to 192 kHz in dynamic mode. A practical implementation is a 4-phase polyphase bank of Blackman-windowed sincs (≈16 taps/phase), optimised by locating the sample peak first and running the expensive bank only on samples within ~6 dB of it ([AudioLab](https://audiolab.tools/insights/building-mixlab-analyzer)).

### TypeScript sketch: offline integrated loudness

```ts
// Runs inside a Worker over an AudioBuffer's Float32 channels. No AudioContext needed.
const SHELF = { b0: 1.53512485958697, b1: -2.69169618940638, b2: 1.19839281085285, a1: -1.69065929318241, a2: 0.73248077421585 };
const HPF   = { b0: 1, b1: -2, b2: 1, a1: -1.99004745483398, a2: 0.99007225036621 };

function biquad(x: Float32Array, c: typeof SHELF): Float32Array {
  const out = new Float32Array(x.length);
  let x1 = 0, x2 = 0, y1 = 0, y2 = 0;
  for (let i = 0; i < x.length; i++) {
    const y0 = c.b0 * x[i] + c.b1 * x1 + c.b2 * x2 - c.a1 * y1 - c.a2 * y2;
    out[i] = y0; x2 = x1; x1 = x[i]; y2 = y1; y1 = y0;
  }
  return out;
}

export function measureIntegratedLufs(channels: Float32Array[], sampleRate: number): {
  integrated: number; maxMomentary: number; shortTerm: number;
} {
  const k = channels.map(ch => biquad(biquad(ch, SHELF), HPF));
  const blockSize = Math.round(0.4 * sampleRate);      // 400 ms
  const hop       = Math.round(0.1 * sampleRate);      // 75% overlap
  const n = k[0].length;
  const blocks: number[] = [];

  for (let start = 0; start + blockSize <= n; start += hop) {
    let ms = 0;
    for (let c = 0; c < k.length; c++) {               // sum channel mean-squares
      let s = 0;
      for (let i = start; i < start + blockSize; i++) s += k[c][i] * k[c][i];
      ms += s / blockSize;
    }
    blocks.push(-0.691 + 10 * Math.log10(ms + 1e-12));
  }

  const absGated  = blocks.filter(L => L > -70);       // absolute gate
  const relThresh = -0.691 + 10 * Math.log10(
    absGated.reduce((a, L) => a + Math.pow(10, L / 10), 0) / absGated.length) - 10;
  const final = absGated.filter(L => L >= relThresh);  // relative gate

  return {
    integrated: -0.691 + 10 * Math.log10(
      final.reduce((a, L) => a + Math.pow(10, L / 10), 0) / final.length),
    maxMomentary: Math.max(...blocks),
    shortTerm: blocks[blocks.length - 1],
  };
}
```

This runs entirely on decoded PCM — no network, no upload. For a live mixer meter the same maths lives in an `AudioWorklet` emitting `momentary`/`short-term` over its `port`; the integrated value is only trustworthy on the full buffer.

### Browser measurement vs FFmpeg `loudnorm` two-pass

| | Browser (BS.1770 in JS/WASM) | FFmpeg `loudnorm` |
| --- | --- | --- |
| Measurement | Offline on decoded PCM, or live via worklet | Offline, inside the filter chain |
| True peak | 4× polyphase upsampling you implement | Built in; upsamples to 192 kHz in dynamic mode |
| Normalisation | You implement gain staging | Built in — dynamic or `linear=true` |
| Certification | Self-validated; shaping only, not formal submission | Reference-standard, widely accepted |
| Cost | Free, local, offline, no upload | Backend CPU, already available |

`loudnorm` takes `I` (integrated target, default −24), `LRA` (default 7), `TP` (default −2), and in two-pass mode accepts `measured_I`, `measured_LRA`, `measured_TP`, `measured_thresh` and `offset`, with `linear=true` applying a single constant gain and preserving dynamic range ([FFmpeg loudnorm docs](https://ayosec.github.io/ffmpeg-filters-docs/8.1/Filters/Audio/loudnorm.html)). `dual_mono` compensates for mono files measured perceptually wrong on stereo playback.

**Recommended split:** the browser meter answers *"is this mix in the right shape?"* (Fairlight-style live metering, per-bus levels); FFmpeg two-pass `loudnorm` answers *"is this R128-compliant for delivery?"* at export. That division is exactly what a production browser LUFS implementation concludes: client-side metering is right for shaping and wrong for formal certification ([AudioLab](https://audiolab.tools/insights/building-mixlab-analyzer)).

---

## 6. Waveform Peak Generation

The existing `waveformEngine.ts` (`D:/AI projects/Applications/Cosmic_Nix/frontend/src/engines/waveformEngine.ts`) generates **mock** waveforms procedurally — seeded sine + noise — exposing `WaveformData { data, peak, peakPosition, sampleRate, durationFrames, isMock }` with a `samplesPerPixel` config and `calculatePeak`/`findPeakPosition` helpers. It has no PCM path yet. Below is the replacement for `isMock: true`.

### Extracting peaks from decoded PCM

After `decodeAudioData`, `getChannelData(0)` returns a `Float32Array` in −1…1. For a canvas of width `W`, each pixel column covers `N / W` samples. Display stores **both min and max per bucket** (a signed pair), not just `abs(max)` — a min/max pair preserves asymmetry so asymmetric material renders correctly instead of folding to a positive-only envelope:

```ts
export interface PeakPair { min: number; max: number }

export function extractPeaks(channel: Float32Array, width: number): PeakPair[] {
  const n = channel.length;
  const buckets = Math.max(1, Math.min(width, n));
  const per = n / buckets;
  const peaks: PeakPair[] = new Array(buckets);
  for (let b = 0; b < buckets; b++) {
    const start = Math.floor(b * per);
    const end   = Math.min(n, Math.floor((b + 1) * per));
    let min = 1, max = -1;
    for (let i = start; i < end; i++) {
      const v = channel[i];
      if (v < min) min = v;
      if (v > max) max = v;
    }
    peaks[b] = { min, max };
  }
  return peaks;
}
```

A 10-minute 48 kHz stereo clip (~28.8 M samples/channel) is a single linear pass per channel — tens of milliseconds, no allocation inside the loop. **Multi-resolution caching matters more than micro-optimisation:** compute fine peaks once, then build coarser levels by pairwise reduction (`overview[i] = min(peaks[2i].min, peaks[2i+1].min)` …). A pyramid of ~log₂(N/W) levels lets the timeline zoom from whole-project overview to single-sample detail without ever re-scanning PCM.

### Caching strategy

| Level | Content | Storage | Lifetime |
| --- | --- | --- | --- |
| L0 — overview | ~2048 min/max pairs for the whole clip | In-memory, computed on decode | Clip in session |
| L1..Ln — zoom | Per-zoom pairs, built lazily from the level below | In-memory, keyed `clipId:level` | LRU-capped |
| PCM | Full `Float32Array` per channel | In-memory only (~230 MB per 10-min stereo clip) | While the clip is loaded |
| Persisted | L0 overview only | Small binary sidecar next to the media | Across sessions |

Never persist full PCM — the LRU cap plus the persisted L0 overview is what keeps the editor responsive across many clips. Compute peaks in a **Web Worker**.

### Mapping onto `waveformEngine.ts`

| Existing symbol | Replace / extend with |
| --- | --- |
| `generateMockWaveform(...)` + `isMock: true` | `extractPeaks(getChannelData(0), width)` + an `extractRealWaveform()` returning the same `WaveformData` shape with `isMock: false` |
| `WaveformData.data: Float32Array` | Add `peaks: PeakPair[]`; keep `data` only for the mock path |
| `samplesPerPixel` | Derive per level: `samplesPerPixel = samples / width` |
| `peak` / `peakPosition` | Compute inline during the bucket scan (`if (v > max) { max = v; peakPosition = i }`) — same logic as the existing helpers, one pass |
| `normalColor`/`peakColor`/`clipColor` renderer | Render min/max pairs as symmetric columns per pixel; clip detection via true peak from §5, not the sample peak |

Keep the procedural mock for placeholders and unloaded clips; route real clips through the PCM path. The `WaveformData` contract stays stable so the canvas renderer is untouched.

---

## Summary

The Web Audio API is fully sufficient for a Fairlight-style **monitoring mixer** — faders, pans, EQ, sends and multi-format buses are all stock nodes with automatable `AudioParam`s, and gain automation reduces to `cancelScheduledValues` + `setValueAtTime` + ramps on `GainNode.gain`, which MDN confirms is the only click-free way to change volume. What stock nodes cannot do is a **sidechain compressor** (`DynamicsCompressorNode` has no sidechain or lookahead) or **sample-accurate LUFS/true-peak metering** — those belong in an allocation-free `AudioWorklet` processor (Baseline since April 2021), with WebAssembly for anything heavy. Delivery encoding must route to the FFmpeg backend, because AAC encoding is absent in Firefox and only present in Safari 26+, and broadcast R128 normalisation should use FFmpeg two-pass `loudnorm` while the browser meter handles live shaping feedback. Peak generation is a min/max-per-pixel-bucket scan over decoded PCM, pyramid-cached across zoom levels, replacing the existing `isMock` path in `waveformEngine.ts` without changing its public `WaveformData` contract.
