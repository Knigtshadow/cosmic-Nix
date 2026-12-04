#!/usr/bin/env python3
"""
AE Integration Module — App Integration Update for Cosmic Nix
Aggregates all After Effects 2026 integration points discovered during the deep dive.

Provides:
- AE capabilities check (installation, MFR, GPU, local ML models, shader/effect counts)
- JSX generation for projects, renders, VR/360°, annotations, imports
- Render execution wrapper (aerender.exe with full CLI args)
- ML model listing (local FastMask, ShotCutDetection + CDN models)
- CEP/UXP manifest endpoints
- GPU shader catalog endpoint
- Effect definitions endpoint
"""

import os
import json
import subprocess
import threading
import time
import socket
from pathlib import Path
from typing import Optional, Dict, List, Any
from datetime import datetime

from flask import jsonify, request, send_file

# ── Paths ──────────────────────────────────────────────────────────────────────
AE_INSTALL   = Path(r"E:/Adobe Apps/Adobe After Effects 2026")
AE_AERENDER = AE_INSTALL / "Support Files" / "aerender.exe"
AE_AFTERFX  = AE_INSTALL / "Support Files" / "AfterFX.exe"
AE_SUPPORT  = AE_INSTALL / "Support Files"
RENDER_OUTPUT_DIR = Path(__file__).resolve().parent / "renders"
RENDER_OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

# JSX + render pipeline (existing module)
from ae_render_pipeline import (
    build_jsx_from_timeline,
    render_with_ae,
    render_timeline,
    save_jsx,
    check_ae_installation,
    cached_templates,
    probe_templates,
    resolve_templates,
    RS_TEMPLATES,
    OM_TEMPLATES,
    DEFAULT_RS,
    DEFAULT_OM,
    AE_EFFECT_MAP,
    AE_BLEND_MAP,
    AERenderResult,
)

# ML engine (existing module)
from ml_engine import MLEngine

try:  # AE-flavoured model catalogue was merged into OPEN_MODEL_METADATA
    from ml_engine import AE_MODEL_METADATA
except ImportError:  # pragma: no cover - current ml_engine
    from ml_engine import OPEN_MODEL_METADATA as AE_MODEL_METADATA


# ══════════════════════════════════════════════════════════════════════════════
# SHADER CATALOG (from PTX/HLSL/*.csod/Entrypoints.json discovery)
# ══════════════════════════════════════════════════════════════════════════════

SHADER_CATALOG = {
    "Color Correction": [
        "RGBColorCorrector", "ColorCorrector_Secondary", "ColorAndContrast",
        "BrightnessAndContrast", "Contrast", "Exposure", "Gain", "Offset",
        "Levels", "Curves", "HueSat", "Tritone", "ColorCurves", "ColorMatch",
        "ColorMatch2", "ColorSpace", "RGBCurves", "PrimaryRGBCurves",
        "Color_Emboss", "BleachBypass", "CineonConverter", "Delinearize",
        "Linearize", "Rec709toPQ", "ToneMapMain", "HDRLayer", "VideoLimiter",
        "VideoScopesKernelUtils",
    ],
    "Color Conversion": [
        "DisplayConversions", "PixelFormatConvert_444_16f", "PixelFormatConvert_444_32f",
        "PixelFormatConvert_444_1Xu", "PixelFormatConvert_444_From_8u",
        "PixelFormatConvert_444_Planar", "PixelFormatConvert_444_To_8u",
        "PixelFormatConvert_444_YUV_32f", "PixelFormatConvert_444_YUV_BiPlanar",
        "PixelFormatConvert_444_YUV_Xu", "PixelFormatConvert_422_32f",
        "PixelFormatConvert_422_8u", "PixelFormatConvert_422_1Xu",
        "PixelFormatConvert_422_BiPlanar", "PixelFormatConvert_420",
        "PixelFormatConvert_Bayer", "PixelFormatConvert_BiPlanar_Field",
        "PixelFormatConvert_BiPlanar_Frame", "PixelFormatConvert_BiPlanar2_Field",
        "PixelFormatConvert_BiPlanar2_Frame", "PixelFormatConvert_BiPlanarOut",
        "PixelFormatConvert_BiPlanarOut10bit", "Transfer", "CineonConverter",
        "ACEOptRGBtoRGB", "ACEOptMatrixRGBtoRGB", "ACEOptRGBtoRGBOverRange",
        "ACEOptPreciseMatrixMk2RGBtoRGBOverRange",
    ],
    "Blur & Sharpen": [
        "GaussianBlur", "GaussianBlur_AMD", "GaussianBlurRange",
        "FastBoxBlur", "FastBoxBlurV2", "FastBoxBlurPremultiply",
        "DirectionalBlur", "BilateralBlur", "SingleChannelBlur",
        "Sharpen", "Sharpen_NVIDIA", "UnsharpMask", "VRGaussianBlurGPU",
    ],
    "Keying": [
        "UltraKey", "fxKeyer", "ThreeWayColorCorrector", "GarbageMatte",
        "TrackMatte", "SetMatte",
    ],
    "Stylize / Distortion": [
        "LensDistortion", "Spherize", "Twirl", "WaveWarp", "DropShadow",
        "Glow", "VRGlowGPU", "Flare", "Iris", "Magnify", "Strobe",
        "Motion", "MotionHighQuality", "Mirror", "StabilizerWarp",
        "CornerPinGPUCore", "TransformWithMotionBlur", "Grid",
        "GradientWipe", "LinearWipe", "VenetianBlinds", "Wipe", "Curl_Noise",
    ],
    "Noise & Texture": [
        "AEFX_FractalNoise", "AEFX_Noise", "VRFractalNoise", "Ramp",
    ],
    "Convolution": [
        "Convolve", "ConvolveH", "ConvolveV",
        "fxMedianFilter3x3H", "fxMedianFilter3x3V", "fxMedianFilter5x5H",
        "fxMedianFilter5x5V", "fxMedianFilter7x7H", "fxMedianFilter7x7V",
        "fxSobelOperator", "fxKuwaharaFilter5x5", "fxKuwaharaFilter7x7",
        "fxBloomH", "fxBloomV", "fxAntiAliasH", "fxAntiAliasV",
        "fxAntiAliasComposerH", "fxAntiAliasComposerV",
    ],
    "Scopes": [
        "Waveform", "Vectorscope", "IrHistogram", "IrVectorscopeYUV",
        "RGBParadeScope", "VideoScopesKernelUtils",
    ],
    "VR / 360°": [
        "VRProject2DGPU", "VRRotateSphereGPU", "VRConverterGPU",
        "VRProjections", "VRChromaticAberrationGPU", "VRDenoiseGPU",
        "VRSharpenGPU", "VRSphereToPlaneGPU", "VRFractalNoise",
        "VRGaussianBlurGPU", "VRGlowGPU",
    ],
    "Optical Flow": [
        "OpticalFlowKernelsDebug", "OpticalFlowKernelsFlow",
        "OpticalFlowKernelsFilter", "OpticalFlowKernelsImage",
    ],
    "Transitions / Compositing": [
        "Composite", "AdditiveDissolve", "CrossDissolve", "GradientWipe",
        "LinearWipe", "COMPOP_FADE", "COMPOP_LUT1D", "COMPOP_LUT3D",
        "AlphaGain", "AlphaImageOperations", "CopyAlpha",
    ],
    "Adjustment / Utility": [
        "Adjustment", "SolidFill", "Crop", "Fill", "ChannelOperation",
        "ChannelCombiner", "SetChannels", "Shift_Channels", "Invert",
        "InvertAlphaSource", "InvertPackedAlpha", "Change", "Levels",
        "Posterize", "Threshold", "ReduceBitDepth", "TimeCode",
        "Sampling", "Memory", "FindMax",
    ],
    "Test / Benchmark": [
        "TestConstantMemory", "TestDynamicSharedMemory", "TestFloatingPoint",
        "TestKernel", "TestKernelLaunch", "TestKernelMemory", "TestPixelRGB",
        "TestPixelUtils", "TestSequentialKernels", "TestSharedMemory",
        "TestTextureRead", "TestTile", "BenchHotCache", "BenchmarkKernels",
        "BenchmarkTexture",
    ],
    "Texture / 3D": [
        "Basic3D", "TextureAffinePlusCompositePlusDecode",
        "TextureConvAcrossOrDown", "TextureConvAcrossPlusIpProduct",
        "TextureConvDownPlusAccumulateGuidedParameter",
        "TextureConvDownPlusComputeAB", "TextureEncodeYCC",
        "TextureComputeMeanFromSummedAreaTable",
        "TextureComputeSplitSummedAreaTables", "TextureScope",
    ],
    "AI / Computational": [
        "MLStabilizer", "DigitalGlitchGPU", "RemoveFlickerSource",
    ],
}

