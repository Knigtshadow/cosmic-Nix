#!/usr/bin/env python3
"""
Shared state for the Cosmic Nix backend.

This module holds the Flask app, database connection, engine singletons,
and helper functions that are shared across all route blueprints.
"""

import os
import json
import subprocess
from pathlib import Path
from flask import Flask, send_from_directory, jsonify
from werkzeug.utils import secure_filename
from typing import Dict, Any, Optional

from config import (
    BASE_DIR, BACKEND_DIR, UPLOAD_FOLDER, DEMO_FOLDER,
    DATABASE_PATH, MODELS_DIR, THUMBNAILS_DIR, RENDER_OUTPUT_DIR,
    SECRET_KEY, MAX_CONTENT_LENGTH, DEBUG, SERVER_HOST, SERVER_PORT,
    ALLOWED_VIDEO_EXTENSIONS, AE_AVAILABLE, AE_AERENDER,
    DEFAULT_RENDER_SETTINGS, MFR_SETTINGS, GPU_CONFIG, ML_CONFIG,
    PROJECT_DEFAULTS, PROJECT_PRESETS, TIMELINE_DEFAULTS,
    EXPORT_DEFAULTS, THUMBNAIL_SETTINGS, DESIGN_FILE_DIR
)
from database import Database, get_db

# Module-level singletons (initialized on first access)
_db: Optional[Database] = None
_app: Optional[Flask] = None
_effects_engine = None
_render_engine = None
_ml_engine = None


def get_db() -> Database:
    """Get or create the database singleton."""
    global _db
    if _db is None:
        _db = Database(DATABASE_PATH)
    return _db


# Module-level database instance (for direct import)
db = get_db()


def get_app() -> Flask:
    """Get or create the Flask app singleton."""
    global _app
    if _app is None:
        _app = create_app()
    return _app


# ==============================================================================
# VIDEO INFO SERVICE
# ==============================================================================

def get_video_metadata(video_path: str) -> dict:
    """Extract video metadata using ffprobe."""
    cmd = [
        'ffprobe', '-v', 'quiet', '-print_format', 'json',
        '-show_format', '-show_streams', video_path
    ]

    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        if result.returncode != 0:
            return {'error': f'ffprobe failed: {result.stderr[:200]}'}

        data = json.loads(result.stdout)
        format_info = data.get('format', {})

        video_stream = None
        audio_stream = None

        for stream in data.get('streams', []):
            if stream.get('codec_type') == 'video' and video_stream is None:
                video_stream = stream
            elif stream.get('codec_type') == 'audio' and audio_stream is None:
                audio_stream = stream

        return {
            'path': video_path,
            'filename': os.path.basename(video_path),
            'format': {
                'name': format_info.get('format_name', ''),
                'duration': float(format_info.get('duration', 0)),
                'bit_rate': int(format_info.get('bit_rate', 0)),
                'size': int(format_info.get('size', 0)),
            },
            'video_stream': {
                'codec': video_stream.get('codec_name', '') if video_stream else '',
                'width': int(video_stream.get('width', 0)) if video_stream else 0,
                'height': int(video_stream.get('height', 0)) if video_stream else 0,
                'frame_rate': float(video_stream.get('r_frame_rate', '1/1').split('/')[0]) if video_stream and video_stream.get('r_frame_rate') else 0,
                'bit_rate': int(video_stream.get('bit_rate', 0)) if video_stream and video_stream.get('bit_rate') else 0,
            } if video_stream else None,
            'audio_stream': {
                'codec': audio_stream.get('codec_name', '') if audio_stream else '',
                'sample_rate': int(audio_stream.get('sample_rate', 0)) if audio_stream else 0,
                'channels': int(audio_stream.get('channels', 0)) if audio_stream else 0,
            } if audio_stream else None,
        }

    except json.JSONDecodeError:
        return {'error': 'Failed to parse ffprobe output'}
    except subprocess.TimeoutExpired:
        return {'error': 'ffprobe timeout'}
    except Exception as e:
        return {'error': str(e)}


