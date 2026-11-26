#!/usr/bin/env python3
"""
Cosmic Nix — System 15: Performance & GPU Configuration
GPU configuration for RTX 5050 8GB, NVENC/NVDEC, proxy workflow,
memory management, frame caching, and performance monitoring.
"""
import os
import json
import time
import numpy as np
from typing import Dict, List, Optional, Any
from dataclasses import dataclass, field
from pathlib import Path


# ===========================================================================
# GPU configuration (RTX 5050 8GB specific)
# ===========================================================================

@dataclass
class GPUConfig:
    """GPU configuration for RTX 5050 8GB."""
    # GPU info
    gpu_name: str = "NVIDIA GeForce RTX 5050"
    gpu_vram: int = 8192          # MB
    gpu_codecs: List[str] = field(default_factory=lambda: [
        "h264_nvenc",
        "hevc_nvenc",
        "hevc_nvenc_svt",
        "mpeg2_nvenc",
        "vp9_nvenc",
    ])
    gpu_decoder: List[str] = field(default_factory=lambda: [
        "h264_nvdec",
        "hevc_nvdec",
        "mjpeg_nvdec",
        "vp9_nvdec",
    ])

    # Memory budget (16GB total, GPU gets priority for rendering)
    total_ram: int = 16384        # MB
    gpu_memory_limit: int = 6144  # MB (75% of GPU VRAM for rendering, leave 2GB for OS)
    system_memory_limit: int = 12288  # MB (75% of 16GB for app)
    max_concurrent_frames: int = 256   # max frames in GPU cache

    # NVENC encoding settings
    nvenc_preset: str = "slow"        # slow = best quality, fast = fastest
    nvenc_quality: str = "high"       # high | lossless
    nvenc_two_pass: bool = False      # two-pass encoding (slower but better)
    nvenc_rc_mode: str = "vbr"        # vbr | cbr | cqp
    nvenc_rc_lookahead: int = 32      # lookahead frames

    # NVDEC decoding settings
    nvdec_enable: bool = True
    nvdec_snap_mode: bool = False     # use NVDEC snap mode for fast seeking

    # Proxy workflow
    proxy_enabled: bool = True
    proxy_resolution: str = "720p"   # 720p | 540p | 360p
    proxy_codec: str = "h264_nvenc"  # use NVENC for fast proxy generation
    proxy_bitrate: int = 4000        # kbps

    # Frame caching
    frame_cache_enabled: bool = True
    frame_cache_max: int = 256       # max frames in cache
    frame_cache_ram: int = 512       # MB max cache size
    frame_cache_gpu: bool = True     # cache frames on GPU

    # Rendering
    multi_frame_rendering: bool = True   # MFR ON (AE-style multi-threaded rendering)
    mfr_cpu_percent: int = 80           # use 80% of CPU for MFR
    render_threads: int = 8             # default render threads (i7-14600HX: 16 cores)
    max_threads: int = 12               # max threads (leave some for OS)

    # Preview quality
    preview_resolution: str = "half"   # native | half | quarter
    preview_fps: int = 30
    preview_use_proxy: bool = True

    # Audio
    audio_hardware_acceleration: bool = True

    # Switches
    use_gpu_for_effects: bool = True    # use GPU for effect processing
    use_gpu_for_color: bool = True      # use GPU for color grading
    use_gpu_for_compositing: bool = True  # use GPU for node compositor
    use_gpu_for_export: bool = True     # use NVENC for export


# ===========================================================================
# Memory manager
# ===========================================================================

