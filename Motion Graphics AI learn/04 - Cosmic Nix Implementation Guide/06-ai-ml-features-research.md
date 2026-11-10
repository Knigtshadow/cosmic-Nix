# 06 — AI & ML Features: After Effects 2026, Premiere Pro 2026, DaVinci Resolve — and What Cosmic Nix Can Reproduce Locally

**Status:** ✅ researched · October 2026 · Verified against Adobe Help Center, Blackmagic Design docs, and the local AE 2026 install.
**Scope:** every AI/ML feature shipping in the three commercial editors, the model behind it, whether an offline stack (whisper.cpp, OpenCV, ONNX Runtime, ffmpeg, LaMa/SD) reproduces it on an RTX 5050 8GB / 16GB RAM, and how it wires into Cosmic Nix's existing backend systems 17–25.

Two ground rules from the project KB govern every verdict below: **offline-first** (no CDN, no cloud inference) and the **hardware envelope** (RTX 5050 8GB VRAM, 16GB RAM — see [01-codebase-ground-truth.md](./01-codebase-ground-truth.md)). Adobe draws the same line itself: *assistive* AI (transcription, Enhance Speech, Auto Reframe, Media Intelligence) runs **on-device**, while *generative* tools (Generative Extend, Firefly-based Generative Media Tool) are cloud-only and therefore out of scope for Cosmic Nix ([Premiere release notes](https://helpx.adobe.com/africa/premiere/desktop/whats-new/release-notes.html), [feature breakdown](https://www.aitoolsvault.site/blog/adobe-premiere-pro-ai)).

---

## 1. Adobe Sensei AI in After Effects 2026

| Feature | What it does | Version evidence |
|---|---|---|
| AI Object Matte | Hover-and-click subject selection, automatic isolation and tracking across frames; refinement brushes for edge cleanup | New in 26.2 (Apr 2026); 26.5 (Sep 2026) added disk caching of propagated Object Matte results ([What's new in AE](https://helpx.adobe.com/after-effects/desktop/what-s-new/whats-new.html), [AE features page](https://www.adobe.com/products/aftereffects/features.html)) |
| Roto Brush & Refine Matte | The lineage behind Object Matte. Roto Brush 2 (2020) was the first Sensei ML matte-propagation tool — internally "Project Fast Mask" | Adobe Sensei propagates the selection frame-by-frame from a reference frame ([Adobe blog, 2020](https://blog.adobe.com/en/publish/2020/06/16/accelerate-workflows-and-craft-better-stories-with-adobe-creative-cloud-video-and-audio-applications), [AE Help](https://helpx.adobe.com/after-effects/desktop/roto-brush-and-refine-matte/roto-brush/roto-brush-refine-matte.html)) |
| Content-Aware Fill panel | Removes unwanted objects (boom mics, background people) and fills the gap in every frame | ([AE Help](https://helpx.adobe.com/after-effects/using/content-aware-fill.html)) |
| Enhance Speech | The shared Sensei dialogue-cleanup model (also in Premiere/Audition); 26.2 also added new AE audio effects (Distortion, Compressor, Gate) | ([What's new in AE](https://helpx.adobe.com/after-effects/desktop/what-s-new/whats-new.html)) |
| Scene Edit Detection | Automatic shot-boundary detection from footage | ([AE Help](https://helpx.adobe.com/after-effects/desktop/work-with-footage-items/scene-edit-detection/scene-edit-detection.html)) |

### The models are already on this machine

The local AE 2026 install — **`E:/Adobe Apps/Adobe After Effects 2026/Support Files/MLModels/`** (verified on disk this session) — ships `model_metadata.json` plus two bundled model folders: **`FastMask/`** (the Roto Brush engine; module display name literally "Rotobrush") and **`ShotCutDetection/`**. `backend/ml_engine.py` already transcribes this metadata:

- **FastMask** — resnet18 memory/query segmentation stack: v14 ONNX files (image encoder, mask encoder, mask decoder at 512px) and older v7 variants at 512/1024px. Flagged `bundled` — local, no download. The `.mlem` files are ONNX-Runtime-loadable.
- **ShotCutDetection** — 8-frame sequence classifier (`seq8frame_reweighted...mlem`) for shot boundaries. Also `bundled`.
- Downloadable Sensei models listed in the metadata: **FaceNet** (160×160 → 512-d embedding), **AutoCaptioning** (eolnet, 13 languages), **BodyTracker** (mobilenet, 192×256 pose), **FaceParsing** (512×512, 5-class portrait segmentation), **EnhanceSpeech** (16k→48k audio).

**Implication:** Cosmic Nix does not have to reverse-engineer Adobe's architecture. AE's own bundled matting and shot-cut ONNX models can be copied from the E: drive and run through the existing `ml_engine.py` ONNX loader (which already targets `CUDAExecutionProvider` with CPU fallback). License terms for redistributing model files should be reviewed before shipping — flagged for the user, not decided here.

## 2. Premiere Pro 2026 AI features

| Feature | Mechanism | Notes |
|---|---|---|
| Enhance Speech | Essential Sound panel, one-click dialogue cleanup with Mix Amount blend | On-device; **mono/stereo only** — no multichannel, no nested sequences ([Premiere Help](https://helpx.adobe.com/premiere-pro/using/enhance-speech.html)) |
| Auto Reframe / Smart Reframe | Subject-tracking re-crop for aspect-ratio conversion | 26.5 added exact-resolution control ([release notes](https://helpx.adobe.com/africa/premiere/desktop/whats-new/release-notes.html), [feature guide](https://vagon.io/blog/premiere-pro-ai-features)) |
| Text-based editing | Transcript-driven rough cuts | On-device |
| Auto-transcription / captions | Speech-to-text with word-level timing | 26.5 shipped a new on-device **Voice Activity Detection** model for better accuracy ([release notes](https://helpx.adobe.com/africa/premiere/desktop/whats-new/release-notes.html)) |
| Essential Sound AI audio tagging | Automatic clip category tagging (dialogue/music/SFX/ambience) | ([Premiere Help](https://helpx.adobe.com/premiere/desktop/add-audio-effects/adjust-volume-and-levels/audio-category-tagging.html)) |
| Remix | Music retimed to match edit duration | Listed among shipped 2026 AI ([overview](https://try.wideframe.com/blog/premiere-pro-2026-ai-features-overview/)) |
| Color Match | One-click color match between clips | Same category ([overview](https://editbuddy.app/blog/premiere-pro-2026-new-ai-features)) |
| Media Intelligence | Natural-language search over visual, dialogue and sound content | ([overview](https://editbuddy.app/blog/premiere-pro-2026-new-ai-features)) |
| Object Mask, Scene Edit Detection | On-device assistive selection/segmentation | ([feature breakdown](https://www.aitoolsvault.site/blog/adobe-premiere-pro-ai)) |
| Generative Extend, Generative Media Tool, AI Assistant (beta) | Cloud generation via Adobe Firefly / partner models (Veo, Kling, Luma) | Requires internet; consumes generative credits — **out of scope locally** ([feature breakdown](https://www.aitoolsvault.site/blog/adobe-premiere-pro-ai)) |

Premiere exposes an **AI Models preferences** panel — Adobe downloads and manages on-device models as user-visible assets, the same distribution pattern Cosmic Nix should adopt ([preferences doc](https://helpx.adobe.com/premiere/desktop/get-started/preferences-and-settings/ai-models-preferences.html)).

## 3. DaVinci Resolve Neural Engine (19/20)

Resolve's Neural Engine is a set of deep neural networks powering features **exclusively in Resolve Studio** ($295 one-time; free edition caps at UHD/60fps) ([BMD Studio page](https://www.blackmagicdesign.com/products/davinciresolve/studio)). The official feature matrix ([DaVinci Resolve Studio and iPad Features, PDF](https://documents.blackmagicdesign.com/SupportNotes/DaVinci_Resolve_Studio_Features.pdf)) gives the authoritative split:

| Neural Engine feature | Free | Studio |
|---|---|---|
| Auto Color, Shot Matching, Gyroscopic Stabilization, Dialogue Leveler | Yes | Yes |
| Magic Mask (person/object isolation), IntelliTrack point tracker, Smart Reframe, Speed Warp, SuperScale, UltraNR, scene cut detection, Analyzing for People, Speaker Detection, subtitles/transcription from audio, audio classification, Neural deinterlacing | No | Studio |
| Voice Isolation, Music Remixer, Dialogue Separator | No | Studio |
| Face Refinement, Object Removal, Depth Map, Relight (Neural-powered Resolve FX) | No | Studio |

Resolve 19 shipped: a faster voice-isolation mode with better buffering, IntelliTrack-powered audio panning in Fairlight, a faster Speed Warp option, the Dialogue Separator FX, and up to 3× faster Magic Mask in Fusion ([BMD release](https://www.blackmagicdesign.com/media/release/20240606-03), [RedShark beta coverage](https://www.redsharknews.com/davinci-resolve-19-moves-on-to-public-beta-2)). Notably, **Auto Color and Shot Matching are Neural Engine features available in the free version** — one-click auto grade and shot-to-shot matching — which makes them low-priority for Cosmic Nix to chase (simple color math approximates them, §4).

## 4. Local-feasibility table (RTX 5050 8GB VRAM / 16GB RAM)

| Commercial feature | Local reproduction | Est. cost | Quality vs commercial | Verdict |
|---|---|---|---|---|
| Transcription / text-based editing (PPro, Resolve) | **whisper.cpp**, ggml `large-v3-q5_1` (1.6 GB quantized; `large` = 2.9 GB disk / ~3.9 GB RAM per [whisper.cpp](https://github.com/ggml-org/whisper.cpp); int8 ~2.5 GB VRAM in faster-whisper benchmarks, [comparison](https://www.promptquorum.com/power-local-llm/local-whisper-stt-comparison-2026)) | ~3 GB VRAM; CPU fallback with `small`/`medium` | **≥ commercial** — Whisper large-v3 is the reference-grade open model | **Feasible now** |
| Enhance Speech / Voice Isolation | **DeepFilterNet3** ONNX (~8.5 MB of model files, real-time on CPU, 48 kHz streaming, [HuggingFace ONNX mirror](https://huggingface.co/thoratsr7/deepfilternet3-onnx), [deepfilter-rt](https://github.com/shimondoodkin/deepfilter-rt)) | <0.1 GB; runs on CPU | Close on noise/hum; below on heavy reverb | **Feasible now** |
| Music Remixer / stem separation | **Demucs** htdemucs (needs ≥3 GB VRAM; ~7 GB with defaults — use `--segment 8` to fit 8 GB, [demucs README](https://github.com/adefossez/demucs)) | 3–7 GB VRAM | Equal or better (open SOTA) | **Feasible now** with segment tuning |
| Dialogue Separator | No open equivalent matches BMD's; Demucs two-stem (vocals) is a partial proxy | — | Below | **Later** |
| Roto Brush / AI Object Matte / Magic Mask | AE's **own bundled FastMask `.mlem`** via ONNX Runtime (copy from E: install); fallback: SAM ViT-B | 0.5–1.5 GB VRAM | FastMask = **identical** to commercial AE; SAM comparable | **Feasible now** |
| Content-Aware Fill / Object Removal | **LaMa** inpainting (generalizes to ~2K resolution from 256px training, [advimman/lama](https://github.com/advimman/lama)); or SD1.5 inpaint (~4 GB at 512² fp16, [VRAM guide](https://willitrunai.com/image-models/sd-1-5)) | LaMa ~2 GB; SD 4–6 GB | Below CAF on full video; LaMa strong on stills/large masks | **Feasible now** for stills/keyframes; **later** for per-frame video |
| Auto Reframe / Smart Reframe | OpenCV subject tracking (CSRT/MIL) or ffmpeg `crop` + `sendcmd` keyframed pan | <0.5 GB | Slightly below on complex motion | **Feasible now** |
| Scene Edit Detection / ShotCutDetection | AE's bundled ShotCutDetection ONNX, or ffmpeg `scdet` filter | negligible | Equal | **Feasible now** |
| Analyzing for People / Face recognition | FaceNet ONNX (160×160, 512-d) + clustering | negligible | Equal | **Feasible now** |
| Face Refinement | OpenCV smoothing + FaceParsing 5-class ONNX (skin/hair/eyes/mouth) | <0.5 GB | Below | **Later** |
| Speed Warp retiming | **RIFE** ONNX frame interpolation, or ffmpeg `minterpolate` (CPU-heavy) | 1–2 GB | RIFE near-parity on moderate motion | **Feasible now** |
| SuperScale upres | OpenCV `dnn_superres` (FSRCNN/LapSRN/ESPCN) or Real-ESRGAN | 2–4 GB | Below at 4×; acceptable at 2× | **Feasible now** at 2×; **later** at 4× |
| Color Match | ffmpeg `curves`/`colorbalance` + OpenCV histogram matching | negligible | Approximate (single-frame histogram match) | **Feasible now**, user verifies |
| Auto Color / Shot Matching | ffmpeg auto-levels + grey-world white balance | negligible | Approximate | **Feasible now** (low priority) |
| Generative Extend / Firefly video | None offline; open video gen is research-grade | — | — | **Skip** (violates offline-first) |

**VRAM discipline:** with 8 GB total, only one GPU model may be resident at a time. The load → infer → unload pattern (already sketched in `ml_engine.unload_model`) is mandatory; whisper large-v3 (~3 GB) and anything else must be sequenced, never concurrent. Queue analysis as background jobs, never inside a request handler.

## 5. Mapping to Cosmic Nix systems 21–25, system17_speech.py, and ml_engine.py

Current state (verified by reading the repo):

- **`ml_engine.py`** — `MLEngine` with ONNX Runtime loader (`CUDAExecutionProvider` → CPU fallback) and the full `AE_MODEL_METADATA` (including local AE install paths), but `transcribe_audio`, `detect_faces`, `enhance_audio`, `generate_caption` are **placeholders returning dummy data**, plus an `MLFeatureHandlers` Flask block.
- **`system17_speech.py`** — `SpeechEngine`: pyttsx3/SAPI5 TTS (keep) + `speech_recognition` STT via CMU Sphinx/Google (the weak link — replace with whisper.cpp).
- **`system21_knowledge_graph.py`** — `KnowledgeEntity`/`Relationship`/`SceneSegment`/`TemporalEvent`; `parse_transcript(transcript, timestamps)`, `_extract_keywords`, `_classify_scene_type`; `TranscriptParser` (SRT/WebVTT/JSON).
- **`system22_pattern_recognition.py`** — `CutEvent`, `RhythmAnalysis`, `StyleSignature`, `analyze_cuts`.
- **`system23_trend_analysis.py`** — `TrendEntry`, recommendations, `seed_initial_trends`.
- **`system24_suggestion_engine.py`** — `generate_cut_point_suggestions(transcript)`, transition/b-roll/text-overlay suggestions; `accept`/`reject`/`apply_suggestion`.
- **`system25_self_improvement.py`** — `record_feedback`, `analyze_feedback_patterns`, `get_suggestion_effectiveness`, `run_learning_cycle`.

**Recommended wiring** — one new orchestrator module (e.g. `system26_ai_pipeline.py`), with `ml_engine.py` as the single inference hub:

```
media import (system2)
  └─ ml_engine analysis queue (async jobs)
       1. audio → whisper.cpp (subprocess, ggml large-v3-q5_1)
            → system17 STT replacement → system21.parse_transcript → entities/scenes/keywords
       2. video → ShotCutDetection ONNX (or ffmpeg scdet) → system21.add_scene()
       3. video → FastMask ONNX (AE-bundled) → masks; FaceNet ONNX → people entities in graph
  └─ system22.analyze_cuts(scene boundaries) → rhythm/style patterns
  └─ system24 suggestion generators consume transcript + scenes + graph keywords
  └─ system25 records accept/reject → run_learning_cycle; get_suggestion_effectiveness
      tunes which AI assists get surfaced
  └─ system23 scores trend fit; feeds personalization
```

**Key principle:** `ml_engine.py` stays the only place model code lives (ONNX Runtime sessions + subprocess tools: whisper.cpp binary, demucs, LaMa); systems 21–25 remain pure logic over structured results — no model code leaks into them. `system17_speech.py` keeps TTS and delegates STT. All analysis endpoints return job IDs with async polling, matching the 8GB VRAM sequencing constraint.

## 6. Prioritized implementation order

| # | Feature | Effort | Depends on |
|---|---|---|---|
| 1 | whisper.cpp STT → system17 replacement + system21 transcript pipeline (SRT/JSON in, graph out) | 3–5 days | Vendored whisper.cpp binary + ggml model file |
| 2 | ffmpeg `scdet` scene detection → `system21.add_scene()` | 1–2 days | None |
| 3 | `ml_engine.py` placeholders → real ONNX: FastMask + ShotCutDetection + FaceNet copied from AE install | 2–3 days | Model files in `backend/models/` |
| 4 | RIFE retiming (Speed Warp equivalent) | 2–3 days | #3 (ONNX path proven) |
| 5 | Auto-reframe: OpenCV tracking + ffmpeg keyframed crop | 2 days | None |
| 6 | Wire system24 suggestions to real transcripts/scenes | 2–3 days | #1, #2 |
| 7 | system25 feedback loop over suggestions | 2 days | #6 |
| 8 | LaMa still-frame inpainting (CAF for keyframes/stills) | 3–4 days | #3 |
| 9 | Demucs music remix / stem separation | 2 days | Separate venv (torch) |
| 10 | DeepFilterNet3 voice isolation / Enhance Speech equivalent | 1–2 days | #1 (audio decode path) |
| 11 | Dialogue Separator equivalent | Later | Research-grade open models only |
| 12 | SD1.5 generative fill | Later (optional) | #8 first |
| — | Generative Extend / cloud Firefly | **Skip** | Violates offline-first rule |

**Rationale:** STT unlocks the largest feature surface (text-based editing, captions, graph keywords, cut suggestions) at the lowest VRAM cost; scene detection is nearly free; and the two most valuable video models (FastMask, ShotCutDetection) are already sitting on the E: drive, bundled with the local AE install.

---

## Sources

- Adobe After Effects — [What's new in After Effects](https://helpx.adobe.com/after-effects/desktop/what-s-new/whats-new.html) · [AE features page](https://www.adobe.com/products/aftereffects/features.html) · [Roto Brush and Refine Matte](https://helpx.adobe.com/after-effects/desktop/roto-brush-and-refine-matte/roto-brush/roto-brush-refine-matte.html) · [Content-Aware Fill](https://helpx.adobe.com/after-effects/using/content-aware-fill.html) · [Scene Edit Detection](https://helpx.adobe.com/after-effects/desktop/work-with-footage-items/scene-edit-detection/scene-edit-detection.html) · [Adobe blog — Roto Brush 2 / Sensei (2020)](https://blog.adobe.com/en/publish/2020/06/16/accelerate-workflows-and-craft-better-stories-with-adobe-creative-cloud-video-and-audio-applications)
- Adobe Premiere — [Enhance Speech](https://helpx.adobe.com/premiere-pro/using/enhance-speech.html) · [Release notes](https://helpx.adobe.com/africa/premiere/desktop/whats-new/release-notes.html) · [AI Models preferences](https://helpx.adobe.com/premiere/desktop/get-started/preferences-and-settings/ai-models-preferences.html) · [Audio category tagging](https://helpx.adobe.com/premiere/desktop/add-audio-effects/adjust-volume-and-levels/audio-category-tagging.html) · [vagon feature guide](https://vagon.io/blog/premiere-pro-ai-features) · [editbuddy overview](https://editbuddy.app/blog/premiere-pro-2026-new-ai-features) · [aitoolsvault breakdown](https://www.aitoolsvault.site/blog/adobe-premiere-pro-ai) · [Wideframe overview](https://try.wideframe.com/blog/premiere-pro-2026-ai-features-overview/)
- Blackmagic Design — [DaVinci Resolve Studio (Neural Engine)](https://www.blackmagicdesign.com/products/davinciresolve/studio) · [Resolve Studio and iPad Features PDF](https://documents.blackmagicdesign.com/SupportNotes/DaVinci_Resolve_Studio_Features.pdf) · [Resolve 19 release](https://www.blackmagicdesign.com/media/release/20240606-03) · [Resolve 19 New Features Guide PDF](https://documents.blackmagicdesign.com/SupportNotes/DaVinci_Resolve_19_New_Features_Guide.pdf) · [RedShark coverage](https://www.redsharknews.com/davinci-resolve-19-moves-on-to-public-beta-2) · [vagon Neural Engine guide](https://vagon.io/blog/davinci-resolve-neural-engine-guide)
- Open-source tooling — [ggml-org/whisper.cpp](https://github.com/ggml-org/whisper.cpp) · [Whisper STT comparison 2026](https://www.promptquorum.com/power-local-llm/local-whisper-stt-comparison-2026) · [advimman/lama](https://github.com/advimman/lama) · [adefossez/demucs](https://github.com/adefossez/demucs) · [DeepFilterNet3 ONNX](https://huggingface.co/thoratsr7/deepfilternet3-onnx) · [shimondoodkin/deepfilter-rt](https://github.com/shimondoodkin/deepfilter-rt) · [SD 1.5 VRAM guide](https://willitrunai.com/image-models/sd-1-5)
- Local ground truth — `E:/Adobe Apps/Adobe After Effects 2026/Support Files/MLModels/` (FastMask, ShotCutDetection, model_metadata.json — verified on disk) · `backend/ml_engine.py` · `backend/system17_speech.py` · `backend/system21–25_*.py`
