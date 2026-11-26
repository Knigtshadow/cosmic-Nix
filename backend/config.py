#!/usr/bin/env python3
"""
Video Editor AI - Configuration
All settings centralized in one file.
"""

import os
import sys
from pathlib import Path

# ==================== PATHS ====================

# When frozen by PyInstaller, `__file__` lives inside a temporary extraction
# directory and disappears on exit. BUNDLE_DIR is where read-only assets
# (static/, models/, system*.py) live; BASE_DIR is where user data is written.

IS_FROZEN = bool(getattr(sys, 'frozen', False))
BUNDLE_DIR = Path(getattr(sys, '_MEIPASS', Path(__file__).parent))

# Writable data root. The Electron supervisor sets COSMIC_ROOT to a stable
# per-user directory so uploads, projects and renders survive app updates.
_env_root = os.environ.get('COSMIC_ROOT')
if _env_root:
    BASE_DIR = Path(_env_root).expanduser().resolve()
elif IS_FROZEN:
    _appdata = os.environ.get('APPDATA') or os.environ.get('LOCALAPPDATA')
    BASE_DIR = Path(_appdata) / 'Cosmic Nix' if _appdata else Path.home() / '.cosmic-nix'
else:
    BASE_DIR = Path(__file__).parent.parent  # Points to Cosmic Nix/

# Backend directory (read-only bundled Python modules + static assets)
BACKEND_DIR = BUNDLE_DIR

# Writable data directory (backend/ in dev, %APPDATA%\Cosmic Nix when frozen)
DATA_DIR = BASE_DIR if (IS_FROZEN or _env_root) else Path(__file__).parent

# Upload folder (videos)
UPLOAD_FOLDER = BASE_DIR / 'uploads'

# Demo/test videos folder
DEMO_FOLDER = BASE_DIR / 'demo_test'

# Database path
DATABASE_PATH = DATA_DIR / 'projects.db'

# Models directory (for ONNX ML models)
MODELS_DIR = BACKEND_DIR / 'models'

# Thumbnails cache
THUMBNAILS_DIR = DATA_DIR / 'thumbnails'

# Render output directory
RENDER_OUTPUT_DIR = BASE_DIR / 'renders'

# ==================== SERVER SETTINGS ====================

# Server host and port
SERVER_HOST = os.environ.get('SERVER_HOST', '127.0.0.1')
SERVER_PORT = int(os.environ.get('SERVER_PORT', 5000))

# Debug mode
DEBUG = os.environ.get('DEBUG', 'true').lower() == 'true'

# Secret key for sessions
SECRET_KEY = os.environ.get('SECRET_KEY', 'video-editor-ai-secret-change-in-production')

# ==================== FILE LIMITS ====================

# Maximum upload size (500 MB)
MAX_CONTENT_LENGTH = 500 * 1024 * 1024

# Allowed video extensions
ALLOWED_VIDEO_EXTENSIONS = {
    '.mp4', '.mov', '.avi', '.mkv', '.webm', 
    '.m4v', '.mpeg', '.mpg', '.wmv', '.flv'
}

# Allowed image extensions (for thumbnails, photos)
ALLOWED_IMAGE_EXTENSIONS = {
    '.jpg', '.jpeg', '.png', '.gif', '.bmp', '.tiff', '.webp'
}

# Allowed audio extensions
ALLOWED_AUDIO_EXTENSIONS = {
    '.mp3', '.wav', '.aac', '.ogg', '.flac', '.m4a', '.wma'
}

# ==================== STANDALONE NATIVE RENDERER SETTINGS ====================

FFMPEG_BIN = os.environ.get('FFMPEG_BIN', 'ffmpeg')
FFPROBE_BIN = os.environ.get('FFPROBE_BIN', 'ffprobe')
ENGINE_WORKERS = int(os.environ.get('COSMIC_ENGINE_WORKERS', os.cpu_count() or 4))

# ==================== ADOBE AFTER EFFECTS BACKEND (optional) ====================
# AE is an *optional* export backend. Everything degrades to FFmpeg when the
# install is missing, so config must never raise on import.

AE_INSTALL_PATH = Path(os.environ.get(
    'COSMIC_AE_PATH',
    r'E:\Adobe Apps\Adobe After Effects 2026',
))
AE_SUPPORT_DIR = AE_INSTALL_PATH / 'Support Files'
AE_AERENDER = AE_SUPPORT_DIR / 'aerender.exe'
AE_AFTERFX = AE_SUPPORT_DIR / 'AfterFX.exe'
AE_AVAILABLE = AE_AERENDER.exists() and AE_AFTERFX.exists()

# Where generated .jsx/.aep/.log job artifacts go. Kept inside the writable
# data dir so a frozen install does not litter the bundle.
AE_JOBS_DIR = DATA_DIR / 'ae_jobs'

# ==================== RENDER SETTINGS ====================

# Default render settings
DEFAULT_RENDER_SETTINGS = {
    'video_codec': 'libx264',  # or 'h264_nvenc' for GPU
    'crf': 23,  # Quality (18-28, lower is better)
    'preset': 'medium',  # encoding speed
    'tune': 'film',  # content type optimization
    'audio_codec': 'aac',
    'audio_bitrate': '192k',
    'hardware_acceleration': True,  # RTX 5050 NVENC
    'fps': 30,
    'output_format': 'mp4',
}