class MemoryManager:
    """Manages memory budget for the application."""

    def __init__(self, config: GPUConfig):
        self.config = config
        self.current_ram_usage: int = 0
        self.current_gpu_usage: int = 0

    def get_ram_budget(self) -> int:
        """Get available RAM budget."""
        return max(0, self.config.total_ram - self.current_ram_usage)

    def get_gpu_budget(self) -> int:
        """Get available GPU memory budget."""
        return max(0, self.config.gpu_vram - self.current_gpu_usage)

    def check_ram_available(self, needed_mb: int) -> bool:
        """Check if enough RAM is available."""
        return self.get_ram_budget() >= needed_mb

    def check_gpu_available(self, needed_mb: int) -> bool:
        """Check if enough GPU memory is available."""
        return self.get_gpu_budget() >= needed_mb

    def update_ram_usage(self, used_mb: int) -> None:
        """Update current RAM usage."""
        self.current_ram_usage = min(self.config.total_ram,
                                      self.current_ram_usage + used_mb)

    def update_gpu_usage(self, used_mb: int) -> None:
        """Update current GPU usage."""
        self.current_gpu_usage = min(self.config.gpu_vram,
                                      self.current_gpu_usage + used_mb)

    def get_memory_status(self) -> Dict:
        """Get memory status."""
        return {
            "total_ram": self.config.total_ram,
            "used_ram": self.current_ram_usage,
            "available_ram": self.get_ram_budget(),
            "total_gpu": self.config.gpu_vram,
            "used_gpu": self.current_gpu_usage,
            "available_gpu": self.get_gpu_budget(),
            "gpu_limit": self.config.gpu_memory_limit,
            "ram_limit": self.config.system_memory_limit,
        }


# ===========================================================================
# Frame cache
# ===========================================================================

class FrameCache:
    """LRU frame cache for preview playback."""

    def __init__(self, max_frames: int = 256, max_ram_mb: int = 512):
        self.max_frames = max_frames
        self.max_ram_mb = max_ram_mb
        self.cache: Dict[int, Dict] = {}  # frame_number -> {data, timestamp, size}
        self.order: List[int] = []  # LRU order

    def get(self, frame_number: int) -> Optional[np.ndarray]:
        """Get a frame from cache."""
        if frame_number in self.cache:
            # Move to end (most recently used)
            self.order.remove(frame_number)
            self.order.append(frame_number)
            return self.cache[frame_number]["data"]
        return None

    def put(self, frame_number: int, frame: np.ndarray) -> bool:
        """Store a frame in cache."""
        if frame is None:
            return False

        # Estimate size
        size_mb = frame.nbytes / (1024 * 1024)

        # Check if we need to evict
        while (len(self.cache) >= self.max_frames or
               self._current_size_mb() + size_mb > self.max_ram_mb):
            if not self.order:
                break
            oldest = self.order.pop(0)
            if oldest in self.cache:
                del self.cache[oldest]

        if frame_number in self.cache:
            self.order.remove(frame_number)

        self.cache[frame_number] = {
            "data": frame,
            "timestamp": time.time(),
            "size": size_mb,
        }
        self.order.append(frame_number)
        return True

    def _current_size_mb(self) -> float:
        """Get current cache size in MB."""
        return sum(v.get("size", 0) for v in self.cache.values())

    def clear(self) -> None:
        """Clear the cache."""
        self.cache.clear()
        self.order.clear()

    def get_stats(self) -> Dict:
        """Get cache statistics."""
        return {
            "count": len(self.cache),
            "max_frames": self.max_frames,
            "current_size_mb": self._current_size_mb(),
            "max_size_mb": self.max_ram_mb,
            "hit_rate": 0.0,  # would need tracking
        }


# ===========================================================================
# Performance monitor
# ===========================================================================