SHADER_ENTRYPOINTS = {
    # Key shaders with their actual kernel function names (from Entrypoints.json)
    "GaussianBlur": [
        "VerticalRecursiveGaussianRGBAF16_kernel",
        "VerticalRecursiveGaussianRGBAF32_kernel",
        "HorizontalRecursiveGaussianRGBAF16_kernel",
        "HorizontalRecursiveGaussianRGBAF32_kernel",
    ],
    "DirectionalBlur": ["DirectionalBlur_ShearHorizontalKernel", "DirectionalBlur_ShearVerticalKernel"],
    "WaveWarp": ["WaveWarpLowQualityKernel", "WaveWarpHighQualityKernel"],
    "BilateralBlur": ["BilateralBlurKernel"],
    "SetMatte": [
        "SetMatte_Channel_RED_Kernel", "SetMatte_Channel_GREEN_Kernel",
        "SetMatte_Channel_BLUE_Kernel", "SetMatte_Channel_ALPHA_Kernel",
        "SetMatte_Channel_LUMINANCE_Kernel", "SetMatte_Channel_HUE_Kernel",
        "SetMatte_Channel_LIGHTNESS_Kernel", "SetMatte_Channel_SATURATION_Kernel",
        "SetMatte_Channel_ALL_ON_Kernel", "SetMatte_Channel_ALL_OFF_Kernel",
    ],
    "AEFX_FractalNoise": [
        "FractalNoise_SetWorldToSaturation", "FractalNoise_SetWorldToHue",
        "FractalNoise_FracBASICKernel", "FractalNoise_FracTURBSHARPKernel",
        "FractalNoise_FracTURBBASICKernel", "FractalNoise_FracTURBSMOKernel",
        "FractalNoise_FracDYNSTDKernel", "FractalNoise_FracDYNPROKernel",
        "FractalNoise_FracDYNTWIKernel", "FractalNoise_FracEXTRASMEAKernel",
        "FractalNoise_FracEXTRASWIRKernel", "FractalNoise_FracEXTRAMAXKernel",
        "FractalNoise_FracEXTRAROCKKernel", "FractalNoise_FracEXTRACLOUKernel",
        "FractalNoise_FracEXTRATERRKernel", "FractalNoise_FracEXTRASCALKernel",
        "FractalNoise_FracSMALLBUMPSKernel", "FractalNoise_FracSTRINGSKernel",
        "FractalNoise_FracDELTASKernel",
    ],
    "ACEOptRGBtoRGB": [
        "ACEOptRGBtoRGBKernel", "ACEOptRGBtoRGBModelToICCKernel",
        "ACEOptRGBtoRGBICCToModelKernel",
    ],
    "Minimax": [
        "MinimaxBuildSTreeLeafNodesKernel", "MinimaxBuildSTreeNonLeafNodesKernel",
        "MinimaxTraverseSTreeKernel",
    ],
    "Fill": ["FillColorWithMaskKernel", "FillColorKernel"],
    "Adjustment": ["AdjustmentLayerKernel"],
    "ChannelCombiner": ["ChannelCombinerKernel"],
    "AdditiveDissolve": ["AdditiveDissolveKernel"],
    "Change": ["ChangeColor"],
    "Levels": ["Levels"],
    "Noise": ["NoiseKernel"],
}


# ══════════════════════════════════════════════════════════════════════════════
# VR / 360° CONSTANTS (from VR Comp Editor.jsx — Mettle SkyBox)
# ══════════════════════════════════════════════════════════════════════════════

METTLE_OUTPUT_FORMAT = {
    0: "CUBEMAP_4_3",
    1: "SPHEREMAP",
    2: "EQUIMAP_2_1",
    3: "FISHEYE",
    4: "CUBEMAP_FACEBOOK_3_2",
    5: "CUBEMAP_PANO2VR_3_2",
    6: "CUBEMAP_GEARVR_6_1",
    7: "EQUIMAP_16_9",
}

VR_EFFECT_PROPERTIES = {
    "Converter": {
        "Input": 1, "Output": 2, "OutputWidth": 3, "Tilt": 6,
        "Pan": 7, "Roll": 8, "InvertRotation": 9,
    },
    "Viewer": {
        "Input": 1, "OutputWidth": 2, "OutputRatio": 3,
        "RotateX": 5, "RotateY": 6, "RotateZ": 7, "RotateInvert": 8,
    },
    "Project2D": {
        "Scale": 2, "ProjTiltX": 11, "ProjPanY": 12, "ProjRoll": 13,
    },
}

VR_PLUGIN_MATCHNAMES = {
    "Converter": "Mettle SkyBox Converter",
    "Viewer": "Mettle SkyBox Viewer",
    "Project2D": "Mettle SkyBox Project 2D",
    "AdobeTracker": "ADBE 3D Tracker",
}

VR_CAMERA_NAMES = {
    "MasterCamera": "SkyBox Master Camera",
    "CommentMarker": "[VR-MasterCam]",
}


# ══════════════════════════════════════════════════════════════════════════════
# CEP / UXP MANIFESTS (from real files read from AE installation)
# ══════════════════════════════════════════════════════════════════════════════

CEP_MANIFEST = {
    "extensionBundleId": "com.adobe.frameio",
    "extensionBundleName": "Frame.io",
    "version": "2.22.0",
    "host": ["AEFT", "PPRO"],
    "csxsVersion": "7.0",
    "panel": {
        "type": "Panel",
        "size": {"width": 550, "height": 460},
    },
    "cefFlags": [
        "--enable-nodejs", "--mixed-context", "--allow-file-access",
        "--allow-file-access-from-files", "--high-dpi-support=1",
        "--disable-accelerated-video-decode",
    ],
}

UXP_MANIFEST = {
    "name": "Home Screen",
    "id": "com.adobe.ccx.start",
    "version": "10.5.1.3",
    "manifestVersion": 5,
    "host": [
        {"app": "aftereffects", "minVersion": "24.0.0"},
        {"app": "premierepro", "minVersion": "26.0.0"},
    ],
    "entryPoints": [
        {"type": "homescreen", "id": "panel1"},
        {"type": "welcome", "id": "onShowWelcomeScreen"},
        {"type": "import-picker", "id": "multiInstanceImportDocumentPicker"},
        {"type": "link-assets", "id": "linkAssetsPicker"},
        {"type": "popover", "id": "cloud-sync-popdown"},
    ],
    "requiredPermissions": {
        "webview": {"allow": "yes", "domains": ["https://*.adobe.com"]}
    },
}


# ══════════════════════════════════════════════════════════════════════════════
# RENDER JOB MANAGER (in-memory job queue for /api/ae/render/* endpoints)
# ══════════════════════════════════════════════════════════════════════════════

class RenderJobManager:
    """Manages in-memory render jobs with status tracking."""

    def __init__(self):
        self.jobs: Dict[str, Dict] = {}
        self._lock = threading.Lock()
        self._next_id = 1

    def create_job(self, timeline_data: Dict, output_path: str, **kwargs) -> str:
        """Create a new render job and return its ID."""
        job_id = f"render_{self._next_id}"
        self._next_id += 1
        with self._lock:
            self.jobs[job_id] = {
                "id": job_id,
                "status": "queued",
                "timeline": timeline_data,
                "output_path": output_path,
                "kwargs": kwargs,
                "created_at": datetime.now().isoformat(),
                "started_at": None,
                "completed_at": None,
                "progress": [],
                "result": None,
            }
        return job_id

    def get_job(self, job_id: str) -> Optional[Dict]:
        with self._lock:
            return self.jobs.get(job_id)

    def update_progress(self, job_id: str, progress: Dict):
        with self._lock:
            if job_id in self.jobs:
                self.jobs[job_id]["progress"].append(progress)
                self.jobs[job_id]["status"] = "rendering"

    def complete_job(self, job_id: str, result: AERenderResult):
        with self._lock:
            if job_id in self.jobs:
                self.jobs[job_id]["status"] = "completed" if result.success else "failed"
                self.jobs[job_id]["completed_at"] = datetime.now().isoformat()
                self.jobs[job_id]["result"] = {
                    "success": result.success,
                    "output_path": result.output_path,
                    "elapsed_sec": result.elapsed_sec,
                    "error": result.error,
                    "returncode": result.returncode,
                }

    def cancel_job(self, job_id: str) -> bool:
        with self._lock:
            if job_id in self.jobs and self.jobs[job_id]["status"] in ("queued", "rendering"):
                self.jobs[job_id]["status"] = "cancelled"
                self.jobs[job_id]["completed_at"] = datetime.now().isoformat()
                return True
            return False

    def list_jobs(self) -> List[Dict]:
        with self._lock:
            return list(self.jobs.values())


_render_job_manager = RenderJobManager()

from ae_job_store import AeJobStore, verify_output_with_ffprobe
from system18_gpu_acceleration import detect_gpu as _detect_gpu_hardware

_ae_job_store = AeJobStore(
    db_path=Path(__file__).resolve().parent / "ae_jobs.sqlite3",
    render_runner=render_with_ae,
)


def _get_gpu_info() -> Dict[str, Any]:
    """Return real GPU capabilities & telemetry for AE capabilities checks."""
    return _detect_gpu_hardware()


def _inventory_dlls(support_path: Optional[str]) -> Dict[str, Any]:
    """Summarize Adobe After Effects Support Files DLLs by subsystem prefix."""
    p = Path(support_path) if support_path else AE_SUPPORT
    if not p.is_dir():
        return {"total_dlls": 0, "by_prefix": {}}
    prefixes = {"AE": 0, "dva": 0, "GPU": 0, "mc_": 0, "other": 0}
    total = 0
    for dll in p.glob("*.dll"):
        total += 1
        name = dll.name
        if name.startswith("AE"):
            prefixes["AE"] += 1
        elif name.lower().startswith("dva"):
            prefixes["dva"] += 1
        elif "GPU" in name or "gpu" in name:
            prefixes["GPU"] += 1
        elif name.startswith("mc_"):
            prefixes["mc_"] += 1
        else:
            prefixes["other"] += 1
    return {"total_dlls": total, "by_prefix": prefixes}


# ══════════════════════════════════════════════════════════════════════════════
# MAIN INTEGRATION FUNCTIONS
# ══════════════════════════════════════════════════════════════════════════════

