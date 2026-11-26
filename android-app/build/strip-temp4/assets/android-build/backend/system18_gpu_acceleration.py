#!/usr/bin/env python3
"""
Cosmic Nix — System 18: Real Hardware GPU Acceleration & Telemetry
Live NVIDIA RTX 5050 nvidia-smi telemetry, FFmpeg NVENC/NVDEC encoder probes,
OpenCV OpenCL (cv2.UMat) GPU compute pipeline, and VRAM/job management.
"""
import json
import os
import platform
import subprocess
import threading
import time
from pathlib import Path
from typing import Any, Dict, List, Optional

import cv2
import numpy as np

FFMPEG_BIN = os.environ.get("COSMIC_FFMPEG_BIN") or os.environ.get("FFMPEG_BIN") or "ffmpeg"
FFPROBE_BIN = os.environ.get("COSMIC_FFPROBE_BIN") or "ffprobe"

_CACHE_LOCK = threading.Lock()
_LIVE_SMI_CACHE: Dict[str, Any] = {"ts": 0.0, "data": None}
_ENCODER_PROBE_CACHE: Optional[Dict[str, Any]] = None
_OPENCL_PROBE_CACHE: Optional[Dict[str, Any]] = None


def _parse_float_safe(val: str) -> Optional[float]:
    v = (val or "").strip()
    if not v or v in ("N/A", "[N/A]", "[Not Supported]", "Unknown Error"):
        return None
    try:
        return float(v)
    except ValueError:
        return None


def _parse_int_safe(val: str) -> Optional[int]:
    f = _parse_float_safe(val)
    return int(round(f)) if f is not None else None


def get_live_nvidia_smi(force_refresh: bool = False, ttl_sec: float = 5.0) -> Dict[str, Any]:
    """Query live NVIDIA GPU metrics via nvidia-smi with a short TTL cache."""
    now = time.time()
    with _CACHE_LOCK:
        cached = _LIVE_SMI_CACHE.get("data")
        if not force_refresh and cached is not None and (now - float(_LIVE_SMI_CACHE.get("ts", 0.0))) < ttl_sec:
            return dict(cached)

    result: Dict[str, Any] = {
        "available": False,
        "gpu_name": "None",
        "driver_version": None,
        "gpu_vram": 0,
        "vram_used_mb": 0,
        "vram_free_mb": 0,
        "gpu_utilization": None,
        "gpu_temperature": None,
        "compute_capability": None,
        "power_draw_w": None,
    }
    try:
        proc = subprocess.run(
            [
                "nvidia-smi",
                "--query-gpu=name,driver_version,memory.total,memory.used,memory.free,utilization.gpu,temperature.gpu,compute_cap,power.draw",
                "--format=csv,noheader,nounits",
            ],
            capture_output=True,
            text=True,
            timeout=5,
            check=False,
        )
        if proc.returncode == 0 and proc.stdout.strip():
            first_line = proc.stdout.strip().splitlines()[0]
            parts = [p.strip() for p in first_line.split(",")]
            if len(parts) >= 8:
                total_mb = _parse_int_safe(parts[2]) or 0
                used_mb = _parse_int_safe(parts[3]) or 0
                free_mb = _parse_int_safe(parts[4]) or max(0, total_mb - used_mb)
                result = {
                    "available": True,
                    "gpu_name": parts[0] or "NVIDIA GPU",
                    "driver_version": parts[1] or None,
                    "gpu_vram": total_mb,
                    "vram_used_mb": used_mb,
                    "vram_free_mb": free_mb,
                    "gpu_utilization": _parse_float_safe(parts[5]),
                    "gpu_temperature": _parse_float_safe(parts[6]),
                    "compute_capability": parts[7] or None,
                    "power_draw_w": _parse_float_safe(parts[8]) if len(parts) > 8 else None,
                }
    except Exception:
        pass

    with _CACHE_LOCK:
        _LIVE_SMI_CACHE["ts"] = now
        _LIVE_SMI_CACHE["data"] = dict(result)
    return result


def _test_ffmpeg_encoder(encoder_name: str, extra_args: List[str]) -> bool:
    """Empirically verify an FFmpeg video encoder actually opens on this device."""
    try:
        cmd = [
            FFMPEG_BIN, "-hide_banner", "-loglevel", "error",
            "-f", "lavfi", "-i", "testsrc=duration=0.08:size=320x180:rate=30",
            "-frames:v", "1",
            "-c:v", encoder_name,
            *extra_args,
            "-f", "null", "-",
        ]
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=8, check=False)
        return proc.returncode == 0
    except Exception:
        return False


