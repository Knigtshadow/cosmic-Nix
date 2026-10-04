ollou are an After Effects 2026 integration expert. Your task is to help me integrate After Effects 2026's capabilities into my AI Video Audit project (Flask + HTML/JS web app, Windows 11, RTX 5050).

Context: What After Effects 2026 Provides
I have fully reverse-engineered the AE2026 installation at E:\Adobe Apps\Adobe After Effects 2026. Here is the complete technical picture:

1. Core Executables
AfterFX.exe — main application
aerender.exe — headless CLI render engine (this is the key integration point)
Adobe Analysis Server.exe — ML model server
Adobe Media Encoder.exe — AME batch encode
AEThumbnailProvider.dll (37KB) — Windows shell thumbnail COM object for .aep files

2. The Backend DLL Surface (599 DLLs)
AfterFXLib.dll (52MB) — the ENTIRE project DOM: app.project, compositions, layers, render queue, properties. This is AE's API surface.
backend.dll — frame compositing + effect chain evaluation + GPU dispatch
aelib.dll — ExtendScript VM host: provides $, Socket, app, BridgeTalk to running JSX scripts
avcodec-59.dll / avformat-59.dll / avutil-57.dll — FFmpeg import/export (H.264, HEVC, ProRes, DNxHD, RAW, image sequences)
AdobeXMP.dll + XMPFiles.dll + XMPScript.dll + XMPCompareAndMerge.dll — XMP metadata I/O
AdobeC2PA.dll — Content Credentials (C2PA provenance)
ACE.dll / ACEWrapper.dll — Adobe Color Engine (ICC profiles, color space conversion)
AXEDOMCore.dll — DOM core base classes
AeCompute.dll — GPU compute dispatch (DirectCompute/OpenCL)
BEE.dll — Backend Execution Engine = effect evaluation scheduler
are.dll — Asset Resolution Engine (missing footage resolution)
ahclient.dll — inter-process helper client
AdobeMediaCore.dll / AdOptix.dll / AdobeML.dll — media core + ML model decode pipeline
ArriImageSdk.8.dll — ARRI RAW support
ASLFoundation.dll — USD/zlib foundation
boost_*.dll (8 files) — Boost C++: regex, program_options, filesystem, date_time, container, chrono, atomic
Plus: AXE8SharedExpat/AXE16SharedExpat (XML), BEZ (Bezier math), BIB/BIBUtils (Binary Interchange), act_tracing (diagnostics), atewrapper (templates), AdobeGrowthSDK (telemetry), AdobeSensorManager (VR sensors), FlashPlayer, libcrypto/ssl

3. Scripting: ExtendScript / JSX (the integration bridge)
AE exposes its entire DOM to JavaScript via ExtendScript. Key API objects:

app.project — Project object
├── numItems / item(i) — ProjectItem (CompItem | FootageItem | FolderItem)
├── renderQueue
│   ├── numItems / item(i) — RenderQueueItem
│   └── items.add(comp) — add comp to queue
└── activeComposition

CompItem (Composition)
├── name, width, height, frameDuration, displayStartTime, displayStartFrame, duration, fps, backgroundColor
├── layer(i) / numLayers — Layer access
├── effects — effects on comp
└── openInViewer()

Layer
├── name, index, inPoint, outPoint, startTime, parent, children, markers, effects
├── selected, locked, solo, audio, motionBlur, collapseTransformations
├── property("Position") / property("Scale") / property("Opacity") / property("Rotation")
├── effect("Effect Name") / effect("ADBE Matchname")
└── source [CompItem | FootageItem | SolidItem]

Property
├── value, speed, numKeys, propertyValueType, expression
├── addKey(time), removeKey(index), setValuesAtTimes(times, values), canSetValueAtTime(time)

RenderQueueItem
├── comp, status (QUEUED/UNQUEUED/NEEDS_OUTPUT/WILL_CONTINUE/RENDERING/DONE/ERR_STOPPED/USER_STOPPED)
├── timeSpanStart / timeSpanDuration, skipFrames
├── render (boolean flag), outputModule(index) [file, applyTemplate(name), setSetting(key,value)]
├── applyTemplate(name), logType