def create_test_video(output_path: str, duration: float = 30, resolution: str = "1280x720") -> dict:
    """Create a test video using FFmpeg test sources."""
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)

    cmd = [
        'ffmpeg', '-y',
        '-f', 'lavfi', '-i', f'testsrc=duration={duration}:size={resolution}:rate=30',
        '-f', 'lavfi', '-i', f'sine=frequency=440:duration={duration}',
        '-c:v', 'libx264', '-pix_fmt', 'yuv420p',
        '-c:a', 'aac', '-b:a', '128k',
        '-shortest',
        str(output_path)
    ]

    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=120)
        if result.returncode == 0:
            return {'success': True, 'path': str(output_path), 'message': 'Test video created'}
        return {'success': False, 'error': f'FFmpeg error: {result.stderr[:200]}'}
    except subprocess.TimeoutExpired:
        return {'success': False, 'error': 'FFmpeg timeout'}
    except Exception as e:
        return {'success': False, 'error': str(e)}


# ==============================================================================
# FILE VALIDATION
# ==============================================================================

def allowed_file(filename: str, extensions: set = None) -> bool:
    """Check if file extension is allowed."""
    if extensions is None:
        extensions = ALLOWED_VIDEO_EXTENSIONS
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in extensions


def get_extension(filename: str) -> str:
    """Get file extension in lowercase."""
    return '.' + filename.rsplit('.', 1)[1].lower() if '.' in filename else ''


# ==============================================================================
# THUMBNAIL GENERATION
# ==============================================================================

def generate_thumbnail(video_path: str, output_path: str = None, time_offset: float = 1.0) -> dict:
    """Generate a thumbnail from a video."""
    output_path = output_path or f"{video_path.rsplit('.', 1)[0]}_thumb.jpg"
    
    cmd = [
        'ffmpeg', '-i', video_path,
        -ss, str(int(time_offset) - 1),
        -t, '1',
        -vframes, '1',
        '-vf', 'thumbnail',
        '-y',
        output_path
    ]

    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=60)
        if result.returncode == 0 and os.path.exists(output_path):
            return {'success': True, 'path': output_path, 'time_offset': time_offset}
        return {'success': False, 'error': 'Thumbnail generation failed'}
    except subprocess.TimeoutExpired:
        return {'success': False, 'error': 'FFmpeg timeout'}
    except Exception as e:
        return {'success': False, 'error': str(e)}


# ==============================================================================
# FLASK APP HELPERS
# ==============================================================================

def create_app(config: Flask = None) -> Flask:
    """Create and configure the Flask app."""
    if config is None:
        config = Flask(__name__, static_url_path='', static_folder='static')
    
    config.config['UPLOAD_FOLDER'] = str(UPLOAD_FOLDER)
    config.config['MAX_CONTENT_LENGTH'] = MAX_CONTENT_LENGTH
    config.config['SECRET_KEY'] = SECRET_KEY

    # Ensure required directories exist
    for folder in [UPLOAD_FOLDER, DEMO_FOLDER, MODELS_DIR, THUMBNAILS_DIR, RENDER_OUTPUT_DIR]:
        folder.mkdir(parents=True, exist_ok=True)

    return config


# Module-level app instance (for direct import)
app = get_app()


# ==============================================================================
# ENGINE SINGLETONS (lazy-loaded)
# ==============================================================================

def get_effects_engine() -> Any:
    """Get or create the effects engine singleton."""
    global _effects_engine
    if _effects_engine is None:
        from effects_engine import LegacyEffectsEngine, get_legacy_effects_engine, EFFECT_DEFINITIONS
        _effects_engine = get_legacy_effects_engine()
    return _effects_engine