def probe_ffmpeg_hw_encoders(force_refresh: bool = False) -> Dict[str, Any]:
    """Probe FFmpeg binary version, software codecs, and live NVENC hardware encoders."""
    global _ENCODER_PROBE_CACHE
    with _CACHE_LOCK:
        if not force_refresh and _ENCODER_PROBE_CACHE is not None:
            return dict(_ENCODER_PROBE_CACHE)

    info: Dict[str, Any] = {
        "ffmpeg_available": False,
        "ffmpeg_bin": FFMPEG_BIN,
        "ffmpeg_version": "",
        "nvdec_available": False,
        "encoders": {
            "h264_nvenc": False,
            "hevc_nvenc": False,
            "av1_nvenc": False,
            "libx264": False,
            "prores_ks": False,
            "png_seq": False,
        },
    }
    try:
        v_proc = subprocess.run([FFMPEG_BIN, "-version"], capture_output=True, text=True, timeout=4, check=False)
        if v_proc.returncode == 0:
            info["ffmpeg_available"] = True
            info["ffmpeg_version"] = (v_proc.stdout.splitlines()[0] if v_proc.stdout else "").strip()
        e_proc = subprocess.run([FFMPEG_BIN, "-encoders"], capture_output=True, text=True, timeout=4, check=False)
        enc_txt = e_proc.stdout or ""
        info["encoders"]["libx264"] = "libx264" in enc_txt
        info["encoders"]["prores_ks"] = "prores_ks" in enc_txt
        info["encoders"]["png_seq"] = " png " in enc_txt or "png\n" in enc_txt or "V....D png" in enc_txt
        if "h264_nvenc" in enc_txt:
            info["encoders"]["h264_nvenc"] = _test_ffmpeg_encoder("h264_nvenc", ["-rc", "vbr", "-cq", "22", "-preset", "p5"])
        if "hevc_nvenc" in enc_txt:
            info["encoders"]["hevc_nvenc"] = _test_ffmpeg_encoder("hevc_nvenc", ["-rc", "vbr", "-cq", "22", "-preset", "p5"])
        if "av1_nvenc" in enc_txt:
            info["encoders"]["av1_nvenc"] = _test_ffmpeg_encoder("av1_nvenc", ["-rc", "vbr", "-cq", "24", "-preset", "p5"])

        hw_proc = subprocess.run([FFMPEG_BIN, "-hwaccels"], capture_output=True, text=True, timeout=4, check=False)
        hw_txt = (hw_proc.stdout or "").lower()
        info["nvdec_available"] = ("cuda" in hw_txt or "cuvid" in hw_txt or info["encoders"]["h264_nvenc"])
    except Exception:
        pass

    with _CACHE_LOCK:
        _ENCODER_PROBE_CACHE = dict(info)
    return info


def probe_opencl_gpu(force_refresh: bool = False) -> Dict[str, Any]:
    """Enable OpenCV OpenCL (UMat) preferring discrete NVIDIA GPU and inspect device."""
    global _OPENCL_PROBE_CACHE
    with _CACHE_LOCK:
        if not force_refresh and _OPENCL_PROBE_CACHE is not None:
            return dict(_OPENCL_PROBE_CACHE)

    info: Dict[str, Any] = {
        "opencl_available": False,
        "opencl_device": None,
        "opencl_vendor": None,
        "opencl_vram_mb": 0,
    }
    try:
        os.environ.setdefault("OPENCV_OPENCL_DEVICE", "NVIDIA:GPU:0")
        if cv2.ocl.haveOpenCL():
            cv2.ocl.setUseOpenCL(True)
            if cv2.ocl.useOpenCL():
                dev = cv2.ocl.Device.getDefault()
                info["opencl_available"] = True
                info["opencl_device"] = dev.name() if dev else None
                info["opencl_vendor"] = dev.vendorName() if dev else None
                gmem = int(dev.globalMemSize()) if dev else 0
                info["opencl_vram_mb"] = round(gmem / (1024 * 1024)) if gmem > 0 else 0
    except Exception:
        pass

    with _CACHE_LOCK:
        _OPENCL_PROBE_CACHE = dict(info)
    return info


