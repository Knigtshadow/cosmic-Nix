#!/usr/bin/env python3
"""
Video Editor AI - Configuration
All settings centralized in one file.
"""

import os
from pathlib import Path

# ==================== PATHS ====================

# Base directory (Cosmic Nix/)
BASE_DIR = Path(__file__).parent.parent  # Points to Cosmic Nix/

# Backend directory
BACKEND_DIR = Path(__file__).parent

# Design file directory (Phoenix UI)
DESIGN_FILE_DIR = BACKEND_DIR / 'static'

# Upload folder (videos)
UPLOAD_FOLDER = BASE_DIR / 'uploads'

# Demo/test videos folder
DEMO_FOLDER = BASE_DIR / 'demo_test'

# Database path
DATABASE_PATH = BACKEND_DIR / 'projects.db'

# Models directory (for ONNX ML models)
MODELS_DIR = BACKEND_DIR / 'models'

# Thumbnails cache
THUMBNAILS_DIR = BACKEND_DIR / 'thumbnails'

# AIO cache directories (used by routes/cache.py)
CACHE_DIR_AIO = BASE_DIR / 'cache'
THUMBNAIL_CACHE_DIR = CACHE_DIR_AIO / 'thumbnails'
PROXY_CACHE_DIR = CACHE_DIR_AIO / 'proxies'
FRAME_CACHE_DIR = CACHE_DIR_AIO / 'frames'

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

# ==================== AFTER EFFECTS INTEGRATION ====================

# After Effects 2026 installation path (from AE2026_KNOWLEDGE.md)
AE_INSTALL_PATH = Path(r"E:/Adobe Apps/Adobe After Effects 2026")

# AE executables
AE_AERENDER = AE_INSTALL_PATH / "Support Files" / "aerender.exe"
AE_AFTERFX = AE_INSTALL_PATH / "Support Files" / "AfterFX.exe"

# Check if AE is installed
AE_AVAILABLE = AE_AERENDER.exists()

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
    'cuda_available': True,  # RTX 5050 has CUDA
    'cuda_version': '12.8',  # CUDA version for AE 2026
    'gpu_memory_mb': 8192,  # 8GB VRAM
    'gpu_name': 'NVIDIA RTX 5050',
    'preferred_gpu_effects': True,  # Use GPU shaders (.csod)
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