def get_render_engine() -> Any:
    """Get or create the render engine singleton."""
    global _render_engine
    if _render_engine is None:
        from render_engine import AERenderEngine, get_render_engine
        _render_engine = get_render_engine()
    return _render_engine


def get_ml_engine() -> Any:
    """Get or create the ML engine singleton."""
    global _ml_engine
    if _ml_engine is None:
        from ml_engine import MLEngine, get_ml_engine, MLFeatures
        _ml_engine = get_ml_engine()
    return _ml_engine


# Module-level engine instances (for direct import)
effects_engine = get_effects_engine()
render_engine = get_render_engine()
ml_engine = get_ml_engine()


def get_project_manager() -> Any:
    """Get or create the project manager singleton."""
    from system1_project_mgr import ProjectManager
    return ProjectManager()


def get_media_importer() -> Any:
    """Get or create the media importer singleton."""
    from system2_media_import import MediaImporter
    return MediaImporter()


def get_asset_browser() -> Any:
    """Get or create the asset browser singleton."""
    from system2_media_import import AssetBrowser
    return AssetBrowser()


def get_drag_drop_handler() -> Any:
    """Get or create the drag-drop handler singleton."""
    from system2_media_import import DragDropHandler
    return DragDropHandler()


def get_timeline() -> Any:
    """Get or create the timeline singleton."""
    from system3_timeline import Timeline
    return Timeline()


def get_compositor_engine() -> Any:
    """Get or create the compositor engine singleton."""
    from system4_compositor import CompositorEngine
    return CompositorEngine()


# ==============================================================================
# DATABASE HELPERS
# ==============================================================================

def create_clip(
    track_id: int,
    name: str,
    clip_type: str,
    source_path: str,
    duration: float,
    start_time: float
) -> Optional[int]:
    """Create a new clip in the database."""
    db = get_db()
    clip_id = db.create_clip(
        track_id=track_id,
        name=name,
        clip_type=clip_type,
        source_path=source_path,
        duration=duration,
        start_time=start_time
    )
    return clip_id


def update_clip(clip_id: int, **kwargs) -> bool:
    """Update a clip by ID."""
    db = get_db()
    return db.update_clip(clip_id, **kwargs)


def get_clip_by_source(source_path: str) -> Optional[dict]:
    """Get a clip by its source path."""
    db = get_db()
    return db.get_clip_by_source(source_path)


def delete_clip(clip_id: int) -> bool:
    """Delete a clip by ID."""
    db = get_db()
    return db.delete_clip(clip_id)


# ==============================================================================
# CLASS IMPORTS (for direct import by route modules)
# ==============================================================================

from database import Database
from effects_engine import EFFECT_DEFINITIONS
from system1_project_mgr import ProjectManager
from system2_media_import import MediaImporter, AssetBrowser, DragDropHandler
from system3_timeline import Track, Clip, Timeline
from system4_compositor import CompositorEngine
from ml_engine import MLFeatures

__all__ = [
    # Core state
    'get_db', 'db', 'get_app', 'app',
    # Database
    'Database',
    # Video metadata
    'get_video_metadata',
    'create_test_video',
    # File validation
    'allowed_file',
    'get_extension',
    # Thumbnail generation
    'generate_thumbnail',
    # Flask app
    'create_app',
    # Engine singletons
    'get_effects_engine', 'effects_engine',
    'get_render_engine', 'render_engine',
    'get_ml_engine', 'ml_engine',
    # Database helpers
    'create_clip',
    'update_clip',
    'get_clip_by_source',
    'delete_clip',
    # System singletons
    'get_project_manager',
    'get_media_importer',
    'get_asset_browser',
    'get_drag_drop_handler',
    'get_timeline',
    'get_compositor_engine',
    # Class imports
    'EFFECT_DEFINITIONS',
    'ProjectManager',
    'MediaImporter', 'AssetBrowser', 'DragDropHandler',
    'Track', 'Clip', 'Timeline',
    'CompositorEngine',
    'MLFeatures',
]