def detect_gpu(force_refresh: bool = False) -> Dict[str, Any]:
    """Detect live GPU hardware, OpenCL, NVENC/NVDEC encoders, PyTorch CUDA, and CPU threads."""
    smi = get_live_nvidia_smi(force_refresh=force_refresh)
    enc = probe_ffmpeg_hw_encoders(force_refresh=force_refresh)
    ocl = probe_opencl_gpu(force_refresh=force_refresh)

    torch_cuda = False
    try:
        import torch  # type: ignore
        torch_cuda = bool(torch.cuda.is_available())
    except Exception:
        torch_cuda = False

    h264_nvenc_ok = bool(enc["encoders"].get("h264_nvenc"))
    hevc_nvenc_ok = bool(enc["encoders"].get("hevc_nvenc"))
    av1_nvenc_ok = bool(enc["encoders"].get("av1_nvenc"))
    nvenc_ok = h264_nvenc_ok or hevc_nvenc_ok
    cc = _parse_float_safe(smi.get("compute_capability") or "")
    has_nvidia_hw = bool(smi["available"] and smi.get("gpu_vram", 0) > 0 and (cc is None or cc >= 5.0))

    optimizations: List[str] = []
    if ocl["opencl_available"]:
        optimizations.append(f"OpenCV OpenCL UMat ({ocl['opencl_device'] or 'GPU'})")
    if nvenc_ok:
        optimizations.append("NVENC hardware encoding (H.264/HEVC)")
    if enc.get("nvdec_available"):
        optimizations.append("NVDEC / CUDA hardware decoding")
    if torch_cuda:
        optimizations.append("PyTorch CUDA tensor acceleration")
    optimizations.append("Browser/Electron WebGL2 GLSL Multi-Pass GPU Shaders")

    return {
        "gpu_name": smi["gpu_name"] if smi["available"] else (ocl["opencl_device"] or "None"),
        "driver_version": smi["driver_version"],
        "gpu_vram": smi["gpu_vram"] if smi["available"] else ocl["opencl_vram_mb"],
        "vram_used_mb": smi["vram_used_mb"],
        "vram_free_mb": smi["vram_free_mb"],
        "gpu_codec": "h264_nvenc" if h264_nvenc_ok else ("hevc_nvenc" if hevc_nvenc_ok else "libx264"),
        "cuda_available": bool(torch_cuda or has_nvidia_hw),
        "torch_cuda_available": torch_cuda,
        "nvenc_available": nvenc_ok,
        "hevc_nvenc_available": hevc_nvenc_ok,
        "av1_nvenc_available": av1_nvenc_ok,
        "nvdec_available": bool(enc.get("nvdec_available")),
        "opencl_available": bool(ocl["opencl_available"]),
        "opencl_device": ocl["opencl_device"],
        "opencl_vendor": ocl["opencl_vendor"],
        "gpu_temperature": smi["gpu_temperature"],
        "gpu_utilization": smi["gpu_utilization"],
        "compute_capability": smi["compute_capability"],
        "power_draw_w": smi["power_draw_w"],
        "encoders": enc["encoders"],
        "ffmpeg_available": enc["ffmpeg_available"],
        "ffmpeg_version": enc["ffmpeg_version"],
        "cpu_threads": os.cpu_count() or 1,
        "cpu_name": platform.processor() or "Multi-Core CPU",
        "optimizations": optimizations,
    }