**Preferences API:**
app.preferences.havePref(section, name, type)
app.preferences.getPrefAsLong(section, name, type)
app.preferences.savePrefAsLong(section, name, value, type)


**File System / Socket / System:**
Folder.current / temp / selectDialog(prompt)
File(path).open(mode)/read()/write(text)/close()/exists/name/fsName/parent/saveDlg(prompt,filter)/openDlg(prompt,filter)
new Socket().open(host,mode)/connected/read()/write(data)/close()
new EmailSocket(server)
system.osName ("Windows"/"MacOS") / system.appVersion

### 4. Effects (.aex) — 383 built-in
Location: `Support Files/Plug-ins/Effects/`
- `CycoreFXHD/` — 76 CycoreFX effect binaries
- `Keylight/` — green screen keyer
- `mochaAE/` — planar tracking (Boris FX), includes `BorisFX.qt.shared-dlls.manifest`
- `FX Console` (VideoCopilot) — loaded via `ExternalObject("lib:...FXConsole.aex")`, calls `consoleLib.execute("requeststatus")`

**Parameter types (from PresetEffects.xml, 89KB DTD):**
Angle, Checkbox, Color (default_red/green/blue), Group, Layer (layer picker), Point (default_x/y), Point3D (x/y/z), Popup (dropdown), Slider (valid_min/max, slider_min/max, precision, DISPLAY_PERCENT/PIXEL)
Flags: CANNOT_TIME_VARY, INVISIBLE, external_id

**Scripting pattern:**
```javascript
var layer = app.project.activeComposition.layer(1);
var effect = layer.effect("Color Swirl");           // by display name
var param = effect("Transition Completion");
param.value = 50;                                     // set value
param.expression = "time * 10";                       // set expression
```

### 5. GPU Shaders — 272 HLSL (.csod) + 274 OpenCL (.clz) + 853 .sig files
Location: PTX/HLSL/ and PTX/CL/

.csod is a container — actual compiled shader is in subdirectories like EffectName.csod/16_16_1_4096/ (tile-size variants per GPU architecture).

Shader families (by filename):

Color Correction: RGBColorCorrector, Curves, HueSat, Levels, ColorCurves, ColorGradientGPU, ColorMatch, ColorMatch2, ColorSpace, LumaCurve, LumaCorrector, Tritone
Blur: GaussianBlur, FastBoxBlur, DirectionalBlur, RadialBlur, BilateralBlur, UnsharpMask, Sharpen, SingleChannelBlur, LensBlur
Keying: UltraKey, fxKeyer, ThreeWayColorCorrector, GarbageMatte, ColorNeutralizer
Transform: CornerPinGPUCore, TransformWithMotionBlur, StabilizerWarp, Strobe, Mirror, Offset
Compositing/Transitions: Composite, COMPOP_FADE/LUT1D/LUT3D/LUT1D3D, AdditiveDissolve, CrossDissolve, GradientWipe, LinearWipe, ImageWipe
Noise/Grain: AEFX_FractalNoise, AEFX_Noise, Curl_Noise, VRGlowGPU, VRDenoiseGPU
Convolution/Filter: ConvolveH/V, fxMedianFilter*, fxSobelOperator, FindEdges, fxKuwaharaFilter*, fxOutline, fxAntiAlias*
Color Conversion: PixelFormatConvert_BiPlanar* (420/422/444/Bayer), DisplayConversions, IRIDASAutoColorMatch, Rec709toPQ, Delinearize, Linearize, CineonConverter, GDeflateDecompress, NeuralNoiseProfile
Scopes: Waveform, Vectorscope, RGBParadeScope, IrHistogram, IrVectorscopeYUV, IRIDASWaveform
VR/360°: VRProject2DGPU, VRRotateSphereGPU, VRConverterGPU, VRDenoiseGPU, VRGlowGPU, VRSharpenGPU, VRChromaticAberrationGPU, VRSphereToPlaneGPU, VRProjections, VRFractalNoise
Tone Mapping: ToneMapMain, HDRLayer, VideoLimiter
Optical Flow: OpticalFlowKernelsDebug/Flow/Filter/Image
Texture/3D: TextureAffinePlus*, TextureConv*, Basic3D, Grid, Magnify, LensDistortion, Spherize, Twirl
Deinterlace: Deinterlace, Deinterlace_NVIDIA, FieldReverse
Utilities: Memory, Sampling, CopyAlpha, Invert, Gain, AlphaGain, AlphaImageOperations, ChannelOperation, Channels, BitUnPacking, ReduceBitDepth, Fill/Fills/SolidFill, ExpandByteMonoToFloatSubrect

