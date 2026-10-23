# Resolve 04 — Fairlight & Deliver

> The audio page and the render page. Sources: Blackmagic Design official docs (Fairlight manual, Deliver page reference), community sources.

---

## 1. Fairlight Page Architecture

| Element | Detail |
|---------|--------|
| **FlexBus** | the routing architecture — buses are flexible (any bus can carry any channel format), replacing fixed track types |
| **Tracks** | audio tracks with headers (name, color, height, arm/mute/solo) |
| **Buses** | Main, Submix, Auxiliary, Monitor — freely routable |
| **Bus formats** | Mono, Stereo, 5.1, 7.1, up to **Dolby Atmos** (immersive beds + objects) |
| **Mixer** | channel strips: fader, pan, mute/solo, inserts (plugins), sends, bus assignment |
| **Timeline audio editing** | clip-level: trim, gain, keyframes, crossfades |
| **ADR** | automated dialogue replacement (record + conform to timeline) |
| **Automation** | keyframeable: clip level, bus level, plugin params, pan — all on the timeline |
| **Audio scrubbing** | play-at-speed with audio pitch correction |

**Fairlight's design lesson for the web:** audio is a *mixing surface with buses*, not a per-clip effect chain. Cosmic Nix's `crimson/AudioMixer.tsx` should model: track headers (mute/solo/height), a mixer strip per track/bus (fader/pan/plugins/sends), and clip-level keyframeable automation. The data lives in `timelineStore.ts` audio tracks; automation is keyframe curves (the same `keyframeEngine.ts` engine as video).

---

## 2. FairlightFX Plugin Categories

| Category | Plugins |
|----------|---------|
| **Dynamics** | Compressor, Limiter, Gate, Expander, De-Esser, De-Hummer, Multiband Dynamics |
| **EQ** | 3-band EQ, 6-band EQ, Parametric EQ, Graphic EQ |
| **Reverb** | Reverb, Convolution Reverb |
| **Delay** | Delay, Echo, Modulation Delay |
| **Modulation** | Chorus, Flanger, Phaser |
| **Pitch** | Pitch, Pitch Shift, Time Stretch |
| **Restoration** | De-Noise, De-Reverb, De-Click, De-Clip |
| **Utility** | Gain, Phase Invert, Channel routing, Loudness Meter |

**Web implementation mapping:**
- Dynamics/EQ/reverb = Web Audio API nodes (CompressorNode, ConvolverNode, BiquadFilter, DelayNode) — **the browser already has a professional audio DSP graph**
- The DAW-style mixer UI = Web Audio graph construction from the track/bus model
- Restoration (de-noise) = spectral processing — server-side or heavy Web Audio worklets; later tier
- **The big insight: Web Audio replaces the entire Fairlight DSP tier** — build the routing/mixing UI, and the DSP is free

---

## 3. Loudness & Compliance

| Standard | Target |
|----------|--------|
| **EBU R128** (broadcast EU) | -23 LUFS integrated, ±0.5 LU tolerance, true peak ≤ -1 dBTP |
| **ATSC A/85** (US broadcast) | -24 LKFS integrated |
| **AES streaming recommendation** | -16 to -14 LUFS (online platforms) |
| **Apple Podcasts** | -16 LUFS stereo |

**Measurement:** momentary/short-term/integrated LUFS + true peak (oversampled). Implementation: BS.1770 loudness algorithm — a K-weighting filter (high-shelf + high-pass) + mean-square over gated blocks. Implementable in Web Audio (BiquadFilter + AnalyserNode) or backend (FFmpeg `loudnorm` two-pass: measure → normalize). **The FFmpeg two-pass loudnorm is the practical path** — Cosmic Nix's backend render engine already runs FFmpeg.

---

## 4. The Deliver Page — Render Architecture

| Element | Detail |
|---------|--------|
| **Render settings** | format (QuickTime/MP4/MXF...), codec, resolution, frame rate, quality |
| **Codecs** | H.264, H.265, ProRes (422/422 HQ/422 LT/422 Proxy/4444/4444 XQ), DNxHR/HD, Uncompressed 8/10/16-bit, JPEG 2000 (IMF), Cineon, DPX, TIFF, EXR |
| **Render modes** | Single clip, Individual source clips, Timeline, Custom deliverables |
| **Data burn-in** | overlays (timecode, filename, logo, slate) on render |
| **Render cache** | Smart (auto) / User (marked ranges) — cached frames for effects-heavy regions |
| **Queue** | jobs listed; render in background; local + **remote render nodes** |
| **Presets** | YouTube, Vimeo, Twitter/X, broadcast, custom |
| **Hardware encoding** | NVIDIA/AMD/Intel accelerated encode where available |

**Remote rendering:** Studio can farm renders to other machines on the LAN — each node pulls a job from the queue. The web equivalent: the backend worker pool on other LAN machines — out of scope for a single-machine local editor, but the *queue architecture* (jobs with unique IDs, status polling, cancel) is exactly what `system11_render.py` should be.

---

## 5. Render Cache Strategy (Smart vs User)

| Mode | Behavior |
|------|----------|
| **Smart** | Resolve auto-detects heavy regions (effects, Fusion comps) and renders them to cache in the background during idle time |
| **User** | user marks ranges to cache manually |

**The Smart cache is the Resolve performance trick** worth stealing: while the user edits elsewhere, the background renderer pre-renders heavy regions so playback is smooth when they arrive. Cosmic Nix: `system15_performance.py` + `system11_render.py` can run an idle background renderer that pre-caches timeline regions whose cost estimate (effects × layers) exceeds a threshold; `proxy-cache.ts` consumes the cache.

---

## 6. Deliver Presets (what to implement)

| Platform | Settings |
|----------|----------|
| YouTube | H.264 1080p/4K, 16 Mbps VBR, AAC 320kbps |
| Vimeo | similar, higher quality tier |
| Broadcast | IMF / ProRes 422 / specific loudness compliance |
| Social verticals | 9:16, H.264, fast-start MP4 |

**Cosmic Nix's `ExportModal.tsx`:** preset library (YouTube/Vimeo/social/custom), each preset = codec+bitrate+resolution+audio settings mapped to an FFmpeg command. The render pipeline builds the FFmpeg filter graph per timeline + preset.

---

## 7. Fairlight & Deliver Takeaways for Cosmic Nix

1. **Audio = Web Audio graph** — the DSP tier is free in the browser; build the mixer/bus/automation UI over Web Audio
2. **FlexBus routing** — flexible bus model (any bus any format) is the right abstraction; simpler than fixed types
3. **Clip-level audio keyframes** — same keyframe engine as video (volume/pan automation curves)
4. **Loudness compliance** — FFmpeg two-pass `loudnorm` in the backend; display momentary/integrated LUFS in the mixer
5. **Deliver queue** — jobs with unique IDs, status polling, cancel; background workers; the FFmpeg filter graph built per timeline
6. **Smart cache** — idle background pre-rendering of heavy regions; the preview-performance feature that makes modest hardware feel fast
7. **Data burn-in** — overlay timecode/filename/slate at render (FFmpeg drawtext filter)
8. **Preset library** — YouTube/Vimeo/social presets as FFmpeg command templates