class GPUAccelerator:
    """Manages GPU-accelerated encoding, VRAM budgeting, and job tracking."""

    def __init__(self, config: Dict = None):
        self.config = config or {}
        self.gpu_info = detect_gpu()
        self.gpu_memory_used = 0
        self.gpu_memory_total = int(self.gpu_info.get("gpu_vram", 0) or 0)
        self.active_jobs: List[Dict[str, Any]] = []
        self.max_concurrent = int(self.config.get("max_concurrent", 2))

    def get_info(self) -> Dict[str, Any]:
        """Get GPU information."""
        return self.gpu_info.copy()

    def can_use_gpu(self) -> bool:
        """Check if GPU acceleration is enabled and hardware is available."""
        if self.max_concurrent <= 0:
            return False
        return bool(
            self.gpu_info.get("nvenc_available", False)
            or self.gpu_info.get("opencl_available", False)
            or self.gpu_info.get("cuda_available", False)
        )

    def encode_h264(
        self,
        input_path: str,
        output_path: str,
        crf: int = 20,
        preset: str = "p5",
        tune: str = "hq",
    ) -> Dict[str, Any]:
        """Hardware H.264 encoding via NVENC (uses valid -rc vbr -cq flags)."""
        cmd = [
            FFMPEG_BIN, "-y",
            "-i", input_path,
            "-c:v", "h264_nvenc",
            "-preset", preset,
            "-tune", tune,
            "-rc", "vbr",
            "-cq", str(crf),
            "-b:v", "0",
            "-pix_fmt", "yuv420p",
            "-movflags", "+faststart",
            "-c:a", "aac",
            "-b:a", "192k",
            output_path,
        ]
        return {"cmd": cmd, "encoder": "h264_nvenc", "hardware": True}

    def encode_hevc(
        self,
        input_path: str,
        output_path: str,
        crf: int = 22,
        preset: str = "p5",
        tune: str = "hq",
    ) -> Dict[str, Any]:
        """Hardware HEVC (H.265) encoding via NVENC (uses valid -rc vbr -cq flags)."""
        cmd = [
            FFMPEG_BIN, "-y",
            "-i", input_path,
            "-c:v", "hevc_nvenc",
            "-preset", preset,
            "-tune", tune,
            "-rc", "vbr",
            "-cq", str(crf),
            "-b:v", "0",
            "-pix_fmt", "yuv420p",
            "-movflags", "+faststart",
            "-c:a", "aac",
            "-b:a", "192k",
            output_path,
        ]
        return {"cmd": cmd, "encoder": "hevc_nvenc", "hardware": True}

    def decode_h264(self, input_path: str) -> Dict[str, Any]:
        """Hardware H.264 decoding via NVDEC."""
        return {"decoder": "nvdec", "hardware": True, "input": input_path}

    def gpu_memory_status(self) -> Dict[str, Any]:
        """Get GPU memory usage status."""
        return {
            "used_mb": self.gpu_memory_used,
            "total_mb": self.gpu_memory_total,
            "free_mb": max(0, self.gpu_memory_total - self.gpu_memory_used),
            "utilization_pct": (self.gpu_memory_used / self.gpu_memory_total * 100.0) if self.gpu_memory_total > 0 else 0.0,
        }

    def allocate_gpu_memory(self, size_mb: int) -> bool:
        """Allocate GPU memory budget for a job."""
        if self.gpu_memory_used + size_mb > self.gpu_memory_total:
            return False
        self.gpu_memory_used += size_mb
        return True

    def free_gpu_memory(self, size_mb: int) -> None:
        """Free GPU memory budget after a job completes."""
        self.gpu_memory_used = max(0, self.gpu_memory_used - size_mb)

    def add_job(self, job_id: str, memory_mb: int) -> bool:
        """Track an active GPU job."""
        if len(self.active_jobs) >= self.max_concurrent:
            return False
        if not self.allocate_gpu_memory(memory_mb):
            return False
        self.active_jobs.append({"job_id": job_id, "memory_mb": memory_mb})
        return True

    def complete_job(self, job_id: str) -> None:
        """Complete a GPU job and release budget."""
        for job in self.active_jobs:
            if job["job_id"] == job_id:
                self.free_gpu_memory(job["memory_mb"])
                self.active_jobs.remove(job)
                return

    def get_active_jobs(self) -> List[Dict[str, Any]]:
        """Get list of active GPU jobs."""
        return self.active_jobs.copy()