.clz (OpenCL) shaders: ACEOpt_DCT1D_32_3_CS*, ACEOpt_MatrixMultiply*, ACEOpt_ScaleOffsetMatrixMultiply*, AEFx_ACEOpt_*

.sig files (853): One per compiled shader variant — integrity/identity signatures.

### 6. CEP / CCX Extension System
Location: Support Files/Libraries/

CSXS/manifest.xml (24KB) — CEPShell v7.0 extension manifest. CEF command-line flags: --high-dpi-support=1 --enable-nodejs --mixed-context --disable-accelerated-video-decode --disable-threaded-scrolling --disable-pinch
JS/ HTML/ CSS/ — CC Core Library, CC Widegts, CC Color Libraries
extensions/capture/ — example CEP panel: manifest.json + package.json + content HTML
ccd_manifest.json (317 bytes) — Cloud Content Delivery manifest for ML model downloads
CEP → AE flow:

[HTML/JS Panel] → [CEP Runtime (CEF with Node.js)] → [ExtendScript bridge ($.evalFile)]
→ [AfterFX.exe / AfterFXLib.dll] → [AE Application DOM]
core.jsx utilities (345 lines): $._ADBE_LIBS_CORE.evalFiles(folderPath), $._ADBE_LIBS_CORE.rgbColorToHex(color), $._ADBE_LIBS_CORE.unitToPixels(value, resolution), $._ADBE_LIBS_CORE.writeToLog(source, msg), $._ADBE_LIBS_CORE._ADBE_AGM_Object, $._ADBE_LIBS_CORE._ADBE_ColorPanel

### 7. Media Core Plug-ins (.prm) — 15 files
Location: Support Files/(Media Core PlugIns)/

Importers: ImporterAVI.prm, ImporterMP3.prm, ImporterSensorManager.prm, ImporterWindowsMedia.prm
Exporters: ExporterAIFF.prm, ExporterAVI.prm, ExporterMP3.prm, ExporterMPEG4.prm, ExporterQuickTimeHost.prm, ExporterTIFF.prm, ExporterWave.prm
Transmitters: TransmitDesktopAudio.prm, TransmitFullScreen.prm, TransmitScopes.prm
PlayerMediaCore.prm — media core playback engine

### 8. ML Models (MLModels/model_metadata.json, 79KB)
20+ ONNX models. All use runtime: `["ort-onnx-12.0.20220420"]` (ONNX Runtime v12). Most are module_bundle_type: "ccd-on-demand" or "ccd-deferred" — downloaded from Adobe CDN on first use. CDN: https://devimages-cdn.delivery.adobe.com/

Key models:

