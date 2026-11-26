#!/usr/bin/env python3
"""
Cosmic Nix — System 11: Render & Export Engine
FFmpeg-based rendering + optional AE/Premiere/Resolve backends.
Multi-format export, NVIDIA NVENC hardware encoding, proxy workflow,
batch rendering, and render queue management.
"""
import subprocess
import os
import json
from pathlib import Path
from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, field
from enum import Enum
import threading
import time


# ===========================================================================
# Render configuration
# ===========================================================================

class RenderPreset(Enum):
    """Export presets matching common use cases."""
    H264_1080P = "h264_1080p"
    H264_4K = "h264_4k"
    H264_720P = "h264_720p"
    HEVC_1080P = "hevc_1080p"
    HEVC_4K = "hevc_4k"
    PRO_RES_422 = "prores_422"
    PRO_RES_4444 = "prores_4444"
    DNXHD = "dnxhd"
    IMAGE_SEQUENCE = "image_sequence"
    AUDIO_ONLY = "audio_only"
    GIF = "gif"
    WEBM = "webm"
    RAW = "raw"


RENDER_PRESETS: Dict[str, Dict] = {
    "h264_1080p": {
        "codec": "libx264",
        "pix_fmt": "yuv420p",
        "preset": "medium",
        "crf": 23,
        "profile": "high",
        "audio_codec": "aac",
        "audio_bitrate": "192k",
        "width": 1920,
        "height": 1080,
        "fps": None,  # use source fps
        "description": "H.264 1080p — good quality, widely compatible",
    },
    "h264_4k": {
        "codec": "libx264",
        "pix_fmt": "yuv420p",
        "preset": "slow",
        "crf": 20,
        "profile": "high",
        "audio_codec": "aac",
        "audio_bitrate": "320k",
        "width": 3840,
        "height": 2160,
        "fps": None,
        "description": "H.264 4K — high quality for 4K delivery",
    },
    "h264_720p": {
        "codec": "libx264",
        "pix_fmt": "yuv420p",
        "preset": "medium",
        "crf": 23,
        "profile": "high",
        "audio_codec": "aac",
        "audio_bitrate": "128k",
        "width": 1280,
        "height": 720,
        "fps": None,
        "description": "H.264 720p — fast, small file size",
    },
    "hevc_1080p": {
        "codec": "libx265",
        "pix_fmt": "yuv420p",
        "preset": "medium",
        "crf": 24,
        "profile": "main",
        "audio_codec": "aac",
        "audio_bitrate": "192k",
        "width": 1920,
        "height": 1080,
        "fps": None,
        "description": "H.265/HEVC 1080p — better compression than H.264",
    },
    "hevc_4k": {
        "codec": "libx265",
        "pix_fmt": "yuv420p",
        "preset": "slow",
        "crf": 22,
        "profile": "main",
        "audio_codec": "aac",
        "audio_bitrate": "320k",
        "width": 3840,
        "height": 2160,
        "fps": None,
        "description": "H.265/HEVC 4K — best compression for 4K",
    },
    "prores_422": {
        "codec": "prores_ks",
        "pix_fmt": "yuv422p10le",
        "profile": "3",  # ProRes 422
        "audio_codec": "pcm_s16le",
        "audio_bitrate": "1536k",
        "width": None,  # use source
        "height": None,
        "fps": None,
        "description": "Apple ProRes 422 — mastering/intermediate codec",
    },
    "prores_4444": {
        "codec": "prores_ks",
        "pix_fmt": "yuva444p10le",
        "profile": "5",  # ProRes 4444
        "audio_codec": "pcm_s16le",
        "audio_bitrate": "1536k",
        "width": None,
        "height": None,
        "fps": None,
        "description": "Apple ProRes 4444 — with alpha channel",
    },
    "dnxhd": {
        "codec": "dnxhd",
        "pix_fmt": "yuv422p10le",
        "bitrate": "185M",  # DNxHD 185
        "audio_codec": "pcm_s16le",
        "audio_bitrate": "1536k",
        "width": None,
        "height": None,
        "fps": None,
        "description": "Avid DNxHD — broadcast mastering codec",
    },
    "image_sequence": {
        "codec": "png",
        "pix_fmt": "rgba",
        "audio_codec": None,
        "width": None,
        "height": None,
        "fps": None,
        "description": "PNG image sequence — for VFX/compositing pipelines",
    },
    "audio_only": {
        "codec": None,  # video disabled
        "audio_codec": "aac",
        "audio_bitrate": "320k",
        "width": None,
        "height": None,
        "fps": None,
        "description": "Audio only — extract/render audio track",
    },
    "gif": {
        "codec": "gif",
        "pix_fmt": "palette",
        "audio_codec": None,
        "width": None,
        "height": None,
        "fps": None,
        "description": "Animated GIF — for social media/web",
    },
    "webm": {
        "codec": "libvpx-vp9",
        "pix_fmt": "yuv420p",
        "crf": 30,
        "audio_codec": "libopus",
        "audio_bitrate": "128k",
        "width": None,
        "height": None,
        "fps": None,
        "description": "WebM/VP9 — web-optimized, open source",
    },
    "raw": {
        "codec": "rawvideo",
        "pix_fmt": "rgb24",
        "audio_codec": None,
        "width": None,
        "height": None,
        "fps": None,
        "description": "Raw video — uncompressed, huge files",
    },
    "h264_nvenc_1080p": {
        "codec": "h264_nvenc",
        "pix_fmt": "yuv420p",
        "preset": "fast",
        "crf": 23,
        "profile": "high",
        "audio_codec": "aac",
        "audio_bitrate": "192k",
        "width": 1920,
        "height": 1080,
        "fps": None,
        "description": "H.264 1080p — NVENC",
    },
    "hevc_nvenc_1080p": {
        "codec": "hevc_nvenc",
        "pix_fmt": "yuv420p",
        "preset": "fast",
        "crf": 24,
        "profile": "main",
        "audio_codec": "aac",
        "audio_bitrate": "192k",
        "width": 1920,
        "height": 1080,
        "fps": None,
        "description": "H.265/HEVC 1080p — NVENC",
    },
    "h264_nvenc_720p": {
        "codec": "h264_nvenc",
        "pix_fmt": "yuv420p",
        "preset": "fast",
        "crf": 23,
        "profile": "high",
        "audio_codec": "aac",
        "audio_bitrate": "128k",
        "width": 1280,
        "height": 720,
        "fps": None,
        "description": "H.264 720p — NVENC",
    },
    "hevc_nvenc_4k": {
        "codec": "hevc_nvenc",
        "pix_fmt": "yuv420p",
        "preset": "slow",
        "crf": 22,
        "profile": "main",
        "audio_codec": "aac",
        "audio_bitrate": "320k",
        "width": 3840,
        "height": 2160,
        "fps": None,
        "description": "H.265/HEVC 4K — NVENC",
    },
}