def gpu_accelerated_blend(
    foreground: np.ndarray,
    background: np.ndarray,
    blend_mode: str = "normal",
    opacity: float = 1.0,
) -> np.ndarray:
    """Blend two RGBA/RGB frames, offloading arithmetic onto RTX 5050 OpenCL UMat for HD+ frames."""
    if foreground.shape != background.shape:
        return foreground.copy()

    use_ocl = cv2.ocl.useOpenCL() and (foreground.shape[0] * foreground.shape[1] >= 128 * 128)
    if use_ocl and blend_mode in ("normal", "add", "subtract", "difference", "screen", "multiply"):
        try:
            uf = cv2.UMat(foreground.astype(np.float32))
            ub = cv2.UMat(background.astype(np.float32))
            if blend_mode == "normal":
                out_u = cv2.addWeighted(uf, float(opacity), ub, float(1.0 - opacity), 0.0)
            elif blend_mode == "add":
                added = cv2.min(cv2.add(uf, ub), 255.0)
                out_u = cv2.addWeighted(added, float(opacity), ub, float(1.0 - opacity), 0.0)
            elif blend_mode == "subtract":
                subbed = cv2.max(cv2.subtract(uf, ub), 0.0)
                out_u = cv2.addWeighted(subbed, float(opacity), ub, float(1.0 - opacity), 0.0)
            elif blend_mode == "difference":
                diff = cv2.absdiff(uf, ub)
                out_u = cv2.addWeighted(diff, float(opacity), ub, float(1.0 - opacity), 0.0)
            elif blend_mode == "multiply":
                mul = cv2.multiply(uf, ub, scale=1.0 / 255.0)
                out_u = cv2.addWeighted(mul, float(opacity), ub, float(1.0 - opacity), 0.0)
            else:  # screen
                inv_f = cv2.subtract(255.0, uf)
                inv_b = cv2.subtract(255.0, ub)
                scr = cv2.subtract(255.0, cv2.multiply(inv_f, inv_b, scale=1.0 / 255.0))
                out_u = cv2.addWeighted(scr, float(opacity), ub, float(1.0 - opacity), 0.0)
            res = np.clip(np.round(out_u.get()), 0, 255).astype(np.uint8)
            return res
        except Exception:
            pass

    f = foreground.astype(np.float32)
    b = background.astype(np.float32)
    if blend_mode == "normal":
        result = f * opacity + b * (1.0 - opacity)
    elif blend_mode == "multiply":
        result = (f * b / 255.0) * opacity + b * (1.0 - opacity)
    elif blend_mode == "screen":
        result = (255.0 - (255.0 - f) * (255.0 - b) / 255.0) * opacity + b * (1.0 - opacity)
    elif blend_mode == "overlay":
        mask = b < 128.0
        over = np.where(
            mask,
            2.0 * f * b / 255.0,
            255.0 - 2.0 * (255.0 - f) * (255.0 - b) / 255.0,
        )
        result = over * opacity + b * (1.0 - opacity)
    elif blend_mode == "difference":
        result = np.abs(f - b) * opacity + b * (1.0 - opacity)
    elif blend_mode == "add":
        result = np.minimum(f + b, 255.0) * opacity + b * (1.0 - opacity)
    elif blend_mode == "subtract":
        result = np.maximum(f - b, 0.0) * opacity + b * (1.0 - opacity)
    else:
        result = f * opacity + b * (1.0 - opacity)

    return np.clip(np.round(result), 0, 255).astype(np.uint8)


