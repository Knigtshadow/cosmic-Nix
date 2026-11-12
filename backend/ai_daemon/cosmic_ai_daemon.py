#!/usr/bin/env python3
"""Cosmic Nix AI daemon.

A ZeroMQ REP service that runs GPU-accelerated video-frame AI tasks for the
editor. It binds to loopback only and serves one request at a time.

Wire protocol
-------------
Request  : multipart message ``[header_json, frame_bytes?]``
Response : multipart message ``[header_json, frame_bytes?]``

Request header fields
    task      "ping" | "status" | "super_resolution" | "denoise"
    id        optional opaque value echoed back in the response
    width, height, channels   frame geometry (channels is 3 = RGB or 4 = RGBA)
    ...       task specific parameters, see below

``frame_bytes`` is tightly packed, row-major, 8-bit interleaved pixels
(``width * height * channels`` bytes). A request without a payload is a plain
single-part JSON message, which is enough for ``ping`` and ``status``.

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
"""
from __future__ import annotations

import argparse
import json
import logging
import os
import signal
import sys
import threading
import time
from dataclasses import dataclass
from pathlib import Path
from typing import Any, Dict, Optional, Tuple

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
        self._models: Dict[int, Optional[torch.jit.ScriptModule]] = {}
        self.started = time.time()
        self.counters: Dict[str, int] = {}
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
        """Creates the CUDA context and cuDNN handles before the first real frame."""
        started = time.perf_counter()
        probe = torch.rand(1, 3, 64, 64, device=self.device)
        unsharp_mask(F.interpolate(probe, scale_factor=2, mode="bicubic", align_corners=False), 0.3)
        if self.device.type == "cuda":
            torch.cuda.synchronize(self.device)
        LOG.info("warm-up finished in %.0f ms", (time.perf_counter() - started) * 1000.0)

    # -- request dispatch ---------------------------------------------------
    def handle(self, header: Dict[str, Any], payload: Optional[memoryview]) -> Tuple[Dict[str, Any], Optional[np.ndarray]]:
        task = header.get("task")
        if not isinstance(task, str):
            raise RequestError("header needs a string 'task'")
        started = time.perf_counter()

        if task == "ping":
            response, frame = {"message": "pong"}, None
        elif task == "status":
            response, frame = self.status(), None
        elif task == "super_resolution":
            response, frame = self.super_resolution(header, payload)
        elif task == "denoise":
            response, frame = self.denoise(header, payload)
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
            "torch": torch.__version__,
            "cuda_available": torch.cuda.is_available(),
            "fp16": self.use_half,
            "uptime_s": round(time.time() - self.started, 1),
            "requests": dict(self.counters),
            "models_dir": str(self.config.models_dir),
            "models_loaded": sorted(s for s, m in self._models.items() if m is not None),
        }
        if self.device.type == "cuda":
            free, total = torch.cuda.mem_get_info(self.device)
            info.update(
                gpu_name=torch.cuda.get_device_name(self.device),
                gpu_memory_free=int(free),
                gpu_memory_total=int(total),
            )
        return info

    def _load_model(self, scale: int, override: Optional[str]) -> Optional[torch.jit.ScriptModule]:
        if override is None and scale in self._models:
            return self._models[scale]
        path = Path(override) if override else self.config.models_dir / f"sr_x{scale}.pt"
        if not path.is_file():
            if override:
                raise RequestError(f"model file not found: {path}")
            self._models[scale] = None
            return None
        # Only load models from the configured directory unless the daemon is
        # told otherwise: TorchScript archives can execute arbitrary code.
        resolved = path.resolve()
        if override and self.config.models_dir.resolve() not in resolved.parents:
            raise RequestError("model path must live inside the daemon's models directory")
        LOG.info("loading super-resolution model %s", resolved)
        model = torch.jit.load(str(resolved), map_location=self.device).eval()
        if self.use_half:
            model = model.half()
        if override is None:
            self._models[scale] = model
        return model

    def super_resolution(self, header: Dict[str, Any], payload: Optional[memoryview]) -> Tuple[Dict[str, Any], np.ndarray]:
        frame = decode_frame(header, payload, self.config.max_frame_bytes)
        height, width, channels = frame.shape
        scale = _int_param(header, "scale", 2, 2, 4)
        sharpen = _float_param(header, "sharpen", 0.35, 0.0, 2.0)
        tile = _int_param(header, "tile", 256, 32, 2048)
        if width * height * scale * scale * channels > self.config.max_frame_bytes:
            raise RequestError("upscaled frame would exceed the configured size limit")

        rgb = to_tensor(frame[:, :, :3], self.device)
        model = self._load_model(scale, header.get("model"))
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
            "device": str(self.device),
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
        bgr = cv2.cvtColor(np.ascontiguousarray(frame[:, :, :3]), cv2.COLOR_RGB2BGR)
        cleaned = cv2.fastNlMeansDenoisingColored(bgr, None, strength, strength, 7, 21)
        rgb = cv2.cvtColor(cleaned, cv2.COLOR_BGR2RGB)
        result = rgb if channels == 3 else np.dstack([rgb, frame[:, :, 3]])
        response = {
            "message": "frame denoised",
            "strength": strength,
            "width": width,
            "height": height,
            "channels": channels,
        }
        return response, np.ascontiguousarray(result)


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
            if len(parts) > 2:
                raise RequestError("expected at most one payload part")
            payload = parts[1].buffer if len(parts) == 2 else None
            response, frame = self.engine.handle(header, payload)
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
def parse_args(argv: Optional[list] = None) -> Tuple[Config, str]:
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
    return config, args.log_level.upper()


def run_ai_daemon(argv: Optional[list] = None) -> int:
    config, level = parse_args(argv)
    logging.basicConfig(level=level, format="%(asctime)s %(levelname)s %(name)s: %(message)s", stream=sys.stderr)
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