Model	                    ONNX File	                                            Input → Output                                  Use Case
FaceNet-20260226	        facenet_vggface2_nchw_fp32_512	                    NCHW fp32, 1x3x160x160 → 1x1x512	            Face recognition
AutoCaptioningEn-20221010	eolnet_autocaptioning_en_dial_conv_joint_fp16_2	    NCHW fp16, 1x80x160x160 → 1x49x512	        English auto-captioning
AutoCaptioning* (12 more)	autocaptioning_dial_conv_joint_fp16_2	                Same as above	                                ZH/JA/KO/ES/FR/DE/IT/PT/NL/SV/NB/DA
EnhanceSpeech-20230503	enhancespeech_flatten_48k_output	                    NCHW fp32, 1x256x480x960 → 1x256x480x960	Audio enhancement
BodyTracker-20221010	    mobilenet_conv5_stage5_7x7_adam_iter_630000_globalpool_bodyorient72_p5bias_192x256_float32_ch_20210617	NCHW fp32, 1x3x192x256 → 1x72x1x1	Body orientation (72 classes)
FaceParsing-20221010	    FaceParsing_five_segments-20210416	                NHWC fp32, 1x512x512x3 → 1x512x512x5	    Portrait segmentation (5 classes)
GestureRecognition-20221010	gesture_recognition_mobile_net-20210416	            NCHW fp32, 1x3x192x256 → 1x5x3x8	        Gesture recognition (5 classes)
FastMask2 (5 models)	    fastmask2_*_mem3_512 (enc_mem/query_mem/dec_mem/enc_query/dec_query)	NCHW fp32, 1x3x512x512 → enc 1x64x64x64	Rotobrush 2.0 auto-masking
AudioCategorization-20221010	audio_categorization_mobile_net_fp32_523_classes-20210416	523 sound classes	                        Sound classification
TextRecognitionGuide*	    TextRecognitionGuide_*_v2	                            1024x256 text detection	                    Text detection (many langs)
Note: The actual .onnx files are NOT in the install folder. They're downloaded on-demand from Adobe CDN. The metadata.json provides the download URLs and model specs (input shapes, dtypes, output descriptions).

### 9. FaceTracker
FaceTracker/model/face.xml (82KB) — OpenCV Haar cascade, 20x20 pixel, Gentle AdaBoost, 16-stage cascade, frontal face detection
FaceTracker/misc/renderer/DXRenderInfo.hlsl — HLSL face rendering shader

### 10. System Compatibility Blocklist
SystemCompatibilityReport/blocklist.en_US.json (19KB) — GPU compatibility blacklist. Groups: NVIDIA RTX 20/30/40, GTX 10/16, Quadro, Tesla. AMD RX 500-990 series. Intel UHD/Iris/G5/G7/HD 500-770.

### 11. Required Folder (26 .aex + secret.aep + REDHandler.xpi)
Core AE palettes as .aex: Expressions and Scripting Palette, Audio Palette, Brush Palette, Character Palette, Info Palette, Paint Palette, Paint, Paragraph Palette, Properties Palette, Puppet, RefineMatte, RefineMatte2, Roto Brush, Standard3D, Time Palette, Tool Palette, Tracker Palette, WorkQueue Palette, Advanced3D, Calder, Ernst, 3DModelImporter, AEDynamicLinkServer, AEGPDriver. secret.aep — internal AE project file (RIFF big-endian format). XMPFiles/REDHandler.xpi — RED camera XMP handler plugin.

### 12. Presets (623 .ffx files in 26 subfolders)
Adobe Express (In/Out/Looping transitions), Backgrounds, Behaviors, Image (Creative/Special Effects/Utilities), Legacy, Shapes (Backgrounds/Elements/Sprites-Animated/Sprites-Still), Sound Effects, Synthetics, Text (3D/Animate In-Out/Blurs/Curves and Spins/Custom/Expressions/Fill and Stroke/Graphical/Lights and Optical/Mechanical/Miscellaneous/Multi-Line/Number Counters/Organic/Paths/Rotation/Scale/Tracking), Transitions (Dissolves/Movement/Wipes)

### 13. com.adobe.frameio (400 files — Frame.io CEP extension)
Full CEP panel reference implementation: bin/FrameioHelper.app (macOS helper), css/, js/, jsx/, img/, fonts/ (2BBD24_*.ttf), node_modules/ (hls.js, mux-embed, jwt-decode, uglify-js, coffee-script, etc.), presets/, other/, CSXS/manifest.xml, META-INF/. This is the complete CEP extension pattern.