class PerformanceMonitor:
    """Monitors and reports performance metrics."""

    def __init__(self):
        self.metrics: Dict[str, Dict] = {}
        self.start_time: float = 0
        self._active: bool = False

    def start(self) -> None:
        """Start performance monitoring."""
        import time
        self.start_time = time.time()
        self._active = True

    def stop(self) -> Dict:
        """Stop monitoring and return results."""
        import time
        elapsed = time.time() - self.start_time if self.start_time else 0
        return {
            "total_time": elapsed,
            "metrics": self.metrics.copy(),
        }

    def record(self, name: str, value: float,
               unit: str = "", category: str = "render") -> None:
        """Record a performance metric."""
        if name not in self.metrics:
            self.metrics[name] = {
                "values": [],
                "units": unit,
                "category": category,
                "count": 0,
                "sum": 0,
                "min": float("inf"),
                "max": float("-inf"),
            }
        m = self.metrics[name]
        m["values"].append(value)
        m["sum"] += value
        m["count"] += 1
        m["min"] = min(m["min"], value)
        m["max"] = max(m["max"], value)

    def get_metric(self, name: str) -> Optional[Dict]:
        """Get a specific metric."""
        if name not in self.metrics:
            return None
        m = self.metrics[name]
        avg = m["sum"] / m["count"] if m["count"] > 0 else 0
        return {
            "count": m["count"],
            "sum": m["sum"],
            "avg": avg,
            "min": m["min"] if m["min"] != float("inf") else 0,
            "max": m["max"] if m["max"] != float("-inf") else 0,
            "unit": m["units"],
            "category": m["category"],
        }

    def get_all_metrics(self) -> Dict:
        """Get all metrics (summarized)."""
        result = {}
        for name, m in self.metrics.items():
            avg = m["sum"] / m["count"] if m["count"] > 0 else 0
            result[name] = {
                "count": m["count"],
                "avg": avg,
                "min": m["min"] if m["min"] != float("inf") else 0,
                "max": m["max"] if m["max"] != float("-inf") else 0,
                "unit": m["units"],
                "category": m["category"],
            }
        return result

    def reset(self) -> None:
        """Reset all metrics."""
        self.metrics.clear()
        self.start_time = 0


# ===========================================================================
# Performance configuration engine
# ===========================================================================