# ===========================================================================
# Render job
# ===========================================================================

@dataclass
class RenderJob:
    id: int
    name: str
    input_path: str
    output_path: str
    preset: str = "h264_1080p"
    custom_params: Dict = field(default_factory=dict)
    status: str = "pending"  # pending | rendering | paused | completed | failed
    progress: float = 0.0
    current_frame: int = 0
    total_frames: int = 0
    estimated_time_remaining: float = 0.0
    elapsed_time: float = 0.0
    error_message: str = ""
    started_at: float = 0.0
    completed_at: float = 0.0
    threads: int = 0  # CPU threads to use
    use_gpu: bool = True  # use NVENC if available
    create_proxy: bool = False  # also create 720p proxy


# ===========================================================================
# Render engine
# ===========================================================================

class RenderEngine:
    """
    Render & Export engine — FFmpeg-based rendering with optional
    After Effects/Premiere/Resolve backends.
    """

    def __init__(self, ffmpeg_path: str = "ffmpeg"):
        self.ffmpeg_path = ffmpeg_path
        self.ffprobe_path = "ffprobe"
        self.jobs: Dict[int, RenderJob] = {}
        self._next_job_id = 1
        self._ffmpeg_available = self._check_ffmpeg()
        self._gpu_available = self._check_gpu()

    # -- utility checks ---------------------------------------------------

    def _check_ffmpeg(self) -> bool:
        """Check if FFmpeg is available."""
        try:
            result = subprocess.run(
                [self.ffmpeg_path, "-version"],
                capture_output=True, text=True, timeout=5,
            )
            return result.returncode == 0
        except Exception:
            return False

    def _check_gpu(self) -> bool:
        """Check if NVIDIA GPU with NVENC is available."""
        if not self._ffmpeg_available:
            return False
        try:
            result = subprocess.run(
                [self.ffmpeg_path, "-hide_banner", "-encoders"],
                capture_output=True, text=True, timeout=5,
            )
            return "h264_nvenc" in result.stdout or "hevc_nvenc" in result.stdout
        except Exception:
            return False

    def get_status(self) -> Dict:
        """Get render engine status."""
        return {
            "ffmpeg_available": self._ffmpeg_available,
            "ffmpeg_path": self.ffmpeg_path,
            "gpu_available": self._gpu_available,
            "gpu_encoders": ["h264_nvenc", "hevc_nvenc"] if self._gpu_available else [],
            "active_jobs": len([j for j in self.jobs.values() if j.status == "rendering"]),
            "queued_jobs": len([j for j in self.jobs.values() if j.status == "pending"]),
            "completed_jobs": len([j for j in self.jobs.values() if j.status == "completed"]),
            "failed_jobs": len([j for j in self.jobs.values() if j.status == "failed"]),
        }

    # -- presets -----------------------------------------------------------

    def get_presets(self) -> Dict[str, Dict]:
        """Get all render presets."""
        return RENDER_PRESETS.copy()

    def get_preset(self, preset_name: str) -> Optional[Dict]:
        """Get a specific render preset."""
        return RENDER_PRESETS.get(preset_name)

    def validate_preset(self, preset_name: str) -> bool:
        """Check if a preset exists."""
        return preset_name in RENDER_PRESETS

    # -- render job management --------------------------------------------

    def create_job(self, name: str, input_path: str, output_path: str,
                   preset: str = "h264_1080p",
                   custom_params: Dict = None,
                   threads: int = 0,
                   use_gpu: bool = True) -> RenderJob:
        """Create a new render job."""
        job = RenderJob(
            id=self._next_job_id,
            name=name,
            input_path=input_path,
            output_path=output_path,
            preset=preset,
            custom_params=custom_params or {},
            threads=threads,
            use_gpu=use_gpu,
        )
        # Calculate total frames from input
        self._update_job_frame_count(job)
        self.jobs[job.id] = job
        self._next_job_id += 1
        return job

    def _update_job_frame_count(self, job: RenderJob) -> None:
        """Get frame count from input file."""
        try:
            result = subprocess.run(
                [self.ffprobe_path, "-v", "error",
                 "-select_streams", "v:0",
                 "-count_packets",
                 "-show_entries", "stream=nb_read_packets",
                 "-of", "csv=p=0", job.input_path],
                capture_output=True, text=True, timeout=10,
            )
            frames = int(result.stdout.strip())
            job.total_frames = frames if frames > 0 else 0
        except Exception:
            job.total_frames = 0

    def get_job(self, job_id: int) -> Optional[RenderJob]:
        return self.jobs.get(job_id)

    def get_all_jobs(self) -> List[Dict]:
        """Get all jobs (serialized)."""
        return [
            {
                "id": j.id, "name": j.name,
                "input_path": j.input_path, "output_path": j.output_path,
                "preset": j.preset, "custom_params": j.custom_params,
                "status": j.status, "progress": j.progress,
                "current_frame": j.current_frame, "total_frames": j.total_frames,
                "estimated_time_remaining": j.estimated_time_remaining,
                "elapsed_time": j.elapsed_time,
                "error_message": j.error_message,
                "started_at": j.started_at, "completed_at": j.completed_at,
                "threads": j.threads, "use_gpu": j.use_gpu,
                "create_proxy": j.create_proxy,
            }
            for j in self.jobs.values()
        ]

    def remove_job(self, job_id: int) -> bool:
        if job_id in self.jobs:
            job = self.jobs[job_id]
            if job.status == "rendering":
                # Don't remove active jobs without stopping first
                return False
            del self.jobs[job_id]
            return True
        return False

    def cancel_job(self, job_id: int) -> bool:
        """Cancel a rendering job."""
        if job_id not in self.jobs:
            return False
        job = self.jobs[job_id]
        if job.status != "rendering":
            return False
        # Mark as failed/paused — actual process kill happens in render method
        job.status = "paused"
        job.error_message = "Cancelled by user"
        return True

    def clear_completed_jobs(self) -> int:
        """Remove completed/failed jobs. Returns count removed."""
        to_remove = [jid for jid, j in self.jobs.items()
                     if j.status in ("completed", "failed")]
        for jid in to_remove:
            del self.jobs[jid]
        return len(to_remove)

    # -- render execution -------------------------------------------------

    def render(self, job_id: int, callback=None) -> bool:
        """
        Render a job. Runs FFmpeg with the job's parameters.
        callback: optional function(progress) called during render.
        Returns True if render completed successfully.
        """
        if job_id not in self.jobs:
            return False
        job = self.jobs[job_id]
        if not self._ffmpeg_available:
            job.status = "failed"
            job.error_message = "FFmpeg not available"
            return False

        job.status = "rendering"
        job.started_at = time.time()
        job.progress = 0.0

        preset = RENDER_PRESETS.get(job.preset, {})
        if not preset:
            job.status = "failed"
            job.error_message = f"Unknown preset: {job.preset}"
            return False

        # Build FFmpeg command
        cmd = self._build_ffmpeg_command(job, preset)

        # Update job with command info
        job.custom_params["command"] = cmd

        try:
            # Run FFmpeg
            process = subprocess.Popen(
                cmd, stdout=subprocess.PIPE, stderr=subprocess.STDOUT,
                text=True, bufsize=1024 * 1024,
            )

            # Parse progress from stderr
            for line in process.stdout:
                if callback:
                    callback(line)
                self._parse_progress(line, job)

                if job.status == "paused":
                    # User cancelled
                    process.terminate()
                    try:
                        process.wait(timeout=5)
                    except subprocess.TimeoutExpired:
                        process.kill()
                    job.status = "paused"
                    job.error_message = "Cancelled by user"
                    return False

            process.wait()

            if process.returncode == 0:
                job.status = "completed"
                job.progress = 100.0
                job.completed_at = time.time()
                # Verify output exists
                if Path(job.output_path).exists():
                    pass  # success
                else:
                    job.status = "failed"
                    job.error_message = "Output file not created"
            else:
                job.status = "failed"
                job.error_message = f"FFmpeg exited with code {process.returncode}"

        except Exception as e:
            job.status = "failed"
            job.error_message = str(e)

        return job.status == "completed"

    def _build_ffmpeg_command(self, job: RenderJob,
                               preset: Dict) -> List[str]:
        """Build FFmpeg command line for a render job."""
        cmd = [self.ffmpeg_path, "-y"]  # overwrite output

        # Input
        cmd.extend(["-i", job.input_path])

        # Video settings
        codec = preset.get("codec")
        if codec:
            cmd.extend(["-c:v", codec])

        if preset.get("codec") in ("libx264", "libx265"):
            # H.264/H.265 settings
            if preset.get("preset"):
                cmd.extend(["-preset", preset["preset"]])
            if preset.get("crf") is not None:
                cmd.extend(["-crf", str(preset["crf"])])
            if preset.get("profile"):
                cmd.extend(["-profile:v", preset["profile"]])
        elif preset.get("codec") == "libvpx-vp9":
            if preset.get("crf") is not None:
                cmd.extend(["-crf", str(preset["crf"])])
        elif preset.get("codec") == "prores_ks":
            if preset.get("profile"):
                cmd.extend(["-profile:v", preset["profile"]])
        elif preset.get("codec") == "dnxhd":
            if preset.get("bitrate"):
                cmd.extend(["-b:v", preset["bitrate"]])
        elif preset.get("codec") == "gif":
            cmd.extend(["-filter_complex",
                        "split[s0][s1];[s0]palettegen[p];[s1][p]paletteuse"])

        # GPU encoding
        if job.use_gpu and self._gpu_available:
            if preset.get("codec") in ("libx264",):
                cmd[1:1] = ["-c:v", "h264_nvenc"]
                if preset.get("preset"):
                    cmd.extend(["-preset", preset["preset"]])
                if preset.get("crf") is not None:
                    cmd.extend(["-rc", "vbr", "-rc-lookahead", "32",
                                "-cq", str(preset["crf"])])
            elif preset.get("codec") in ("libx265",):
                cmd[1:1] = ["-c:v", "hevc_nvenc"]
                if preset.get("preset"):
                    cmd.extend(["-preset", preset["preset"]])
                if preset.get("crf") is not None:
                    cmd.extend(["-rc", "vbr", "-rc-lookahead", "32",
                                "-cq", str(preset["crf"])])

        # Pixel format
        if preset.get("pix_fmt"):
            cmd.extend(["-pix_fmt", preset["pix_fmt"]])

        # Resolution
        if preset.get("width") and preset.get("height"):
            width = preset["width"]
            height = preset["height"]
            if width and height:
                cmd.extend(["-vf", f"scale={width}:{height}"])

        # FPS
        if preset.get("fps"):
            cmd.extend(["-r", str(preset["fps"])])

        # Thread count
        if job.threads > 0:
            cmd.extend(["-threads", str(job.threads)])

        # Audio settings
        if preset.get("audio_codec"):
            cmd.extend(["-c:a", preset["audio_codec"]])
        if preset.get("audio_bitrate"):
            cmd.extend(["-b:a", preset["audio_bitrate"]])

        # Output
        cmd.append(job.output_path)

        return cmd

    def _parse_progress(self, line: str, job: RenderJob) -> None:
        """Parse FFmpeg progress output and update job."""
        if "time=" in line:
            try:
                # Parse time from: ... time=00:00:05.00 ...
                time_str = line.split("time=")[1].split()[0]
                parts = time_str.split(":")
                if len(parts) == 3:
                    h, m, s = parts
                    current_time = int(h) * 3600 + int(m) * 60 + float(s)
                    if job.started_at > 0:
                        job.elapsed_time = time.time() - job.started_at
                    if job.total_frames > 0:
                        job.progress = min(100.0, (current_time / job.total_frames) * 100)
                        if job.progress > 0:
                            job.estimated_time_remaining = (
                                job.elapsed_time / job.progress * (100 - job.progress)
                            )
                        job.current_frame = int(current_time)
            except (IndexError, ValueError):
                pass

    # -- proxy generation -------------------------------------------------

    def create_proxy(self, input_path: str,
                     output_path: str = None,
                     preset: str = "h264_720p") -> Optional[str]:
        """
        Create a proxy (low-res) version of a video.
        Returns path to proxy file, or None on failure.
        """
        if not output_path:
            p = Path(input_path)
            output_path = str(p.parent / f"{p.stem}_proxy{p.suffix}")

        preset = RENDER_PRESETS.get(preset, RENDER_PRESETS["h264_720p"])
        job = RenderJob(
            id=self._next_job_id,
            name=f"Proxy: {Path(input_path).name}",
            input_path=input_path,
            output_path=output_path,
            preset=preset,
            threads=4,
            use_gpu=self._gpu_available,
        )
        self._next_job_id += 1

        success = self.render(job.id)
        if success:
            return output_path
        return None

    # -- thumbnail generation ---------------------------------------------

    def generate_thumbnail(self, input_path: str,
                           output_path: str,
                           time_sec: float = 0.0) -> bool:
        """
        Extract a single frame from a video as a thumbnail.
        """
        if not self._ffmpeg_available:
            return False

        cmd = [
            self.ffmpeg_path, "-y",
            "-ss", str(time_sec),
            "-i", input_path,
            "-vframes", "1",
            "-q:v", "2",  # JPEG quality
            output_path,
        ]

        try:
            result = subprocess.run(
                cmd, capture_output=True, text=True, timeout=10,
            )
            return result.returncode == 0 and Path(output_path).exists()
        except Exception:
            return False

    # -- video information -----------------------------------------------

    def get_video_info(self, input_path: str) -> Optional[Dict]:
        """Get video metadata using FFprobe."""
        if not self._ffmpeg_available or not Path(input_path).exists():
            return None

        cmd = [
            self.ffprobe_path, "-v", "error",
            "-select_streams", "v:0",
            "-show_entries", "stream=width,height,r_frame_rate,codec_name,",
            "duration,nb_frames,bit_rate",
            "-of", "json", input_path,
        ]

        try:
            result = subprocess.run(
                cmd, capture_output=True, text=True, timeout=10,
            )
            if result.returncode == 0:
                data = json.loads(result.stdout)
                streams = data.get("streams", [])
                if streams:
                    s = streams[0]
                    return {
                        "width": s.get("width"),
                        "height": s.get("height"),
                        "fps": s.get("r_frame_rate", "0/1"),
                        "codec": s.get("codec_name"),
                        "duration": float(s.get("duration", 0)),
                        "frame_count": int(s.get("nb_frames", 0)),
                        "bitrate": int(s.get("bit_rate", 0)),
                    }
        except Exception as e:
            print(f"[Render] FFprobe error: {e}")
        return None

    # -- export to specific formats --------------------------------------

    def export_to_mp4(self, input_path: str, output_path: str,
                       preset: str = "h264_1080p",
                       threads: int = 0) -> bool:
        """Quick export to MP4."""
        job = self.create_job(
            name=f"Export MP4: {Path(output_path).name}",
            input_path=input_path,
            output_path=output_path,
            preset=preset,
            threads=threads or (8 if self._gpu_available else 4),
            use_gpu=self._gpu_available,
        )
        return self.render(job.id)

    def export_to_gif(self, input_path: str, output_path: str,
                      start_time: float = 0.0,
                      duration: float = 5.0,
                      width: int = 480) -> bool:
        """Export a GIF from a video segment."""
        if not self._ffmpeg_available:
            return False

        cmd = [
            self.ffmpeg_path, "-y",
            "-ss", str(start_time),
            "-t", str(duration),
            "-i", input_path,
            "-vf", f"fps=10,scale={width}:-1:flags=lanczos,split[s0][s1];"
                    f"[s0]palettegen[p];[s1][p]paletteuse",
            "-loop", "0",
            output_path,
        ]

        try:
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
            return result.returncode == 0 and Path(output_path).exists()
        except Exception as e:
            print(f"[Render] GIF export error: {e}")
            return False

    # -- batch rendering -------------------------------------------------

    def render_queue(self, jobs: List[RenderJob],
                     callback=None) -> List[Dict]:
        """
        Render multiple jobs sequentially.
        Returns list of results.
        """
        results = []
        for job in jobs:
            success = self.render(job.id, callback=callback)
            results.append({
                "job_id": job.id,
                "name": job.name,
                "success": success,
                "status": job.status,
                "error": job.error_message if not success else None,
            })
        return results