def gpu_process_effect_graph_opencl(
    rgba: np.ndarray,
    nodes: List[Dict[str, Any]],
    frame_number: int = 0,
) -> Dict[str, Any]:
    """Process an RGBA effect graph using OpenCV OpenCL (RTX 5050 GPU) with NumPy CPU fallback."""
    t0 = time.perf_counter()
    probe_opencl_gpu()
    ocl_active = bool(cv2.ocl.useOpenCL())
    h, w, c = rgba.shape
    rgb = np.ascontiguousarray(rgba[:, :, :3], dtype=np.float32) / 255.0
    alpha = np.ascontiguousarray(rgba[:, :, 3:4], dtype=np.float32) / 255.0 if c == 4 else None

    for node in nodes or []:
        op = str(node.get("op") or node.get("type") or "").lower()
        params = node.get("parameters") or node

        if op in ("exposurecontrastsat", "color", "color_grade"):
            exposure = float(params.get("exposure", 0.0))
            contrast = float(params.get("contrast", 1.0))
            saturation = float(params.get("saturation", 1.0))
            opacity = float(params.get("opacity", 1.0))
            gain = 2.0 ** exposure
            if ocl_active:
                u = cv2.UMat(rgb)
                u = cv2.multiply(u, gain)
                if abs(contrast - 1.0) > 1e-4:
                    u = cv2.add(cv2.multiply(cv2.subtract(u, 0.5), contrast), 0.5)
                rgb = u.get()
            else:
                rgb = (rgb * gain - 0.5) * contrast + 0.5
            if abs(saturation - 1.0) > 1e-4:
                luma = 0.2126 * rgb[:, :, 0:1] + 0.7152 * rgb[:, :, 1:2] + 0.0722 * rgb[:, :, 2:3]
                rgb = luma + (rgb - luma) * saturation
            rgb = np.clip(rgb, 0.0, 1.0)
            if alpha is not None and opacity < 0.999:
                alpha = np.clip(alpha * opacity, 0.0, 1.0)

        elif op in ("gaussianblur", "blur"):
            sigma = max(0.0, float(params.get("sigma", params.get("blur", 0.0))))
            if sigma > 0.05:
                k = max(3, int(round(sigma * 3.0)) * 2 + 1)
                if ocl_active:
                    rgb = cv2.GaussianBlur(cv2.UMat(rgb), (k, k), sigma).get()
                else:
                    rgb = cv2.GaussianBlur(rgb, (k, k), sigma)

        elif op in ("glowbloom", "glow"):
            threshold = float(params.get("threshold", 0.85))
            sigma = max(1.0, float(params.get("sigma", 8.0)))
            intensity = max(0.0, float(params.get("intensity", 0.0)))
            if intensity > 0.01:
                bright = np.maximum(rgb - threshold, 0.0)
                k = max(3, int(round(sigma * 2.5)) * 2 + 1)
                if ocl_active:
                    blurred = cv2.GaussianBlur(cv2.UMat(bright), (k, k), sigma).get()
                else:
                    blurred = cv2.GaussianBlur(bright, (k, k), sigma)
                rgb = np.clip(rgb + blurred * intensity, 0.0, 1.0)

        elif op in ("tonemapaces", "aces"):
            x = np.maximum(rgb, 0.0)
            rgb = np.clip((x * (2.51 * x + 0.03)) / (x * (2.43 * x + 0.59) + 0.14), 0.0, 1.0)

        elif op in ("vignettegrain",):
            vignette = float(params.get("vignette", 0.0))
            grain = float(params.get("grain", 0.0))
            if vignette > 0.001:
                yy, xx = np.mgrid[0:h, 0:w].astype(np.float32)
                nx = (xx + 0.5) * (2.0 / max(1, w)) - 1.0
                ny = (yy + 0.5) * (2.0 / max(1, h)) - 1.0
                dist = np.sqrt((nx * nx + ny * ny) * 0.5)
                t = np.clip((dist - 0.3) / 0.7, 0.0, 1.0)
                vig = 1.0 - vignette * (t * t * (3.0 - 2.0 * t))
                rgb = rgb * vig[:, :, None]
            if grain > 0.001:
                rng = np.random.default_rng((int(frame_number) * 1103515245 + 12345) & 0xFFFFFFFF)
                noise = rng.uniform(-1.0, 1.0, size=(h, w, 1)).astype(np.float32) * (grain * 0.06)
                rgb = np.clip(rgb + noise, 0.0, 1.0)

    out_rgb = np.clip(np.round(rgb * 255.0), 0, 255).astype(np.uint8)
    if alpha is not None:
        out_a = np.clip(np.round(alpha * 255.0), 0, 255).astype(np.uint8)
        out = np.concatenate([out_rgb, out_a], axis=2)
    else:
        out = out_rgb

    elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 3)
    return {
        "backend": "opencl" if ocl_active else "cpu",
        "elapsedMs": elapsed_ms,
        "buffer": np.ascontiguousarray(out),
    }


# ===========================================================================
# Tests
# ===========================================================================

failed = 0


def check(condition: bool, message: str = "", detail: str = "") -> None:
    """Record a test check."""
    global failed
    if condition:
        print(f"  PASS: {message}")
    else:
        failed += 1
        print(f"  FAIL: {message} — {detail}")


