#!/usr/bin/env python3
"""
Cosmic Nix - Standalone Render Engine
Headless rendering integration using FFmpeg, NVENC hardware encoding, and raw frame piping.
Zero external proprietary host dependencies.
"""

import subprocess
import os
import json
import time
import threading
from pathlib import Path
from typing import Optional, Dict, List, Any, Callable

# FFmpeg path (from env or system PATH)
FFMPEG_PATH = os.environ.get("FFMPEG_BIN", "ffmpeg")


class RenderEngine:
    """
    Standalone Render Engine supporting:
    1. FFmpeg hardware/software encoding (H.264/HEVC NVENC, ProRes, VP9, EXR/PNG sequences)
    2. Raw RGBA/PCM pipe muxing for native frame evaluation
    3. Multi-threaded CPU / GPU frame preparation
    """

    def __init__(self):
        self.ffmpeg_available = self._check_ffmpeg()
        self.active_jobs: Dict[int, Dict] = {}
        self.job_callback: Optional[Callable] = None

    def _check_ffmpeg(self) -> bool:
        """Check if FFmpeg is available"""
        try:
            result = subprocess.run(
                [FFMPEG_PATH, '-version'],
                capture_output=True,
                text=True,
                timeout=5
            )
            return result.returncode == 0
        except (FileNotFoundError, subprocess.TimeoutExpired):
            return False

    def get_render_capabilities(self) -> Dict:
        """Get available standalone render capabilities with live NVENC/GPU/CPU telemetry."""
        gpu_info = {}
        try:
            from system18_gpu_acceleration import detect_gpu
            gpu_info = detect_gpu()
        except Exception:
            gpu_info = {}

        enc = gpu_info.get('encoders') or {}
        codecs = {
            'h264_nvenc': bool(enc.get('h264_nvenc')),
            'hevc_nvenc': bool(enc.get('hevc_nvenc')),
            'av1_nvenc': bool(enc.get('av1_nvenc')),
            'libx264': bool(enc.get('libx264', self.ffmpeg_available)),
            'prores_ks': bool(enc.get('prores_ks', self.ffmpeg_available)),
            'png_seq': bool(enc.get('png_seq', self.ffmpeg_available)),
        }
        return {
            'standalone': True,
            'available': bool(self.ffmpeg_available),
            'ffmpeg': self.ffmpeg_available,
            'ffmpeg_bin': FFMPEG_PATH,
            'binary': FFMPEG_PATH,
            'versionLine': gpu_info.get('ffmpeg_version') or ('ffmpeg available' if self.ffmpeg_available else 'ffmpeg not found'),
            'gpu_acceleration': bool(gpu_info.get('nvenc_available') or gpu_info.get('opencl_available')),
            'codecs': codecs,
            'cpu_threads': gpu_info.get('cpu_threads') or (os.cpu_count() or 1),
            'gpu': {
                'name': gpu_info.get('gpu_name', 'None'),
                'vram_mb': gpu_info.get('gpu_vram', 0),
                'nvenc_available': bool(gpu_info.get('nvenc_available')),
                'hevc_nvenc_available': bool(gpu_info.get('hevc_nvenc_available')),
                'opencl_available': bool(gpu_info.get('opencl_available')),
            },
            'supported_formats': [
                'mp4', 'mov', 'avi', 'mkv', 'webm',
                'prores', 'dnxhd', 'image_sequence', 'gif', 'exr'
            ]
        }
    
    def render_with_ffmpeg(self, input_path: str, output_path: str,
                           settings: Dict = None) -> Dict:
        """
        Render/encode video using FFmpeg.
        Supports: H.264/HEVC NVENC, H.264/H.265 x264, WebM, ProRes, DNxHD, GIF.
        """
        if not self.ffmpeg_available:
            return {'success': False, 'error': 'FFmpeg not found'}
        
        if not input_path or not os.path.exists(input_path):
            return {'success': False, 'error': 'Input file not found'}
        
        settings = settings or {}
        
        # Build FFmpeg command
        cmd = [FFMPEG_PATH, '-y']
        
        # Input
        cmd.extend(['-i', input_path])
        
        # Video codec and settings
        video_codec = settings.get('video_codec', 'libx264')
        crf = settings.get('crf', 20)
        preset = settings.get('preset', 'medium')
        tune = settings.get('tune', 'film')
        use_hw = bool(settings.get('hardware_acceleration'))

        if video_codec == 'h264_nvenc' or (use_hw and video_codec == 'libx264'):
            cmd.extend([
                '-c:v', 'h264_nvenc',
                '-preset', 'p5',
                '-tune', 'hq',
                '-rc', 'vbr',
                '-cq', str(crf),
                '-b:v', '0',
                '-pix_fmt', 'yuv420p',
                '-movflags', '+faststart',
            ])
        elif video_codec == 'hevc_nvenc' or (use_hw and video_codec in ('libx265', 'hevc')):
            cmd.extend([
                '-c:v', 'hevc_nvenc',
                '-preset', 'p5',
                '-tune', 'hq',
                '-rc', 'vbr',
                '-cq', str(crf),
                '-b:v', '0',
                '-pix_fmt', 'yuv420p',
                '-movflags', '+faststart',
            ])
        elif video_codec in ['libx264', 'libx265']:
            cmd.extend(['-c:v', video_codec, '-crf', str(crf), '-preset', preset, '-tune', tune, '-pix_fmt', 'yuv420p'])
        elif video_codec == 'libvpx-vp9':
            cmd.extend(['-c:v', 'libvpx-vp9'])
            cmd.extend(['-crf', str(crf)])
            cmd.extend(['-b:v', '0'])
            cmd.extend(['-pix_fmt', 'yuva420p'])
            
        elif video_codec in ('prores', 'prores_ks'):
            cmd.extend(['-c:v', 'prores_ks', '-profile:v', str(settings.get('prores_profile', 4)), '-pix_fmt', 'yuva444p10le'])
            
        elif video_codec == 'dnxhd':
            cmd.extend(['-c:v', 'dnxhd'])
            cmd.extend(['-b:v', str(settings.get('dnxhd_bitrate', '36M'))])
            
        elif video_codec == 'gif':
            cmd.extend(['-c:v', 'gif'])
        
        # Audio settings
        if not settings.get('no_audio', False):
            audio_codec = settings.get('audio_codec', 'aac')
            audio_bitrate = settings.get('audio_bitrate', '192k')
            
            if audio_codec == 'aac':
                cmd.extend(['-c:a', 'aac', '-b:a', audio_bitrate])
            elif audio_codec == 'mp3':
                cmd.extend(['-c:a', 'mp3', '-b:a', audio_bitrate])
            elif audio_codec == 'copy':
                cmd.extend(['-c:a', 'copy'])
        
        # Video filters
        if settings.get('filters'):
            filter_chain = settings['filters']
            if isinstance(filter_chain, list):
                filter_chain = ','.join(filter_chain)
            cmd.extend(['-vf', filter_chain])
        
        # Frame rate
        if settings.get('fps'):
            cmd.extend(['-r', str(settings['fps'])])
        
        # Resolution
        if settings.get('width') and settings.get('height'):
            cmd.extend(['-vf', f'scale={settings["width"]}:{settings["height"]}'])
        
        # Output
        cmd.append(output_path)
        
        try:
            result = subprocess.run(
                cmd,
                capture_output=True,
                text=True,
                timeout=3600  # 1 hour
            )
            
            if result.returncode == 0:
                return {
                    'success': True,
                    'output': output_path,
                    'message': 'FFmpeg encode complete'
                }
            else:
                return {
                    'success': False,
                    'error': result.stderr[:1000] if result.stderr else 'Unknown FFmpeg error'
                }
                
        except subprocess.TimeoutExpired:
            return {'success': False, 'error': 'FFmpeg timeout (1 hour exceeded)'}
        except Exception as e:
            return {'success': False, 'error': str(e)}
    
    def create_test_render(self, output_path: str, duration: float = 10,
                           resolution: str = '1920x1080', fps: int = 30) -> Dict:
        """Create a test render using FFmpeg test sources"""
        output_path = Path(output_path)
        output_path.parent.mkdir(parents=True, exist_ok=True)
        
        cmd = [
            FFMPEG_PATH, '-y',
            '-f', 'lavfi', '-i', f'color=c=black:size={resolution}:rate={fps}:duration={duration}',
            '-f', 'lavfi', '-i', f'testsrc=size={resolution}:rate={fps}:duration={duration}:sar=1',
            '-f', 'lavfi', '-i', f'sine=frequency=440:duration={duration}:sample_rate=48000',
            '-c:v', 'libx264',
            '-preset', 'fast',
            '-crf', '18',
            '-c:a', 'aac',
            '-b:a', '192k',
            '-shortest',
            str(output_path)
        ]
        
        try:
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
            
            if result.returncode == 0:
                return {
                    'success': True,
                    'path': str(output_path),
                    'message': 'Test render created'
                }
            else:
                return {
                    'success': False,
                    'error': result.stderr[:500]
                }
        except Exception as e:
            return {'success': False, 'error': str(e)}
    
    def stop_render(self, job_id: int) -> bool:
        """Stop an active render job"""
        if job_id in self.active_jobs:
            process = self.active_jobs[job_id]['process']
            process.terminate()
            try:
                process.wait(timeout=10)
            except subprocess.TimeoutExpired:
                process.kill()
            return True
        return False
    
    def get_job_status(self, job_id: int) -> Optional[Dict]:
        """Get status of a render job"""
        return self.active_jobs.get(job_id)


# Global render engine instance
render_engine: Optional[RenderEngine] = None


def get_render_engine() -> RenderEngine:
    """Get or create render engine instance"""
    global render_engine
    if render_engine is None:
        render_engine = RenderEngine()
    return render_engine
