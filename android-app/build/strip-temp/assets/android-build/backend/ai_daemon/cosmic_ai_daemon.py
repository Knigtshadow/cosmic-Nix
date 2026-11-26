#!/usr/bin/env python3
"""Cosmic Nix AI daemon.

A ZeroMQ REP service that runs GPU-accelerated video-frame AI tasks for the
editor. It binds to loopback only and serves one request at a time.

Wire protocol
-------------
Request  : multipart message ``[header_json, frame_bytes?]``
Response : multipart message ``[header_json, frame_bytes?]``

Request header fields
    task      "ping" | "status" | "super_resolution" | "denoise" |
              "roto_mask" | "depth_map" | "shot_detect" | "optical_flow" |
              "transcribe" | "audio_separate"
    id        optional opaque value echoed back in the response
    width, height, channels   frame geometry (channels is 3 = RGB or 4 = RGBA)
    ...       task specific parameters, see below

``frame_bytes`` is tightly packed, row-major, 8-bit interleaved pixels
(``width * height * channels`` bytes). Two-frame tasks (``shot_detect`` in
frame-pair mode and ``optical_flow``) accept a second frame part. A request
without a payload is a plain single-part JSON message, which is enough for
``ping``, ``status``, ``transcribe``, ``audio_separate``, and file-based
``shot_detect``.

Response header fields
    status    "success" | "error"
    message   human readable description
    task, id  echoed from the request
    width, height, channels, elapsed_ms, device, ...   task specific details

Tasks
    super_resolution  scale (2-4, default 2), sharpen (0-2, default 0.35),
                      tile (default 256). Uses a TorchScript model named
                      ``sr_x<scale>.pt`` from the models directory when present
                      (tiled inference, input/output RGB in [0, 1]); otherwise
                      falls back to bicubic resampling plus unsharp masking.
    denoise           strength (1-30, default 5): non-local-means on RGB, alpha
                      is passed through untouched.
    roto_mask         softness (0-24, default 3.0), rx/ry margin fractions.
                      Uses ``roto_seg.pt`` when present, else OpenCV GrabCut.
    depth_map         Uses ``depth_midas.pt`` when present, else PyTorch
                      structural gradient + contrast + vertical perspective.
    shot_detect       media_path (or 2 frames), threshold (0.02-2.0, default 0.35),
                      max_frames, sample_step.
    optical_flow      2 frames; dense Farneback flow encoded as RGBA.
    transcribe        audio_path/media_path, language; energy VAD speech segments.
    audio_separate    audio_path/media_path, output_dir; STFT HPSS stem split.
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import re
import shutil
import signal
import subprocess
import sys
import tempfile
import threading
import time
import wave
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

import cv2
import numpy as np
import torch
import torch.nn.functional as F
import zmq

LOG = logging.getLogger("cosmic.ai")

DEFAULT_ENDPOINT = "tcp://127.0.0.1:5555"
DEFAULT_MAX_FRAME_BYTES = 256 * 1024 * 1024  # 8K RGBA is ~133 MB
MAX_DIMENSION = 16384
POLL_INTERVAL_MS = 250


class RequestError(Exception):
    """A client mistake; reported back to the caller without a stack trace."""


@dataclass
class Config:
    endpoint: str = DEFAULT_ENDPOINT
    device: str = "auto"  # auto | cuda | cpu
    device_index: int = 0
    models_dir: Path = Path(__file__).resolve().parent.parent / "models"
    max_frame_bytes: int = DEFAULT_MAX_FRAME_BYTES
    fp16: bool = True
    warmup: bool = True
    cv_threads: int = 0  # 0 = OpenCV default

    def __post_init__(self) -> None:
        self.models_dir = Path(self.models_dir)


# --------------------------------------------------------------------------
# Frame <-> tensor helpers
# --------------------------------------------------------------------------
def decode_frame(header: Dict[str, Any], payload: Optional[memoryview], max_bytes: int) -> np.ndarray:
    """Validates the header against the payload and returns an (H, W, C) uint8 copy."""
    if payload is None:
        raise RequestError("this task requires a frame payload (second message part)")
    try:
        width = int(header["width"])
        height = int(header["height"])
        channels = int(header.get("channels", 4))
    except (KeyError, TypeError, ValueError) as exc:
        raise RequestError("header needs integer 'width' and 'height' (and optional 'channels')") from exc
    if channels not in (3, 4):
        raise RequestError("channels must be 3 (RGB) or 4 (RGBA)")
    if not (1 <= width <= MAX_DIMENSION and 1 <= height <= MAX_DIMENSION):
        raise RequestError(f"width/height must be within 1..{MAX_DIMENSION}")
    expected = width * height * channels
    if expected > max_bytes:
        raise RequestError(f"frame of {expected} bytes exceeds the {max_bytes} byte limit")
    if len(payload) != expected:
        raise RequestError(f"payload is {len(payload)} bytes but {width}x{height}x{channels} needs {expected}")
    # frombuffer is read-only and tied to the ZMQ frame; copy so torch/cv2 may own it.
    return np.frombuffer(payload, dtype=np.uint8).reshape(height, width, channels).copy()


def to_tensor(frame: np.ndarray, device: torch.device) -> torch.Tensor:
    """(H, W, C) uint8 -> (1, C, H, W) float32 in [0, 1] on `device`."""
    tensor = torch.from_numpy(frame).to(device)
    return tensor.permute(2, 0, 1).unsqueeze(0).float().div_(255.0)


def to_frame(tensor: torch.Tensor) -> np.ndarray:
    """(1, C, H, W) float in [0, 1] -> contiguous (H, W, C) uint8 numpy array."""
    out = tensor.squeeze(0).float().clamp_(0.0, 1.0).mul_(255.0).round_().to(torch.uint8)
    return np.ascontiguousarray(out.permute(1, 2, 0).cpu().numpy())


def gaussian_kernel_1d(sigma: float, device: torch.device, dtype: torch.dtype) -> torch.Tensor:
    radius = max(1, int(round(3.0 * sigma)))
    x = torch.arange(-radius, radius + 1, device=device, dtype=dtype)
    k = torch.exp(-(x * x) / (2.0 * sigma * sigma))
    return k / k.sum()


def gaussian_blur(x: torch.Tensor, sigma: float) -> torch.Tensor:
    """Separable Gaussian blur with edge-replicate padding on an NCHW tensor."""
    k = gaussian_kernel_1d(sigma, x.device, x.dtype)
    radius = (k.numel() - 1) // 2
    channels = x.shape[1]
    kh = k.view(1, 1, 1, -1).repeat(channels, 1, 1, 1)
    kv = k.view(1, 1, -1, 1).repeat(channels, 1, 1, 1)
    x = F.conv2d(F.pad(x, (radius, radius, 0, 0), mode="replicate"), kh, groups=channels)
    return F.conv2d(F.pad(x, (0, 0, radius, radius), mode="replicate"), kv, groups=channels)


def unsharp_mask(x: torch.Tensor, amount: float, sigma: float = 1.0) -> torch.Tensor:
    if amount <= 0.0:
        return x
    return (x + amount * (x - gaussian_blur(x, sigma))).clamp_(0.0, 1.0)


# --------------------------------------------------------------------------
# AI engine
# --------------------------------------------------------------------------
class AIEngine:
    def __init__(self, config: Config) -> None:
        self.config = config
        self.device = self._select_device(config)
        self.use_half = bool(config.fp16 and self.device.type == "cuda")
        self._models: Dict[str, Optional[torch.jit.ScriptModule]] = {}
        self.started = time.time()
        self.counters: Dict[str, int] = {}
        self.opencl_available = False
        self.opencl_device_name: Optional[str] = None
        self.opencl_vram_mb = 0
        if config.device != "cpu" and cv2.ocl.haveOpenCL():
            try:
                cv2.ocl.setUseOpenCL(True)
                if cv2.ocl.useOpenCL():
                    dev = cv2.ocl.Device.getDefault()
                    self.opencl_available = True
                    self.opencl_device_name = dev.name() if dev else "OpenCL GPU"
                    gmem = int(dev.globalMemSize()) if dev else 0
                    self.opencl_vram_mb = round(gmem / (1024 * 1024)) if gmem > 0 else 0
            except Exception:
                self.opencl_available = False
        if self.device.type == "cuda":
            self.effective_device = f"cuda:{self.device.index or 0}"
        elif self.opencl_available:
            self.effective_device = f"opencl:{self.opencl_device_name or 'GPU'}"
        else:
            self.effective_device = "cpu"
        if config.cv_threads > 0:
            cv2.setNumThreads(config.cv_threads)
        if config.warmup:
            self._warmup()

    @staticmethod
    def _select_device(config: Config) -> torch.device:
        if config.device == "cpu":
            return torch.device("cpu")
        if torch.cuda.is_available():
            if config.device_index >= torch.cuda.device_count():
                raise SystemExit(f"CUDA device index {config.device_index} not found")
            return torch.device("cuda", config.device_index)
        if config.device == "cuda":
            raise SystemExit("--device cuda requested but CUDA is not available")
        return torch.device("cpu")

    def _warmup(self) -> None:
        """Creates CUDA / OpenCL contexts before the first real frame."""
        started = time.perf_counter()
        probe = torch.rand(1, 3, 64, 64, device=self.device)
        unsharp_mask(F.interpolate(probe, scale_factor=2, mode="bicubic", align_corners=False), 0.3)
        if self.device.type == "cuda":
            torch.cuda.synchronize(self.device)
        if self.opencl_available:
            try:
                u_probe = cv2.UMat(np.zeros((64, 64, 3), dtype=np.uint8))
                cv2.GaussianBlur(u_probe, (5, 5), 1.0).get()
            except Exception:
                pass
        LOG.info("warm-up finished in %.0f ms (effective=%s)", (time.perf_counter() - started) * 1000.0, self.effective_device)

    # -- request dispatch ---------------------------------------------------
    def handle(
        self,
        header: Dict[str, Any],
        payload: Optional[memoryview],
        payload2: Optional[memoryview] = None,
    ) -> Tuple[Dict[str, Any], Optional[np.ndarray]]:
        task = header.get("task")
        if not isinstance(task, str):
            raise RequestError("header needs a string 'task'")
        started = time.perf_counter()

        if task == "ping":
            response, frame = {"message": "pong"}, None
        elif task == "status":
            response, frame = self.status(), None
        elif task == "list_models":
            response, frame = self.list_models(), None
        elif task == "super_resolution":
            response, frame = self.super_resolution(header, payload)
        elif task == "denoise":
            response, frame = self.denoise(header, payload)
        elif task == "roto_mask":
            response, frame = self.roto_mask(header, payload)
        elif task == "depth_map":
            response, frame = self.depth_map(header, payload)
        elif task == "shot_detect":
            response, frame = self.shot_detect(header, payload, payload2)
        elif task == "optical_flow":
            response, frame = self.optical_flow(header, payload, payload2)
        elif task == "transcribe":
            response, frame = self.transcribe(header)
        elif task == "audio_separate":
            response, frame = self.audio_separate(header)
        else:
            raise RequestError(f"unknown task '{task}'")

        self.counters[task] = self.counters.get(task, 0) + 1
        response["elapsed_ms"] = round((time.perf_counter() - started) * 1000.0, 3)
        return response, frame

    # -- tasks --------------------------------------------------------------
    def status(self) -> Dict[str, Any]:
        info: Dict[str, Any] = {
            "message": "ok",
            "device": str(self.device),
            "effective_device": self.effective_device,
            "opencl_available": self.opencl_available,
            "opencl_device": self.opencl_device_name,
            "opencl_vram_mb": self.opencl_vram_mb,
            "cpu_threads": os.cpu_count() or 1,
            "torch": torch.__version__,
            "cuda_available": torch.cuda.is_available(),
            "fp16": self.use_half,
            "uptime_s": round(time.time() - self.started, 1),
            "requests": dict(self.counters),
            "models_dir": str(self.config.models_dir),
            "models_loaded": sorted(name for name, mod in self._models.items() if mod is not None),
        }
        if self.device.type == "cuda":
            free, total = torch.cuda.mem_get_info(self.device)
            info.update(
                gpu_name=torch.cuda.get_device_name(self.device),
                gpu_memory_free=int(free),
                gpu_memory_total=int(total),
            )
        return info

    def list_models(self) -> Dict[str, Any]:
        """Inventories known model slots in models_dir and reports load status."""
        expected = {
            "sr_x2": "sr_x2.pt",
            "sr_x3": "sr_x3.pt",
            "sr_x4": "sr_x4.pt",
            "roto_seg": "roto_seg.pt",
            "depth_midas": "depth_midas.pt",
        }
        slots: List[Dict[str, Any]] = []
        for key, filename in expected.items():
            p = self.config.models_dir / filename
            present = p.is_file()
            slots.append({
                "key": key,
                "filename": filename,
                "present": present,
                "loaded": self._models.get(key) is not None,
                "size_bytes": p.stat().st_size if present else 0,
            })
        return {
            "message": "model inventory",
            "models_dir": str(self.config.models_dir),
            "models": slots,
        }

    def _load_named_model(self, key: str, filename: str, override: Optional[str] = None) -> Optional[torch.jit.ScriptModule]:
        """Loads and caches a TorchScript model from models_dir, enforcing path confinement."""
        if override is None and key in self._models:
            return self._models[key]
        path = Path(override) if override else self.config.models_dir / filename
        # Only load models from the configured directory: TorchScript archives can execute arbitrary code.
        resolved = path.resolve()
        if override and self.config.models_dir.resolve() not in resolved.parents:
            raise RequestError("model path must live inside the daemon's models directory")
        if not resolved.is_file():
            if override:
                raise RequestError(f"model file not found: {path}")
            self._models[key] = None
            return None
        LOG.info("loading model %s (%s)", key, resolved)
        model = torch.jit.load(str(resolved), map_location=self.device).eval()
        if self.use_half:
            model = model.half()
        if override is None:
            self._models[key] = model
        return model

    def _load_model(self, scale: int, override: Optional[str]) -> Optional[torch.jit.ScriptModule]:
        return self._load_named_model(f"sr_x{scale}", f"sr_x{scale}.pt", override)

    def super_resolution(self, header: Dict[str, Any], payload: Optional[memoryview]) -> Tuple[Dict[str, Any], np.ndarray]:
        frame = decode_frame(header, payload, self.config.max_frame_bytes)
        height, width, channels = frame.shape
        scale = _int_param(header, "scale", 2, 2, 4)
        sharpen = _float_param(header, "sharpen", 0.35, 0.0, 2.0)
        tile = _int_param(header, "tile", 256, 32, 2048)
        if width * height * scale * scale * channels > self.config.max_frame_bytes:
            raise RequestError("upscaled frame would exceed the configured size limit")

        model = self._load_model(scale, header.get("model"))
        device_used = str(self.device)
        if model is None and self.device.type != "cuda" and self.opencl_available:
            method = "opencl-bicubic+unsharp"
            device_used = self.effective_device
            u_rgb = cv2.UMat(np.ascontiguousarray(frame[:, :, :3]))
            up_u = cv2.resize(u_rgb, (width * scale, height * scale), interpolation=cv2.INTER_CUBIC)
            if sharpen > 0.0:
                blur_u = cv2.GaussianBlur(up_u, (5, 5), 1.0)
                up_u = cv2.addWeighted(up_u, 1.0 + sharpen, blur_u, -sharpen, 0.0)
            rgb_out = up_u.get()
            if channels == 4:
                u_a = cv2.UMat(np.ascontiguousarray(frame[:, :, 3:4]))
                alpha_out = cv2.resize(u_a, (width * scale, height * scale), interpolation=cv2.INTER_LINEAR).get()
                result = np.ascontiguousarray(np.dstack([rgb_out, alpha_out]))
            else:
                result = np.ascontiguousarray(rgb_out)
        else:
            rgb = to_tensor(frame[:, :, :3], self.device)
            with torch.inference_mode():
                if model is not None:
                    method = f"model:sr_x{scale}"
                    out_rgb = self._run_model_tiled(model, rgb, scale, tile)
                else:
                    method = "bicubic+unsharp"
                    out_rgb = F.interpolate(rgb, scale_factor=scale, mode="bicubic", align_corners=False)
                out_rgb = unsharp_mask(out_rgb.float(), sharpen)
                if channels == 4:
                    alpha = to_tensor(frame[:, :, 3:4], self.device)
                    out_alpha = F.interpolate(alpha, scale_factor=scale, mode="bilinear", align_corners=False)
                    out = torch.cat([out_rgb, out_alpha], dim=1)
                else:
                    out = out_rgb
                result = to_frame(out)

        response = {
            "message": "frame upscaled",
            "method": method,
            "scale": scale,
            "device": device_used,
            "width": result.shape[1],
            "height": result.shape[0],
            "channels": channels,
        }
        return response, result

    def _run_model_tiled(self, model: torch.jit.ScriptModule, x: torch.Tensor, scale: int, tile: int) -> torch.Tensor:
        """Runs the model over overlapping tiles, halving the tile size on CUDA OOM."""
        while True:
            try:
                return _tiled_forward(model, x.half() if self.use_half else x, scale, tile, overlap=16).float()
            except torch.cuda.OutOfMemoryError:
                torch.cuda.empty_cache()
                if tile <= 64:
                    raise RequestError("GPU out of memory even with 64 px tiles")
                tile //= 2
                LOG.warning("CUDA out of memory, retrying with %d px tiles", tile)

    def denoise(self, header: Dict[str, Any], payload: Optional[memoryview]) -> Tuple[Dict[str, Any], np.ndarray]:
        frame = decode_frame(header, payload, self.config.max_frame_bytes)
        height, width, channels = frame.shape
        strength = _float_param(header, "strength", 5.0, 1.0, 30.0)
        src_rgb = np.ascontiguousarray(frame[:, :, :3])
        if self.opencl_available:
            bgr = cv2.cvtColor(cv2.UMat(src_rgb), cv2.COLOR_RGB2BGR).get()
            cleaned = cv2.fastNlMeansDenoisingColored(bgr, None, strength, strength, 7, 21)
            rgb = cv2.cvtColor(cv2.UMat(cleaned), cv2.COLOR_BGR2RGB).get()
        else:
            bgr = cv2.cvtColor(src_rgb, cv2.COLOR_RGB2BGR)
            cleaned = cv2.fastNlMeansDenoisingColored(bgr, None, strength, strength, 7, 21)
            rgb = cv2.cvtColor(cleaned, cv2.COLOR_BGR2RGB)
        result = rgb if channels == 3 else np.dstack([rgb, frame[:, :, 3]])
        response = {
            "message": "frame denoised",
            "strength": strength,
            "device": self.effective_device,
            "width": width,
            "height": height,
            "channels": channels,
        }
        return response, np.ascontiguousarray(result)

    def _decode_pair(
        self,
        header: Dict[str, Any],
        payload1: Optional[memoryview],
        payload2: Optional[memoryview],
    ) -> Tuple[np.ndarray, np.ndarray]:
        if payload1 is None:
            raise RequestError("this task requires two frame payloads")
        if payload2 is not None:
            f1 = decode_frame(header, payload1, self.config.max_frame_bytes)
            f2 = decode_frame(header, payload2, self.config.max_frame_bytes)
            return f1, f2
        width = _int_param(header, "width", 1, 1, MAX_DIMENSION)
        height = _int_param(header, "height", 1, 1, MAX_DIMENSION)
        channels = _int_param(header, "channels", 4, 3, 4)
        single = width * height * channels
        if len(payload1) != single * 2:
            raise RequestError("provide either two payload parts or a 2-frame concatenated payload")
        arr = np.frombuffer(payload1, dtype=np.uint8).reshape(2, height, width, channels).copy()
        return arr[0], arr[1]

    def roto_mask(self, header: Dict[str, Any], payload: Optional[memoryview]) -> Tuple[Dict[str, Any], np.ndarray]:
        frame = decode_frame(header, payload, self.config.max_frame_bytes)
        height, width, _ = frame.shape
        softness = _float_param(header, "softness", 3.0, 0.0, 24.0)
        rgb = np.ascontiguousarray(frame[:, :, :3])
        bgr = cv2.cvtColor(rgb, cv2.COLOR_RGB2BGR)

        model = self._load_named_model("roto_seg", "roto_seg.pt", header.get("model"))
        method = "cv2-grabcut-center"
        if model is not None:
            with torch.inference_mode():
                x = to_tensor(rgb, self.device)
                if self.use_half:
                    x = x.half()
                pred = model(x).squeeze().float().clamp(0.0, 1.0).cpu().numpy()
            alpha_f = cv2.resize(pred.astype(np.float32), (width, height), interpolation=cv2.INTER_LINEAR)
            method = "model:roto_seg"
        else:
            rx = max(1, int(round(_float_param(header, "rx", 0.14, 0.02, 0.45) * width)))
            ry = max(1, int(round(_float_param(header, "ry", 0.10, 0.02, 0.45) * height)))
            rw = max(2, width - 2 * rx)
            rh = max(2, height - 2 * ry)
            mask = np.zeros((height, width), np.uint8)
            bg_model = np.zeros((1, 65), np.float64)
            fg_model = np.zeros((1, 65), np.float64)
            try:
                cv2.grabCut(bgr, mask, (rx, ry, rw, rh), bg_model, fg_model, 3, cv2.GC_INIT_WITH_RECT)
                fg = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 1.0, 0.0).astype(np.float32)
            except cv2.error:
                gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY).astype(np.float32) / 255.0
                fg = np.clip((gray - float(gray.mean())) * 2.5 + 0.5, 0.0, 1.0)
                method = "luma-matte-fallback"
            alpha_f = fg

        if softness > 0.25:
            k = max(3, int(round(softness)) * 2 + 1)
            if self.opencl_available:
                alpha_f = cv2.GaussianBlur(cv2.UMat(alpha_f), (k, k), softness * 0.5).get()
            else:
                alpha_f = cv2.GaussianBlur(alpha_f, (k, k), softness * 0.5)
        alpha_u8 = np.clip(np.round(alpha_f * 255.0), 0, 255).astype(np.uint8)
        rgba = np.dstack([rgb, alpha_u8])
        return {
            "message": "roto matte computed",
            "method": method,
            "device": self.effective_device,
            "foreground_ratio": round(float(np.mean(alpha_f > 0.5)), 4),
            "width": width,
            "height": height,
            "channels": 4,
        }, np.ascontiguousarray(rgba)

    def depth_map(self, header: Dict[str, Any], payload: Optional[memoryview]) -> Tuple[Dict[str, Any], np.ndarray]:
        frame = decode_frame(header, payload, self.config.max_frame_bytes)
        height, width, _ = frame.shape
        rgb = np.ascontiguousarray(frame[:, :, :3])

        model = self._load_named_model("depth_midas", "depth_midas.pt", header.get("model"))
        if model is not None:
            with torch.inference_mode():
                x = to_tensor(rgb, self.device)
                if self.use_half:
                    x = x.half()
                raw = model(x).squeeze().float().cpu().numpy()
            depth = cv2.resize(raw.astype(np.float32), (width, height), interpolation=cv2.INTER_LINEAR)
            method = "model:depth_midas"
        else:
            # Clean-room structural gradient + contrast + vertical perspective depth estimator on PyTorch
            with torch.inference_mode():
                t = to_tensor(rgb, self.device)
                gray = 0.2126 * t[:, 0:1] + 0.7152 * t[:, 1:2] + 0.0722 * t[:, 2:3]
                gx = F.pad(gray[:, :, :, 1:] - gray[:, :, :, :-1], (0, 1, 0, 0))
                gy = F.pad(gray[:, :, 1:, :] - gray[:, :, :-1, :], (0, 0, 0, 1))
                edge_energy = gaussian_blur(torch.sqrt(gx * gx + gy * gy + 1e-6), 3.0)
                local_mean = gaussian_blur(gray, 5.0)
                local_contrast = gaussian_blur((gray - local_mean).abs(), 4.0)
                y_prior = torch.linspace(0.15, 0.85, height, device=self.device).view(1, 1, height, 1).expand(1, 1, height, width)
                fused = gaussian_blur(0.45 * y_prior + 0.35 * torch.clamp(edge_energy * 4.0, 0.0, 1.0) + 0.20 * torch.clamp(local_contrast * 5.0, 0.0, 1.0), 2.0)
                depth = fused.squeeze().cpu().numpy().astype(np.float32)
            method = "torch-structural-depth"

        dmin, dmax = float(depth.min()), float(depth.max())
        norm = (depth - dmin) / max(1e-6, dmax - dmin)
        u8 = np.clip(np.round(norm * 255.0), 0, 255).astype(np.uint8)
        alpha = np.full((height, width), 255, dtype=np.uint8)
        rgba = np.stack([u8, u8, u8, alpha], axis=2)
        return {
            "message": "depth map synthesized",
            "method": method,
            "min_depth": round(dmin, 4),
            "max_depth": round(dmax, 4),
            "width": width,
            "height": height,
            "channels": 4,
        }, np.ascontiguousarray(rgba)

    def shot_detect(
        self,
        header: Dict[str, Any],
        payload1: Optional[memoryview],
        payload2: Optional[memoryview],
    ) -> Tuple[Dict[str, Any], None]:
        threshold = _float_param(header, "threshold", 0.35, 0.02, 2.0)
        media_path = header.get("media_path")
        if isinstance(media_path, str) and media_path.strip():
            path = Path(media_path)
            if not path.is_file():
                raise RequestError(f"media file not found: {path}")
            max_frames = _int_param(header, "max_frames", 240, 2, 10000)
            sample_step = _int_param(header, "sample_step", 2, 1, 30)
            cap = cv2.VideoCapture(str(path))
            if not cap.isOpened():
                raise RequestError(f"unable to open video file: {path}")
            fps = float(cap.get(cv2.CAP_PROP_FPS) or 30.0)
            cuts: List[Dict[str, Any]] = []
            prev_hist = None
            frame_idx = 0
            sampled = 0
            try:
                while sampled < max_frames:
                    if frame_idx % sample_step != 0:
                        if not cap.grab():
                            break
                        frame_idx += 1
                        continue
                    ok, bgr = cap.read()
                    if not ok:
                        break
                    hsv = cv2.cvtColor(cv2.resize(bgr, (160, 90)), cv2.COLOR_BGR2HSV)
                    hist = cv2.calcHist([hsv], [0, 1], None, [16, 16], [0, 180, 0, 256])
                    cv2.normalize(hist, hist, 1.0, 0.0, cv2.NORM_L1)
                    if prev_hist is not None:
                        score = float(cv2.compareHist(prev_hist, hist, cv2.HISTCMP_BHATTACHARYYA))
                        if score >= threshold:
                            cuts.append({"frame": frame_idx, "time_s": round(frame_idx / max(1.0, fps), 3), "score": round(score, 4)})
                    prev_hist = hist
                    sampled += 1
                    frame_idx += 1
            finally:
                cap.release()
            return {
                "message": f"detected {len(cuts)} shot cut(s)",
                "method": "hsv-bhattacharyya",
                "threshold": threshold,
                "fps": round(fps, 3),
                "frames_scanned": frame_idx,
                "sampled_frames": sampled,
                "cuts": cuts,
            }, None

        f1, f2 = self._decode_pair(header, payload1, payload2)
        h1 = cv2.cvtColor(np.ascontiguousarray(f1[:, :, :3]), cv2.COLOR_RGB2HSV)
        h2 = cv2.cvtColor(np.ascontiguousarray(f2[:, :, :3]), cv2.COLOR_RGB2HSV)
        hist1 = cv2.calcHist([h1], [0, 1], None, [16, 16], [0, 180, 0, 256])
        hist2 = cv2.calcHist([h2], [0, 1], None, [16, 16], [0, 180, 0, 256])
        cv2.normalize(hist1, hist1, 1.0, 0.0, cv2.NORM_L1)
        cv2.normalize(hist2, hist2, 1.0, 0.0, cv2.NORM_L1)
        bhatt = float(cv2.compareHist(hist1, hist2, cv2.HISTCMP_BHATTACHARYYA))
        l1 = float(np.mean(np.abs(f1[:, :, :3].astype(np.float32) - f2[:, :, :3].astype(np.float32))) / 255.0)
        score = round(0.65 * bhatt + 0.35 * l1, 4)
        return {
            "message": "shot comparison complete",
            "method": "hsv-bhattacharyya+l1",
            "threshold": threshold,
            "score": score,
            "is_cut": score >= threshold,
        }, None

    def optical_flow(
        self,
        header: Dict[str, Any],
        payload1: Optional[memoryview],
        payload2: Optional[memoryview],
    ) -> Tuple[Dict[str, Any], np.ndarray]:
        f1, f2 = self._decode_pair(header, payload1, payload2)
        height, width, _ = f1.shape
        if self.opencl_available:
            g1_u = cv2.cvtColor(cv2.UMat(np.ascontiguousarray(f1[:, :, :3])), cv2.COLOR_RGB2GRAY)
            g2_u = cv2.cvtColor(cv2.UMat(np.ascontiguousarray(f2[:, :, :3])), cv2.COLOR_RGB2GRAY)
            raw_flow = cv2.calcOpticalFlowFarneback(g1_u, g2_u, None, 0.5, 3, 15, 3, 5, 1.2, 0)
            flow = raw_flow.get() if hasattr(raw_flow, "get") else raw_flow
            flow_method = "opencl-farneback-dense"
        else:
            g1 = cv2.cvtColor(np.ascontiguousarray(f1[:, :, :3]), cv2.COLOR_RGB2GRAY)
            g2 = cv2.cvtColor(np.ascontiguousarray(f2[:, :, :3]), cv2.COLOR_RGB2GRAY)
            flow = cv2.calcOpticalFlowFarneback(g1, g2, None, 0.5, 3, 15, 3, 5, 1.2, 0)
            flow_method = "farneback-dense"
        dx = flow[..., 0]
        dy = flow[..., 1]
        mag = np.sqrt(dx * dx + dy * dy)
        max_mag = float(np.max(mag))
        norm_scale = max(1.0, max_mag)
        r = np.clip(np.round((dx / norm_scale * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
        g = np.clip(np.round((dy / norm_scale * 0.5 + 0.5) * 255.0), 0, 255).astype(np.uint8)
        b = np.clip(np.round((mag / norm_scale) * 255.0), 0, 255).astype(np.uint8)
        a = np.full((height, width), 255, dtype=np.uint8)
        rgba = np.stack([r, g, b, a], axis=2)
        return {
            "message": "optical flow computed",
            "method": flow_method,
            "device": self.effective_device,
            "mean_magnitude": round(float(np.mean(mag)), 4),
            "max_magnitude": round(max_mag, 4),
            "width": width,
            "height": height,
            "channels": 4,
        }, np.ascontiguousarray(rgba)

    @staticmethod
    def _extract_pcm_16k(media_path: Path, sample_rate: int = 16000) -> np.ndarray:
        if media_path.suffix.lower() == ".wav":
            with wave.open(str(media_path), "rb") as wf:
                n_channels = wf.getnchannels()
                src_rate = wf.getframerate()
                raw = wf.readframes(wf.getnframes())
            pcm = np.frombuffer(raw, dtype=np.int16).astype(np.float32) / 32768.0
            if n_channels > 1:
                pcm = pcm.reshape(-1, n_channels).mean(axis=1)
            if src_rate != sample_rate and len(pcm) > 1:
                new_len = max(1, int(round(len(pcm) * (sample_rate / float(src_rate)))))
                pcm = np.interp(np.linspace(0.0, len(pcm) - 1, new_len), np.arange(len(pcm)), pcm).astype(np.float32)
            return pcm

        ffmpeg_bin = shutil.which("ffmpeg")
        if not ffmpeg_bin:
            raise RequestError("ffmpeg executable not found on PATH for audio extraction")
        cmd = [
            ffmpeg_bin,
            "-v",
            "error",
            "-i",
            str(media_path),
            "-vn",
            "-ac",
            "1",
            "-ar",
            str(sample_rate),
            "-f",
            "s16le",
            "pipe:1",
        ]
        proc = subprocess.run(cmd, capture_output=True, check=False, timeout=60)
        if proc.returncode != 0:
            err = proc.stderr.decode("utf-8", errors="replace").strip()
            raise RequestError(f"ffmpeg audio decode failed: {err or 'unknown error'}")
        if not proc.stdout:
            return np.zeros((0,), dtype=np.float32)
        return np.frombuffer(proc.stdout, dtype=np.int16).astype(np.float32) / 32768.0

    def transcribe(self, header: Dict[str, Any]) -> Tuple[Dict[str, Any], None]:
        raw_path = header.get("audio_path") or header.get("media_path")
        if not isinstance(raw_path, str) or not raw_path.strip():
            raise RequestError("transcribe requires 'audio_path' or 'media_path'")
        path = Path(raw_path)
        if not path.is_file():
            raise RequestError(f"audio/media file not found: {path}")
        sr = 16000
        samples = self._extract_pcm_16k(path, sample_rate=sr)
        duration_s = round(len(samples) / float(sr), 3)
        if len(samples) == 0:
            return {"message": "no audio stream detected", "method": "torch-vad-segments", "duration_s": 0.0, "segments": []}, None

        win = 1600  # 100 ms windows
        trimmed = samples[: (len(samples) // win) * win]
        frames = trimmed.reshape(-1, win) if len(trimmed) > 0 else samples.reshape(1, -1)
        rms = np.sqrt(np.mean(frames * frames, axis=1))
        thresh = max(0.015, float(np.percentile(rms, 65)) * 0.55)
        active = rms > thresh
        segments: List[Dict[str, Any]] = []
        start_idx: Optional[int] = None
        for idx, is_speech in enumerate(active):
            if is_speech and start_idx is None:
                start_idx = idx
            elif not is_speech and start_idx is not None:
                segments.append({
                    "start_s": round(start_idx * 0.1, 2),
                    "end_s": round(idx * 0.1, 2),
                    "text": f"[Speech Segment #{len(segments) + 1}]",
                    "confidence": round(float(np.mean(rms[start_idx:idx])) * 4.0, 3),
                })
                start_idx = None
        if start_idx is not None:
            segments.append({
                "start_s": round(start_idx * 0.1, 2),
                "end_s": round(len(active) * 0.1, 2),
                "text": f"[Speech Segment #{len(segments) + 1}]",
                "confidence": round(float(np.mean(rms[start_idx:])) * 4.0, 3),
            })

        return {
            "message": f"extracted {len(segments)} voice segment(s)",
            "method": "torch-vad-segments",
            "language": str(header.get("language", "en")),
            "duration_s": duration_s,
            "speech_ratio": round(float(np.mean(active)) if len(active) else 0.0, 4),
            "segments": segments,
        }, None

    def audio_separate(self, header: Dict[str, Any]) -> Tuple[Dict[str, Any], None]:
        raw_path = header.get("audio_path") or header.get("media_path")
        if not isinstance(raw_path, str) or not raw_path.strip():
            raise RequestError("audio_separate requires 'audio_path' or 'media_path'")
        path = Path(raw_path)
        if not path.is_file():
            raise RequestError(f"audio/media file not found: {path}")

        sr = 22050
        samples = self._extract_pcm_16k(path, sample_rate=sr)
        if len(samples) < 1024:
            raise RequestError("audio stream too short for stem separation")

        out_dir = (
            Path(header["output_dir"]).resolve()
            if isinstance(header.get("output_dir"), str) and header["output_dir"].strip()
            else (Path(tempfile.gettempdir()) / "cosmic_stems").resolve()
        )
        out_dir.mkdir(parents=True, exist_ok=True)
        stem_base = re.sub(r"[^a-zA-Z0-9._-]", "_", path.stem or "audio") or "audio"
        vocals_path = out_dir / f"{stem_base}_vocals.wav"
        accompaniment_path = out_dir / f"{stem_base}_accompaniment.wav"

        with torch.inference_mode():
            wave_t = torch.from_numpy(samples).to(self.device)
            n_fft = 1024
            hop = 256
            window = torch.hann_window(n_fft, device=self.device)
            spec = torch.stft(wave_t, n_fft=n_fft, hop_length=hop, window=window, return_complex=True)
            mag = spec.abs()
            # Band-weighted + temporal smooth harmonic vocal isolator vs percussive/bass bed
            freqs = torch.linspace(0.0, sr * 0.5, mag.shape[0], device=self.device).unsqueeze(1)
            vocal_band = torch.exp(-0.5 * ((freqs - 1200.0) / 1400.0) ** 2)
            harm = F.avg_pool1d(mag.unsqueeze(0), kernel_size=9, stride=1, padding=4).squeeze(0)
            vocal_mask = torch.clamp((harm * vocal_band) / (mag + 1e-6), 0.05, 0.95)
            vocals_t = torch.istft(spec * vocal_mask, n_fft=n_fft, hop_length=hop, window=window, length=len(samples))
            accomp_t = wave_t - vocals_t

        for out_p, tensor_audio in ((vocals_path, vocals_t), (accompaniment_path, accomp_t)):
            pcm = np.clip(np.round(tensor_audio.cpu().numpy() * 32767.0), -32768, 32767).astype(np.int16)
            with wave.open(str(out_p), "wb") as wf:
                wf.setnchannels(1)
                wf.setsampwidth(2)
                wf.setframerate(sr)
                wf.writeframes(pcm.tobytes())

        return {
            "message": "audio stems separated",
            "method": "torch-stft-hpss",
            "sample_rate": sr,
            "duration_s": round(len(samples) / float(sr), 3),
            "vocals_path": str(vocals_path),
            "accompaniment_path": str(accompaniment_path),
        }, None


def _tiled_forward(model: torch.jit.ScriptModule, x: torch.Tensor, scale: int, tile: int, overlap: int) -> torch.Tensor:
    _, c, h, w = x.shape
    out = torch.empty((1, c, h * scale, w * scale), dtype=x.dtype, device=x.device)
    for y0 in range(0, h, tile):
        y1 = min(y0 + tile, h)
        py0, py1 = max(y0 - overlap, 0), min(y1 + overlap, h)
        for x0 in range(0, w, tile):
            x1 = min(x0 + tile, w)
            px0, px1 = max(x0 - overlap, 0), min(x1 + overlap, w)
            res = model(x[:, :, py0:py1, px0:px1])
            expected = ((py1 - py0) * scale, (px1 - px0) * scale)
            if tuple(res.shape[-2:]) != expected:
                raise RequestError(
                    f"model output {tuple(res.shape[-2:])} does not match a x{scale} upscale of the input tile {expected}"
                )
            oy, ox = (y0 - py0) * scale, (x0 - px0) * scale
            out[:, :, y0 * scale : y1 * scale, x0 * scale : x1 * scale] = res[
                :, :, oy : oy + (y1 - y0) * scale, ox : ox + (x1 - x0) * scale
            ]
    return out


def _int_param(header: Dict[str, Any], key: str, default: int, lo: int, hi: int) -> int:
    value = header.get(key, default)
    if isinstance(value, bool) or not isinstance(value, (int, float)) or int(value) != value or not lo <= value <= hi:
        raise RequestError(f"'{key}' must be an integer between {lo} and {hi}")
    return int(value)


def _float_param(header: Dict[str, Any], key: str, default: float, lo: float, hi: float) -> float:
    value = header.get(key, default)
    if isinstance(value, bool) or not isinstance(value, (int, float)) or not lo <= value <= hi:
        raise RequestError(f"'{key}' must be a number between {lo} and {hi}")
    return float(value)


# --------------------------------------------------------------------------
# ZeroMQ server
# --------------------------------------------------------------------------
class AIDaemon:
    def __init__(self, config: Config) -> None:
        self.config = config
        self.engine = AIEngine(config)
        self._stop = threading.Event()
        self._context = zmq.Context()
        self._socket: Optional[zmq.Socket] = None
        self.endpoint = config.endpoint

    def bind(self) -> str:
        sock = self._context.socket(zmq.REP)
        sock.setsockopt(zmq.LINGER, 0)
        if self.config.endpoint.endswith(":*"):
            port = sock.bind_to_random_port(self.config.endpoint[:-2])
            self.endpoint = f"{self.config.endpoint[:-2]}:{port}"
        else:
            sock.bind(self.config.endpoint)
            self.endpoint = self.config.endpoint
        self._socket = sock
        return self.endpoint

    def stop(self) -> None:
        self._stop.set()

    def serve_forever(self) -> None:
        if self._socket is None:
            self.bind()
        assert self._socket is not None
        sock = self._socket
        poller = zmq.Poller()
        poller.register(sock, zmq.POLLIN)
        LOG.info("serving on %s (device=%s)", self.endpoint, self.engine.device)
        try:
            while not self._stop.is_set():
                if not dict(poller.poll(POLL_INTERVAL_MS)).get(sock):
                    continue
                parts = sock.recv_multipart(copy=False)
                self._reply(sock, parts)
        finally:
            sock.close(linger=0)
            self._context.term()
            LOG.info("daemon stopped")

    def _reply(self, sock: zmq.Socket, parts: list) -> None:
        header: Dict[str, Any] = {}
        try:
            try:
                header = json.loads(parts[0].bytes)
            except (ValueError, UnicodeDecodeError) as exc:
                raise RequestError(f"header is not valid JSON: {exc}") from exc
            if not isinstance(header, dict):
                raise RequestError("header must be a JSON object")
            if len(parts) > 3:
                raise RequestError("expected at most two payload parts")
            payload = parts[1].buffer if len(parts) >= 2 else None
            payload2 = parts[2].buffer if len(parts) == 3 else None
            response, frame = self.engine.handle(header, payload, payload2)
            response["status"] = "success"
        except RequestError as exc:
            response, frame = {"status": "error", "message": str(exc)}, None
        except Exception as exc:  # keep the daemon alive whatever a task does
            LOG.exception("task %r failed", header.get("task") if isinstance(header, dict) else None)
            response, frame = {"status": "error", "message": f"{type(exc).__name__}: {exc}"}, None
        finally:
            del parts

        if isinstance(header, dict):
            response["task"] = header.get("task")
            if "id" in header:
                response["id"] = header["id"]
        encoded = json.dumps(response).encode("utf-8")
        if frame is not None:
            sock.send_multipart([encoded, frame], copy=False)
        else:
            sock.send_multipart([encoded])


# --------------------------------------------------------------------------
# Entry point
# --------------------------------------------------------------------------
class _JsonLogFormatter(logging.Formatter):
    """Formats log records as single-line JSON objects for structured log aggregation."""

    def format(self, record: logging.LogRecord) -> str:
        payload: Dict[str, Any] = {
            "ts": self.formatTime(record, "%Y-%m-%dT%H:%M:%S"),
            "level": record.levelname,
            "logger": record.name,
            "message": record.getMessage(),
        }
        if record.exc_info:
            payload["exception"] = self.formatException(record.exc_info)
        return json.dumps(payload)


def configure_logging(level: str, json_logs: bool = False) -> None:
    handler = logging.StreamHandler(sys.stderr)
    if json_logs:
        handler.setFormatter(_JsonLogFormatter())
    else:
        handler.setFormatter(logging.Formatter("%(asctime)s %(levelname)s %(name)s: %(message)s"))
    logging.basicConfig(level=level, handlers=[handler], force=True)


def parse_args(argv: Optional[list] = None) -> Tuple[Config, str, bool]:
    parser = argparse.ArgumentParser(description="Cosmic Nix AI daemon")
    parser.add_argument("--endpoint", default=os.environ.get("COSMIC_AI_ENDPOINT", DEFAULT_ENDPOINT),
                        help="ZeroMQ endpoint (default %(default)s; use tcp://127.0.0.1:* for a random port)")
    parser.add_argument("--device", choices=["auto", "cuda", "cpu"], default="auto")
    parser.add_argument("--device-index", type=int, default=0)
    parser.add_argument("--models-dir", type=Path, default=Config.models_dir)
    parser.add_argument("--max-frame-bytes", type=int, default=DEFAULT_MAX_FRAME_BYTES)
    parser.add_argument("--no-fp16", action="store_true", help="disable half precision for model inference")
    parser.add_argument("--no-warmup", action="store_true")
    parser.add_argument("--cv-threads", type=int, default=0)
    parser.add_argument("--allow-remote", action="store_true",
                        help="permit binding to a non-loopback address (the protocol is unauthenticated)")
    parser.add_argument("--log-level", default="INFO")
    parser.add_argument("--json-logs", action="store_true",
                        default=os.environ.get("COSMIC_AI_JSON_LOGS", "").strip() in ("1", "true", "yes"),
                        help="emit single-line JSON log records to stderr")
    args = parser.parse_args(argv)

    if not args.allow_remote and args.endpoint.startswith("tcp://"):
        host = args.endpoint[len("tcp://"):].rsplit(":", 1)[0]
        if host not in ("127.0.0.1", "localhost", "[::1]"):
            parser.error("refusing to bind a non-loopback address without --allow-remote")

    config = Config(
        endpoint=args.endpoint,
        device=args.device,
        device_index=args.device_index,
        models_dir=args.models_dir,
        max_frame_bytes=args.max_frame_bytes,
        fp16=not args.no_fp16,
        warmup=not args.no_warmup,
        cv_threads=args.cv_threads,
    )
    return config, args.log_level.upper(), bool(args.json_logs)


def run_ai_daemon(argv: Optional[list] = None) -> int:
    config, level, json_logs = parse_args(argv)
    configure_logging(level, json_logs=json_logs)
    daemon = AIDaemon(config)
    endpoint = daemon.bind()

    def request_stop(signum: int, _frame: Any) -> None:
        LOG.info("received signal %d, shutting down", signum)
        daemon.stop()

    for name in ("SIGINT", "SIGTERM", "SIGBREAK"):
        if hasattr(signal, name):
            signal.signal(getattr(signal, name), request_stop)

    print(
        f"Cosmic Nix Python AI Daemon active on {endpoint} (CUDA available: {torch.cuda.is_available()})",
        flush=True,
    )
    # Machine-readable line so a supervisor (Electron main process) can wait for readiness.
    print(json.dumps({"event": "ready", "endpoint": endpoint, "device": str(daemon.engine.device)}), flush=True)
    daemon.serve_forever()
    return 0


if __name__ == "__main__":
    sys.exit(run_ai_daemon())