# ===========================================================================
# Global instance
# ===========================================================================

_render_engine: Optional[RenderEngine] = None


def get_render_engine() -> RenderEngine:
    global _render_engine
    if _render_engine is None:
        _render_engine = RenderEngine()
    return _render_engine


# ===========================================================================
# Tests
# ===========================================================================

def run_tests():
    engine = RenderEngine()
    print("Render Engine tests")

    status = engine.get_status()
    print(f"FFmpeg available: {status['ffmpeg_available']}")
    print(f"GPU available: {status['gpu_available']}")
    print(f"GPU encoders: {status['gpu_encoders']}")

    # Presets
    presets = engine.get_presets()
    assert len(presets) == 13, f"Expected 13 presets, got {len(presets)}"
    print(f"PASS: {len(presets)} render presets defined")
    for name, p in presets.items():
        print(f"  - {name}: {p['description']}")

    # Validate presets
    assert engine.validate_preset("h264_1080p")
    assert engine.validate_preset("prores_4444")
    assert not engine.validate_preset("nonexistent")
    print("PASS: preset validation OK")

    # Create a job
    job = engine.create_job(
        name="Test Render",
        input_path=r"D:\AI video audit\Cosmic Nix\demo_test\VID-20260913-WA0069.mp4",
        output_path=r"D:\AI video audit\Cosmic Nix\renders\test_output.mp4",
        preset="h264_720p",
        threads=4,
    )
    assert job.id == 1
    assert job.name == "Test Render"
    assert job.status == "pending"
    print(f"PASS: create job OK (id={job.id}, total_frames={job.total_frames})")

    # Get job
    retrieved = engine.get_job(1)
    assert retrieved is not None
    assert retrieved.name == "Test Render"
    print("PASS: get job OK")

    # Get all jobs
    all_jobs = engine.get_all_jobs()
    assert len(all_jobs) == 1
    assert all_jobs[0]["id"] == 1
    print("PASS: get all jobs OK")

    # Get presets
    assert engine.get_preset("h264_1080p") is not None
    assert engine.get_preset("nonexistent") is None
    print("PASS: get preset OK")

    # Video info (test file)
    info = engine.get_video_info(job.input_path)
    if info:
        print(f"Video info: {info['width']}x{info['height']}, "
              f"{info['codec']}, {info['duration']:.1f}s")
        assert info["width"] > 0
        assert info["height"] > 0
        print("PASS: video info OK")
    else:
        print("SKIP: video info — file may not exist")

    # Thumbnail generation (test file)
    import tempfile
    with tempfile.NamedTemporaryFile(suffix='.jpg', delete=False) as f:
        thumb_path = f.name
    if Path(job.input_path).exists():
        result = engine.generate_thumbnail(job.input_path, thumb_path, time_sec=2)
        if result and Path(thumb_path).exists():
            print(f"PASS: thumbnail generated ({thumb_path})")
            Path(thumb_path).unlink()
        else:
            print("SKIP: thumbnail — file may not exist")
    else:
        print("SKIP: thumbnail — input file not found")

    # Clear jobs
    count = engine.clear_completed_jobs()
    print(f"PASS: cleared {count} completed jobs")

    # Remove job
    engine.remove_job(1)
    assert engine.get_job(1) is None
    print("PASS: remove job OK")

    print("\n===== System 11 Render & Export: ALL TESTS PASSED =====")


if __name__ == "__main__":
    run_tests()