class PerformanceConfigEngine:
    """
    Performance configuration engine — GPU settings, memory management,
    proxy workflow, frame caching, and performance monitoring.
    """

    def __init__(self, config_path: str = "config/gpu_config.json"):
        self.config_path = Path(config_path)
        self.gpu_config = GPUConfig()
        self.memory_manager = MemoryManager(self.gpu_config)
        self.frame_cache = FrameCache(
            self.gpu_config.frame_cache_max,
            self.gpu_config.frame_cache_ram,
        )
        self.performance_monitor = PerformanceMonitor()
        self._load_config()

    # -- configuration ---------------------------------------------------

    def get_config(self) -> GPUConfig:
        return self.gpu_config

    def set_config(self, **kwargs) -> None:
        """Set GPU configuration values."""
        for key, value in kwargs.items():
            if hasattr(self.gpu_config, key):
                setattr(self.gpu_config, key, value)
        self._save_config()

    def get_gpu_info(self) -> Dict:
        """Get GPU configuration info."""
        return {
            "name": self.gpu_config.gpu_name,
            "vram_mb": self.gpu_config.gpu_vram,
            "codecs": self.gpu_config.gpu_codecs,
            "decoders": self.gpu_config.gpu_decoder,
            "nvenc_preset": self.gpu_config.nvenc_preset,
            "nvenc_quality": self.gpu_config.nvenc_quality,
            "nvenc_rc_mode": self.gpu_config.nvenc_rc_mode,
            "multi_frame_rendering": self.gpu_config.multi_frame_rendering,
            "render_threads": self.gpu_config.render_threads,
            "max_threads": self.gpu_config.max_threads,
            "frame_cache_enabled": self.gpu_config.frame_cache_enabled,
            "frame_cache_max": self.gpu_config.frame_cache_max,
            "proxy_enabled": self.gpu_config.proxy_enabled,
            "proxy_resolution": self.gpu_config.proxy_resolution,
        }

    def get_memory_status(self) -> Dict:
        """Get current memory status."""
        return self.memory_manager.get_memory_status()

    def check_gpu_available(self, needed_mb: int = 0) -> bool:
        """Check if GPU has enough memory."""
        return self.memory_manager.check_gpu_available(needed_mb)

    def set_proxy_enabled(self, enabled: bool) -> None:
        self.gpu_config.proxy_enabled = enabled
        self._save_config()

    def set_nvenc_preset(self, preset: str) -> None:
        valid = {"veryfast", "fast", "medium", "slow", "slower", "veryslow",
                 "lossless", "lossless_slow"}
        if preset in valid:
            self.gpu_config.nvenc_preset = preset
            self._save_config()

    def set_render_threads(self, threads: int) -> None:
        self.gpu_config.render_threads = max(1, min(self.gpu_config.max_threads, threads))
        self._save_config()

    def set_frame_cache_size(self, max_frames: int) -> None:
        self.gpu_config.frame_cache_max = max(1, min(1024, max_frames))
        self.frame_cache.max_frames = self.gpu_config.frame_cache_max
        self._save_config()

    # -- frame cache -----------------------------------------------------

    def cache_frame(self, frame_number: int, frame: np.ndarray) -> bool:
        """Cache a frame."""
        return self.frame_cache.put(frame_number, frame)

    def get_cached_frame(self, frame_number: int) -> Optional[np.ndarray]:
        """Get a cached frame."""
        return self.frame_cache.get(frame_number)

    def clear_frame_cache(self) -> None:
        """Clear the frame cache."""
        self.frame_cache.clear()

    def get_frame_cache_stats(self) -> Dict:
        """Get frame cache statistics."""
        return self.frame_cache.get_stats()

    # -- performance monitoring ------------------------------------------

    def start_monitoring(self) -> None:
        self.performance_monitor.start()

    def stop_monitoring(self) -> Dict:
        return self.performance_monitor.stop()

    def record_metric(self, name: str, value: float,
                      unit: str = "", category: str = "render") -> None:
        self.performance_monitor.record(name, value, unit, category)

    def get_metrics(self, name: str = None) -> Optional[Dict]:
        """Get performance metrics."""
        if name:
            return self.performance_monitor.get_metric(name)
        return self.performance_monitor.get_all_metrics()

    # -- configuration file ----------------------------------------------

    def _load_config(self) -> None:
        """Load configuration from file."""
        if not self.config_path.exists():
            return
        try:
            data = json.loads(self.config_path.read_text())
            for key, value in data.items():
                if hasattr(self.gpu_config, key):
                    setattr(self.gpu_config, key, value)
        except Exception:
            pass

    def _save_config(self) -> None:
        """Save configuration to file."""
        data = {
            "gpu_name": self.gpu_config.gpu_name,
            "gpu_vram": self.gpu_config.gpu_vram,
            "total_ram": self.gpu_config.total_ram,
            "gpu_memory_limit": self.gpu_config.gpu_memory_limit,
            "system_memory_limit": self.gpu_config.system_memory_limit,
            "max_concurrent_frames": self.gpu_config.max_concurrent_frames,
            "nvenc_preset": self.gpu_config.nvenc_preset,
            "nvenc_quality": self.gpu_config.nvenc_quality,
            "nvenc_two_pass": self.gpu_config.nvenc_two_pass,
            "nvenc_rc_mode": self.gpu_config.nvenc_rc_mode,
            "nvenc_rc_lookahead": self.gpu_config.nvenc_rc_lookahead,
            "proxy_enabled": self.gpu_config.proxy_enabled,
            "proxy_resolution": self.gpu_config.proxy_resolution,
            "proxy_codec": self.gpu_config.proxy_codec,
            "proxy_bitrate": self.gpu_config.proxy_bitrate,
            "frame_cache_enabled": self.gpu_config.frame_cache_enabled,
            "frame_cache_max": self.gpu_config.frame_cache_max,
            "frame_cache_ram": self.gpu_config.frame_cache_ram,
            "frame_cache_gpu": self.gpu_config.frame_cache_gpu,
            "multi_frame_rendering": self.gpu_config.multi_frame_rendering,
            "mfr_cpu_percent": self.gpu_config.mfr_cpu_percent,
            "render_threads": self.gpu_config.render_threads,
            "max_threads": self.gpu_config.max_threads,
            "preview_resolution": self.gpu_config.preview_resolution,
            "preview_fps": self.gpu_config.preview_fps,
            "preview_use_proxy": self.gpu_config.preview_use_proxy,
            "use_gpu_for_effects": self.gpu_config.use_gpu_for_effects,
            "use_gpu_for_color": self.gpu_config.use_gpu_for_color,
            "use_gpu_for_compositing": self.gpu_config.use_gpu_for_compositing,
            "use_gpu_for_export": self.gpu_config.use_gpu_for_export,
        }
        self.config_path.parent.mkdir(parents=True, exist_ok=True)
        self.config_path.write_text(json.dumps(data, indent=2))