def get_ae_capabilities() -> Dict[str, Any]:
    """
    Full AE 2026 capabilities report — wraps check_ae_installation() and adds
    shader/effect counts, local ML model info, and GPU compatibility data.

    Safe for HTTP: never raises; returns partial data on any failure.
    """
    try:
        base = check_ae_installation()
    except Exception:
        base = {"ae_installed": False, "version": "Unknown", "path": None,
                "support_path": None, "aerender_path": None, "mfr_supported": False}

    # ── GPU ────────────────────────────────────────────────────────────────────
    try:
        base["gpu"] = _get_gpu_info()
    except Exception:
        base["gpu"] = {"error": "GPU info unavailable"}

    # ── DLL inventory ──────────────────────────────────────────────────────────
    try:
        base["dll_inventory"] = _inventory_dlls(base.get("support_path"))
    except Exception:
        base["dll_inventory"] = {"error": "DLL inventory unavailable",
                                 "total_dlls": 0, "by_prefix": {}}

    # ── AE Scripting ───────────────────────────────────────────────────────────
    base["extendscript"] = {
        "version": "ES3 (ExtendScript)",
        "dom_access": True,
        "sample_script": (
            "// After Effects ExtendScript — AE DOM sample\n"
            "var comp = app.project.activeItem;\n"
            "if (comp instanceof CompItem) {\n"
            '    $.writeln("Active comp: " + comp.name);\n'
            "    for (var i = 1; i <= comp.numLayers; i++) {\n"
            '        var layer = comp.layer(i);\n'
            '        $.writeln("  Layer " + i + ": " + layer.name);\n'
            "    }\n"
            "}"
        ),
    }

    # ── CEP / UXP ──────────────────────────────────────────────────────────────
    base["has_cep"] = True
    base["has_uxp"] = True

    # ── Effect map counts ───────────────────────────────────────────────────────
    base["ae_effect_map_count"] = len(AE_EFFECT_MAP)
    base["ae_blend_modes_count"] = len(AE_BLEND_MAP)
    # EFFECT_DEFINITIONS is imported lazily in route handlers; build categories from AE_EFFECT_MAP
    base["effect_categories"] = {}
    for name in AE_EFFECT_MAP:
        base["effect_categories"].setdefault("Effects", []).append(name)

    # ── Shader catalog counts ────────────────────────────────────────────────────
    base["shader_categories"] = list(SHADER_CATALOG.keys())
    base["shader_total_count"] = sum(len(v) for v in SHADER_CATALOG.values())
    base["shader_entrypoint_count"] = len(SHADER_ENTRYPOINTS)

    # ── ML model counts ──────────────────────────────────────────────────────────
    base["ml_models_count"] = len(AE_MODEL_METADATA)
    base["ml_models_local_count"] = sum(
        1 for m in AE_MODEL_METADATA.values()
        if m.get("local_files") is not None or m.get("module_spec", {}).get("module_bundle_type") == "bundled"
    )

    # ── VR / 360° ───────────────────────────────────────────────────────────────
    base["mettle_output_formats"] = METTLE_OUTPUT_FORMAT
    base["vr_cameras"] = VR_CAMERA_NAMES
    base["vr_effect_properties_count"] = len(VR_EFFECT_PROPERTIES)
    base["vr_plugin_matchnames_count"] = len(VR_PLUGIN_MATCHNAMES)

    return base


def build_ae_project_jsx(
    project_data: Dict,
    output_module_template: str = DEFAULT_OM,
    render_template: str = DEFAULT_RS,
) -> str:
    """Generate a complete AE project JSX from project/timeline data."""
    resolved = resolve_templates(render_template, output_module_template)
    return build_jsx_from_timeline(
        project_name=project_data.get("project_name", "Project"),
        width=project_data.get("width", 1920),
        height=project_data.get("height", 1080),
        fps=project_data.get("fps", 30),
        duration_sec=project_data.get("duration", 10),
        bg_color=project_data.get("background_color", [0, 0, 0]),
        tracks=project_data.get("tracks", []),
        output_module_template=resolved["output_modules"],
        render_template=resolved["render_settings"],
    )


def _rs_template(payload: Dict) -> str:
    """Resolve the request's render-settings template to one AE really has."""
    return resolve_templates(
        payload.get("render_template"),
        payload.get("output_template"),
    )["render_settings"]


def _om_template(payload: Dict) -> str:
    """Resolve the request's output-module template to one AE really has."""
    return resolve_templates(
        payload.get("render_template"),
        payload.get("output_template"),
    )["output_modules"]


def execute_ae_render(
    jsx_path: str,
    output_path: str,
    comp_name: Optional[str] = None,
    start_frame: int = 0,
    end_frame: Optional[int] = None,
    job_id: Optional[str] = None,
    on_progress: Optional[callable] = None,
    **render_kwargs,
) -> AERenderResult:
    """Execute an AE render via aerender.exe, optionally tracking via job ID."""
    result = render_with_ae(
        jsx_path=jsx_path,
        output_path=output_path,
        comp_name=comp_name,
        start_frame=start_frame,
        end_frame=end_frame,
        on_progress=on_progress,
        **render_kwargs,
    )
    if job_id:
        _render_job_manager.complete_job(job_id, result)
    return result


# ══════════════════════════════════════════════════════════════════════════════
# FLASK ROUTE REGISTRATION
# ══════════════════════════════════════════════════════════════════════════════