### 14. SVG/Cfg resources
Libraries/resources/*.svg — file type icons (aac, aiff, aif, CCXSparkles). cr_win_client_config.cfg — Windows Creative Cloud client config.

---

Integration Opportunities for My Project
My project: AI Video Audit — Flask + HTML/JS web app, Windows 11, RTX 5050 8GB GPU, i7-14600HX, 16GB RAM. Local-first (no cloud API budget). Builds on existing AE2026_KNOWLEDGE.md reference.

Here are the concrete integration paths:

**Path A: Headless Render via aerender.exe (HIGHEST VALUE)**
My Flask app generates a timeline data structure → Python generates an ExtendScript (.jsx) that builds an AE project → Save as .aep → Call aerender.exe with: -project, -comp, -output, -s, -e, -mfr ON 75, -close SAVE_CHANGES → RTX 5050 accelerates the render via AfterFXLib.dll + backend.dll + GPU shaders

aerender.exe CLI args: -project <path>, -comp <name>, -output <path>, -s <start_frame>, -e <end_frame>, -i <file>, -RStemplate <name>, -OMtemplate <name>, -log <path>, -v, -close (SAVE_CHANGES/DONT_SAVE/DO_NOT_CLOSE), -sound, -port host:port [blocked] (socket logging for progress tracking)

MFR (Multi-Frame Rendering): app.setMultiFrameRenderingConfig(enable, maxCPUpercent) — renders multiple frames in parallel. With -mfr ON 75, use up to 75% CPU. Combined with RTX 5050 GPU dispatch via AeCompute.dll.

**Path B: ML Model Integration (ONNX Runtime in Python)**
The AE ML models are ONNX format. My Flask app can use them via onnxruntime Python package:

import onnxruntime as ort
session = ort.InferenceSession("facenet_vggface2_nchw_fp32_512.onnx")
result = session.run(None, {"input": your_input_tensor})
Model files need to be downloaded from Adobe CDN using URLs from model_metadata.json.

**Path C: Effects Replication in WebGL/WebGPU Frontend**
Study the .csod HLSL shader filenames as algorithm reference, implement equivalent GLSL/WGSL shaders:

GaussianBlur → separable convolution
Color Corrector → color matrix multiply
Curves → LUT texture lookup
UltraKey → chroma key algorithm
TransformWithMotionBlur → transform + temporal blur

**Path D: Effects Parameter UI from PresetEffects.xml**
PresetEffects.xml's DTD defines the parameter system (Slider, Color, Point, Popup, Angle, Checkbox, Group, Layer types with valid_min/max, precision, DISPLAY_PERCENT/PIXEL). Use this as blueprint for building effect control UIs in my HTML frontend.

**Path E: JSX Scripting Automation from Python**
Generate JSX scripts from Python that create AE projects programmatically:

app.project.items.addComp(name, width, height, pixelAspect, duration, frameRate) — create comp
comp.layers.add(source) — add layer
layer.property("Position").setValue([x, y]) — set property
layer.effect.addProperty("ADBE Color Swirl") — add effect
app.project.renderQueue.items.add(comp) — add to render queue
app.project.renderQueue.render() — render

**Path F: CEP Panel (Embedding HTML UI inside AE)**
Package AI_Moodboard_V5.1.html as a CEP extension with CSXS/manifest.xml targeting "AEFT" host. Bridge to ExtendScript for AE DOM access. Complex — requires AE running.

---

What I Need You to Help Me Build
Given this complete AE2026 knowledge base (full reference in AE2026_KNOWLEDGE.md and ae2026-deep-dive skill), help me implement:

1. The render pipeline — Python code that takes timeline data from my Flask app and produces a rendered video via aerender.exe
2. Which ML models to integrate first — prioritize based on my video audit use case (face recognition for speaker ID, auto-captioning, audio enhancement, body pose for fitness analysis)
3. Which effects to replicate first in WebGL — pick 3-5 high-value effects from the .csod catalog
4. How to structure the JSX project generator — Python → JSX → .aep → aerender.exe pipeline
5. Start with whichever path has the highest impact for my video audit use case. Explain each step clearly since I have limited coding knowledge — show me the code before I execute it.

---

Where to save it
Save this as D:/AI video audit/AE2026_INTEGRATION_PROMPT.md — or paste it directly into a new chat with an LLM when you want to work on AE integration.

The full technical reference is already in:

📘 D:/AI video audit/AE2026_KNOWLEDGE.md (1057 lines)
🔧 Skill: ae2026-deep-dive (loadable via Hermes)