# ===========================================================================
# Global instance
# ===========================================================================

_perf_config: Optional[PerformanceConfigEngine] = None


def get_perf_config() -> PerformanceConfigEngine:
    global _perf_config
    if _perf_config is None:
        _perf_config = PerformanceConfigEngine()
    return _perf_config


# ===========================================================================
# Tests
# ===========================================================================

def run_tests():
    import numpy as np

    engine = PerformanceConfigEngine(config_path="temp_perf_test/gpu_config.json")
    print("Performance & GPU Configuration tests")

    # Configuration
    config = engine.get_config()
    assert config.gpu_vram == 8192
    assert config.total_ram == 16384
    assert config.gpu_memory_limit == 6144
    assert config.system_memory_limit == 12288
    print("PASS: default config OK")

    # GPU info
    info = engine.get_gpu_info()
    assert info["name"] == "NVIDIA GeForce RTX 5050"
    assert info["vram_mb"] == 8192
    assert len(info["codecs"]) > 0
    print(f"PASS: GPU info OK ({info['name']}, {info['vram_mb']}MB)")

    # Set config
    engine.set_nvenc_preset("slow")
    engine.set_render_threads(12)
    engine.set_frame_cache_size(512)
    assert config.nvenc_preset == "slow"
    assert config.render_threads == 12
    assert config.frame_cache_max == 512
    print("PASS: set config OK")

    # Memory status
    status = engine.get_memory_status()
    assert status["total_ram"] == 16384
    assert status["total_gpu"] == 8192
    assert status["available_ram"] > 0
    assert status["available_gpu"] > 0
    print(f"PASS: memory status OK (RAM: {status['available_ram']}MB, GPU: {status['available_gpu']}MB)")

    # Check GPU available
    assert engine.check_gpu_available(100)  # 100MB is fine
    assert not engine.check_gpu_available(9000)  # 9GB exceeds 8GB
    print("PASS: GPU availability check OK")

    # Frame cache
    frame = np.zeros((100, 100, 3), dtype=np.uint8)
    assert engine.cache_frame(1, frame)
    assert engine.get_cached_frame(1) is not None
    assert engine.get_cached_frame(2) is None
    print("PASS: frame cache OK")

    # Cache stats
    stats = engine.get_frame_cache_stats()
    assert stats["count"] == 1
    print(f"PASS: cache stats OK (count={stats['count']})")

    # Clear cache
    engine.clear_frame_cache()
    stats = engine.get_frame_cache_stats()
    assert stats["count"] == 0
    print("PASS: clear cache OK")

    # Performance monitoring
    engine.start_monitoring()
    engine.record_metric("render_time", 5.5, "seconds", "render")
    engine.record_metric("render_time", 3.2, "seconds", "render")
    engine.record_metric("memory_usage", 2048, "MB", "memory")
    metrics = engine.get_metrics()
    assert metrics["render_time"]["count"] == 2
    assert metrics["render_time"]["avg"] == 4.35
    assert metrics["memory_usage"]["count"] == 1
    print(f"PASS: performance monitoring OK (avg render: {metrics['render_time']['avg']}s)")

    # Stop monitoring
    results = engine.stop_monitoring()
    assert results["total_time"] > 0
    print(f"PASS: stop monitoring OK (total: {results['total_time']:.2f}s)")

    # Cleanup
    import shutil
    shutil.rmtree("temp_perf_test", ignore_errors=True)
    print("PASS: cleanup OK")

    print("\n===== System 15 Performance & GPU: ALL TESTS PASSED =====")


if __name__ == "__main__":
    run_tests()