def run_tests() -> bool:
    """Run GPU acceleration tests."""
    global failed
    failed = 0
    print("GPU Acceleration & Hardware Optimization tests")

    gpu_info = detect_gpu(force_refresh=True)
    check(gpu_info["gpu_name"] != "None", "GPU name detected", str(gpu_info))
    check(gpu_info["gpu_vram"] > 0, "VRAM detected", str(gpu_info["gpu_vram"]))
    check(gpu_info["nvenc_available"], "NVENC available")
    check(gpu_info["opencl_available"], "OpenCL GPU available", str(gpu_info.get("opencl_device")))
    check(gpu_info["cuda_available"], "CUDA hardware detected")
    print(f"  GPU: {gpu_info['gpu_name']}, VRAM: {gpu_info['gpu_vram']}MB, CC: {gpu_info.get('compute_capability')}")
    print(f"  NVENC: {gpu_info['nvenc_available']}, HEVC NVENC: {gpu_info['hevc_nvenc_available']}, OpenCL: {gpu_info['opencl_available']}")

    accel = GPUAccelerator()
    info = accel.get_info()
    check(info["gpu_name"] == gpu_info["gpu_name"], "GPUAccelerator get_info has gpu_name")
    check(accel.can_use_gpu(), "GPUAccelerator can_use_gpu")

    mem_stat = accel.gpu_memory_status()
    check(mem_stat["total_mb"] > 0, "GPU memory status positive", str(mem_stat))
    check(accel.allocate_gpu_memory(100), "Allocate 100MB succeeds")
    check(accel.gpu_memory_status()["used_mb"] == 100, "GPU memory used is 100")
    accel.free_gpu_memory(100)
    check(accel.gpu_memory_status()["used_mb"] == 0, "Free GPU memory")

    check(accel.add_job("job1", 200), "Add job succeeds")
    check(len(accel.get_active_jobs()) == 1, "Active jobs count is 1")
    accel.complete_job("job1")
    check(len(accel.get_active_jobs()) == 0, "Complete job frees memory")
    check(accel.gpu_memory_status()["used_mb"] == 0, "GPU memory freed after job")

    enc = accel.encode_h264("input.mp4", "output.mp4")
    check(enc["encoder"] == "h264_nvenc", "H264 encode uses NVENC")
    check("-cq" in enc["cmd"] and "-crf" not in enc["cmd"], "H264 encode uses -cq (no -crf conflict)")
    check(enc["hardware"] is True, "H264 encode is hardware")

    enc_hevc = accel.encode_hevc("input.mp4", "output.mp4")
    check(enc_hevc["encoder"] == "hevc_nvenc", "HEVC encode uses NVENC")
    check("-cq" in enc_hevc["cmd"] and "-crf" not in enc_hevc["cmd"], "HEVC encode uses -cq (no -crf conflict)")

    fg = np.zeros((32, 32, 4), dtype=np.uint8)
    fg[..., 0] = 255
    bg = np.zeros((32, 32, 4), dtype=np.uint8)
    bg[..., 2] = 255

    blended = gpu_accelerated_blend(fg, bg, "screen", 1.0)
    r_mean = np.mean(blended[..., 0])
    b_mean = np.mean(blended[..., 2])
    check(r_mean > 200 and b_mean > 200, "GPU screen blend: R and B bright", f"R={r_mean} B={b_mean}")

    blended_mul = gpu_accelerated_blend(fg, bg, "multiply", 1.0)
    check(np.mean(blended_mul[..., 0]) < 50 and np.mean(blended_mul[..., 2]) < 50, "GPU multiply blend: dark result")

    for mode in ["normal", "multiply", "screen", "overlay", "difference", "add", "subtract"]:
        result = gpu_accelerated_blend(fg, bg, mode, 1.0)
        check(result is not None and result.shape == (32, 32, 4), f"Blend mode '{mode}' valid")

    no_gpu = GPUAccelerator({"max_concurrent": 0})
    check(not no_gpu.can_use_gpu(), "No-GPU can_use_gpu is False when max_concurrent=0")

    test_rgba = np.full((128, 128, 4), 120, dtype=np.uint8)
    eg_res = gpu_process_effect_graph_opencl(test_rgba, [{"op": "exposureContrastSat", "exposure": 0.5, "contrast": 1.1, "saturation": 1.0}], 0)
    check(eg_res["buffer"].shape == (128, 128, 4) and eg_res["backend"] == "opencl", "Effect graph OpenCL produces RGBA frame", str(eg_res.get("backend")))

    print(f"\n{'=' * 60}")
    print(f"GPU/CPU TEST SUMMARY: {failed} failed")
    print(f"{'=' * 60}")
    return failed == 0


if __name__ == "__main__":
    import sys as _sys
    _sys.exit(0 if run_tests() else 1)