def register_ae_routes(app):
    """
    Register all AE integration routes on a Flask app.
    
    Usage in server.py:
        from ae_integration import register_ae_routes
        register_ae_routes(app)
    """

    # ── System Info ──────────────────────────────────────────────────────────

    @app.route("/api/ae/capabilities", methods=["GET"])
    def ae_capabilities():
        """Full AE 2026 capabilities report."""
        try:
            caps = get_ae_capabilities()
            return jsonify({"success": True, "capabilities": caps})
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/status", methods=["GET"])
    def ae_status():
        """Quick AE status check."""
        try:
            info = check_ae_installation()
            return jsonify({
                "success": True,
                "installed": info["ae_installed"],
                "version": info.get("version"),
                "aerender_path": info.get("aerender_path"),
                "mfr_supported": info.get("mfr_supported"),
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/system/compatibility", methods=["GET"])
    def ae_compatibility():
        """GPU compatibility info from AE's blocklist."""
        try:
            blocklist_path = AE_SUPPORT / "SystemCompatibilityReport" / "blocklist.en_US.json"
            if blocklist_path.exists():
                data = json.loads(blocklist_path.read_text(encoding="utf-8"))
                return jsonify({"success": True, "blocklist": data})
            return jsonify({"success": True, "blocklist": None, "note": "Blocklist not found"})
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    # ── JSX Generation ────────────────────────────────────────────────────────

    @app.route("/api/ae/project/generate-jsx", methods=["POST"])
    def generate_project_jsx():
        """Generate a complete AE project JSX from timeline/project data.
        
        Accepts either:
        - A full timeline spec: {timeline: {project_name, width, height, fps, duration_sec, tracks, ...}}
        - A project dict: {project: {project_name, ...}}
        """
        try:
            data = request.get_json() or {}
            project = data.get("project", {})
            timeline = data.get("timeline", {})
            
            # Use whichever format was provided
            if timeline and timeline.get("project_name"):
                jsx = build_jsx_from_timeline(
                    project_name=timeline.get("project_name", "Render"),
                    width=timeline.get("width", 1920),
                    height=timeline.get("height", 1080),
                    fps=timeline.get("fps", 30),
                    duration_sec=timeline.get("duration_sec", timeline.get("duration", 10)),
                    bg_color=timeline.get("background_color", [0, 0, 0]),
                    tracks=timeline.get("tracks", timeline.get("layers", [])),
                    output_module_template=_om_template(data),
                    render_template=_rs_template(data),
                )
            elif project:
                jsx = build_jsx_from_timeline(
                    project_name=project.get("project_name", "Render"),
                    width=project.get("width", 1920),
                    height=project.get("height", 1080),
                    fps=project.get("fps", project.get("frame_rate", 30)),
                    duration_sec=project.get("duration_sec", project.get("duration", 10)),
                    bg_color=project.get("background_color", [0, 0, 0]),
                    tracks=project.get("tracks", project.get("layers", [])),
                    output_module_template=_om_template(data),
                    render_template=_rs_template(data),
                )
            else:
                return jsonify({"error": "Missing 'project' or 'timeline' in request body"}), 400
            
            return jsonify({
                "success": True,
                "jsx": jsx,
                "length": len(jsx),
                "generated_at": datetime.now().isoformat(),
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    def _build_aerender_cli(project_path, output_path="output.mp4", comp_name="",
                             start_frame=0, end_frame=None, frame_increment=None,
                             rs_template=None, om_template=None,
                             mfr=True, mfr_cpu_percent=80,
                             close="DO_NOT_SAVE_CHANGES", continue_on_missing=False,
                             job_dir=None):
        """Build an ``aerender.exe`` command for a saved ``.aep`` project.

        Two rules are load-bearing on AE 26.5 (AE_BACKEND_RESEARCH_REPORT §2):

        * never pass ``-port`` — it silently kills the render,
        * never pass ``.jsx`` — aerender cannot execute scripts; build the
          project with ``AfterFX.exe -noui -r`` first.

        Frame numbers are 0-based in, 1-based out (aerender is 1-based).
        """
        resolved = resolve_templates(rs_template, om_template)
        log_dir = Path(job_dir) if job_dir else Path.cwd()
        log_dir.mkdir(parents=True, exist_ok=True)
        log_path = (log_dir / f"aerender_{int(time.time())}.log").resolve()

        cmd = [str(AE_AERENDER), "-project", str(project_path)]
        if comp_name:
            cmd += ["-comp", comp_name]
        cmd += ["-output", str(output_path)]
        cmd += ["-s", str(int(start_frame) + 1)]
        if end_frame is not None:
            cmd += ["-e", str(int(end_frame) + 1)]
        if frame_increment and frame_increment > 1:
            cmd += ["-i", str(frame_increment)]
        cmd += ["-RStemplate", resolved["render_settings"]]
        cmd += ["-OMtemplate", resolved["output_modules"]]
        if mfr:
            cmd += ["-mfr", "ON", str(mfr_cpu_percent)]
        cmd += ["-mem_usage", "60", "85"]
        cmd += ["-log", str(log_path)]
        cmd += ["-close", close]
        if continue_on_missing:
            cmd += ["-continueOnMissingFootage"]
        return " ".join(f'"{c}"' if " " in str(c) else str(c) for c in cmd)

    @app.route("/api/ae/project/generate-render-jsx", methods=["POST"])
    def generate_render_jsx():
        """Generate JSX specifically for rendering (with render queue setup)."""
        try:
            data = request.get_json() or {}
            project = data.get("project", {})
            jsx = build_jsx_from_timeline(
                project_name=project.get("project_name", "Render"),
                width=project.get("width", 1920),
                height=project.get("height", 1080),
                fps=project.get("fps", 30),
                duration_sec=project.get("duration", 10),
                bg_color=project.get("background_color", [0, 0, 0]),
                tracks=project.get("tracks", []),
                output_module_template=_om_template(data),
                render_template=_rs_template(data),
            )
            return jsonify({
                "success": True,
                "jsx": jsx,
                "length": len(jsx),
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/project/templates", methods=["GET"])
    def list_project_templates_ae():
        """Return the templates AE has, plus where the list came from.

        Never launches AE: reads the probe cache and falls back to the built-in
        26.5 names. Pass ``?probe=1`` (or POST /api/ae/templates/probe) to ask
        AE for a fresh inventory.
        """
        try:
            force = str(request.args.get("probe", "")).lower() in ("1", "true", "yes")
            info = probe_templates(force=True) if force else (cached_templates() or {
                "render_settings": list(RS_TEMPLATES),
                "output_modules": list(OM_TEMPLATES),
                "source": "fallback",
                "reason": "AE has not been probed yet — POST /api/ae/templates/probe",
            })
            resolved = resolve_templates(probe=info)
            return jsonify({
                "success": True,
                "source": info.get("source", "fallback"),
                "reason": info.get("reason"),
                "render_settings_templates": info["render_settings"],
                "output_module_templates": info["output_modules"],
                "defaults": {
                    "render_settings": resolved["render_settings"],
                    "output_module": resolved["output_modules"],
                },
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    # ── Render Execution ──────────────────────────────────────────────────────

    @app.route("/api/ae/jobs", methods=["GET"])
    def list_ae_jobs():
        """List persisted AE MFR jobs and queue statistics."""
        try:
            limit = int(request.args.get("limit", 30))
            return jsonify({
                "success": True,
                "jobs": _ae_job_store.list_jobs(limit=limit),
                "queue": _ae_job_store.get_queue_stats(),
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/render/submit", methods=["POST"])
    def submit_ae_render():
        """Queue a non-blocking two-phase AE 2026 MFR render (JSX -> .aep -> aerender)."""
        try:
            data = request.get_json() or {}
            src = data.get("timeline") or data.get("project") or {}
            if not src and not (data.get("aep_path") or data.get("project_path")):
                return jsonify({"error": "Missing 'timeline', 'project', or 'aep_path'"}), 400

            comp_name = (
                data.get("comp_name")
                or src.get("project_name")
                or "CosmicNixComp"
            )
            stamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")[:19]
            safe_comp = "".join(c if c.isalnum() or c in "-_" else "_" for c in str(comp_name))[:40] or "Comp"

            raw_out = data.get("output_path")
            if raw_out:
                out_cand = Path(raw_out)
                if not out_cand.is_absolute():
                    out_cand = RENDER_OUTPUT_DIR / out_cand.name
                output_path = str(out_cand.resolve())
            else:
                output_path = str((RENDER_OUTPUT_DIR / f"{safe_comp}_ae_{stamp}.mp4").resolve())

            job_dir = RENDER_OUTPUT_DIR / "ae_jobs" / f"job_{stamp}"
            job_dir.mkdir(parents=True, exist_ok=True)

            rs_tmpl = _rs_template(data)
            om_tmpl = _om_template(data)
            fps = float(src.get("fps") or 30.0)
            duration_sec = float(src.get("duration_sec") or src.get("duration") or 5.0)
            total_frames = max(1, int(round(fps * duration_sec)))

            aep_path: Optional[str] = None
            project_path = data.get("aep_path") or data.get("project_path")
            if not project_path:
                jsx_path = job_dir / f"build_{stamp}.jsx"
                aep_path = str((job_dir / f"project_{stamp}.aep").resolve())
                jsx = build_jsx_from_timeline(
                    project_name=str(comp_name),
                    width=int(src.get("width", 1920)),
                    height=int(src.get("height", 1080)),
                    fps=fps,
                    duration_sec=duration_sec,
                    bg_color=src.get("background_color", [0, 0, 0]),
                    tracks=src.get("tracks", src.get("layers", [])),
                    output_module_template=om_tmpl,
                    render_template=rs_tmpl,
                    aep_path=aep_path,
                )
                save_jsx(jsx, jsx_path)
                project_path = str(jsx_path)

            start_frame = int(data.get("start_frame", 0) or 0)
            end_frame = data.get("end_frame")
            if end_frame is not None:
                end_frame = int(end_frame)
                total_frames = max(1, end_frame - start_frame + 1)

            ae_info = check_ae_installation()
            if not ae_info.get("ae_installed"):
                return jsonify({
                    "success": False,
                    "error": "Adobe After Effects 2026 is not installed on this host",
                    "cli_command": _build_aerender_cli(
                        project_path=aep_path or project_path,
                        output_path=output_path,
                        comp_name=comp_name,
                        start_frame=start_frame,
                        end_frame=end_frame,
                        rs_template=rs_tmpl,
                        om_template=om_tmpl,
                        job_dir=job_dir,
                    ),
                }), 503

            job = _ae_job_store.submit_job(
                jsx_path=project_path,
                aep_path=aep_path,
                output_path=output_path,
                comp_name=str(comp_name),
                rs_template=rs_tmpl,
                om_template=om_tmpl,
                start_frame=start_frame,
                end_frame=end_frame,
                total_frames=total_frames,
                mfr=bool(data.get("mfr", True)),
                mfr_cpu_percent=int(data.get("mfr_cpu_percent", 80)),
                timeout_sec=int(data.get("timeout_sec", 1800)),
            )
            return jsonify({
                "success": True,
                "job_id": job["id"],
                "job": job,
                "status": job["status"],
            }), 202
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/render/download/<job_id>", methods=["GET"])
    def download_ae_render(job_id):
        """Download a completed AE 2026 rendered media file."""
        job = _ae_job_store.get_job(job_id)
        if not job:
            return jsonify({"error": "Job not found"}), 404
        out_path = job.get("output_path")
        if not out_path or not Path(out_path).is_file():
            return jsonify({"error": "Rendered file not found"}), 404
        return send_file(str(Path(out_path).resolve()), as_attachment=True)

    @app.route("/api/ae/render/queue", methods=["POST"])
    def queue_render():
        """Queue a render job (returns job_id, doesn't execute yet)."""
        try:
            data = request.get_json() or {}
            job_id = _render_job_manager.create_job(
                timeline_data=data.get("project", {}),
                output_path=data.get("output_path", "renders/output.mp4"),
                mfr=data.get("mfr", True),
                mfr_cpu_percent=data.get("mfr_cpu_percent", 80),
                timeout_sec=data.get("timeout_sec", 3600),
            )
            return jsonify({
                "success": True,
                "job_id": job_id,
                "status": "queued",
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/render/status/<job_id>", methods=["GET"])
    def render_status(job_id):
        """Get render job status from persistent AeJobStore or legacy manager."""
        try:
            job = _ae_job_store.get_job(job_id) or _render_job_manager.get_job(job_id)
            if not job:
                return jsonify({"error": "Job not found"}), 404
            return jsonify({"success": True, "job": job})
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/render/cancel/<job_id>", methods=["DELETE"])
    def cancel_render(job_id):
        """Cancel a render job."""
        try:
            cancelled = _ae_job_store.cancel_job(job_id) or _render_job_manager.cancel_job(job_id)
            if not cancelled:
                return jsonify({"error": "Job not found or cannot be cancelled"}), 404
            return jsonify({"success": True, "job_id": job_id, "status": "cancelled"})
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/render/execute", methods=["POST"])
    def execute_render():
        """Render a project with After Effects.

        AE 26.5 needs two phases: build the ``.aep`` with ``AfterFX -noui -r``,
        then render it with ``aerender``. ``aerender`` cannot run ``.jsx``.
        """
        try:
            data = request.get_json() or {}
            output_path = str(Path(
                data.get("output_path")
                or (Path.cwd() / "renders" / f"ae_{int(time.time())}.mp4")
            ).resolve())
            job_id = data.get("job_id")
            job_dir = Path(output_path).parent / "ae_jobs" / f"job_{int(time.time())}"
            job_dir.mkdir(parents=True, exist_ok=True)

            aep_path: Optional[str] = None
            project_path = data.get("aep_path") or data.get("project_path")
            if not project_path:
                src = data.get("timeline") or data.get("project") or {}
                if not src:
                    return jsonify({"error": "Missing 'project' or 'timeline' in request body"}), 400
                stamp = datetime.now().strftime("%Y%m%d_%H%M%S")
                jsx_path = job_dir / f"build_{stamp}.jsx"
                aep_path = str(job_dir / f"project_{stamp}.aep")
                jsx = build_jsx_from_timeline(
                    project_name=src.get("project_name", "Render"),
                    width=src.get("width", 1920),
                    height=src.get("height", 1080),
                    fps=src.get("fps", 30),
                    duration_sec=src.get("duration_sec", src.get("duration", 10)),
                    bg_color=src.get("background_color", [0, 0, 0]),
                    tracks=src.get("tracks", src.get("layers", [])),
                    output_module_template=_om_template(data),
                    render_template=_rs_template(data),
                    aep_path=aep_path,
                )
                save_jsx(jsx, jsx_path)
                project_path = str(jsx_path)

            comp_name = (
                data.get("comp_name")
                or (data.get("timeline") or {}).get("project_name")
                or (data.get("project") or {}).get("project_name")
            )

            ae_info = check_ae_installation()
            if not ae_info.get("ae_installed"):
                return jsonify({
                    "success": False,
                    "simulated": True,
                    "message": "After Effects is not installed — command shown for manual execution",
                    "project_path": project_path,
                    "cli_command": _build_aerender_cli(
                        project_path=aep_path or project_path,
                        output_path=output_path,
                        comp_name=comp_name,
                        start_frame=data.get("start_frame", 0),
                        end_frame=data.get("end_frame"),
                        rs_template=_rs_template(data),
                        om_template=_om_template(data),
                        job_dir=job_dir,
                    ),
                }), 200

            def progress_callback(progress):
                if job_id:
                    _render_job_manager.update_progress(job_id, progress)

            if job_id:
                _render_job_manager.update_progress(job_id, {"status": "rendering", "percent": 0})

            with _ae_job_store.exec_lock:
                result = render_with_ae(
                    jsx_path=project_path,
                    output_path=output_path,
                    comp_name=comp_name,
                    start_frame=data.get("start_frame", 0),
                    end_frame=data.get("end_frame"),
                    aep_path=aep_path,
                    output_module_template=_om_template(data),
                    render_template=_rs_template(data),
                    on_progress=progress_callback,
                    mfr=data.get("mfr", True),
                    mfr_cpu_percent=data.get("mfr_cpu_percent", 80),
                    timeout_sec=data.get("timeout_sec", 3600),
                )

            if job_id:
                _render_job_manager.complete_job(job_id, result)

            probe = verify_output_with_ffprobe(result.output_path) if result.success and result.output_path else None
            return jsonify({
                "success": result.success,
                "output_path": result.output_path,
                "project_path": project_path,
                "elapsed_sec": round(result.elapsed_sec, 2),
                "error": result.error,
                "returncode": result.returncode,
                "log_path": result.log_path,
                "templates": result.templates,
                "warnings": result.warnings,
                "probe": probe,
                "build_log": result.build_log[-2000:],
                "progress": result.progress[-20:],
            }), (200 if result.success else 500)
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/templates/probe", methods=["POST"])
    def run_template_probe():
        """Force a fresh template probe by launching After Effects once."""
        try:
            info = probe_templates(force=True)
            return jsonify({
                "success": info.get("source") == "probe",
                "source": info.get("source"),
                "reason": info.get("reason"),
                "render_settings_templates": info["render_settings"],
                "output_module_templates": info["output_modules"],
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500
    @app.route("/api/ae/render/cli", methods=["POST"])
    def build_render_cli():
        """Return the exact aerender command without executing it."""
        try:
            data = request.get_json() or {}
            project_path = (
                data.get("aep_path")
                or data.get("project_path")
                or data.get("jsx_path", "project.aep")
            )
            if str(project_path).lower().endswith(".jsx"):
                project_path = str(Path(project_path).with_suffix(".aep"))
            command = _build_aerender_cli(
                project_path=project_path,
                output_path=data.get("output_path", "output.mp4"),
                comp_name=data.get("comp_name", ""),
                start_frame=data.get("start_frame", 0),
                end_frame=data.get("end_frame"),
                frame_increment=data.get("frame_increment", 1),
                rs_template=data.get("rs_template"),
                om_template=data.get("om_template"),
                mfr=data.get("mfr", True),
                mfr_cpu_percent=data.get("mfr_cpu_percent", 80),
                continue_on_missing=data.get("continue_on_missing_footage", False),
                job_dir=data.get("job_dir"),
            )
            return jsonify({
                "success": True,
                "command": command,
                "aerender_path": str(AE_AERENDER),
                "note": "aerender needs a saved .aep; build one with AfterFX -noui -r <build.jsx> first.",
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/render/templates", methods=["GET"])
    def render_templates():
        """Alias of /api/ae/project/templates (was raising NameError)."""
        return list_project_templates_ae()

    # ── ML Models ─────────────────────────────────────────────────────────────

    @app.route("/api/ae/models/list", methods=["GET"])
    def list_ml_models():
        """List all AE-compatible ML models with specs."""
        try:
            models = []
            for name, meta in AE_MODEL_METADATA.items():
                models.append({
                    "name": name,
                    "description": meta.get("description"),
                    "input": meta.get("input"),
                    "output": meta.get("output"),
                    "use_cases": meta.get("use_cases", []),
                    "local": meta.get("local_files") is not None,
                    "bundled": meta.get("module_spec", {}).get("module_bundle_type") == "bundled",
                })
            return jsonify({"success": True, "models": models, "count": len(models)})
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/models/local", methods=["GET"])
    def list_local_models():
        """List locally available ML models (FastMask, ShotCutDetection from AE install)."""
        try:
            local_dir = AE_SUPPORT / "MLModels"
            local_models = []
            if local_dir.exists():
                for module_dir in local_dir.iterdir():
                    if module_dir.is_dir():
                        spec_path = module_dir / "ModuleSpec.yaml"
                        files = list(module_dir.rglob("*.mlem"))
                        if files:
                            local_models.append({
                                "name": module_dir.name,
                                "path": str(module_dir),
                                "files": [str(f.relative_to(local_dir)) for f in files],
                                "file_count": len(files),
                                "spec_path": str(spec_path) if spec_path.exists() else None,
                            })
            return jsonify({"success": True, "local_models": local_models, "count": len(local_models)})
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/models/download/<model_name>", methods=["POST"])
    def download_model(model_name):
        """Download a model from Adobe CDN (stub — requires valid URL)."""
        try:
            meta = AE_MODEL_METADATA.get(model_name, {})
            url = meta.get("download_url", "")
            if not url or url.startswith("https://example.com"):
                return jsonify({
                    "error": f"No download URL for '{model_name}'",
                    "note": "FastMask and ShotCutDetection are bundled locally — no download needed.",
                }), 400
            return jsonify({"error": "Download not implemented — use local models or provide URL"}), 501
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    # ── GPU Shaders ────────────────────────────────────────────────────────────

    @app.route("/api/ae/shaders/list", methods=["GET"])
    def list_shaders():
        """Return the catalog of available GPU shaders organized by category."""
        try:
            return jsonify({
                "success": True,
                "catalog": SHADER_CATALOG,
                "entrypoints": SHADER_ENTRYPOINTS,
                "categories": list(SHADER_CATALOG.keys()),
                "total_shaders": sum(len(v) for v in SHADER_CATALOG.values()),
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/shaders/<shader_name>", methods=["GET"])
    def get_shader(shader_name):
        """Return details for a specific shader."""
        try:
            # Search across catalog
            for category, shaders in SHADER_CATALOG.items():
                if shader_name in shaders:
                    return jsonify({
                        "success": True,
                        "shader": shader_name,
                        "category": category,
                        "entrypoints": SHADER_ENTRYPOINTS.get(shader_name, []),
                        "path": f"E:/Adobe Apps/Adobe After Effects 2026/Support Files/PTX/HLSL/{shader_name}.csod",
                    })
            return jsonify({"error": f"Shader '{shader_name}' not found in catalog"}), 404
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/shaders/csod/<shader_name>", methods=["GET"])
    def get_csod_entrypoints(shader_name):
        """Read and return Entrypoints.json for a specific .csod shader."""
        try:
            csod_path = AE_SUPPORT / "PTX" / "HLSL" / f"{shader_name}.csod" / "Entrypoints.json"
            if csod_path.exists():
                data = json.loads(csod_path.read_text(encoding="utf-8"))
                return jsonify({
                    "success": True,
                    "shader": shader_name,
                    "entrypoints": data,
                    "path": str(csod_path),
                })
            return jsonify({"error": f"No Entrypoints.json for '{shader_name}'"}), 404
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    # ── Effects ────────────────────────────────────────────────────────────────

    @app.route("/api/ae/effects/list", methods=["GET"])
    def list_ae_effects():
        """List all AE effect definitions (AE_EFFECT_MAP + EFFECT_DEFINITIONS)."""
        try:
            from effects_engine import EFFECT_DEFINITIONS, EffectCategory
            effects = {}
            # Add AE_EFFECT_MAP entries
            for name, matchname in AE_EFFECT_MAP.items():
                effects[name] = {"matchname": matchname, "source": "ae_map"}
            # Add EFFECT_DEFINITIONS entries (JSON-safe serialization)
            for name, defn in EFFECT_DEFINITIONS.items():
                if name not in effects:
                    cat = defn["category"]
                    cat_val = cat.value if hasattr(cat, "value") else str(cat)
                    params = [
                        {
                            "name": p.name, "label": p.label, "type": p.param_type,
                            "default": p.default, "min_value": p.min_value,
                            "max_value": p.max_value, "precision": p.precision,
                            "display_unit": p.display_unit, "animatable": p.animatable,
                            "visible": p.visible,
                        }
                        for p in defn["parameters"]
                    ]
                    effects[name] = {
                        "matchname": name, "source": "app",
                        "definition": {
                            "category": cat_val,
                            "transform_type": defn.get("transform_type"),
                            "parameters": params,
                        }
                    }
            return jsonify({
                "success": True,
                "effects": effects,
                "count": len(effects),
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/effects/<effect_name>", methods=["GET"])
    def get_ae_effect(effect_name):
        """Return details for a specific effect."""
        try:
            from effects_engine import EFFECT_DEFINITIONS, EffectCategory
            if effect_name in AE_EFFECT_MAP:
                return jsonify({
                    "success": True,
                    "effect": effect_name,
                    "matchname": AE_EFFECT_MAP[effect_name],
                    "blend_mode": effect_name in AE_BLEND_MAP,
                })
            if effect_name in EFFECT_DEFINITIONS:
                defn = EFFECT_DEFINITIONS[effect_name]
                cat = defn["category"]
                cat_val = cat.value if hasattr(cat, "value") else str(cat)
                params = [
                    {"name": p.name, "label": p.label, "type": p.param_type,
                     "default": p.default, "min_value": p.min_value,
                     "max_value": p.max_value, "precision": p.precision,
                     "display_unit": p.display_unit, "animatable": p.animatable,
                     "visible": p.visible}
                    for p in defn["parameters"]
                ]
                return jsonify({
                    "success": True,
                    "effect": effect_name,
                    "definition": {
                        "category": cat_val,
                        "transform_type": defn.get("transform_type"),
                        "parameters": params,
                    },
                })
            return jsonify({"error": f"Effect '{effect_name}' not found"}), 404
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/effects/apply", methods=["POST"])
    def apply_effect():
        """Generate JSX snippet for applying an effect to a layer."""
        try:
            from effects_engine import EFFECT_DEFINITIONS
            data = request.get_json() or {}
            layer_var = data.get("layer_var", "layer_0")
            effect_name = data.get("effect_name", "")
            params = data.get("parameters", {})

            if effect_name in AE_EFFECT_MAP:
                matchname = AE_EFFECT_MAP[effect_name]
            elif effect_name in EFFECT_DEFINITIONS:
                matchname = effect_name
            elif effect_name in AE_BLEND_MAP:
                matchname = AE_BLEND_MAP[effect_name]
            else:
                # Fallback: try the name directly as a matchname
                matchname = effect_name

            jsx = f"""
    // Apply {effect_name} to {layer_var}
    var fx = {layer_var}.property("Effects").addProperty("{matchname}");
"""
            for pname, pval in params.items():
                jsx += f'    fx.property("{pname}").setValue({json.dumps(pval)});\n'

            return jsonify({
                "success": True,
                "effect": effect_name,
                "matchname": matchname,
                "jsx": jsx,
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    # ── CEP / UXP Bridge ───────────────────────────────────────────────────────

    @app.route("/api/ae/cep/manifest", methods=["GET"])
    def cep_manifest():
        """Return the CEP extension manifest structure."""
        return jsonify({"success": True, "manifest": CEP_MANIFEST})

    @app.route("/api/ae/uxp/manifest", methods=["GET"])
    def uxp_manifest():
        """Return the UXP plugin manifest structure."""
        return jsonify({"success": True, "manifest": UXP_MANIFEST})

    @app.route("/api/ae/cep/event", methods=["POST"])
    def dispatch_cep_event():
        """Generate JSX for dispatching a CEP event via CSXSEvent."""
        try:
            data = request.get_json() or {}
            event_type = data.get("type", "frameio.events.sync")
            event_data = data.get("data", "{}")

            jsx = f"""
    // Dispatch CEP event
    var eo = new ExternalObject("lib:\\\\PlugPlugExternalObject.dll");
    var eventObj = new CSXSEvent();
    eventObj.type = "{event_type}";
    eventObj.data = '{json.dumps(event_data)}';
    eventObj.dispatch();
"""
            return jsonify({
                "success": True,
                "event_type": event_type,
                "jsx": jsx,
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    # ── VR / 360° ─────────────────────────────────────────────────────────────

    @app.route("/api/ae/vr/formats", methods=["GET"])
    def vr_formats():
        """Return the available VR/360 output formats."""
        return jsonify({
            "success": True,
            "formats": METTLE_OUTPUT_FORMAT,
            "description": {
                "CUBEMAP_4_3": "6-face cubemap, 4:3 per face",
                "SPHEREMAP": "Sphere map projection",
                "EQUIMAP_2_1": "Equirectangular 2:1",
                "FISHEYE": "Fisheye projection",
                "CUBEMAP_FACEBOOK_3_2": "Facebook cubemap 3:2",
                "CUBEMAP_PANO2VR_3_2": "Pano2VR cubemap 3:2",
                "CUBEMAP_GEARVR_6_1": "GearVR cubemap 6:1",
                "EQUIMAP_16_9": "Equirectangular 16:9",
            },
        })

    @app.route("/api/ae/vr/cameras", methods=["GET"])
    def vr_cameras():
        """Return the VR camera rig structure from VR Comp Editor.jsx."""
        return jsonify({
            "success": True,
            "cameras": VR_CAMERA_NAMES,
            "effect_properties": VR_EFFECT_PROPERTIES,
            "plugin_matchnames": VR_PLUGIN_MATCHNAMES,
            "note": "VR camera rig uses 6 cameras (one per cubemap face) + master camera controller",
        })

    @app.route("/api/ae/vr/generate-jsx", methods=["POST"])
    def vr_generate_jsx():
        """Generate VR/360 render JSX (stub — full implementation needs VR Comp Editor patterns)."""
        try:
            data = request.get_json() or {}
            comp_name = data.get("comp_name", "VRComp")
            output_format = data.get("output_format", "EQUIMAP_16_9")

            jsx = f"""
// VR/360° Render JSX — {comp_name}
// Output format: {METTLE_OUTPUT_FORMAT.get(output_format, output_format)}

(function() {{
    app.beginSuppressDialogs();

    var comp = app.project.activeItem;
    if (!(comp instanceof CompItem)) {{ $.writeln("No active comp."); return; }};

    // VR render setup — Mettle SkyBox pattern
    // This would use: Mettle SkyBox Converter, Viewer, Project 2D effects
    // Output formats: {METTLE_OUTPUT_FORMAT.get(output_format, output_format)}

    $.writeln("VR render not yet fully implemented — see VR Comp Editor.jsx for reference");

    app.endSuppressDialogs(false);
}})();
"""
            return jsonify({
                "success": True,
                "jsx": jsx,
                "output_format": output_format,
                "format_description": METTLE_OUTPUT_FORMAT.get(output_format, "Unknown"),
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    # ── Scripting ──────────────────────────────────────────────────────────────

    @app.route("/api/ae/script/generate", methods=["POST"])
    def generate_script():
        """Generate a standalone ExtendScript (.jsx) for arbitrary AE automation."""
        try:
            data = request.get_json() or {}
            script_body = data.get("script", "")
            script_name = data.get("name", "CustomScript")

            jsx = f"""// {script_name} — Auto-generated by Cosmic Nix
// Generated: {datetime.now().isoformat()}

(function() {{
    "use strict";
    app.beginSuppressDialogs();
    try {{
        {script_body}
    }} catch(e) {{
        $.writeln("Script error: " + e.message);
        app.exitCode = 1;
    }} finally {{
        app.endSuppressDialogs(false);
    }}
}})();
// EOF
"""
            return jsonify({
                "success": True,
                "script": jsx,
                "name": script_name,
                "length": len(jsx),
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/script/execute", methods=["POST"])
    def execute_script():
        """Execute a JSX script via AE (saves to disk, returns path for manual execution)."""
        try:
            data = request.get_json() or {}
            script_body = data.get("script", "")
            script_name = data.get("name", f"script_{int(time.time())}")

            jsx_path = f"ae_temp/{script_name}.jsx"
            jsx = f"""// {script_name} — Auto-generated
(function() {{
    "use strict";
    app.beginSuppressDialogs();
    try {{
        {script_body}
    }} catch(e) {{
        $.writeln("Error: " + e.message);
    }} finally {{
        app.endSuppressDialogs(false);
    }}
}})();
"""
            Path(jsx_path).parent.mkdir(parents=True, exist_ok=True)
            Path(jsx_path).write_text(jsx, encoding="utf-8")

            return jsonify({
                "success": True,
                "jsx_path": jsx_path,
                "jsx": jsx,
                "note": "Copy this .jsx file to AE's Support Files/Scripts/ directory and run via aerender.exe or AE's File > Scripts menu",
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    # ── Import ────────────────────────────────────────────────────────────────

    @app.route("/api/ae/import-file", methods=["POST"])
    def import_file():
        """Generate JSX snippet for importing a file into an AE project."""
        try:
            data = request.get_json() or {}
            file_path = data.get("file_path", "")
            folder_name = data.get("folder_name", "Import")

            if not file_path:
                return jsonify({"error": "file_path is required"}), 400

            jsx = f"""
    // Import file into AE project
    var importPath = new File({json.dumps(file_path)});
    var importOpts = new ImportOptions(importPath);
    importOpts.forceImport = false;
    var imported = app.project.importFile(importOpts);
    imported.parentFolder = app.project.rootFolder;

    // If folder exists, move to it
    var targetFolder = null;
    for (var i = 1; i <= app.project.rootFolder.numItems; i++) {{
        var item = app.project.rootFolder.items[i];
        if (item instanceof FolderItem && item.name == "{folder_name}") {{
            targetFolder = item;
            break;
        }}
    }}
    if (targetFolder && imported instanceof FootageItem) {{
        imported.parentFolder = targetFolder;
    }}
"""
            return jsonify({
                "success": True,
                "file_path": file_path,
                "jsx": jsx,
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/import-file-batch", methods=["POST"])
    def import_file_batch():
        """Generate JSX for batch importing multiple files."""
        try:
            data = request.get_json() or {}
            files = data.get("files", [])
            folder_name = data.get("folder_name", "Imported")

            if not files:
                return jsonify({"error": "files array is required"}), 400

            jsx = f"""
    // Batch import {len(files)} files into AE project
    var targetFolder = null;
    for (var i = 1; i <= app.project.rootFolder.numItems; i++) {{
        var item = app.project.rootFolder.items[i];
        if (item instanceof FolderItem && item.name == "{folder_name}") {{
            targetFolder = item;
            break;
        }}
    }}
    if (!targetFolder) {{
        targetFolder = app.project.rootFolder.items.addFolder("{folder_name}");
    }}

    var imported_files = [];
"""
            for i, f in enumerate(files):
                fp = f.get("path", "")
                if fp:
                    jsx += f"""
    // File {i+1}: {fp}
    var fp_{i} = new File({json.dumps(fp)});
    var opts_{i} = new ImportOptions(fp_{i});
    try {{
        var imp_{i} = app.project.importFile(opts_{i});
        imp_{i}.parentFolder = targetFolder;
        imported_files.push(imp_{i}.name);
    }} catch(e) {{
        $.writeln("Import failed for " + fp + ": " + e.message);
    }}
"""

            jsx += f"""
    $.writeln("Batch import complete: " + imported_files.length + " files imported");
"""
            return jsonify({
                "success": True,
                "file_count": len(files),
                "jsx": jsx,
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    # ── Preview Panel & Render Range ────────────────────────────────────────────

    @app.route("/api/ae/preview/open", methods=["POST"])
    def preview_open_comp():
        """Generate JSX to open a comp in the AE preview viewer and set playhead.

        Mirrors AfterEffects.jsx fio_open_sequence_with_playhead_time()
        and fio_move_active_sequence_playhead_to_frame().
        """
        try:
            data = request.get_json() or {}
            comp_name = data.get("comp_name", "Main")
            time_sec = data.get("time", 0.0)
            frame_num = data.get("frame", None)
            fps = data.get("fps", 30.0)

            jsx = (
                "(function() {\n"
                '    "use strict";\n'
                "    var comp = app.project.activeItem;\n"
                '    if (!(comp instanceof CompItem)) { $.writeln("No active comp."); return; };\n'
                '    if (comp.name != "' + comp_name + '") {\n'
                "        // Find by name\n"
                "        for (var i = 1; i <= app.project.numItems; i++) {\n"
                "            var item = app.project.item(i);\n"
                '            if (item instanceof CompItem && item.name == "' + comp_name + '") {\n'
                "                comp = item;\n"
                "                break;\n"
                "            }\n"
                "        }\n"
                '    }\n'
                '    if (!(comp instanceof CompItem)) { $.writeln("Comp \'' + comp_name + '\' not found."); return; };\n'
                "\n"
                "    // Set playhead — frame number or time in seconds\n"
                "    var target_time = " + str(time_sec) + ";\n"
            )
            if frame_num is not None:
                jsx += (
                    "    if (" + str(frame_num) + " !== null) {\n"
                    "        target_time = " + str(frame_num) + " / comp.frameRate;\n"
                    "    }\n"
                )
            jsx += (
                "    // Frame.io pattern: frame-snapped time\n"
                "    comp.time = Math.floor(target_time * comp.frameRate) / comp.frameRate;\n"
                '    $.writeln("Preview: comp=\'" + comp.name + "\' time=" + comp.time.toFixed(4) + "s (frame " + Math.round(comp.time * comp.frameRate) + ")");\n'
                "    // Open in viewer if not already\n"
                "    if (!comp.viewerOpen) {\n"
                "        comp.openInViewer();\n"
                "    }\n"
                "})();\n"
                "// EOF\n"
            )
            return jsonify({
                "success": True,
                "comp_name": comp_name,
                "time_sec": time_sec,
                "jsx": jsx,
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/render/compute-range", methods=["POST"])
    def compute_render_range():
        """Compute aerender-compatible -s/-e frame range from comp/work area config.

        Implements the exact logic from commandLineRenderer.jsx lines 387-392:
          workAreaStart = comp.workAreaStart + comp.displayStartTime
          startTime = renderRange == "ENCODE_ENTIRE" ? comp.displayStartTime : workAreaStart
          startFrame = Math.round(startTime / comp.frameDuration)    (0-based)
          endTime = renderRange == "ENCODE_ENTIRE" ? comp.duration + comp.displayStartTime
                     : workAreaStart + comp.workAreaDuration
          endFrame = Math.round(endTime * comp.frameRate) - 1        (0-based, inclusive)
          totalFrames = endFrame - startFrame + 1
        Then aerender -s/-e are 1-based (add 1).
        """
        try:
            data = request.get_json() or {}
            fps = data.get("fps", 30.0)
            duration = data.get("duration", 10.0)
            work_area_start = data.get("work_area_start", 0.0)
            work_area_duration = data.get("work_area_duration", duration)
            display_start = data.get("display_start_time", 0.0)
            render_range = data.get("render_range", "WORK_AREA")  # "ENCODE_ENTIRE" or "WORK_AREA"

            frame_duration = 1.0 / fps

            work_area_start_abs = work_area_start + display_start
            if render_range == "ENCODE_ENTIRE":
                start_time = display_start
                end_time = duration + display_start
            else:
                start_time = work_area_start_abs
                end_time = work_area_start_abs + work_area_duration

            start_frame_0 = round(start_time / frame_duration)
            end_frame_0 = round(end_time * fps) - 1
            total_frames = end_frame_0 - start_frame_0 + 1

            # aerender uses 1-based inclusive frame numbers
            ae_start = start_frame_0 + 1
            ae_end = end_frame_0 + 1

            return jsonify({
                "success": True,
                "render_range": render_range,
                "work_area_start": work_area_start,
                "work_area_duration": work_area_duration,
                "display_start_time": display_start,
                "start_time_sec": start_time,
                "end_time_sec": end_time,
                "frame_duration": frame_duration,
                # 0-based (AE internal)
                "start_frame_0based": start_frame_0,
                "end_frame_0based": end_frame_0,
                "total_frames": total_frames,
                # 1-based (aerender -s/-e)
                "ae_start_frame": ae_start,
                "ae_end_frame": ae_end,
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/layer/metadata", methods=["POST"])
    def layer_metadata_js():
        """Generate JSX that stores composition metadata on a hidden text layer.

        Mirrors Frame.io's pattern: create a guide layer named
        'CosmicNix Meta' with layer.comment = JSON(metadata), so the
        .aep file carries cross-session state (file_ref_id, uploaded,
        sync, offset, etc.) without needing XMP.
        """
        try:
            data = request.get_json() or {}
            comp_name = data.get("comp_name", "Main")
            metadata = data.get("metadata", {})
            layer_name = data.get("layer_name", "CosmicNix Meta")

            metadata_json = json.dumps(metadata)

            jsx = f"""
(function() {{
    "use strict";
    var comp = app.project.activeItem;
    if (!(comp instanceof CompItem)) {{ $.writeln("No active comp."); return; }};

    // Remove existing meta layer if present
    var existing = comp.layer("{layer_name}");
    if (existing) {{
        try {{ existing.locked = false; }} catch(e) {{}};
        existing.remove();
    }}

    // Create metadata layer (guide layer — not rendered, visible in UI)
    var meta_layer = comp.layers.addText("");
    meta_layer.name = "{layer_name}";
    meta_layer.moveToBeginning();
    meta_layer.comment = {metadata_json};
    meta_layer.guideLayer = true;
    meta_layer.enabled = true;
    meta_layer.locked = true;
    meta_layer.label = 10;  // Label color index 10

    // Set empty text so layer is clean
    var st = meta_layer.property("Source Text").value;
    st.text = "";
    meta_layer.property("Source Text").setValue(st);

    $.writeln("Metadata layer '" + meta_layer.name + "' created. comment=" + meta_layer.comment);
}})();
// EOF
"""
            return jsonify({
                "success": True,
                "layer_name": layer_name,
                "metadata": metadata,
                "jsx": jsx,
            })
        except Exception as e:
            return jsonify({"error": str(e)}), 500

    @app.route("/api/ae/comp/properties", methods=["GET"])
    def comp_properties():
        """Return the key CompItem properties that AE scripts can read/set.

        Reference: AfterEffects.jsx fio_get_active_sequence_property()
        and commandLineRenderer.jsx render range computation.
        """
        return jsonify({
            "success": True,
            "properties": {
                "name": {"type": "string", "read_write": True,
                         "description": "Composition name — used by -comp CLI arg"},
                "id": {"type": "number", "read_only": True,
                       "description": "Unique comp ID within project"},
                "width": {"type": "number", "read_write": True,
                          "description": "Composition width in pixels"},
                "height": {"type": "number", "read_write": True,
                           "description": "Composition height in pixels"},
                "frameRate": {"type": "float", "read_write": True,
                              "description": "Frames per second (e.g. 23.976, 24, 25, 29.97, 30, 60)"},
                "frameDuration": {"type": "float", "read_only": True,
                                  "description": "Seconds per frame = 1/frameRate"},
                "duration": {"type": "float", "read_write": True,
                             "description": "Comp duration in seconds"},
                "displayStartTime": {"type": "float", "read_write": True,
                                     "description": "Display start offset (usually 0)"},
                "workAreaStart": {"type": "float", "read_write": True,
                                  "description": "Work area start in comp time"},
                "workAreaDuration": {"type": "float", "read_write": True,
                                     "description": "Work area duration"},
                "time": {"type": "float", "read_write": True,
                         "description": "Current playhead time (seconds) — preview panel target"},
                "backgroundColor": {"type": "array[R,G,B]", "read_write": True,
                                    "description": "Background color (0-1 RGB)"},
                "pixelAspect": {"type": "float", "read_write": True,
                                "description": "Pixel aspect ratio (1.0 = square)"},
                "markers": {"type": "MarkerCollection", "read_only": True,
                            "description": "Layer/time markers"},
                "layers": {"type": "LayerCollection", "read_only": True,
                           "description": "All layers in z-order (1-based index)"},
                "comment": {"type": "string", "read_write": True,
                            "description": "Comp-level comment — used for metadata storage"},
                "guideLayer": {"type": "boolean", "read_write": True,
                               "description": "Non-rendering layer (visible in UI only)"},
                "locked": {"type": "boolean", "read_write": True},
                "enabled": {"type": "boolean", "read_write": True},
                "label": {"type": "number", "read_write": True,
                           "description": "1-16 label color index for timeline grouping"},
                "blendMode": {"type": "string", "read_write": True,
                              "description": "One of 16 blend modes (normal, multiply, screen, overlay, ...)"},
                "motionBlur": {"type": "boolean", "read_write": True,
                               "description": "Per-layer motion blur toggle"},
            }
        })

    @app.route("/api/ae/preview/sync-event", methods=["POST"])
    def preview_sync_event():
        """Return the CEP sync event dispatch pattern used by Frame.io to
        communicate playhead changes from the web panel to AE.

        Reference: AfterEffects.jsx fio_dispatch_sync_event() lines 885-895.
        Cosmic Nix can't use CEP directly (it's a Flask web app), but this
        documents the pattern for any future AE panel integration.
        """
        return jsonify({
            "success": True,
            "pattern": {
                "bridge": "PlugPlugExternalObject.dll (CEP) / UXPLib (UXP)",
                "event_type": "frameio.events.sync (or custom namespace)",
                "dispatch_code": """var eoName = "lib:\\\\PlugPlugExternalObject.dll";
var mylib = new ExternalObject(eoName);
var eventObj = new CSXSEvent();
eventObj.type = "com.cosmicnix.sync";
eventObj.data = JSON.stringify({type: "playhead", time: 1.5, frame: 45});
eventObj.dispatch();""",
                "notes": [
                    "Cosmic Nix Flask backend uses aerender.exe -port socket for progress instead",
                    "For interactive AE sessions, AfterFX.exe -script can run JSX that dispatches CEP events",
                    "The web panel can send HTTP to Flask, which generates JSX that moves comp.time",
                ]
            }
        })

    # ══════════════════════════════════════════════════════════════════════════
    # AFTER EFFECTS 2026 PLUGIN / PRESET SCANNER & INSTALLER ENDPOINTS
    # ══════════════════════════════════════════════════════════════════════════

    @app.route("/api/ae/plugins/scan", methods=["GET"])
    def ae_plugins_scan():
        from ae_plugin_scanner import scan_ae_plugins
        force = str(request.args.get("force", "")).lower() in ("1", "true", "yes")
        kind = str(request.args.get("kind", "all")).lower()
        q = str(request.args.get("q", "")).strip().lower()
        cat = str(request.args.get("category", "")).strip()
        limit = max(1, min(2000, int(request.args.get("limit", 1500) or 1500)))

        res = scan_ae_plugins(force=force)
        filtered = res["plugins"]
        if kind in ("aex", "ffx", "csod", "cep", "jsx", "jsxbin", "zxp"):
            filtered = [p for p in filtered if p["kind"] == kind]
        if cat and cat.lower() != "all":
            filtered = [p for p in filtered if p["category"].lower() == cat.lower()]
        if q:
            filtered = [
                p for p in filtered
                if q in p["name"].lower() or q in p["category"].lower() or q in p["vendor"].lower()
            ]
        return jsonify({
            "status": "success",
            "aeRoot": res["aeRoot"],
            "aeExists": res["aeExists"],
            "counts": res["counts"],
            "categories": res["categories"],
            "plugins": filtered[:limit],
        })

    @app.route("/api/ae/plugins/installed", methods=["GET"])
    def ae_plugins_installed():
        from ae_plugin_scanner import get_installed_plugins
        items = get_installed_plugins()
        return jsonify({"status": "success", "count": len(items), "installed": items})

    @app.route("/api/ae/plugins/install", methods=["POST"])
    def ae_plugins_install():
        from ae_plugin_scanner import install_plugins_by_ids
        data = request.get_json(silent=True) or {}
        ids = data.get("ids") or ([data["id"]] if data.get("id") else [])
        if not ids:
            return jsonify({"status": "error", "message": "Provide id or ids"}), 400
        out = install_plugins_by_ids([str(x) for x in ids])
        return jsonify({"status": "success", **out})

    @app.route("/api/ae/plugins/uninstall", methods=["POST"])
    def ae_plugins_uninstall():
        from ae_plugin_scanner import uninstall_plugin_by_id
        data = request.get_json(silent=True) or {}
        pid = str(data.get("id") or "").strip()
        if not pid:
            return jsonify({"status": "error", "message": "Provide plugin id"}), 400
        out = uninstall_plugin_by_id(pid)
        return jsonify({"status": "success", **out})

    @app.route("/api/ae/apply-plugin", methods=["POST"])
    def ae_apply_plugin():
        """Headlessly apply an AE effect matchName or .ffx preset to an image/video via AE 2026."""
        data = request.get_json(silent=True) or {}
        input_path = str(data.get("inputPath") or "").strip()
        if not input_path or not Path(input_path).is_file():
            return jsonify({"ok": False, "error": f"Missing or invalid inputPath: {input_path}"}), 400

        ffx_path = str(data.get("ffxPath") or "").strip()
        plugin_name = str(data.get("pluginName") or "").strip()
        match_name = str(data.get("matchName") or "").strip()
        params = data.get("params") if isinstance(data.get("params"), dict) else {}
        if not ffx_path and not match_name and not plugin_name:
            return jsonify({"ok": False, "error": "Provide matchName, pluginName, or ffxPath"}), 400

        ae_info = check_ae_installation()
        if not ae_info.get("ae_installed"):
            return jsonify({"ok": False, "error": "After Effects 2026 not installed"}), 503

        t0 = time.time()
        stamp = datetime.now().strftime("%Y%m%d_%H%M%S_%f")
        job_dir = RENDER_OUTPUT_DIR / "ae_jobs" / f"plugin_{stamp}"
        job_dir.mkdir(parents=True, exist_ok=True)
        out_path = str(Path(data.get("outputPath") or (job_dir / "frame_[#####].png")).resolve())
        jsx_path = job_dir / "apply_plugin.jsx"
        aep_path = str((job_dir / "temp_plugin.aep").resolve())

        width = int(data.get("width") or 1920)
        height = int(data.get("height") or 1080)
        fps = float(data.get("fps") or 30.0)
        duration = float(data.get("duration") or 1.0)

        apply_lines = []
        if ffx_path and Path(ffx_path).is_file():
            apply_lines.append(f'  layer.applyPreset(new File({json.dumps(str(Path(ffx_path).resolve()))}));')
        else:
            candidates = [x for x in (match_name, plugin_name, AE_EFFECT_MAP.get(plugin_name, "")) if x]
            apply_lines.append(f'  var fx = null; var cands = {json.dumps(candidates)};')
            apply_lines.append('  var parade = layer.property("ADBE Effect Parade");')
            apply_lines.append('  for (var i = 0; i < cands.length && !fx; i++) { try { if (parade.canAddProperty(cands[i])) fx = parade.addProperty(cands[i]); } catch (e) {} }')
            if params:
                apply_lines.append('  if (fx) {')
                for k, v in params.items():
                    apply_lines.append(f'    try {{ fx.property({json.dumps(str(k))}).setValue({json.dumps(v)}); }} catch (e) {{}}')
                apply_lines.append('  }')

        jsx_src = "\n".join([
            f'var inp = new File({json.dumps(str(Path(input_path).resolve()))});',
            'var io = new ImportOptions(inp);',
            'var item = app.project.importFile(io);',
            f'var comp = app.project.items.addComp("NixPluginRender", {width}, {height}, 1.0, {duration}, {fps});',
            'var layer = comp.layers.add(item);',
            'if (layer) {',
            *apply_lines,
            '}',
            f'app.project.save(new File({json.dumps(aep_path)}));',
        ])
        save_jsx(jsx_src, jsx_path)

        with _ae_job_store.exec_lock:
            result = render_with_ae(
                jsx_path=str(jsx_path),
                output_path=out_path,
                comp_name="NixPluginRender",
                start_frame=0,
                end_frame=0,
                aep_path=aep_path,
                output_module_template=str(data.get("output_module_template") or "PNG Sequence"),
                render_template=str(data.get("render_template") or DEFAULT_RS),
                mfr=bool(data.get("mfr", True)),
                timeout_sec=int(data.get("timeout_sec") or 180),
            )
        elapsed_ms = int((time.time() - t0) * 1000)
        return jsonify({
            "ok": result.success,
            "outputPath": result.output_path,
            "jsxPath": str(jsx_path),
            "elapsedMs": elapsed_ms,
            "error": result.error,
        }), (200 if result.success else 500)

    @app.route("/api/ae/plugins/import-path", methods=["POST"])
    def ae_plugins_import_path():
        from ae_plugin_scanner import import_custom_plugin_path
        data = request.get_json(silent=True) or {}
        raw_path = str(data.get("path") or "").strip()
        if not raw_path:
            return jsonify({"status": "error", "message": "Provide path to .aex, .ffx, .csod, .jsx, .jsxbin, .zxp or folder"}), 400
        try:
            out = import_custom_plugin_path(raw_path)
            return jsonify({"status": "success", **out})
        except FileNotFoundError as exc:
            return jsonify({"status": "error", "message": str(exc)}), 404
        except ValueError as exc:
            return jsonify({"status": "error", "message": str(exc)}), 400
        except Exception as exc:
            return jsonify({"status": "error", "message": str(exc)}), 500

    @app.route("/api/ae/plugins/install-zxp", methods=["POST"])
    def ae_plugins_install_zxp():
        """Install a .zxp package built for After Effects.

        Accepts either a multipart upload (`file` field) or JSON `{"path": "C:\\...\\pkg.zxp"}`.
        A ZXP is a signed ZIP; its .aex/.ffx/.csod/.jsx assets and CEP bundles are
        copied to the AE folders that load them and registered in Cosmic Nix.
        """
        import tempfile

        from ae_plugin_scanner import install_zxp_package

        upload = request.files.get("file")
        tmp_path = None
        try:
            if upload is not None and upload.filename:
                if not upload.filename.lower().endswith(".zxp"):
                    return jsonify({"status": "error", "message": "Uploaded file must be a .zxp package"}), 400
                fd, tmp_name = tempfile.mkstemp(prefix="cx_upload_", suffix=".zxp")
                os.close(fd)
                upload.save(tmp_name)
                tmp_path = tmp_name
                out = install_zxp_package(tmp_path, display_name=Path(upload.filename).stem)
                out["path"] = upload.filename
            else:
                data = request.get_json(silent=True) or {}
                raw_path = str(data.get("path") or "").strip()
                if not raw_path:
                    return jsonify({"status": "error", "message": "Provide a .zxp path or upload a file"}), 400
                out = install_zxp_package(raw_path)
            return jsonify({"status": "success", **out})
        except FileNotFoundError as exc:
            return jsonify({"status": "error", "message": str(exc)}), 404
        except ValueError as exc:
            return jsonify({"status": "error", "message": str(exc)}), 400
        except PermissionError as exc:
            return jsonify({
                "status": "error",
                "message": f"Permission denied writing to the After Effects folder: {exc}. Run the backend as administrator.",
            }), 403
        except Exception as exc:
            return jsonify({"status": "error", "message": str(exc)}), 500
        finally:
            if tmp_path:
                try:
                    os.unlink(tmp_path)
                except OSError:
                    pass

    # ══════════════════════════════════════════════════════════════════════════
    # FLEX PRODUCT MANAGER <-> COSMIC NIX BRIDGE
    # ══════════════════════════════════════════════════════════════════════════

    @app.route("/api/ae/flex/status", methods=["GET"])
    def ae_flex_status():
        from flex_integration import get_flex_status
        try:
            return jsonify({"status": "success", **get_flex_status()})
        except Exception as exc:
            return jsonify({"status": "error", "message": str(exc)}), 500

    @app.route("/api/ae/flex/sync", methods=["POST"])
    def ae_flex_sync():
        """Re-read every Flex install and register it in Cosmic Nix."""
        from ae_plugin_scanner import scan_ae_plugins
        from flex_integration import sync_flex_products
        try:
            out = sync_flex_products(force=True, clear_ignored=True)
            scan_ae_plugins(force=True)
            return jsonify({"status": "success", **out})
        except Exception as exc:
            return jsonify({"status": "error", "message": str(exc)}), 500

    @app.route("/api/ae/flex/bridge-event", methods=["POST"])
    def ae_flex_bridge_event():
        """Install/remove event pushed by the patched Flex Product Manager."""
        from ae_plugin_scanner import scan_ae_plugins
        from flex_integration import apply_bridge_event
        payload = request.get_json(silent=True) or {}
        try:
            out = apply_bridge_event(payload)
            scan_ae_plugins(force=True)
            return jsonify({"status": "success", **out})
        except Exception as exc:
            return jsonify({"status": "error", "message": str(exc)}), 500

    @app.route("/api/ae/flex/bridge", methods=["GET"])
    def ae_flex_bridge_ping():
        """Small, cheap endpoint the Flex side polls to prove Cosmic Nix is alive."""
        from flex_integration import get_flex_status, record_bridge_ping
        try:
            st = get_flex_status()
            record_bridge_ping()
            return jsonify({
                "status": "success",
                "service": "cosmic-nix",
                "reachable": True,
                "syncedCount": st.get("syncedCount", 0),
                "counts": st.get("counts", {}),
                "lastSync": st.get("lastSync", 0),
            })
        except Exception as exc:
            return jsonify({"status": "error", "reachable": False, "message": str(exc)}), 500

    # Anything Flex installed while the backend was offline is pulled in once on start.
    def _flex_startup_sync():
        try:
            from flex_integration import sync_flex_products
            sync_flex_products(force=True)
        except Exception:
            pass

    try:
        threading.Thread(target=_flex_startup_sync, name="flex-startup-sync", daemon=True).start()
    except Exception:
        pass