# MFR (Multi-Frame Rendering) settings for RTX 5050
MFR_SETTINGS = {
    'enabled': True,
    'cpu_percent': 80,  # Use up to 80% CPU
    'mem_disk_cache': 60,  # 60% for disk cache
    'mem_max_usage': 85,  # 85% max RAM usage
}

# ==================== GPU SETTINGS (RTX 5050) ====================

GPU_CONFIG = {
    'cuda_available': True,
    'gpu_memory_mb': 8192,
    'preferred_gpu_effects': True,
}

# ==================== ML MODEL SETTINGS ====================

ML_CONFIG = {
    'onnx_runtime_available': False,  # Will be set at runtime
    'models_dir': str(MODELS_DIR),
    'default_language': 'en',
    'supported_languages': ['en', 'zh-cn', 'zh-tw', 'ja', 'ko', 'es', 'fr', 'de', 'it', 'pt', 'nl', 'sv', 'nb', 'da'],
    'face_detection_model': 'opencv_haar_cascade',  # Default fallback
    'transcription_model': 'whisper-tiny',  # Whisper model size
}

# ==================== PROJECT DEFAULTS ====================

PROJECT_DEFAULTS = {
    'width': 1920,
    'height': 1080,
    'fps': 30.0,
    'duration': 0,
    'background_color': [0, 0, 0],  # Black
    'preset': 'HD_1080p_30fps',
}

# Available project presets
PROJECT_PRESETS = {
    'HD_720p_24fps': {'width': 1280, 'height': 720, 'fps': 24},
    'HD_720p_30fps': {'width': 1280, 'height': 720, 'fps': 30},
    'HD_1080p_24fps': {'width': 1920, 'height': 1080, 'fps': 24},
    'HD_1080p_30fps': {'width': 1920, 'height': 1080, 'fps': 30},
    'HD_1080p_60fps': {'width': 1920, 'height': 1080, 'fps': 60},
    '4K_2160p_24fps': {'width': 3840, 'height': 2160, 'fps': 24},
    '4K_2160p_30fps': {'width': 3840, 'height': 2160, 'fps': 30},
    '4K_2160p_60fps': {'width': 3840, 'height': 2160, 'fps': 60},
    'Instagram_1080x1350': {'width': 1080, 'height': 1350, 'fps': 30},
    'TikTok_1080x1920': {'width': 1080, 'height': 1920, 'fps': 30},
    'YouTube_1920x1080': {'width': 1920, 'height': 1080, 'fps': 30},
    'YouTube_1280x720': {'width': 1280, 'height': 720, 'fps': 30},
}

# ==================== EFFECTS DEFAULTS ====================

EFFECTS_DEFAULTS = {
    'transform': {
        'anchor_point': [0, 0],
        'position': [0, 0],
        'scale': [100, 100],
        'rotation': 0,
        'opacity': 100,
    },
    'color_correction': {
        'exposure': 0,
        'contrast': 100,
        'brightness': 0,
        'saturation': 100,
        'temperature': 50,
        'tint': 50,
    },
    'blur': {
        'blur_radius': 0,
        'quality': 'high',
    },
    'keying': {
        'key_color': [0, 255, 0, 255],  # Green screen
        'matte_generation': 'default',
    },
}

# ==================== TIMELINE DEFAULTS ====================

TIMELINE_DEFAULTS = {
    'snap_to_items': True,
    'snap_to_playhead': True,
    'min_frame_duration': 1,  # Minimum clip duration (frames)
    'max_tracks': 50,
    'max_clips_per_track': 1000,
}

# ==================== EXPORT DEFAULTS ====================

EXPORT_DEFAULTS = {
    'format': 'mp4',
    'resolution': '1920x1080',
    'fps': 30,
    'quality': 'medium',  # 'high', 'medium', 'low'
    'bitrate': None,  # None = auto from CRF
    'audio_codec': 'aac',
    'audio_bitrate': '192k',
    'include_audio': True,
}

# ==================== DATABASE SETTINGS ====================

DATABASE_SETTINGS = {
    'path': str(DATABASE_PATH),
    'check_same_thread': False,
    'timeout': 30,
}

# ==================== THUMBNAIL SETTINGS ====================

THUMBNAIL_SETTINGS = {
    'size': (320, 180),  # Width x Height
    'format': 'jpg',
    'quality': 85,
    'time_offset': 1.0,  # Seconds into video for thumbnail
}

# ==================== LOG SETTINGS ====================

LOG_SETTINGS = {
    'level': 'INFO',  # DEBUG, INFO, WARNING, ERROR
    'file': str(BACKEND_DIR / 'server.log'),
    'max_size_mb': 10,
    'backup_count': 5,
}

# ==================== ENVIRONMENT DETECTION ====================

# Auto-detect environment
ENV = os.environ.get('APP_ENV', 'development')  # 'development', 'production'

if ENV == 'production':
    DEBUG = False
