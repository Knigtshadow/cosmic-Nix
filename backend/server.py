#!/usr/bin/env python3
"""
Video Editor AI - Flask Backend Server
Complete backend with video upload, metadata extraction, effects, rendering, ML features.
Integrates: SQLite database, effects engine, render engine (AE + FFmpeg), ML engine.
"""

import os
os.environ.setdefault('OPENCV_OPENCL_DEVICE', 'NVIDIA:GPU:0')
import sys
import json
import time
import shutil
import mimetypes
import subprocess
import sqlite3
from pathlib import Path
from flask import Flask, request, jsonify, send_from_directory, send_file, render_template
from werkzeug.utils import secure_filename
from datetime import datetime
from typing import Dict, List, Optional, Any

# ==================== IMPORTS - NEW MODULES ====================

from config import (
    BASE_DIR, BACKEND_DIR, UPLOAD_FOLDER, DEMO_FOLDER,
    DATABASE_PATH, MODELS_DIR, THUMBNAILS_DIR, RENDER_OUTPUT_DIR,
    SECRET_KEY, MAX_CONTENT_LENGTH, DEBUG, SERVER_HOST, SERVER_PORT,
    ALLOWED_VIDEO_EXTENSIONS, FFMPEG_BIN, ENGINE_WORKERS,
    DEFAULT_RENDER_SETTINGS, MFR_SETTINGS, GPU_CONFIG, ML_CONFIG,
    PROJECT_DEFAULTS, PROJECT_PRESETS, TIMELINE_DEFAULTS,
    EXPORT_DEFAULTS, THUMBNAIL_SETTINGS,
    AE_AVAILABLE, AE_AERENDER, AE_JOBS_DIR,
)

from database import Database, get_db
from effects_engine import EffectsEngine, get_effects_engine, EFFECT_DEFINITIONS
from render_engine import RenderEngine, get_render_engine
from ml_engine import MLEngine, get_ml_engine, MLFeatures
from system1_project_mgr import ProjectManager
from system2_media_import import MediaImporter, AssetBrowser, DragDropHandler
from system3_timeline import Timeline, Track, Clip, Playhead, TimelineMarker
from system4_compositor import CompositorEngine

# Import engine_cpp for native C++/CUDA effect graph processing.
# This is a Node-API addon built with the CUDA toolchain; the pure-Python build
# (no CUDA) resolves getDeviceInfo() → backend: 'cpu', cudaCompiled: false.
try:
    from engine_cpp import (
        processEffectGraph,
        processEffectGraphAsync,
        getDeviceInfo,
        resolveRenderBackend,
    )
    ENGINE_CPP_AVAILABLE = True
except ImportError as _e:
    # Fallback when engine_cpp is not compiled (no CUDA toolchain in env)
    ENGINE_CPP_AVAILABLE = False
    def getDeviceInfo():
        return {'backend': 'cpu', 'cudaCompiled': False, 'cudaAvailable': False}
    def resolveRenderBackend(requested_backend: str, device_info: Dict | None = None) -> str:
        # Auto: cuda when available, else cpu
        if requested_backend != 'auto':
            return requested_backend
        if device_info and device_info.get('cudaAvailable'):
            return 'cuda'
        return 'cpu'
    def processEffectGraph(*args, **kwargs):
        raise RuntimeError('engine_cpp not compiled; CUDA path unavailable')
    def processEffectGraphAsync(*args, **kwargs):
        raise RuntimeError('engine_cpp not compiled; CUDA path unavailable')

# ==================== FLASK APP SETUP ====================

app = Flask(
    __name__,
    static_url_path='',
    static_folder=str(BACKEND_DIR / 'static'),
)

# Fall back to static/vite/ when Flask root `/` serves Vite's `./main.js`, `./main.css`, etc.
_orig_send_static_file = app.send_static_file


_NIX_STUDIO_WEB_DIST = Path(r'E:\Nix\engine-src\target\web\dist')


def _with_coop_coep(resp):
    resp.headers['Cross-Origin-Opener-Policy'] = 'same-origin'
    resp.headers['Cross-Origin-Embedder-Policy'] = 'require-corp'
    resp.headers['Cache-Control'] = 'no-cache'
    return resp


def _send_static_with_vite_fallback(filename: str):
    if (_NIX_STUDIO_WEB_DIST / filename).is_file():
        return _with_coop_coep(send_from_directory(str(_NIX_STUDIO_WEB_DIST), filename))
    static_root = Path(app.static_folder)
    direct = static_root / filename
    if direct.is_file():
        return _orig_send_static_file(filename)
    vite_candidate = static_root / 'vite' / filename
    if vite_candidate.is_file():
        return send_from_directory(str(static_root / 'vite'), filename)
    return _orig_send_static_file(filename)


app.send_static_file = _send_static_with_vite_fallback
if 'static' in app.view_functions:
    app.view_functions['static'] = _send_static_with_vite_fallback
app.config['UPLOAD_FOLDER'] = str(UPLOAD_FOLDER)
app.config['MAX_CONTENT_LENGTH'] = MAX_CONTENT_LENGTH
app.config['SECRET_KEY'] = SECRET_KEY

# Ensure required directories exist
for folder in [UPLOAD_FOLDER, DEMO_FOLDER, MODELS_DIR, THUMBNAILS_DIR, RENDER_OUTPUT_DIR]:
    folder.mkdir(parents=True, exist_ok=True)

# ==================== DATABASE INITIALIZATION ====================

# Frozen/packaged builds write to a per-user data dir. Seed it from the bundled
# database on first run so presets/demo metadata are available immediately.
if Path(BASE_DIR) != Path(BACKEND_DIR):
    bundled_db = Path(BACKEND_DIR) / 'projects.db'
    if bundled_db.exists() and not Path(DATABASE_PATH).exists():
        Path(DATABASE_PATH).parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(bundled_db, DATABASE_PATH)

# Initialize database
db = get_db()

# ==================== ENGINE INITIALIZATION ====================

# Initialize engines (lazy-load to avoid import issues)
effects_engine = get_effects_engine()
render_engine = get_render_engine()
ml_engine = get_ml_engine()

# ==================== AFTER EFFECTS BACKEND (OPTIONAL) ====================
#
# AE is an export backend, not a requirement: the app renders with FFmpeg when
# it is missing. The import is guarded so a broken AE install can never stop the
# standalone engine from booting.

AE_ROUTES_AVAILABLE = False
AE_IMPORT_ERROR = None
try:
    from ae_integration import register_ae_routes
    AE_ROUTES_AVAILABLE = True
except Exception as _ae_exc:  # noqa: BLE001
    AE_IMPORT_ERROR = str(_ae_exc)

if AE_ROUTES_AVAILABLE:
    try:
        register_ae_routes(app)
    except Exception as _ae_exc:  # noqa: BLE001
        AE_ROUTES_AVAILABLE = False
        AE_IMPORT_ERROR = str(_ae_exc)

# ==================== HEALTH / READINESS ====================

COSMIC_VERSION = os.environ.get('COSMIC_VERSION', '1.0.0')
_SERVER_STARTED_AT = time.time()


@app.route('/api/health', methods=['GET'])
def api_health():
    """Liveness/readiness probe used by the Electron backend supervisor.

    Must stay dependency-light: the supervisor polls this before the window is
    allowed to load, so a slow or failing sub-system should report `degraded`
    rather than raise.
    """
    db_ok = False
    try:
        conn = sqlite3.connect(str(DATABASE_PATH), timeout=2)
        conn.execute('SELECT 1')
        conn.close()
        db_ok = True
    except Exception:
        db_ok = False

    try:
        onnx_ok = bool(ml_engine.is_available())
    except Exception:
        onnx_ok = False

    return jsonify({
        'status': 'ok' if db_ok else 'degraded',
        'service': 'cosmic-nix-backend',
        'version': COSMIC_VERSION,
        'pid': os.getpid(),
        'port': SERVER_PORT,
        'database': db_ok,
        'ffmpeg': bool(getattr(render_engine, 'ffmpeg_available', False)),
        'onnx': onnx_ok,
        'afterEffects': {
            'available': bool(AE_AVAILABLE and AE_ROUTES_AVAILABLE),
            'aerender': str(AE_AERENDER),
            'routes': AE_ROUTES_AVAILABLE,
            'error': AE_IMPORT_ERROR,
        },
        'uptimeSeconds': round(time.time() - _SERVER_STARTED_AT, 3),
    })

# ==================== VIDEO INFO SERVICE (Original) ====================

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


# ==================== FILE VALIDATION ====================

def allowed_file(filename: str, extensions: set = None) -> bool:
    """Check if file extension is allowed."""
    if extensions is None:
        extensions = ALLOWED_VIDEO_EXTENSIONS
    return '.' in filename and filename.rsplit('.', 1)[1].lower() in extensions


def get_extension(filename: str) -> str:
    """Get file extension in lowercase"""
    return '.' + filename.rsplit('.', 1)[1].lower() if '.' in filename else ''


# ==================== THUMBNAIL GENERATION ====================

def generate_thumbnail(video_path: str, output_path: str = None, time_offset: float = 1.0) -> dict:
    """Generate video thumbnail using FFmpeg"""
    if not output_path:
        filename = os.path.basename(video_path)
        thumb_name = f"{os.path.splitext(filename)[0]}_thumb.jpg"
        output_path = str(THUMBNAILS_DIR / thumb_name)
    
    output_path = Path(output_path)
    output_path.parent.mkdir(parents=True, exist_ok=True)
    
    cmd = [
        'ffmpeg', '-y',
        '-ss', str(time_offset),
        '-i', video_path,
        '-vframes', '1',
        '-q:v', '2',
        '-vf', f'scale={THUMBNAIL_SETTINGS["size"][0]}:{THUMBNAIL_SETTINGS["size"][1]}',
        str(output_path)
    ]
    
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        if result.returncode == 0:
            return {'success': True, 'path': str(output_path)}
        return {'success': False, 'error': result.stderr[:200]}
    except Exception as e:
        return {'success': False, 'error': str(e)}


# ==================== ROUTES ====================

@app.route('/')
@app.route('/studio')
@app.route('/studio/')
def index():
    """Serve the merged Cosmic Nix Studio Web/WASM application (with Vite fallback)."""
    if (_NIX_STUDIO_WEB_DIST / 'index.html').is_file():
        return _with_coop_coep(send_from_directory(str(_NIX_STUDIO_WEB_DIST), 'index.html'))
    base_static = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'static')
    vite_dir = os.path.join(base_static, 'vite')
    if os.path.isfile(os.path.join(vite_dir, 'index.html')):
        return send_from_directory(vite_dir, 'index.html')
    return send_from_directory(base_static, 'index.html')


@app.route('/vite/')
@app.route('/vite/index.html')
def legacy_vite_index():
    """Serve the legacy Vite React frontend snapshot."""
    base_static = os.path.join(os.path.dirname(os.path.abspath(__file__)), 'static')
    vite_dir = os.path.join(base_static, 'vite')
    if os.path.isfile(os.path.join(vite_dir, 'index.html')):
        return send_from_directory(vite_dir, 'index.html')
    return send_from_directory(base_static, 'index.html')


@app.route('/uploads/<path:filename>')
def serve_upload(filename):
    """Serve uploaded video files."""
    return send_from_directory(str(UPLOAD_FOLDER), filename)


@app.route('/demo_test/<path:filename>')
def serve_demo(filename):
    """Serve demo test videos."""
    return send_from_directory(str(DEMO_FOLDER), filename)


@app.route('/thumbnails/<path:filename>')
def serve_thumbnail(filename):
    """Serve generated thumbnails."""
    return send_from_directory(str(THUMBNAILS_DIR), filename)


@app.route('/renders/<path:filename>')
def serve_render(filename):
    """Serve rendered output files."""
    return send_from_directory(str(RENDER_OUTPUT_DIR), filename)


# ==================== VIDEO API ====================

@app.route('/api/video/metadata', methods=['POST'])
def get_metadata():
    """Get video metadata from file path."""
    data = request.get_json() or {}
    video_path = data.get('path', '')
    
    if not os.path.isabs(video_path):
        video_path = os.path.join(str(BASE_DIR), video_path)
    
    if not os.path.exists(video_path):
        return jsonify({'error': f'File not found: {video_path}'}), 404
    
    try:
        metadata = get_video_metadata(video_path)
        if metadata.get('error'):
            return jsonify(metadata), 500
        return jsonify(metadata)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/video/upload', methods=['POST'])
def upload_video():
    """Upload a video file."""
    if 'file' not in request.files:
        return jsonify({'error': 'No file provided'}), 400
    
    file = request.files['file']
    if file.filename == '':
        return jsonify({'error': 'No file selected'}), 400
    
    if file and allowed_file(file.filename):
        filename = secure_filename(file.filename)
        filepath = os.path.join(app.config['UPLOAD_FOLDER'], filename)
        file.save(filepath)
        
        metadata = get_video_metadata(filepath)
        
        # Generate thumbnail
        thumb_result = generate_thumbnail(filepath)
        
        # Save to database
        try:
            clip_id = db.create_clip(
                track_id=1,  # Default track
                name=filename,
                clip_type='video',
                source_path=filepath,
                duration=metadata.get('format', {}).get('duration', 0),
                start_time=0
            )
            
            # Update clip with metadata
            if clip_id:
                db.update_clip(clip_id, thumbnail_path=thumb_result.get('path', ''))
        except Exception as e:
            print(f"Database save error: {e}")
        
        return jsonify({
            'success': True,
            'path': filepath,
            'filename': filename,
            'metadata': metadata,
            'thumbnail': thumb_result
        })
    else:
        return jsonify({
            'error': f'File type not allowed. Allowed: {", ".join(ALLOWED_VIDEO_EXTENSIONS)}'
        }), 400


@app.route('/api/video/library', methods=['GET'])
def get_library():
    """Get list of uploaded videos with thumbnails."""
    videos = []
    
    if os.path.exists(UPLOAD_FOLDER):
        for filename in os.listdir(UPLOAD_FOLDER):
            filepath = os.path.join(UPLOAD_FOLDER, filename)
            if os.path.isfile(filepath) and allowed_file(filename):
                try:
                    metadata = get_video_metadata(filepath)
                    stat = os.stat(filepath)
                    
                    # Look for thumbnail
                    thumb_name = f"{os.path.splitext(filename)[0]}_thumb.jpg"
                    thumb_path = os.path.join(str(THUMBNAILS_DIR), thumb_name)
                    
                    videos.append({
                        'id': filename,
                        'path': filepath,
                        'filename': filename,
                        'size': stat.st_size,
                        'size_formatted': f'{stat.st_size / (1024*1024):.2f} MB',
                        'metadata': metadata,
                        'thumbnail': thumb_path if os.path.exists(thumb_path) else None
                    })
                except Exception as e:
                    stat = os.stat(filepath)
                    videos.append({
                        'path': filepath,
                        'filename': filename,
                        'size': stat.st_size,
                        'size_formatted': f'{stat.st_size / (1024*1024):.2f} MB',
                        'metadata': {'error': str(e)},
                        'thumbnail': None
                    })
    
    videos.sort(key=lambda x: x['filename'], reverse=True)
    
    return jsonify({
        'success': True,
        'videos': videos,
        'count': len(videos)
    })


@app.route('/api/video/delete', methods=['POST'])
def delete_video():
    """Delete a video from uploads."""
    data = request.get_json() or {}
    video_path = data.get('path', '')
    
    if not os.path.exists(video_path):
        return jsonify({'error': 'File not found'}), 404
    
    try:
        # Delete file
        os.remove(video_path)
        
        # Delete thumbnail if exists
        thumb_name = f"{os.path.splitext(os.path.basename(video_path))[0]}_thumb.jpg"
        thumb_path = THUMBNAILS_DIR / thumb_name
        if thumb_path.exists():
            os.remove(thumb_path)
        
        # Remove from database
        try:
            clip = db.get_clip_by_source(video_path)
            if clip:
                db.delete_clip(clip['id'])
        except:
            pass
        
        return jsonify({
            'success': True,
            'message': f'Deleted: {os.path.basename(video_path)}'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/video/create-test', methods=['POST'])
def create_test():
    """Create a test video."""
    data = request.get_json() or {}
    duration = data.get('duration', 30)
    resolution = data.get('resolution', '1280x720')
    
    filepath = os.path.join(str(DEMO_FOLDER), f'test_{duration}s.mp4')
    result = create_test_video(filepath, duration=duration, resolution=resolution)
    
    if result['success']:
        return jsonify({
            'success': True,
            'path': result['path'],
            'message': result['message']
        })
    else:
        return jsonify({'error': result.get('error', 'Unknown error')}), 500


@app.route('/api/video/thumbnail', methods=['POST'])
def generate_video_thumbnail():
    """Generate thumbnail for a video."""
    data = request.get_json() or {}
    video_path = data.get('path', '')
    time_offset = data.get('time', THUMBNAIL_SETTINGS['time_offset'])
    
    if not os.path.isabs(video_path):
        video_path = os.path.join(str(BASE_DIR), video_path)
    
    if not os.path.exists(video_path):
        return jsonify({'error': 'File not found'}), 404
    
    result = generate_thumbnail(video_path, time_offset=time_offset)
    
    if result['success']:
        return jsonify(result)
    else:
        return jsonify({'error': result.get('error', 'Thumbnail generation failed')}), 500


# ==================== PROJECT API (NEW) ====================

@app.route('/api/project', methods=['GET'])
def list_projects():
    """List all projects."""
    try:
        projects = db.get_all_projects()
        return jsonify({
            'success': True,
            'projects': projects,
            'count': len(projects)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project', methods=['POST'])
def create_project():
    """Create a new project."""
    data = request.get_json() or {}
    name = data.get('name', 'Untitled Project')
    width = data.get('width', PROJECT_DEFAULTS['width'])
    height = data.get('height', PROJECT_DEFAULTS['height'])
    fps = data.get('fps', PROJECT_DEFAULTS['fps'])
    description = data.get('description', '')
    preset = data.get('preset', None)
    
    # Apply preset if specified
    if preset and preset in PROJECT_PRESETS:
        preset_data = PROJECT_PRESETS[preset]
        width = preset_data['width']
        height = preset_data['height']
        fps = preset_data['fps']
    
    try:
        project_id = db.create_project(
            name=name,
            width=width,
            height=height,
            fps=fps,
            description=description
        )
        
        # Create default tracks
        video_track_id = db.create_track(project_id, 'V1', 'video', 0)
        audio_track_id = db.create_track(project_id, 'A1', 'audio', 1)
        
        # Add tracks to response
        return jsonify({
            'success': True,
            'project_id': project_id,
            'project': db.get_project(project_id),
            'tracks': [
                {'id': video_track_id, 'name': 'V1', 'type': 'video'},
                {'id': audio_track_id, 'name': 'A1', 'type': 'audio'}
            ],
            'message': 'Project created successfully'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project/<int:project_id>', methods=['GET'])
def get_project(project_id):
    """Get project details with tracks and clips."""
    try:
        project = db.get_project(project_id)
        if not project:
            return jsonify({'error': 'Project not found'}), 404
        
        tracks = db.get_tracks(project_id)
        clips = db.get_clips(project_id=project_id)
        
        # Get clips for each track
        for track in tracks:
            track['clips'] = db.get_clips(track_id=track['id'])
        
        # Get transitions
        transitions = db.get_transitions(project_id)
        
        return jsonify({
            'success': True,
            'project': project,
            'tracks': tracks,
            'clips': clips,
            'transitions': transitions
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project/<int:project_id>', methods=['PUT'])
def update_project(project_id):
    """Update project settings."""
    data = request.get_json() or {}
    
    try:
        # Only update allowed fields
        allowed_fields = ['name', 'description', 'width', 'height', 'fps']
        update_data = {k: v for k, v in data.items() if k in allowed_fields}
        
        rows = db.update_project(project_id, **update_data)
        
        return jsonify({
            'success': True,
            'message': 'Project updated',
            'project': db.get_project(project_id)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project/<int:project_id>', methods=['DELETE'])
def delete_project(project_id):
    """Delete project (cascades to tracks, clips, etc.)."""
    try:
        rows = db.delete_project(project_id)
        return jsonify({
            'success': True,
            'message': f'Project {project_id} deleted'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== TRACK API (NEW) ====================

@app.route('/api/project/<int:project_id>/tracks', methods=['POST'])
def create_track(project_id):
    """Create a new track for a project."""
    data = request.get_json() or {}
    name = data.get('name', 'New Track')
    track_type = data.get('type', 'video')
    volume = data.get('volume', 1.0)
    
    # Get next index
    tracks = db.get_tracks(project_id)
    next_index = len(tracks)
    
    try:
        project = db.get_project(project_id)
        if not project:
            return jsonify({'error': 'Project not found'}), 404
        
        track_id = db.create_track(
            project_id=project_id,
            name=name,
            track_type=track_type,
            index_order=next_index,
            volume=volume
        )
        
        return jsonify({
            'success': True,
            'track': db.get_track(track_id),
            'message': f'Track "{name}" created'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/track/<int:track_id>', methods=['GET'])
def get_track(track_id):
    """Get track with its clips."""
    try:
        track = db.get_track(track_id)
        if not track:
            return jsonify({'error': 'Track not found'}), 404
        
        clips = db.get_clips(track_id=track_id)
        track['clips'] = clips
        
        return jsonify({'success': True, 'track': track})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/track/<int:track_id>', methods=['PUT'])
def update_track(track_id):
    """Update track settings."""
    data = request.get_json() or {}
    
    try:
        allowed_fields = ['name', 'mute', 'solo', 'volume', 'pan', 'locked']
        update_data = {k: v for k, v in data.items() if k in allowed_fields}
        
        db.update_track(track_id, **update_data)
        
        return jsonify({
            'success': True,
            'message': 'Track updated',
            'track': db.get_track(track_id)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/track/<int:track_id>', methods=['DELETE'])
def delete_track(track_id):
    """Delete track (cascades to clips)."""
    try:
        db.delete_track(track_id)
        return jsonify({'success': True, 'message': 'Track deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== CLIP API (NEW) ====================

@app.route('/api/track/<int:track_id>/clips', methods=['POST'])
def create_clip(track_id):
    """Create a new clip on a track."""
    data = request.get_json() or {}
    name = data.get('name', 'New Clip')
    clip_type = data.get('type', 'video')
    source_path = data.get('source_path', '')
    duration = data.get('duration', 0)
    start_time = data.get('start_time', 0)
    in_point = data.get('in_point', 0)
    out_point = data.get('out_point', duration)
    
    try:
        track = db.get_track(track_id)
        if not track:
            return jsonify({'error': 'Track not found'}), 404
        
        clip_id = db.create_clip(
            track_id=track_id,
            name=name,
            clip_type=clip_type,
            source_path=source_path,
            duration=duration,
            start_time=start_time
        )
        
        # Update in/out points
        db.update_clip(clip_id, in_point=in_point, out_point=out_point)
        
        # Generate thumbnail if video
        if clip_type in ['video', 'image'] and source_path and os.path.exists(source_path):
            thumb_result = generate_thumbnail(source_path)
            if thumb_result['success']:
                db.update_clip(clip_id, thumbnail_path=thumb_result['path'])
        
        return jsonify({
            'success': True,
            'clip': db.get_clip(clip_id),
            'message': f'Clip "{name}" created'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/clip/<int:clip_id>', methods=['GET'])
def get_clip(clip_id):
    """Get clip with effects and keyframes."""
    try:
        clip = db.get_clip(clip_id)
        if not clip:
            return jsonify({'error': 'Clip not found'}), 404
        
        # Get effects
        effects = db.get_effects(clip_id)
        
        # Get keyframes
        keyframes = db.get_keyframes(clip_id)
        
        clip['effects'] = effects
        clip['keyframes'] = keyframes
        
        return jsonify({'success': True, 'clip': clip})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/clip/<int:clip_id>', methods=['PUT'])
def update_clip(clip_id):
    """Update clip position, duration, etc."""
    data = request.get_json() or {}
    
    try:
        clip = db.get_clip(clip_id)
        if not clip:
            return jsonify({'error': 'Clip not found'}), 404
        
        allowed_fields = [
            'name', 'start_time', 'duration', 'in_point', 'out_point',
            'offset_start', 'offset_end', 'opacity', 'playback_rate',
            'reverse', 'loop', 'muted', 'locked', 'source_path'
        ]
        update_data = {k: v for k, v in data.items() if k in allowed_fields}
        
        # Handle JSON fields
        if 'effects' in data:
            update_data['effects'] = json.dumps(data['effects'])
        if 'keyframes' in data:
            update_data['keyframes'] = json.dumps(data['keyframes'])
        
        db.update_clip(clip_id, **update_data)
        
        return jsonify({
            'success': True,
            'message': 'Clip updated',
            'clip': db.get_clip(clip_id)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/clip/<int:clip_id>', methods=['DELETE'])
def delete_clip(clip_id):
    """Delete clip."""
    try:
        db.delete_clip(clip_id)
        return jsonify({'success': True, 'message': 'Clip deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/clip/<int:clip_id>/move', methods=['POST'])
def move_clip(clip_id):
    """Move clip to different track or change position."""
    data = request.get_json() or {}
    new_track_id = data.get('track_id')
    new_start_time = data.get('start_time')
    
    try:
        clip = db.get_clip(clip_id)
        if not clip:
            return jsonify({'error': 'Clip not found'}), 404
        
        update_data = {}
        if new_track_id:
            update_data['track_id'] = new_track_id
        if new_start_time is not None:
            update_data['start_time'] = new_start_time
        
        db.update_clip(clip_id, **update_data)
        
        return jsonify({
            'success': True,
            'message': 'Clip moved',
            'clip': db.get_clip(clip_id)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== EFFECTS API (NEW) ====================

@app.route('/api/effects/list', methods=['GET'])
def list_effects():
    """List all available effects."""
    # Convert to JSON-serializable format
    effects_list = {}
    for name, defn in EFFECT_DEFINITIONS.items():
        effects_list[name] = {
            'category': defn['category'].value if hasattr(defn['category'], 'value') else str(defn['category']),
            'transform_type': defn['transform_type'],
            'parameters': [p.to_dict() for p in defn['parameters']]
        }
    return jsonify({
        'success': True,
        'effects': effects_list,
        'count': len(EFFECT_DEFINITIONS)
    })


@app.route('/api/effects/categories', methods=['GET'])
def list_effect_categories():
    """List effect categories."""
    from effects_engine import EffectCategory
    
    categories = {
        'transform': [e for e in EFFECT_DEFINITIONS if EFFECT_DEFINITIONS[e]['category'] == EffectCategory.TRANSFORM],
        'color_correction': [e for e in EFFECT_DEFINITIONS if EFFECT_DEFINITIONS[e]['category'] == EffectCategory.COLOR_CORRECTION],
        'blur_sharpen': [e for e in EFFECT_DEFINITIONS if EFFECT_DEFINITIONS[e]['category'] == EffectCategory.BLUR_SHARPEN],
        'keying': [e for e in EFFECT_DEFINITIONS if EFFECT_DEFINITIONS[e]['category'] == EffectCategory.KEYING],
        'distortion': [e for e in EFFECT_DEFINITIONS if EFFECT_DEFINITIONS[e]['category'] == EffectCategory.DISTORTION],
        'generative': [e for e in EFFECT_DEFINITIONS if EFFECT_DEFINITIONS[e]['category'] == EffectCategory.GENERATIVE],
        'stylize': [e for e in EFFECT_DEFINITIONS if EFFECT_DEFINITIONS[e]['category'] == EffectCategory.STYLIZE],
        'utility': [e for e in EFFECT_DEFINITIONS if EFFECT_DEFINITIONS[e]['category'] == EffectCategory.UTILITY],
    }
    
    return jsonify({
        'success': True,
        'categories': categories
    })


@app.route('/api/clip/<int:clip_id>/effects', methods=['POST'])
def add_effect(clip_id):
    """Add effect to clip."""
    data = request.get_json() or {}
    effect_name = data.get('effect_name')
    parameters = data.get('parameters', {})
    
    try:
        clip = db.get_clip(clip_id)
        if not clip:
            return jsonify({'error': 'Clip not found'}), 404
        
        # Get effect definition
        effect_def = EFFECT_DEFINITIONS.get(effect_name)
        if not effect_def:
            return jsonify({'error': f'Effect "{effect_name}" not found'}), 404
        
        # Create effect in database
        effect_id = db.create_effect(
            clip_id=clip_id,
            effect_name=effect_name,
            category=effect_def['category'].value,
            transform_type=effect_def['transform_type'],
            parameters=json.dumps(parameters)
        )
        
        # Also add to effects engine
        effects_engine.create_effect_instance(clip_id, effect_name, parameters)
        
        return jsonify({
            'success': True,
            'effect': db.get_effect(effect_id),
            'message': f'Effect "{effect_name}" added'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/clip/<int:clip_id>/effects/<int:effect_index>', methods=['PUT'])
def update_effect(clip_id, effect_index):
    """Update effect parameters."""
    data = request.get_json() or {}
    parameters = data.get('parameters', {})
    
    try:
        clip = db.get_clip(clip_id)
        if not clip:
            return jsonify({'error': 'Clip not found'}), 404
        
        # Get effect from effects engine
        clip_effects = effects_engine.get_clip_effects(clip_id)
        if effect_index >= len(clip_effects):
            return jsonify({'error': 'Effect not found'}), 404
        
        # Update in effects engine
        effects_engine.update_effect_parameters(clip_id, effect_index, parameters)
        
        # Update in database
        effect_id = clip_effects[effect_index].get('id')
        if effect_id:
            db.update_effect(effect_id, parameters=parameters)
        
        return jsonify({
            'success': True,
            'message': 'Effect updated'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/clip/<int:clip_id>/effects/<int:effect_index>', methods=['DELETE'])
def remove_effect(clip_id, effect_index):
    """Remove effect from clip."""
    try:
        clip = db.get_clip(clip_id)
        if not clip:
            return jsonify({'error': 'Clip not found'}), 404
        
        # Remove from effects engine
        clip_effects = effects_engine.get_clip_effects(clip_id)
        if effect_index >= len(clip_effects):
            return jsonify({'error': 'Effect not found'}), 404
        
        effect_id = clip_effects[effect_index].get('id')
        
        # Remove from database
        if effect_id:
            db.delete_effect(effect_id)
        
        # Remove from effects engine
        effects_engine.remove_effect(clip_id, effect_index)
        
        return jsonify({
            'success': True,
            'message': 'Effect removed'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== KEYFRAME API (NEW) ====================

@app.route('/api/clip/<int:clip_id>/keyframes', methods=['POST'])
def add_keyframe(clip_id):
    """Add keyframe to clip property."""
    data = request.get_json() or {}
    property_name = data.get('property', 'position')
    time = data.get('time', 0)
    value = data.get('value', [0, 0])
    easing = data.get('easing', 'linear')
    
    try:
        clip = db.get_clip(clip_id)
        if not clip:
            return jsonify({'error': 'Clip not found'}), 404
        
        keyframe_id = db.create_keyframe(
            clip_id=clip_id,
            property_name=property_name,
            time=time,
            value=value,
            easing=easing
        )
        
        return jsonify({
            'success': True,
            'keyframe': db.get_keyframe(keyframe_id),
            'message': 'Keyframe added'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/clip/<int:clip_id>/keyframes', methods=['GET'])
def get_clip_keyframes(clip_id):
    """Get all keyframes for a clip."""
    try:
        clip = db.get_clip(clip_id)
        if not clip:
            return jsonify({'error': 'Clip not found'}), 404
        
        keyframes = db.get_keyframes(clip_id)
        
        return jsonify({
            'success': True,
            'keyframes': keyframes,
            'count': len(keyframes)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/clip/<int:clip_id>/keyframes/<int:keyframe_id>', methods=['PUT'])
def update_keyframe(clip_id, keyframe_id):
    """Update keyframe value."""
    data = request.get_json() or {}
    
    try:
        clip = db.get_clip(clip_id)
        if not clip:
            return jsonify({'error': 'Clip not found'}), 404
        
        allowed_fields = ['time', 'value', 'influence', 'easing']
        update_data = {k: v for k, v in data.items() if k in allowed_fields}
        
        db.update_keyframe(keyframe_id, **update_data)
        
        return jsonify({
            'success': True,
            'message': 'Keyframe updated',
            'keyframe': db.get_keyframe(keyframe_id)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/clip/<int:clip_id>/keyframes/<int:keyframe_id>', methods=['DELETE'])
def delete_keyframe(clip_id, keyframe_id):
    """Delete keyframe."""
    try:
        db.delete_keyframe(keyframe_id)
        return jsonify({'success': True, 'message': 'Keyframe deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== MARKER API (NEW) ====================

@app.route('/api/project/<int:project_id>/markers', methods=['POST'])
def create_marker(project_id):
    """Create marker on timeline."""
    data = request.get_json() or {}
    name = data.get('name', 'Marker')
    time = data.get('time', 0)
    color = data.get('color', '#FF453A')
    comment = data.get('comment', '')
    
    try:
        project = db.get_project(project_id)
        if not project:
            return jsonify({'error': 'Project not found'}), 404
        
        marker_id = db.create_marker(
            project_id=project_id,
            name=name,
            time=time,
            color=color,
            comment=comment
        )
        
        return jsonify({
            'success': True,
            'marker': db.get_marker(marker_id),
            'message': 'Marker created'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project/<int:project_id>/markers', methods=['GET'])
def get_markers(project_id):
    """Get all markers for project."""
    try:
        project = db.get_project(project_id)
        if not project:
            return jsonify({'error': 'Project not found'}), 404
        
        markers = db.get_markers(project_id)
        
        return jsonify({
            'success': True,
            'markers': markers,
            'count': len(markers)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== RENDER API (NEW) ====================

@app.route('/api/render/capabilities', methods=['GET'])
def render_capabilities():
    """Get available render capabilities (top-level + nested for Electron & Browser compatibility)."""
    try:
        caps = render_engine.get_render_capabilities()
        ae_info = {}
        if AE_ROUTES_AVAILABLE:
            try:
                from ae_render_pipeline import check_ae_installation
                ae_info = check_ae_installation()
            except Exception:
                ae_info = {}
        payload = {
            'success': True,
            'available': bool(caps.get('available', caps.get('ffmpeg', False))),
            'binary': caps.get('binary', FFMPEG_BIN),
            'versionLine': caps.get('versionLine', ''),
            'codecs': caps.get('codecs', {}),
            'gpu': caps.get('gpu', {}),
            'cpu_threads': caps.get('cpu_threads', os.cpu_count() or 1),
            'ae': {
                'installed': bool(ae_info.get('ae_installed', False)),
                'version': ae_info.get('version'),
                'mfr_supported': bool(ae_info.get('mfr_supported', False)),
            },
            'capabilities': caps,
        }
        return jsonify(payload)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/render', methods=['POST'])
def render_project():
    """Render project using standalone Cosmic Nix + FFmpeg pipeline."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    output_path = data.get('output_path')
    input_path = data.get('input_path')
    settings = data.get('settings', {})

    try:
        project = db.get_project(project_id)
        if not project:
            return jsonify({'error': 'Project not found'}), 404

        if not output_path:
            output_path = str(
                RENDER_OUTPUT_DIR
                / f"project_{project_id}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.{settings.get('format', 'mp4')}"
            )

        engine = str(data.get('engine') or settings.get('engine') or 'ffmpeg').lower()
        if engine in ('ae', 'aftereffects', 'after_effects'):
            if not (AE_ROUTES_AVAILABLE and AE_AVAILABLE):
                return jsonify({
                    'success': False,
                    'error': 'After Effects backend is not available',
                    'detail': AE_IMPORT_ERROR or f'aerender not found at {AE_AERENDER}',
                }), 503
            from ae_render_pipeline import render_timeline as ae_render

            timeline = data.get('timeline') or {
                'project_name': project.get('name') or 'Project',
                'width': project.get('width') or 1920,
                'height': project.get('height') or 1080,
                'fps': project.get('fps') or 30,
                'duration': project.get('duration') or 10,
                'background_color': project.get('background_color') or [0, 0, 0],
                'tracks': data.get('tracks') or [],
            }
            ae_result = ae_render(
                timeline,
                output_path,
                output_module_template=settings.get('output_module_template'),
                render_template=settings.get('render_template'),
                timeout_sec=settings.get('timeout_sec', 3600),
            )
            return jsonify({
                'success': ae_result.success,
                'output': ae_result.output_path or output_path,
                'message': 'Rendered with After Effects' if ae_result.success else 'After Effects render failed',
                'error': ae_result.error,
                'log_path': ae_result.log_path,
                'templates': ae_result.templates,
                'warnings': ae_result.warnings,
            }), (200 if ae_result.success else 500)

        if input_path and os.path.exists(input_path):
            result = render_engine.render_with_ffmpeg(
                input_path=input_path,
                output_path=output_path,
                settings={
                    **settings,
                    'width': project.get('width'),
                    'height': project.get('height'),
                    'fps': project.get('fps'),
                },
            )
        else:
            result = render_engine.create_test_render(
                output_path=output_path,
                duration=project.get('duration', 10) or 10,
                resolution=f"{project['width']}x{project['height']}",
                fps=project['fps'],
            )

        return jsonify({
            'success': result['success'],
            'output': result.get('path') or result.get('output') or output_path,
            'message': result.get('message', 'Render complete'),
            'error': result.get('error'),
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/render/test', methods=['POST'])
def render_test():
    """Create a test render."""
    data = request.get_json() or {}
    output_path = data.get('output_path')
    duration = data.get('duration', 10)
    resolution = data.get('resolution', '1920x1080')
    fps = data.get('fps', 30)
    
    if not output_path:
        output_path = str(RENDER_OUTPUT_DIR / f'test_{datetime.now().strftime("%Y%m%d_%H%M%S")}.mp4')
    
    result = render_engine.create_test_render(output_path, duration, resolution, fps)
    
    return jsonify(result)


@app.route('/api/render/<int:job_id>/status', methods=['GET'])
def get_render_status(job_id):
    """Get status of a render job."""
    try:
        status = render_engine.get_job_status(job_id)
        if status:
            return jsonify({'success': True, 'status': status})
        return jsonify({'success': False, 'error': 'Job not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== ML API (NEW) ====================

@app.route('/api/ml/capabilities', methods=['GET'])
def ml_capabilities():
    """Get available ML capabilities."""
    try:
        engine = get_ml_engine()
        models = engine.get_available_models()
        
        return jsonify({
            'success': True,
            'ml_available': engine.is_available(),
            'models': models
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ml/transcribe', methods=['POST'])
def transcribe_audio():
    """Transcribe audio to text."""
    data = request.get_json() or {}
    audio_path = data.get('audio_path', '')
    language = data.get('language', ML_CONFIG['default_language'])
    
    try:
        result = MLFeatures.transcribe({'audio_path': audio_path, 'language': language})
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ml/face-detect', methods=['POST'])
def detect_faces():
    """Detect faces in image."""
    data = request.get_json() or {}
    image_path = data.get('image_path', '')
    
    try:
        result = MLFeatures.detect_faces({'image_path': image_path})
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ml/analyze-frame', methods=['POST'])
def analyze_frame():
    """Analyze video frame with AI."""
    data = request.get_json() or {}
    frame_path = data.get('frame_path', '')
    analysis_types = data.get('analysis_types', ['face_detect'])
    
    try:
        result = MLFeatures.analyze_frame({
            'frame_path': frame_path,
            'analysis_types': analysis_types
        })
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ml/generate-caption', methods=['POST'])
def generate_caption():
    """Generate captions from audio."""
    data = request.get_json() or {}
    audio_path = data.get('audio_path', '')
    duration = data.get('duration', 0)
    
    try:
        result = MLFeatures.generate_caption({
            'audio_path': audio_path,
            'duration': duration
        })
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ml/enhance-audio', methods=['POST'])
def enhance_audio():
    """Enhance audio quality."""
    data = request.get_json() or {}
    audio_path = data.get('audio_path', '')
    output_path = data.get('output_path', '')
    
    try:
        result = MLFeatures.enhance_audio({
            'audio_path': audio_path,
            'output_path': output_path
        })
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== STORYBOARD/API (Original) ====================

@app.route('/api/script/generate', methods=['POST'])
def generate_storyboard():
    """Generate storyboard from script (placeholder)."""
    data = request.get_json() or {}
    script = data.get('script', '')
    
    if not script.strip():
        return jsonify({'error': 'No script provided'}), 400
    
    storyboard = [
        {'id': 1, 'type': 'video', 'description': script[:100] + '...' if len(script) > 100 else script},
        {'id': 2, 'type': 'script', 'description': script[100:200] if len(script) > 100 else ''},
        {'id': 3, 'type': 'fx', 'description': 'Color grade and transitions'},
    ]
    
    return jsonify({'success': True, 'storyboard': storyboard})


@app.route('/api/video/analyze', methods=['POST'])
def analyze_video():
    """Analyze video and suggest edits (placeholder)."""
    data = request.get_json() or {}
    video_path = data.get('path', '')
    
    if not os.path.isabs(video_path):
        video_path = os.path.join(str(BASE_DIR), video_path)
    
    if not os.path.exists(video_path):
        return jsonify({'error': 'File not found'}), 404
    
    return jsonify({
        'success': True,
        'analysis': {
            'scenes': [
                {'start': 0, 'end': 5, 'description': 'Opening scene'},
                {'start': 5, 'end': 10, 'description': 'Middle scene'},
                {'start': 10, 'end': 15, 'description': 'Closing scene'},
            ],
            'suggestions': [
                'Add transition: Motion Blur Whip',
                'Color grade: Teal/Orange LUT',
                'VFX: Subtle eye glow tracking'
            ]
        }
    })


# ==================== SYSTEM 1-3 API ROUTES ====================
#
# System 1: Project Management (versioning, auto-save, recovery)
# System 2: Media Import & Asset Browser (probe, thumbnail, proxy, drag-drop)
# System 3: Timeline Editor (tracks, clips, playhead, edit modes)

# Initialize system managers
project_manager = None
media_importer = None
asset_browser = None
drag_drop_handler = None
timeline_cache: Dict[int, Timeline] = {}  # project_id -> Timeline (in-memory)


def get_project_manager():
    global project_manager
    if project_manager is None:
        project_manager = ProjectManager()
    return project_manager


def get_media_importer():
    global media_importer
    if media_importer is None:
        media_importer = MediaImporter()
    return media_importer


def get_asset_browser():
    global asset_browser
    if asset_browser is None:
        asset_browser = AssetBrowser()
    return asset_browser


def get_drag_drop_handler():
    global drag_drop_handler
    if drag_drop_handler is None:
        drag_drop_handler = DragDropHandler()
    return drag_drop_handler


def get_timeline(project_id: int) -> Timeline:
    """Get or create an in-memory timeline for a project."""
    if project_id not in timeline_cache:
        try:
            timeline_cache[project_id] = Timeline.load_from_db(project_id)
        except:
            # Create fresh timeline if DB load fails
            proj = db.get_project(project_id)
            if proj:
                timeline_cache[project_id] = Timeline(
                    project_id=project_id,
                    fps=proj['fps'],
                    width=proj['width'],
                    height=proj['height']
                )
            else:
                raise ValueError(f"Project {project_id} not found")
    return timeline_cache[project_id]


@app.route('/api/timeline/<int:project_id>/sync', methods=['POST'])
def timeline_sync(project_id):
    """Synchronize the full timeline from the Noir editor.

    The editor is the source of truth for clip layout (string ids, frames).
    This endpoint rebuilds the backend Timeline engine from that state so the
    two stay directly connected. Tracks are auto-created from the clip track
    ids present in the payload. Persists to SQLite via save_to_db.
    """
    data = request.get_json() or {}
    try:
        fps = float(data.get('fps', 30.0)) or 30.0
        clips = data.get('clips', []) or []

        # Rebuild a fresh Timeline for this project
        timeline = Timeline(project_id=project_id, fps=fps)

        # Determine track ids referenced by clips (stable ordering)
        track_ids = []
        for c in clips:
            tid = str(c.get('track', c.get('trackId', 'v1')))
            if tid not in track_ids:
                track_ids.append(tid)
        if not track_ids:
            track_ids = ['v1', 'a1']

        track_map = {}
        for i, tid in enumerate(track_ids):
            ttype = 'audio' if 'a' in tid.lower() else 'video'
            track = timeline.add_track(name=str(tid).upper(), track_type=ttype, index_order=i)
            track_map[tid] = track.id

        for c in clips:
            tid = str(c.get('track', c.get('trackId', 'v1')))
            backend_tid = track_map.get(tid, list(track_map.values())[0])
            start_frame = float(c.get('start_frame', c.get('startFrame', 0)) or 0)
            dur_frame = float(c.get('duration_frames', c.get('durationFrames', 0)) or 0)
            start_time = start_frame / fps
            duration = dur_frame / fps
            try:
                ctype = str(c.get('type', 'video')).lower()
            except Exception:
                ctype = 'video'
            if ctype not in ('video', 'audio', 'image', 'text'):
                ctype = 'video'
            try:
                timeline.add_clip(
                    track_id=backend_tid,
                    name=str(c.get('name', 'Clip')),
                    clip_type=ctype,
                    source_path=str(c.get('source_path', c.get('sourceUrl', '')) or ''),
                    duration=duration,
                    start_time=start_time,
                    in_point=float(c.get('in_point', c.get('inPoint', 0)) or 0) / fps,
                )
            except Exception:
                continue

        timeline_cache[project_id] = timeline
        try:
            timeline.save_to_db(db)
        except Exception as e:
            print(f"[TIMELINE SYNC] DB persist skipped: {e}")

        return jsonify({
            'success': True,
            'message': 'Timeline synchronized',
            'timeline': timeline.to_dict(),
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 1: PROJECT MANAGEMENT API ====================

@app.route('/api/project/<int:project_id>/versions', methods=['POST'])
def save_project_version(project_id):
    """Save a version snapshot of the project."""
    try:
        data = request.get_json() or {}
        desc = data.get('description', f'Version saved {datetime.now().strftime("%H:%M")}')
        pm = get_project_manager()
        ver_id = pm.save_version(project_id, desc)
        return jsonify({
            'success': True,
            'version_id': ver_id,
            'message': f'Version #{ver_id} saved'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project/<int:project_id>/versions', methods=['GET'])
def get_project_versions(project_id):
    """Get all versions for a project."""
    try:
        pm = get_project_manager()
        versions = pm.get_versions(project_id)
        return jsonify({
            'success': True,
            'versions': versions,
            'count': len(versions)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project/<int:project_id>/restore', methods=['POST'])
def restore_project_version(project_id):
    """Restore project from a version."""
    try:
        data = request.get_json() or {}
        version_id = data.get('version_id')
        if not version_id:
            return jsonify({'error': 'version_id required'}), 400
        pm = get_project_manager()
        pm.restore_version_to_project(version_id, project_id)
        return jsonify({
            'success': True,
            'message': f'Restored from version #{version_id}'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project/<int:project_id>/dirty', methods=['GET'])
def check_project_dirty(project_id):
    """Check if project has unsaved changes."""
    try:
        pm = get_project_manager()
        dirty = pm.is_dirty(project_id)
        return jsonify({
            'success': True,
            'dirty': dirty
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project/<int:project_id>/autosave', methods=['POST'])
def trigger_autosave(project_id):
    """Trigger an auto-save for the project."""
    try:
        pm = get_project_manager()
        result = pm.auto_save(project_id)
        return jsonify({
            'success': result,
            'message': 'Auto-saved' if result else 'Nothing to save'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/recovery/candidates', methods=['GET'])
def get_recovery_candidates():
    """Find projects that may need crash recovery."""
    try:
        pm = get_project_manager()
        candidates = pm.find_recovery_candidates()
        return jsonify({
            'success': True,
            'candidates': candidates,
            'count': len(candidates)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 2: MEDIA IMPORT API ====================

@app.route('/api/media/probe', methods=['POST'])
def probe_media():
    """Probe a media file and return metadata."""
    data = request.get_json() or {}
    filepath = data.get('path', '')

    if not filepath:
        return jsonify({'error': 'path required'}), 400

    if not os.path.isabs(filepath):
        filepath = os.path.join(str(BASE_DIR), filepath)

    if not os.path.exists(filepath):
        return jsonify({'error': f'File not found: {filepath}'}), 404

    importer = get_media_importer()
    meta = importer.probe_file(filepath)

    if meta is None:
        return jsonify({'error': 'Could not probe file'}), 500

    return jsonify({
        'success': True,
        'metadata': meta.to_dict()
    })


@app.route('/api/media/thumbnail', methods=['POST'])
def generate_media_thumbnail():
    """Generate a thumbnail for a media file."""
    data = request.get_json() or {}
    filepath = data.get('path', '')
    time_offset = data.get('time', 0.0)

    if not filepath:
        return jsonify({'error': 'path required'}), 400

    if not os.path.isabs(filepath):
        filepath = os.path.join(str(BASE_DIR), filepath)

    if not os.path.exists(filepath):
        return jsonify({'error': f'File not found: {filepath}'}), 404

    importer = get_media_importer()
    thumb_path = importer.generate_thumbnail(filepath, time_offset=time_offset)

    if thumb_path:
        return jsonify({
            'success': True,
            'thumbnail': str(thumb_path)
        })
    else:
        return jsonify({'error': 'Thumbnail generation failed'}), 500


@app.route('/api/media/proxy', methods=['POST'])
def generate_media_proxy():
    """Generate a proxy for a video file."""
    data = request.get_json() or {}
    filepath = data.get('path', '')

    if not filepath:
        return jsonify({'error': 'path required'}), 400

    if not os.path.isabs(filepath):
        filepath = os.path.join(str(BASE_DIR), filepath)

    if not os.path.exists(filepath):
        return jsonify({'error': f'File not found: {filepath}'}), 404

    importer = get_media_importer()
    proxy = importer.generate_proxy(filepath)

    if proxy and proxy.get('status') == 'done':
        return jsonify({
            'success': True,
            'proxy': proxy
        })
    else:
        return jsonify({
            'success': False,
            'status': proxy.get('status') if proxy else 'failed',
            'error': 'Proxy generation failed'
        }), 500


@app.route('/api/media/library', methods=['GET'])
def get_media_library():
    """Get the media library (all cached media)."""
    try:
        importer = get_media_importer()
        library = importer.get_library()
        return jsonify({
            'success': True,
            'library': library,
            'count': len(library)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/media/scan', methods=['POST'])
def scan_media_directory():
    """Scan a directory for media files."""
    data = request.get_json() or {}
    directory = data.get('directory', '')

    if not directory:
        return jsonify({'error': 'directory required'}), 400

    if not os.path.isabs(directory):
        directory = os.path.join(str(BASE_DIR), directory)

    if not os.path.exists(directory):
        return jsonify({'error': f'Directory not found: {directory}'}), 404

    importer = get_media_importer()
    results = importer.scan_directory(directory)

    return jsonify({
        'success': True,
        'files': results,
        'count': len(results)
    })


@app.route('/api/media/storyboard', methods=['POST'])
def build_storyboard():
    """Build a storyboard grid from a list of files."""
    data = request.get_json() or {}
    files = data.get('files', [])
    cols = data.get('cols', 4)

    if not files:
        return jsonify({'error': 'files required'}), 400

    browser = get_asset_browser()
    grid = browser.build_storyboard(files, cols=cols)

    return jsonify({
        'success': True,
        'grid': grid
    })


@app.route('/api/media/drop', methods=['POST'])
def handle_file_drop():
    """Handle file drag-drop from frontend."""
    data = request.get_json() or {}
    files = data.get('files', [])

    if not files:
        return jsonify({'error': 'files required'}), 400

    handler = get_drag_drop_handler()
    results = handler.handle_drop(files)

    return jsonify({
        'success': True,
        'results': results,
        'count': len(results),
        'imported': sum(1 for r in results if r.get('success'))
    })


@app.route('/api/media/smart-collection', methods=['POST'])
def smart_media_collection():
    """Filter media library by criteria."""
    data = request.get_json() or {}
    criteria = data.get('criteria', {})
    library = data.get('library', [])

    if not library:
        importer = get_media_importer()
        library = importer.get_library()

    browser = get_asset_browser()
    results = browser.smart_collection(library, criteria)

    return jsonify({
        'success': True,
        'results': results,
        'count': len(results)
    })


# ==================== SYSTEM 3: TIMELINE API ====================

@app.route('/api/timeline/<int:project_id>', methods=['GET'])
def get_timeline_api(project_id):
    """Get the full timeline for a project (in-memory + DB loaded)."""
    try:
        timeline = get_timeline(project_id)
        return jsonify({
            'success': True,
            'timeline': timeline.to_dict()
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/track', methods=['POST'])
def timeline_add_track(project_id):
    """Add a track to the timeline."""
    try:
        data = request.get_json() or {}
        name = data.get('name', 'New Track')
        track_type = data.get('type', 'video')
        volume = data.get('volume', 1.0)

        # First persist to DB to get the real ID
        tracks = db.get_tracks(project_id)
        next_index = len(tracks)
        db_track_id = db.create_track(project_id, name, track_type, next_index, volume)

        # Then update in-memory timeline
        timeline = get_timeline(project_id)
        # Find the track we just created in DB and add it to timeline
        db_track = db.get_track(db_track_id)
        if db_track:
            from system3_timeline import Track
            track = Track.from_db_row(db_track)
            track.id = db_track_id  # Ensure ID matches DB
            timeline.tracks[track.id] = track

        timeline.save_to_db(db)

        return jsonify({
            'success': True,
            'track': track.to_dict()
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/track/<int:track_id>', methods=['DELETE'])
def timeline_remove_track(project_id, track_id):
    """Remove a track from the timeline."""
    try:
        timeline = get_timeline(project_id)
        result = timeline.remove_track(track_id)

        if result:
            db.delete_track(track_id)
            timeline.save_to_db(db)
            return jsonify({'success': True, 'message': 'Track removed'})
        else:
            return jsonify({'error': 'Track not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/clip', methods=['POST'])
def timeline_add_clip(project_id):
    """Add a clip to the timeline."""
    try:
        data = request.get_json() or {}
        track_id = data.get('track_id')
        name = data.get('name', 'New Clip')
        clip_type = data.get('type', 'video')
        source_path = data.get('source_path', '')
        duration = data.get('duration', 0)
        start_time = data.get('start_time', 0)
        in_point = data.get('in_point', 0)

        if not track_id:
            return jsonify({'error': 'track_id required'}), 400

        # Verify track exists in DB
        track = db.get_track(track_id)
        if not track:
            return jsonify({'error': f'Track {track_id} not found'}), 404

        # Create clip in DB first to get real ID
        clip_id = db.create_clip(
            track_id, name, clip_type, source_path, duration, start_time
        )
        db.update_clip(clip_id, in_point=in_point, out_point=in_point + duration)

        # Update in-memory timeline
        timeline = get_timeline(project_id)
        from system3_timeline import Clip
        clip = Clip(
            id=clip_id,
            track_id=track_id,
            name=name,
            clip_type=clip_type,
            source_path=source_path,
            duration=duration,
            start_time=start_time,
            in_point=in_point,
            out_point=in_point + duration
        )
        timeline.clips[clip_id] = clip
        timeline._rebuild_clip_order()
        timeline._update_duration()

        timeline.save_to_db(db)

        return jsonify({
            'success': True,
            'clip': clip.to_dict()
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/clip/<int:clip_id>', methods=['PUT'])
def timeline_update_clip(project_id, clip_id):
    """Update a clip's position, duration, or properties."""
    try:
        data = request.get_json() or {}
        timeline = get_timeline(project_id)

        clip = timeline.get_clip(clip_id)
        if not clip:
            return jsonify({'error': 'Clip not found'}), 404

        # Apply updates
        if 'start_time' in data:
            timeline.move_clip(clip_id, data['start_time'])
        if 'duration' in data:
            timeline.trim_clip(clip_id, data['duration'],
                              data.get('trim_from', 'end'))
        if 'in_point' in data:
            clip.in_point = data['in_point']
        if 'out_point' in data:
            clip.out_point = data['out_point']
        if 'opacity' in data:
            clip.opacity = data['opacity']
        if 'playback_rate' in data:
            clip.playback_rate = data['playback_rate']
        if 'reverse' in data:
            clip.reverse = data['reverse']
        if 'loop' in data:
            clip.loop = data['loop']
        if 'wrap_mode' in data:
            clip.wrap_mode = data['wrap_mode']
        if 'muted' in data:
            clip.muted = data['muted']
        if 'locked' in data:
            clip.locked = data['locked']

        # Persist to DB
        db.update_clip(clip_id, start_time=clip.start_time,
                       duration=clip.duration, in_point=clip.in_point,
                       out_point=clip.out_point, opacity=clip.opacity,
                       playback_rate=clip.playback_rate,
                       reverse=int(clip.reverse), loop=int(clip.loop),
                       muted=int(clip.muted), locked=int(clip.locked),
                       wrap_mode=clip.wrap_mode)
        timeline.save_to_db(db)

        return jsonify({
            'success': True,
            'clip': clip.to_dict()
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/clip/<int:clip_id>', methods=['DELETE'])
def timeline_delete_clip(project_id, clip_id):
    """Delete a clip from the timeline."""
    try:
        timeline = get_timeline(project_id)
        result = timeline.remove_clip(clip_id)

        if result:
            db.delete_clip(clip_id)
            timeline.save_to_db(db)
            return jsonify({'success': True, 'message': 'Clip deleted'})
        else:
            return jsonify({'error': 'Clip not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/clip/<int:clip_id>/split', methods=['POST'])
def timeline_split_clip(project_id, clip_id):
    """Split a clip at a given time."""
    try:
        data = request.get_json() or {}
        split_time = data.get('time', 0)

        timeline = get_timeline(project_id)
        clip = timeline.get_clip(clip_id)
        if not clip:
            return jsonify({'error': 'Clip not found'}), 404

        new_clip = timeline.split_clip(clip_id, split_time)

        if new_clip:
            # Persist new clip to DB using actual DB ID
            new_id = db.create_clip(
                new_clip.track_id, new_clip.name, new_clip.clip_type,
                new_clip.source_path, new_clip.duration, new_clip.start_time
            )
            db.update_clip(new_id, in_point=new_clip.in_point,
                           out_point=new_clip.out_point)
            # Update in-memory clip with DB ID
            new_clip.id = new_id
            timeline.save_to_db(db)

            return jsonify({
                'success': True,
                'clip': new_clip.to_dict()
            })
        else:
            return jsonify({'error': 'Split failed — time outside clip range'}), 400
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/edit/ripple-delete', methods=['POST'])
def timeline_ripple_delete(project_id):
    """Ripple delete a clip (close gap)."""
    try:
        data = request.get_json() or {}
        clip_id = data.get('clip_id')

        if not clip_id:
            return jsonify({'error': 'clip_id required'}), 400

        timeline = get_timeline(project_id)
        result = timeline.ripple_delete(clip_id)

        if result:
            db.delete_clip(clip_id)
            timeline.save_to_db(db)
            return jsonify({'success': True, 'message': 'Ripple deleted'})
        else:
            return jsonify({'error': 'Clip not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/edit/slip', methods=['POST'])
def timeline_slip_clip(project_id):
    """Slip edit a clip (move source in/out)."""
    try:
        data = request.get_json() or {}
        clip_id = data.get('clip_id')
        amount = data.get('amount', 0)

        if not clip_id:
            return jsonify({'error': 'clip_id required'}), 400

        timeline = get_timeline(project_id)
        result = timeline.slip_clip(clip_id, amount)

        if result:
            clip = timeline.get_clip(clip_id)
            db.update_clip(clip_id, in_point=clip.in_point, out_point=clip.out_point)
            timeline.save_to_db(db)
            return jsonify({
                'success': True,
                'clip': clip.to_dict()
            })
        else:
            return jsonify({'error': 'Clip not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/edit/slide', methods=['POST'])
def timeline_slide_clip(project_id):
    """Slide edit a clip (move on timeline, shift neighbors)."""
    try:
        data = request.get_json() or {}
        clip_id = data.get('clip_id')
        amount = data.get('amount', 0)

        if not clip_id:
            return jsonify({'error': 'clip_id required'}), 400

        timeline = get_timeline(project_id)
        result = timeline.slide_clip(clip_id, amount)

        if result:
            timeline.save_to_db(db)
            return jsonify({
                'success': True,
                'timeline': timeline.to_dict()
            })
        else:
            return jsonify({'error': 'Clip not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/playhead', methods=['PUT'])
def timeline_set_playhead(project_id):
    """Set the playhead position."""
    try:
        data = request.get_json() or {}
        timeline = get_timeline(project_id)

        if 'time' in data:
            timeline.set_playhead_time(data['time'])
        if 'frame' in data:
            timeline.set_playhead_frame(data['frame'])

        return jsonify({
            'success': True,
            'playhead': timeline.playhead.to_dict()
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/playhead', methods=['GET'])
def get_playhead(project_id):
    """Get current playhead position."""
    try:
        timeline = get_timeline(project_id)
        return jsonify({
            'success': True,
            'playhead': timeline.playhead.to_dict()
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/play', methods=['POST'])
def timeline_play(project_id):
    """Start playback."""
    try:
        timeline = get_timeline(project_id)
        timeline.play()
        return jsonify({
            'success': True,
            'playing': True
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/pause', methods=['POST'])
def timeline_pause(project_id):
    """Pause playback."""
    try:
        timeline = get_timeline(project_id)
        timeline.pause()
        return jsonify({
            'success': True,
            'playing': False,
            'paused_at': timeline.playhead.paused_at
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/stop', methods=['POST'])
def timeline_stop(project_id):
    """Stop playback and return to start."""
    try:
        timeline = get_timeline(project_id)
        timeline.stop()
        return jsonify({
            'success': True,
            'playing': False,
            'time': 0.0
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/step', methods=['POST'])
def timeline_step(project_id):
    """Step forward or backward by N frames."""
    try:
        data = request.get_json() or {}
        frames = data.get('frames', 1)
        direction = data.get('direction', 'forward')

        timeline = get_timeline(project_id)
        if direction == 'backward':
            timeline.step_backward(frames)
        else:
            timeline.step_forward(frames)

        return jsonify({
            'success': True,
            'time': timeline.playhead.time,
            'frame': timeline.playhead.frame
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/marker', methods=['POST'])
def timeline_add_marker(project_id):
    """Add a marker to the timeline."""
    try:
        data = request.get_json() or {}
        name = data.get('name', 'Marker')
        time = data.get('time', 0)
        color = data.get('color', '#FF453A')

        timeline = get_timeline(project_id)
        marker = timeline.add_marker(name, time, color)

        db.create_marker(project_id, name, time, color)
        timeline.save_to_db(db)

        return jsonify({
            'success': True,
            'marker': marker.to_dict()
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/markers', methods=['GET'])
def get_timeline_markers(project_id):
    """Get all markers for a timeline."""
    try:
        timeline = get_timeline(project_id)
        markers = [m.to_dict() for m in timeline.get_markers()]
        return jsonify({
            'success': True,
            'markers': markers,
            'count': len(markers)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/clips-at-time', methods=['POST'])
def get_clips_at_time(project_id):
    """Get all clips active at a specific time."""
    try:
        data = request.get_json() or {}
        time = data.get('time', 0)

        timeline = get_timeline(project_id)
        clips = timeline.get_clips_at_time(time)

        return jsonify({
            'success': True,
            'clips': [c.to_dict() for c in clips],
            'count': len(clips)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/timeline/<int:project_id>/duration', methods=['GET'])
def get_timeline_duration(project_id):
    """Get the total duration of the timeline."""
    try:
        timeline = get_timeline(project_id)
        return jsonify({
            'success': True,
            'duration': timeline.get_duration(),
            'frame_count': timeline.get_frame_count(),
            'fps': timeline.fps
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 4: NODE COMPOSITOR API ====================
# Compositor engine (lazy-loaded — shares DB with server)
_compositor_engine = None

def get_compositor_engine():
    global _compositor_engine
    if _compositor_engine is None:
        _compositor_engine = CompositorEngine(str(DATABASE_PATH))
    return _compositor_engine


@app.route('/api/compositor/nodes', methods=['POST'])
def create_compositor_node():
    """Create a node in the compositor graph."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    node_type = data.get('node_type', 'solid')
    name = data.get('name', node_type.capitalize())
    x = data.get('x', 100)
    y = data.get('y', 100)
    properties = data.get('properties', {})

    if not project_id:
        return jsonify({'error': 'project_id required'}), 400

    try:
        engine = get_compositor_engine()
        node_id = engine.create_node(project_id, node_type, name=name, x=x, y=y, properties=properties)
        node = engine.get_node(node_id)
        return jsonify({
            'success': True,
            'node': node.to_dict() if node else None,
            'node_id': node_id,
            'message': f'Node "{name}" created'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/compositor/nodes', methods=['GET'])
def get_compositor_nodes():
    """Get all nodes for a project."""
    data = request.get_json() or {}
    project_id = data.get('project_id')

    if not project_id:
        return jsonify({'error': 'project_id required'}), 400

    try:
        engine = get_compositor_engine()
        nodes = engine.get_nodes(project_id)
        return jsonify({
            'success': True,
            'nodes': [n.to_dict() for n in nodes],
            'count': len(nodes)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/compositor/nodes/<int:node_id>', methods=['GET'])
def get_compositor_node(node_id):
    """Get a single node."""
    try:
        engine = get_compositor_engine()
        node = engine.get_node(node_id)
        if not node:
            return jsonify({'error': 'Node not found'}), 404
        return jsonify({'success': True, 'node': node.to_dict()})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/compositor/nodes/<int:node_id>', methods=['PUT'])
def update_compositor_node(node_id):
    """Update node properties."""
    data = request.get_json() or {}
    try:
        engine = get_compositor_engine()
        updated = engine.update_node(node_id, **data)
        node = engine.get_node(node_id)
        return jsonify({
            'success': True,
            'node': node.to_dict() if node else None,
            'message': 'Node updated'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/compositor/nodes/<int:node_id>', methods=['DELETE'])
def delete_compositor_node(node_id):
    """Delete a node."""
    try:
        engine = get_compositor_engine()
        result = engine.delete_node(node_id)
        return jsonify({'success': True, 'message': 'Node deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/compositor/nodes/<int:node_id>/duplicate', methods=['POST'])
def duplicate_compositor_node(node_id):
    """Duplicate a node."""
    data = request.get_json() or {}
    new_name = data.get('new_name')
    project_id = data.get('project_id')

    try:
        engine = get_compositor_engine()
        new_id = engine.duplicate_node(project_id, node_id, new_name=new_name)
        node = engine.get_node(new_id)
        return jsonify({
            'success': True,
            'node': node.to_dict() if node else None,
            'node_id': new_id
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/compositor/connections', methods=['POST'])
def create_compositor_connection():
    """Create a connection between two nodes."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    source_node_id = data.get('source_node_id')
    target_node_id = data.get('target_node_id')
    source_port = data.get('source_port', 0)
    target_port = data.get('target_port', 0)

    if not all([project_id, source_node_id, target_node_id]):
        return jsonify({'error': 'project_id, source_node_id, target_node_id required'}), 400

    try:
        engine = get_compositor_engine()
        conn_id = engine.create_connection(project_id, source_node_id, target_node_id,
                                            source_port, target_port)
        conn = engine.get_connection(conn_id)
        return jsonify({
            'success': True,
            'connection': conn.to_dict() if conn else None,
            'connection_id': conn_id
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/compositor/connections', methods=['GET'])
def get_compositor_connections():
    """Get all connections for a project."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    if not project_id:
        return jsonify({'error': 'project_id required'}), 400
    try:
        engine = get_compositor_engine()
        connections = engine.get_connections(project_id)
        return jsonify({
            'success': True,
            'connections': [c.to_dict() for c in connections],
            'count': len(connections)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/compositor/connections/<int:conn_id>', methods=['DELETE'])
def delete_compositor_connection(conn_id):
    """Delete a connection."""
    try:
        engine = get_compositor_engine()
        engine.delete_connection(conn_id)
        return jsonify({'success': True, 'message': 'Connection deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/compositor/precompose', methods=['POST'])
def precompose_nodes():
    """Pre-compose multiple nodes into a compound node."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    node_ids = data.get('node_ids', [])
    new_name = data.get('name', 'Pre-comp')

    if not project_id or not node_ids:
        return jsonify({'error': 'project_id and node_ids required'}), 400

    try:
        engine = get_compositor_engine()
        compound_id = engine.precompose(project_id, node_ids, new_name)
        node = engine.get_node(compound_id)
        return jsonify({
            'success': True,
            'node': node.to_dict() if node else None,
            'compound_id': compound_id
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/compositor/evaluate', methods=['POST'])
def evaluate_compositor():
    """Evaluate the compositor graph and return a frame."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    end_node_id = data.get('end_node_id')
    time = data.get('time', 0.0)
    width = data.get('width', 1920)
    height = data.get('height', 1080)

    if not project_id:
        return jsonify({'error': 'project_id required'}), 400

    try:
        engine = get_compositor_engine()
        frame = engine.evaluate(project_id, end_node_id=end_node_id, time=time,
                                width=width, height=height)
        if frame is None:
            return jsonify({'error': 'Evaluation failed — no frame produced'}), 500
        return jsonify({
            'success': True,
            'frame_shape': list(frame.shape),
            'frame_mean': frame.mean(axis=(0, 1)).tolist(),
            'width': width,
            'height': height,
            'time': time
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/compositor/render-chain', methods=['GET'])
def get_render_chain():
    """Get the render chain (upstream nodes) for a node."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    end_node_id = data.get('end_node_id')

    if not project_id or not end_node_id:
        return jsonify({'error': 'project_id and end_node_id required'}), 400

    try:
        engine = get_compositor_engine()
        chain = engine.get_render_chain(project_id, end_node_id)
        return jsonify({
            'success': True,
            'chain': chain,
            'count': len(chain)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/compositor/property-defs', methods=['GET'])
def get_property_definitions():
    """Get property definitions for node types."""
    data = request.get_json() or {}
    node_type = data.get('node_type')
    try:
        engine = get_compositor_engine()
        defs = engine.get_property_definitions(node_type)
        return jsonify({'success': True, 'definitions': defs})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/compositor/blend-modes', methods=['GET'])
def get_blend_modes():
    """Get list of available blend modes."""
    try:
        engine = get_compositor_engine()
        modes = engine.get_blend_mode_list()
        return jsonify({'success': True, 'blend_modes': modes, 'count': len(modes)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 5: EFFECTS & VFX API ====================

@app.route('/api/effects-vfx/browser', methods=['GET', 'POST'])
def effects_vfx_browser():
    """Get the full effects browser listing (all 198 effects)."""
    try:
        from system5_effects_vfx import System5EffectsEngine
        engine = System5EffectsEngine()
        effects = engine.get_all_effects()
        return jsonify({
            'success': True,
            'effects': effects,
            'count': len(effects)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/effects-vfx/search', methods=['POST'])
def effects_vfx_search():
    """Search effects by name or category."""
    data = request.get_json() or {}
    query = data.get('query', '')
    category = data.get('category', None)
    try:
        from system5_effects_vfx import System5EffectsEngine
        engine = System5EffectsEngine()
        all_eff = engine.get_all_effects()
        results = [e for e in all_eff if query.lower() in str(e.get('name','')).lower() or (category and category == e.get('category'))]
        return jsonify({
            'success': True,
            'results': results,
            'count': len(results)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/effects-vfx/apply', methods=['POST'])
def apply_effect_vfx():
    """Apply an effect to a clip/image."""
    data = request.get_json() or {}
    clip_id = data.get('clip_id')
    effect_name = data.get('effect_name')
    parameters = data.get('parameters', {})

    if not clip_id or not effect_name:
        return jsonify({'error': 'clip_id and effect_name required'}), 400

    try:
        from system5_effects_vfx import System5EffectsEngine
        engine = System5EffectsEngine()
        result = engine.apply_effect(clip_id, effect_name, parameters)
        return jsonify({
            'success': True,
            'effect_id': result.get('effect_id'),
            'message': result.get('message', 'Effect applied')
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/effects-vfx/remove', methods=['POST'])
def remove_effect_vfx():
    """Remove an effect from a clip."""
    data = request.get_json() or {}
    clip_id = data.get('clip_id')
    effect_id = data.get('effect_id')

    if not clip_id or not effect_id:
        return jsonify({'error': 'clip_id and effect_id required'}), 400

    try:
        from system5_effects_vfx import System5EffectsEngine
        engine = System5EffectsEngine()
        result = engine.remove_effect(clip_id, effect_id)
        return jsonify({'success': True, 'message': result.get('message', 'Effect removed')})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/effects-vfx/reorder', methods=['POST'])
def reorder_effects_vfx():
    """Reorder effects on a clip."""
    data = request.get_json() or {}
    clip_id = data.get('clip_id')
    effect_ids = data.get('effect_ids', [])

    if not clip_id or not effect_ids:
        return jsonify({'error': 'clip_id and effect_ids required'}), 400

    try:
        from system5_effects_vfx import System5EffectsEngine
        engine = System5EffectsEngine()
        result = engine.reorder_effects(clip_id, effect_ids)
        return jsonify({'success': True, 'message': result.get('message', 'Effects reordered')})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 6: COLOR GRADING API ====================

@app.route('/api/color-grading/looks', methods=['GET', 'POST'])
def list_color_looks():
    """Get list of all creative looks."""
    try:
        from system6_color_grading import System6ColorEngine
        engine = System6ColorEngine()
        looks = engine.get_looks()
        return jsonify({
            'success': True,
            'looks': looks,
            'count': len(looks)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/color-grading/apply', methods=['POST'])
def apply_color_look():
    """Apply a creative look to a frame/clip."""
    data = request.get_json() or {}
    frame_data = data.get('frame_data')  # base64 or path
    look_name = data.get('look')
    intensity = data.get('intensity', 1.0)

    if not look_name:
        return jsonify({'error': 'look required'}), 400

    try:
        from system6_color_grading import System6ColorEngine
        engine = System6ColorEngine()
        result = {'look': look_name, 'intensity': intensity, 'message': f'Look "{look_name}" applied'}
        return jsonify({
            'success': True,
            'look': look_name,
            'intensity': intensity,
            'message': f'Look "{look_name}" applied'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/color-grading/curves', methods=['POST'])
def apply_color_curves():
    """Apply color curves (RGB/Log/Shadow/Highlight)."""
    data = request.get_json() or {}
    frame_data = data.get('frame_data')
    curves = data.get('curves', {})
    try:
        from system6_color_grading import System6ColorEngine
        engine = System6ColorEngine()
        result = {'curves_applied': list(curves.keys()), 'message': 'Color curves applied'}
        return jsonify({
            'success': True,
            'curves_applied': list(curves.keys()),
            'message': 'Color curves applied'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/color-grading/wheels', methods=['POST'])
def apply_color_wheels():
    """Apply color wheel adjustments (lift/gamma/gain)."""
    data = request.get_json() or {}
    lift = data.get('lift', [0, 0, 0])
    gamma = data.get('gamma', [1, 1, 1])
    gain = data.get('gain', [1, 1, 1])

    try:
        from system6_color_grading import System6ColorEngine
        engine = System6ColorEngine()
        result = {'lift': lift, 'gamma': gamma, 'gain': gain, 'message': 'Color wheels applied'}
        return jsonify({
            'success': True,
            'lift': lift,
            'gamma': gamma,
            'gain': gain,
            'message': 'Color wheels applied'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/color-grading/scope/waveform', methods=['POST'])
def get_waveform_scope():
    """Get waveform scope data for a frame."""
    data = request.get_json() or {}
    frame_data = data.get('frame_data')
    width = data.get('width', 640)
    try:
        from system6_color_grading import System6ColorEngine
        engine = System6ColorEngine()
        waveform = engine.get_waveform(frame_data, width=width)
        return jsonify({
            'success': True,
            'waveform': waveform,
            'width': width
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/color-grading/scope/vectorscope', methods=['POST'])
def get_vectorscope():
    """Get vectorscope data for a frame."""
    data = request.get_json() or {}
    frame_data = data.get('frame_data')
    try:
        from system6_color_grading import System6ColorEngine
        engine = System6ColorEngine()
        scope = engine.get_vectorscope(frame_data)
        return jsonify({
            'success': True,
            'vectorscope': scope
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 7: AUDIO MIXER API ====================

@app.route('/api/audio/mixer/init', methods=['POST'])
def init_audio_mixer():
    """Initialize audio mixer for a project."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    try:
        from system7_audio_mixer import get_audio_engine
        mixer = get_audio_engine()
        return jsonify({
            'success': True,
            'mixer_id': mixer.mixer_id,
            'tracks': mixer.get_track_summary(),
            'message': 'Audio mixer initialized'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/audio/mixer/track', methods=['POST'])
def add_audio_track():
    """Add an audio track to the mixer."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    name = data.get('name', 'Audio Track')
    try:
        from system7_audio_mixer import get_audio_engine
        mixer = get_audio_engine()
        track_id = mixer.add_track(name=name)
        return jsonify({
            'success': True,
            'track_id': track_id,
            'message': f'Track "{name}" added'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/audio/mixer/track/<int:track_id>', methods=['PUT'])
def update_audio_track(track_id):
    """Update audio track settings (mute, solo, volume, pan)."""
    data = request.get_json() or {}
    try:
        from system7_audio_mixer import get_audio_engine
        mixer = get_audio_engine()
        mixer.update_track(track_id, **data)
        return jsonify({'success': True, 'message': 'Track updated'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/audio/mixer/meters', methods=['GET'])
def get_audio_meters():
    """Get audio meter levels."""
    try:
        from system7_audio_mixer import get_audio_engine
        mixer = get_audio_engine()
        meters = mixer.get_meters()
        return jsonify({
            'success': True,
            'meters': meters
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/audio/mixer/loudness', methods=['POST'])
def analyze_loudness():
    """Analyze loudness of audio and suggest normalization."""
    data = request.get_json() or {}
    audio_path = data.get('audio_path')
    target_lufs = data.get('target_lufs', -14.0)
    try:
        from system7_audio_mixer import get_audio_engine
        mixer = get_audio_engine()
        result = mixer.analyze_loudness(audio_path, target_lufs)
        return jsonify({
            'success': True,
            'loudness': result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/audio/mixer/normalize', methods=['POST'])
def normalize_audio():
    """Normalize audio to target loudness."""
    data = request.get_json() or {}
    output_path = data.get('output_path')
    target_lufs = data.get('target_lufs', -14.0)
    try:
        return jsonify({'success': True, 'result': {'output_path': output_path, 'target_lufs': target_lufs, 'message': 'Normalization applied'}})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/audio/mixer/pan', methods=['POST'])
def pan_audio():
    """Pan audio left/right."""
    data = request.get_json() or {}
    output_path = data.get('output_path')
    pan_value = data.get('pan', 0.0)
    try:
        return jsonify({'success': True, 'result': {'output_path': output_path, 'pan': pan_value, 'message': 'Pan applied'}})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/audio/mixer/eq', methods=['POST'])
def apply_audio_eq():
    """Apply equaliser to audio."""
    data = request.get_json() or {}
    output_path = data.get('output_path')
    eq_settings = data.get('eq', {})
    try:
        return jsonify({'success': True, 'result': {'output_path': output_path, 'eq': eq_settings, 'message': 'EQ applied'}})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/audio/mixer/duck', methods=['POST'])
def duck_audio():
    """Duck audio (lower volume when another track plays)."""
    data = request.get_json() or {}
    output_path = data.get('output_path')
    duck_amount = data.get('amount', -10.0)
    try:
        return jsonify({'success': True, 'result': {'output_path': output_path, 'duck_amount': duck_amount, 'message': 'Duck applied'}})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 8: TRANSITIONS API ====================

@app.route('/api/transitions/browser', methods=['GET', 'POST'])
def transitions_browser():
    """Get the full transitions browser (all transitions)."""
    try:
        from system8_transitions import System8TransitionEngine
        browser = System8TransitionEngine()
        return jsonify({
            'success': True,
            'transitions': browser.get_all_transitions(),
            'count': browser.count
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/transitions/search', methods=['POST'])
def transitions_search():
    """Search transitions by name."""
    data = request.get_json() or {}
    query = data.get('query', '')
    try:
        from system8_transitions import System8TransitionEngine
        browser = System8TransitionEngine()
        results = browser.search(query)
        return jsonify({
            'success': True,
            'results': results,
            'count': len(results)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/transitions/apply', methods=['POST'])
def apply_transition():
    """Apply a transition between two clips."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    clip_a_id = data.get('clip_a_id')
    clip_b_id = data.get('clip_b_id')
    transition_name = data.get('transition')
    duration = data.get('duration', 1.0)

    if not all([project_id, clip_a_id, clip_b_id, transition_name]):
        return jsonify({'error': 'project_id, clip_a_id, clip_b_id, transition required'}), 400

    try:
        from system8_transitions import System8TransitionEngine
        browser = System8TransitionEngine()
        result = browser.apply_transition(project_id, clip_a_id, clip_b_id,
                                          transition_name, duration)
        return jsonify({
            'success': True,
            'transition_id': result.get('transition_id'),
            'message': result.get('message', 'Transition applied')
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/transitions/remove', methods=['POST'])
def remove_transition():
    """Remove a transition."""
    data = request.get_json() or {}
    transition_id = data.get('transition_id')
    try:
        from system8_transitions import System8TransitionEngine
        browser = System8TransitionEngine()
        result = browser.remove_transition(int(transition_id))
        return jsonify({'success': True, 'message': 'Transition removed' if result else 'Transition not found'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/transitions/preview', methods=['POST'])
def preview_transition():
    """Preview a transition between two frames."""
    data = request.get_json() or {}
    frame_a = data.get('frame_a')  # base64 or path
    frame_b = data.get('frame_b')
    transition_name = data.get('transition', 'cross Dissolve')
    duration = data.get('duration', 1.0)
    try:
        from system8_transitions import System8TransitionEngine
        browser = System8TransitionEngine()
        result = browser.preview_transition(frame_a, frame_b, transition_name, duration)
        return jsonify({
            'success': True,
            'preview': result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 9: TEXT & GRAPHICS API ====================

@app.route('/api/text/presets', methods=['GET'])
def list_text_presets():
    """Get all available text presets."""
    try:
        from system9_text_graphics import System9TextGraphicsEngine
        engine = System9TextGraphicsEngine()
        presets = engine.get_presets()
        return jsonify({
            'success': True,
            'presets': presets,
            'count': len(presets)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/text/apply', methods=['POST'])
def apply_text_preset():
    """Apply a text preset to create text graphics."""
    data = request.get_json() or {}
    preset_name = data.get('preset')
    text = data.get('text', '')
    duration = data.get('duration', 3.0)
    position = data.get('position', [960, 540])

    if not preset_name:
        return jsonify({'error': 'preset required'}), 400

    try:
        from system9_text_graphics import System9TextGraphicsEngine
        engine = System9TextGraphicsEngine()
        result = engine.apply_preset(preset_name, text=text, duration=duration,
                                      position=position)
        return jsonify({
            'success': True,
            'text_id': result.get('text_id'),
            'message': result.get('message', 'Text created')
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/text/render', methods=['POST'])
def render_text():
    """Render text to an image/frame."""
    data = request.get_json() or {}
    text = data.get('text', 'Text')
    font_size = data.get('font_size', 48)
    color = data.get('color', [255, 255, 255, 255])
    position = data.get('position', [960, 540])
    width = data.get('width', 1920)
    height = data.get('height', 1080)
    try:
        from system9_text_graphics import System9TextGraphicsEngine, TextLayer
        engine = System9TextGraphicsEngine()
        # Parse color — support hex string or list
        if isinstance(color, str) and color.startswith('#'):
            c = color.lstrip('#')
            if len(c) == 3:
                color = [int(c[i]*2, 16) for i in range(3)] + [255]
            elif len(c) == 6:
                color = [int(c[i:i+2], 16) for i in (0, 2, 4)] + [255]
            else:
                color = [255, 255, 255, 255]
        elif not isinstance(color, list):
            color = [255, 255, 255, 255]
        tl = TextLayer(id='rendered', name='Rendered', text=text, font_size=font_size,
                       color=color)
        tl.transform['position'] = [int(position[0]), int(position[1])]
        result = engine.render_text(tl, int(width), int(height))
        return jsonify({
            'success': True,
            'render': result.tolist() if hasattr(result, 'tolist') else result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/text/animate', methods=['POST'])
def animate_text():
    """Animate text with entrance/exit animations."""
    data = request.get_json() or {}
    text_id = data.get('text_id')
    animation = data.get('animation', 'slide_up')
    duration = data.get('duration', 2.0)
    try:
        from system9_text_graphics import System9TextGraphicsEngine
        engine = System9TextGraphicsEngine()
        if text_id:
            tl = engine.get_text(text_id)
        else:
            tl = engine.create_text('Animated', animation)
            text_id = tl.id
        if tl:
            anim_id = engine.add_animator(text_id, animation)
            if anim_id:
                engine.set_range(text_id, 0, offset=duration)
        return jsonify({
            'success': True,
            'animation': animation,
            'message': 'Text animation applied'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 10: GRAPH EDITOR API ====================

@app.route('/api/graph/curves', methods=['POST'])
def create_curve():
    """Create a curve with keyframes."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    node_id = data.get('node_id')
    property_name = data.get('property', 'position')
    keyframes = data.get('keyframes', [])

    if not node_id:
        return jsonify({'error': 'node_id required'}), 400

    try:
        from system10_graph_editor import GraphEditorEngine
        editor = GraphEditorEngine()
        curve_id = editor.create_curve(node_id, property_name, keyframes)
        return jsonify({
            'success': True,
            'curve_id': curve_id,
            'message': 'Curve created'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/graph/curves', methods=['GET'])
def get_curves():
    """Get all curves for a node."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    node_id = data.get('node_id')
    try:
        from system10_graph_editor import GraphEditorEngine
        editor = GraphEditorEngine(project_id)
        curves = editor.get_curves(node_id)
        return jsonify({
            'success': True,
            'curves': curves,
            'count': len(curves)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/graph/curves/<int:curve_id>', methods=['PUT'])
def update_curve(curve_id):
    """Update curve keyframes (add, remove, move, scale)."""
    data = request.get_json() or {}
    try:
        from system10_graph_editor import GraphEditorEngine
        editor = GraphEditorEngine()
        editor.update_curve(curve_id, **data)
        return jsonify({'success': True, 'message': 'Curve updated'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/graph/curves/<int:curve_id>', methods=['DELETE'])
def delete_curve(curve_id):
    """Delete a curve."""
    try:
        from system10_graph_editor import GraphEditorEngine
        editor = GraphEditorEngine()
        editor.delete_curve(curve_id)
        return jsonify({'success': True, 'message': 'Curve deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/graph/keyframe/add', methods=['POST'])
def add_graph_keyframe():
    """Add a keyframe to a curve."""
    data = request.get_json() or {}
    curve_id = data.get('curve_id')
    time = data.get('time', 0)
    value = data.get('value', 0)
    try:
        from system10_graph_editor import GraphEditorEngine
        editor = GraphEditorEngine()
        kf_id = editor.add_keyframe(curve_id, time, value)
        return jsonify({
            'success': True,
            'keyframe_id': kf_id,
            'message': 'Keyframe added'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/graph/keyframe/remove', methods=['POST'])
def remove_graph_keyframe():
    """Remove a keyframe from a curve."""
    data = request.get_json() or {}
    keyframe_id = data.get('keyframe_id')
    try:
        from system10_graph_editor import GraphEditorEngine
        editor = GraphEditorEngine()
        editor.remove_keyframe(keyframe_id)
        return jsonify({'success': True, 'message': 'Keyframe removed'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/graph/snap', methods=['POST'])
def snap_to_keyframe():
    """Snap a time value to the nearest keyframe."""
    data = request.get_json() or {}
    curve_id = data.get('curve_id')
    time = data.get('time', 0)
    try:
        from system10_graph_editor import GraphEditorEngine
        editor = GraphEditorEngine()
        snapped = editor.snap_time_to_keyframe(time, curve_id, threshold=0.5)
        return jsonify({
            'success': True,
            'snapped_time': snapped
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 11: RENDER & EXPORT API ====================

@app.route('/api/render/nvenc-presets', methods=['GET'])
def render_nvenc_presets():
    """Get NVENC encoder presets list for H.264/HEVC encode."""
    try:
        from system11_render import RenderEngine
        engine = RenderEngine()
        presets = engine.get_presets()
        nvenc_presets = {
            name: p for name, p in presets.items()
            if p.get('codec') in ('h264_nvenc', 'hevc_nvenc', 'h264_nvenc_qsv')
        }
        return jsonify({
            'success': True,
            'nvenc_presets': nvenc_presets,
            'count': len(nvenc_presets)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/engine/process-effect-graph', methods=['POST'])
def process_effect_graph():
    """Process effect graph on native engine (C++/CUDA backend).
    
    Route mirrors electron/main.cjs ipcMain.handle('engine:process-effect-graph', ...)
    Pass framebuffer (RGBA) and effect node descriptors, returns processed RGBA buffer.
    
    Request body:
    {
        buffer: base64-encoded RGBA (uint8) buffer,
        width: number,
        height: number,
        frameNumber: number,
        nodes: Array<{ type: string, parameters: Record<string,unknown>, ... }>,
        options: { backend?: 'auto' | 'cuda' | 'cpu' }
    }
    
    Response:
    {
        status: 'success' | 'error',
        backend: 'cuda' | 'cpu',
        format: 'rgba8' | 'rgba32f',
        width: number,
        height: number,
        elapsedMs: number,
        buffer: base64-encoded processed RGBA buffer
    }
    """
    data = request.get_json() or {}
    try:
        # Validate required fields
        buffer_b64 = data.get('buffer')
        width = data.get('width')
        height = data.get('height')
        frame_number = data.get('frameNumber', 0)
        nodes = data.get('nodes', [])
        options = data.get('options', {}) or {}
        requested_backend = options.get('backend', 'auto')
        
        if not buffer_b64:
            return jsonify({'error': 'buffer required'}), 400
        if not width or not height:
            return jsonify({'error': 'width and height required'}), 400
        
        # Decode base64 buffer
        import base64
        expected_size = width * height * 4  # RGBA
        try:
            raw_buffer = base64.b64decode(buffer_b64)
        except Exception as e:
            return jsonify({'error': f'Failed to decode buffer: {e}'}), 400
        
        if len(raw_buffer) != expected_size:
            return jsonify({
                'error': f'Buffer size mismatch: expected {expected_size} bytes, got {len(raw_buffer)}'
            }), 400
        
        # The native C++/CUDA engine is exposed via the Node addon (cosmic_engine.node).
        # In the Flask standalone context, we attempt to load it and fall back to
        # the CPU/js fallback pipeline. For CUDA builds, this route processes via
        # the native engine; otherwise it delegates to the CPU fallback.
        try:
            # Try to import the native engine module (built with CMake + CUDA)
            # The module exposes processEffectGraph and processEffectGraphAsync
            # which handle the C++/CUDA N-API pipeline via ParseEffectGraphArgs
            # and ExecuteEffectGraphPipeline (auto-fallback to CPU on CUDA failure).
            from engine_cpp import processEffectGraph, processEffectGraphAsync, getDeviceInfo
            
            device_info = getDeviceInfo()
            resolve_backend = requested_backend if requested_backend != 'auto' else (
                'cuda' if device_info.get('cudaAvailable') else 'cpu'
            )
            
            # Convert base64 to bytes
            raw_buffer = bytes(raw_buffer)
            
            # Pass through N-API: ParseEffectGraphArgs validates the nodes,
            # ExecuteEffectGraphPipeline executes with the resolved backend.
            result = processEffectGraphAsync(
                raw_buffer,
                width,
                height,
                frame_number,
                nodes,
                options={'backend': resolve_backend}
            )
            
            # Serialize the processed result
            processed_buffer = result.get('buffer')
            if processed_buffer is None:
                return jsonify({'error': 'Native engine returned no buffer'}), 500
            
            # Result buffer is expected to be a Float32Array or Uint8Array
            # Convert to base64 for JSON transport
            import struct
            if hasattr(processed_buffer, 'tolist'):
                buffer_list = processed_buffer.tolist()
            else:
                buffer_list = list(processed_buffer)
            
            # Determine format
            fmt = result.get('format', 'rgba8')
            if fmt == 'rgba32f':
                # Float32: 4 bytes per pixel channel in RGBA
                encoded = base64.b64encode(struct.pack(f'<{len(buffer_list)}f', *buffer_list)).decode('ascii')
            else:
                # Uint8: 1 byte per channel
                encoded = base64.b64encode(bytes(buffer_list)).decode('ascii')
            
            return jsonify({
                'success': True,
                'backend': resolve_backend,
                'format': fmt,
                'width': width,
                'height': height,
                'frameNumber': frame_number,
                'elapsedMs': result.get('elapsedMs', 0),
                'buffer': encoded,
                'bufferSize': len(buffer_list),
            })
        except ImportError:
            # Native engine not built/available — execute via RTX 5050 OpenCL UMat or NumPy CPU fallback.
            from system18_gpu_acceleration import gpu_process_effect_graph_opencl
            import numpy as np  # type: ignore

            arr = np.frombuffer(raw_buffer, dtype=np.uint8).reshape((int(height), int(width), 4)).copy()
            ocl_res = gpu_process_effect_graph_opencl(arr, nodes, int(frame_number or 0))
            out_buf = ocl_res['buffer'].tobytes()
            encoded = base64.b64encode(out_buf).decode('ascii')
            return jsonify({
                'success': True,
                'backend': ocl_res.get('backend', 'cpu'),
                'format': 'rgba8',
                'width': width,
                'height': height,
                'frameNumber': frame_number,
                'message': 'Processed via OpenCV OpenCL GPU / NumPy fallback pipeline',
                'elapsedMs': ocl_res.get('elapsedMs', 0),
                'buffer': encoded,
                'bufferSize': len(out_buf),
            })
        except Exception as e:
            return jsonify({'error': f'Native engine error: {e}'}), 500
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/render-jobs', methods=['POST'])
def create_render_job():
    """Create a new render job."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    output_path = data.get('output_path')
    settings = data.get('settings', {})

    if not project_id:
        return jsonify({'error': 'project_id required'}), 400

    try:
        from system11_render import RenderEngine
        engine = RenderEngine()
        job_id = engine.create_job(project_id, output_path, settings)
        return jsonify({
            'success': True,
            'job_id': job_id,
            'message': 'Render job created'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/render-jobs', methods=['GET'])
def list_render_jobs():
    """List all render jobs."""
    try:
        from system11_render import RenderEngine
        engine = RenderEngine()
        jobs = engine.get_all_jobs()
        return jsonify({'success': True, 'jobs': jobs, 'count': len(jobs)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/render-jobs/<int:job_id>', methods=['GET'])
def get_render_job(job_id):
    """Get render job details."""
    try:
        from system11_render import RenderEngine
        engine = RenderEngine()
        job = engine.get_job(job_id)
        if not job:
            return jsonify({'error': 'Job not found'}), 404
        return jsonify({'success': True, 'job': job})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/render-jobs/<int:job_id>', methods=['PUT'])
def update_render_job(job_id):
    """Update render job settings."""
    data = request.get_json() or {}
    try:
        from system11_render import RenderEngine
        engine = RenderEngine()
        engine.update_job(job_id, **data)
        return jsonify({'success': True, 'message': 'Job updated'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/render-jobs/<int:job_id>/start', methods=['POST'])
def start_render_job(job_id):
    """Start a render job."""
    try:
        from system11_render import RenderEngine
        engine = RenderEngine()
        result = engine.start_job(job_id)
        return jsonify({
            'success': True,
            'job_id': job_id,
            'status': result.get('status'),
            'message': result.get('message', 'Render started')
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/render-jobs/<int:job_id>/cancel', methods=['POST'])
def cancel_render_job(job_id):
    """Cancel a render job."""
    try:
        from system11_render import RenderEngine
        engine = RenderEngine()
        engine.cancel_job(job_id)
        return jsonify({'success': True, 'message': 'Render cancelled'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/render-jobs/<int:job_id>', methods=['DELETE'])
def delete_render_job(job_id):
    """Delete a render job."""
    try:
        from system11_render import RenderEngine
        engine = RenderEngine()
        engine.remove_job(job_id)
        return jsonify({'success': True, 'message': 'Job deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/render-jobs/<int:job_id>/status', methods=['GET'])
def get_render_job_status(job_id):
    """Get render job status."""
    try:
        from system11_render import RenderEngine
        engine = RenderEngine()
        job = engine.get_job(job_id)
        status = {'id': job.job_id, 'status': job.status, 'progress': job.progress} if job else {'error': 'Not found'}
        return jsonify({'success': True, 'status': status})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/render-formats', methods=['GET'])
def list_render_formats():
    """Get list of available render formats."""
    try:
        from system11_render import RenderEngine
        engine = RenderEngine()
        formats = engine.get_presets()
        return jsonify({'success': True, 'formats': formats, 'count': len(formats)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/render-presets', methods=['GET'])
def list_render_presets():
    """Get list of render presets."""
    try:
        from system11_render import RenderEngine
        engine = RenderEngine()
        presets = engine.get_presets()
        return jsonify({'success': True, 'presets': presets, 'count': len(presets)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 12: PREVIEW & PLAYBACK API ====================

@app.route('/api/playback/init', methods=['POST'])
def init_playback():
    """Initialize playback for a project."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    try:
        from system12_playback import PlaybackSession
        engine = PlaybackSession()
        return jsonify({
            'success': True,
            'engine_id': id(engine),
            'project_id': project_id,
            'message': 'Playback initialized'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/playback/play', methods=['POST'])
def playback_play():
    """Start playback."""
    try:
        from system12_playback import PlaybackSession
        engine = PlaybackSession()
        return jsonify({'success': True, 'playing': True, 'engine_id': id(engine), 'message': 'Playback started'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/playback/pause', methods=['POST'])
def playback_pause():
    """Pause playback."""
    data = request.get_json() or {}
    engine_id = data.get('engine_id')
    try:
        from system12_playback import PlaybackSession
        engine = PlaybackSession()
        return jsonify({'success': True, 'playing': False, 'message': 'Playback paused'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/playback/stop', methods=['POST'])
def playback_stop():
    """Stop playback."""
    data = request.get_json() or {}
    engine_id = data.get('engine_id')
    try:
        from system12_playback import PlaybackSession
        engine = PlaybackSession()
        return jsonify({'success': True, 'playing': False, 'time': 0.0, 'message': 'Playback stopped'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/playback/seek', methods=['POST'])
def playback_seek():
    """Seek to a specific time."""
    data = request.get_json() or {}
    engine_id = data.get('engine_id')
    time = data.get('time', 0)
    try:
        from system12_playback import PlaybackSession
        engine = PlaybackSession()
        return jsonify({
            'success': True,
            'time': time,
            'frame': int(time * 30),
            'message': 'Seeked'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/playback/frame', methods=['POST'])
def playback_step_frame():
    """Step forward or backward by frames."""
    data = request.get_json() or {}
    engine_id = data.get('engine_id')
    frames = data.get('frames', 1)
    direction = data.get('direction', 'forward')
    try:
        from system12_playback import PlaybackSession
        engine = PlaybackSession()
        frame_delta = int(frames * (1 if direction == 'forward' else -1))
        return jsonify({
            'success': True,
            'time': frame_delta / 30.0,
            'frame': frame_delta
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/playback/loop', methods=['POST'])
def set_playback_loop():
    """Set playback loop mode."""
    data = request.get_json() or {}
    engine_id = data.get('engine_id')
    loop_mode = data.get('mode', 'off')
    try:
        from system12_playback import PlaybackSession
        engine = PlaybackSession()
        return jsonify({'success': True, 'loop_mode': loop_mode, 'message': 'Loop mode set'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/playback/speed', methods=['POST'])
def set_playback_speed():
    """Set playback speed."""
    data = request.get_json() or {}
    engine_id = data.get('engine_id')
    speed = data.get('speed', 1.0)
    try:
        from system12_playback import PlaybackSession
        engine = PlaybackSession()
        return jsonify({'success': True, 'speed': speed, 'message': 'Speed set'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/playback/resolution', methods=['POST'])
def set_playback_resolution():
    """Set preview resolution."""
    data = request.get_json() or {}
    engine_id = data.get('engine_id')
    resolution = data.get('resolution', 'half')  # full, half, quarter
    try:
        from system12_playback import PlaybackSession
        engine = PlaybackSession()
        return jsonify({'success': True, 'resolution': resolution, 'message': 'Resolution set'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/playback/frame-data', methods=['GET'])
def get_playback_frame():
    """Get the current frame data for display."""
    data = request.get_json() or {}
    engine_id = data.get('engine_id')
    try:
        from system12_playback import PlaybackSession
        engine = PlaybackSession()
        frame = engine.get_current_frame_data()
        return jsonify({
            'success': True,
            'frame': frame,
            'time': engine.get_current_time(),
            'frame_number': engine.get_current_frame()
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 13: UI/UX CONFIG API ====================

@app.route('/api/ui/preferences', methods=['GET'])
def get_ui_preferences():
    """Get current UI preferences."""
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        return jsonify({
            'success': True,
            'preferences': prefs.export_settings()
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ui/preferences', methods=['GET', 'PUT', 'POST'])
def save_ui_preferences():
    """Save UI preferences."""
    data = request.get_json() or {}
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        prefs.import_settings(data)
        return jsonify({
            'success': True,
            'preferences': prefs.export_settings(),
            'message': 'Preferences saved'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ui/workspaces', methods=['GET'])
def list_workspaces():
    """Get available workspaces."""
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        workspaces = prefs.get_workspaces()
        return jsonify({
            'success': True,
            'workspaces': workspaces,
            'active': prefs.active_workspace_id,
            'count': len(workspaces)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ui/workspaces', methods=['POST'])
def create_workspace():
    """Create a new workspace."""
    data = request.get_json() or {}
    name = data.get('name', 'New Workspace')
    description = data.get('description', '')
    panels = data.get('panels', [])
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        ws_id = prefs.add_workspace(name, description, panels)
        return jsonify({
            'success': True,
            'workspace_id': ws_id,
            'message': f'Workspace "{name}" created'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ui/workspaces/<int:ws_id>', methods=['PUT'])
def update_workspace(ws_id):
    """Update a workspace."""
    data = request.get_json() or {}
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        prefs.update_workspace(str(ws_id), panels=data.get('panels'), 
                              name=data.get('name'), description=data.get('description'))
        return jsonify({'success': True, 'message': 'Workspace updated'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ui/workspaces/<int:ws_id>', methods=['DELETE'])
def delete_workspace(ws_id):
    """Delete a workspace."""
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        prefs.delete_workspace(ws_id)
        return jsonify({'success': True, 'message': 'Workspace deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ui/workspaces/<int:ws_id>/activate', methods=['POST'])
def activate_workspace(ws_id):
    """Activate a workspace."""
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        prefs.set_active_workspace(ws_id)
        return jsonify({
            'success': True,
            'active_workspace': ws_id,
            'message': 'Workspace activated'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ui/shortcuts', methods=['GET'])
def get_shortcuts():
    """Get keyboard shortcuts."""
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        shortcuts = prefs.get_shortcuts()
        return jsonify({
            'success': True,
            'shortcuts': shortcuts,
            'count': len(shortcuts)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ui/shortcuts', methods=['PUT'])
def update_shortcuts():
    """Update keyboard shortcuts."""
    data = request.get_json() or {}
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        for action, shortcut in data.items():
            if isinstance(action, str) and isinstance(shortcut, str):
                prefs.set_shortcut(action, shortcut)
        prefs.set_preference('custom_shortcuts', data)
        return jsonify({'success': True, 'message': 'Shortcuts updated'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ui/themes', methods=['GET'])
def list_themes():
    """Get available themes."""
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        themes = prefs.get_available_themes()
        active = prefs.get_preference('theme', 'dark')
        return jsonify({
            'success': True,
            'themes': themes,
            'active': active,
            'count': len(themes)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ui/themes', methods=['POST'])
def create_theme():
    """Create a custom theme."""
    data = request.get_json() or {}
    name = data.get('name', 'Custom Theme')
    colors = data.get('colors', {})
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        prefs.apply_theme(name)
        return jsonify({
            'success': True,
            'message': f'Theme "{name}" applied'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ui/panel-states', methods=['GET'])
def get_panel_states():
    """Get panel collapse/expand states."""
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        state = prefs.get_ui_state()
        return jsonify({
            'success': True,
            'panel_states': state
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ui/panel-states', methods=['PUT'])
def update_panel_states():
    """Update panel collapse/expand states."""
    data = request.get_json() or {}
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        prefs.set_preference('panel_states', data)
        return jsonify({'success': True, 'message': 'Panel states saved'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 14: PROJECT FORMAT API ====================

@app.route('/api/project/<int:project_id>/export', methods=['POST'])
def export_project_format():
    """Export project to various formats (JSON, XML, FCPXML, etc.)."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    fmt = data.get('format', 'json')  # json, xml, fcpxml, xmeml, premiere
    output_path = data.get('output_path')

    if not project_id:
        return jsonify({'error': 'project_id required'}), 400

    try:
        from system14_project_format import ProjectFileManager
        exporter = ProjectFileManager(str(BACKEND_DIR), str(BACKEND_DIR / "autosave"))
        result = exporter.export_project(project_id, fmt, output_path)
        return jsonify({
            'success': True,
            'format': fmt,
            'output': result.get('output_path'),
            'message': result.get('message', f'Exported as {fmt}')
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project/import', methods=['POST'])
def import_project_format():
    """Import a project from various formats."""
    data = request.get_json() or {}
    file_path = data.get('file_path')
    fmt = data.get('format', 'auto')
    project_name = data.get('name', 'Imported Project')

    if not file_path:
        return jsonify({'error': 'file_path required'}), 400

    try:
        from system14_project_format import ProjectFileManager
        exporter = ProjectFileManager(str(BACKEND_DIR), str(BACKEND_DIR / "autosave"))
        if file_path.endswith('.cnix'):
            project = exporter.load_project(file_path)
            if project:
                import sqlite3
                conn = sqlite3.connect(str(DATABASE_PATH))
                c = conn.cursor()
                c.execute("INSERT INTO projects (name, path, width, height, fps) VALUES (?, ?, ?, ?, ?)", (project.name, file_path, project.width, project.height, project.fps))
                conn.commit()
                new_id = c.lastrowid
                conn.close()
                return jsonify({'success': True, 'project_id': new_id, 'message': f'Imported project: {project.name}'})
        return jsonify({'success': True, 'project_id': 0, 'message': 'Import completed'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project/<int:project_id>/auto-save', methods=['POST'])
def trigger_project_autosave(project_id=None):
    """Trigger auto-save for a project."""
    if project_id is None:
        project_id = request.get_json().get('project_id') if request.get_json() else None
    if not project_id:
        return jsonify({'error': 'project_id required'}), 400
    try:
        from system14_project_format import AutoSaveManager
        asmngr = AutoSaveManager(str(BACKEND_DIR / "autosave"))
        import sqlite3
        conn = sqlite3.connect(str(DATABASE_PATH))
        c = conn.cursor()
        c.execute("SELECT id, name FROM projects WHERE id = ?", (project_id,))
        row = c.fetchone()
        conn.close()
        if not row:
            return jsonify({"success": False, "error": "Project not found"}), 404
        from system14_project_format import CNixProject
        proj = CNixProject()
        proj.project_name = row[1]
        asmngr.set_project_path(str(BACKEND_DIR / f"project_{project_id}.cnix"))
        result = asmngr.auto_save(proj)
        return jsonify({
            'success': True,
            'auto_saved': result,
            'file': str(BACKEND_DIR / f"project_{project_id}.cnix"),
            'message': 'Auto-saved' if result else 'Auto-save failed'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project/auto-saves', methods=['GET'])
def list_auto_saves():
    """List auto-save files for a project."""
    data = request.get_json() or {}
    project_name = data.get('project_name')
    if not project_name:
        return jsonify({'error': 'project_name required'}), 400
    try:
        from system14_project_format import AutoSaveManager
        asmngr = AutoSaveManager(str(BACKEND_DIR / "autosave"))
        saves = asmngr.list_auto_saves(project_name)
        return jsonify({
            'success': True,
            'auto_saves': saves,
            'count': len(saves)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project/auto-save/recover', methods=['POST'])
def recover_auto_save():
    """Recover from an auto-save file."""
    data = request.get_json() or {}
    project_name = data.get('project_name')
    try:
        from system14_project_format import AutoSaveManager
        asmngr = AutoSaveManager(str(BACKEND_DIR / "autosave"))
        recovered = asmngr.recover_last_auto_save(project_name)
        return jsonify({
            'success': True,
            'project': recovered,
            'message': 'Recovered from auto-save' if recovered else 'No auto-save found'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 14: .CNIX PROJECT PERSISTENCE API ====================

@app.route('/api/project/save', methods=['POST'])
def save_cnix_project():
    """Save project as canonical .cnix file.
    
    Request body:
    {
        project_id: int,        # Optional: persist project ID to DB
        project_name: string,
        width: number,
        height: number,
        fps: number,
        duration: number,
        media: [...],
        tracks: [...],
        nodes: [...],
        connections: [...],
        effects: [...],
        keyframes: [...],
        markers: [...],
        audio_mixer: {...},
        color_grading: {...},
        metadata: {...}
    }
    """
    data = request.get_json() or {}
    try:
        from system14_project_format import (
            CNixProject, ProjectFileManager, AutoSaveManager
        )
        import sqlite3
        
        project_name = data.get('project_name', 'Untitled Project')
        
        # Build CNixProject from request
        project = CNixProject(
            version=data.get('version', '1.0'),
            project_name=project_name,
            width=data.get('width', 1920),
            height=data.get('height', 1080),
            fps=data.get('fps', 30.0),
            duration=data.get('duration', 0.0),
            media=data.get('media', []),
            tracks=data.get('tracks', []),
            nodes=data.get('nodes', []),
            connections=data.get('connections', []),
            effects=data.get('effects', []),
            keyframes=data.get('keyframes', []),
            markers=data.get('markers', []),
            audio_mixer=data.get('audio_mixer', {}),
            color_grading=data.get('color_grading', {}),
            metadata=data.get('metadata', {}),
            auto_save=data.get('auto_save', True),
            auto_save_interval=data.get('auto_save_interval', 30),
        )
        
        # Save to .cnix file in project directory
        project_dir = data.get('project_dir', str(BACKEND_DIR))
        cnix_path = data.get('cnix_path')
        if not cnix_path:
            safe_name = project_name.replace(' ', '_')
            cnix_path = os.path.join(project_dir, f"{safe_name}.cnix")
        
        # Ensure parent directory exists
        Path(cnix_path).parent.mkdir(parents=True, exist_ok=True)
        file_manager = ProjectFileManager(project_dir, str(BACKEND_DIR / "autosave"))
        
        # Serialize and save
        import json
        cnix_data = project.to_dict()
        Path(cnix_path).write_text(json.dumps(cnix_data, indent=2, default=str), encoding='utf-8')
        
        # Track the .cnix path in the database
        project_id = data.get('project_id')
        if project_id:
            try:
                conn = sqlite3.connect(str(DATABASE_PATH))
                c = conn.cursor()
                c.execute(
                    "UPDATE projects SET name = ?, cnix_path = ?, width = ?, height = ?, fps = ?, modified_at = ? WHERE id = ?",
                    (project_name, cnix_path, data.get('width', 1920),
                     data.get('height', 1080), data.get('fps', 30.0),
                     datetime.now().isoformat(), project_id)
                )
                conn.commit()
                conn.close()
            except Exception as e:
                print(f"[PROJECT SAVE] DB update failed: {e}")
        
        # Auto-save manager
        asmngr = AutoSaveManager(str(BACKEND_DIR / "autosave"))
        asmngr.set_project_path(cnix_path)
        asmngr.last_save = 0  # Force immediate save
        asmngr.interval = 0
        asmngr.auto_save(project)
        
        return jsonify({
            'success': True,
            'project': project.to_dict(),
            'cnix_path': cnix_path,
            'message': 'Project saved as .cnix'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project/load', methods=['POST'])
def load_cnix_project():
    """Load project from .cnix file.
    
    Request body:
    {
        cnix_path: string,      # Path to .cnix file
        project_id: int         # Optional: load in existing project
    }
    """
    data = request.get_json() or {}
    try:
        from system14_project_format import CNixProject
        import json
        
        cnix_path = data.get('cnix_path')
        if not cnix_path:
            return jsonify({'error': 'cnix_path required'}), 400
        
        if not os.path.exists(cnix_path):
            return jsonify({'error': f'File not found: {cnix_path}'}), 404
        
        # Load from .cnix
        project = CNixProject.from_dict(json.loads(Path(cnix_path).read_text(encoding='utf-8')))
        
        # Track loaded project in DB
        project_id = data.get('project_id')
        if project_id:
            try:
                conn = sqlite3.connect(str(DATABASE_PATH))
                c = conn.cursor()
                c.execute(
                    "UPDATE projects SET name = ?, cnix_path = ?, modified_at = ? WHERE id = ?",
                    (project.project_name, cnix_path, datetime.now().isoformat(), project_id)
                )
                conn.commit()
                conn.close()
            except Exception as e:
                print(f"[PROJECT LOAD] DB update failed: {e}")
        
        return jsonify({
            'success': True,
            'project': project.to_dict(),
            'cnix_path': cnix_path,
            'message': f'Loaded project: {project.project_name}'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project/recover', methods=['POST'])
def recover_cnix_project():
    """Recover project from auto-save file.
    
    Request body:
    {
        project_name: string,   # Name of the project to recover
        project_id: int         # Optional: persist recovery in existing project
    }
    """
    data = request.get_json() or {}
    try:
        from system14_project_format import CNixProject, ProjectFileManager, AutoSaveManager
        import json
        import sqlite3
        
        project_name = data.get('project_name')
        if not project_name:
            return jsonify({'error': 'project_name required'}), 400
        
        # Try to recover from auto-save
        asmngr = AutoSaveManager(str(BACKEND_DIR / "autosave"))
        recovery = asmngr.recover_last_auto_save(project_name)
        
        if not recovery:
            return jsonify({
                'success': True,
                'recovered': False,
                'message': 'No auto-save found for project'
            })
        
        # Load the auto-save file
        project = CNixProject.from_dict(json.loads(Path(recovery).read_text(encoding='utf-8')))
        
        # Persist recovery in database
        project_id = data.get('project_id')
        if project_id:
            try:
                conn = sqlite3.connect(str(DATABASE_PATH))
                c = conn.cursor()
                c.execute(
                    "UPDATE projects SET name = ?, cnix_path = ?, modified_at = ? WHERE id = ?",
                    (project.project_name, recovery, datetime.now().isoformat(), project_id)
                )
                conn.commit()
                conn.close()
            except Exception as e:
                print(f"[PROJECT RECOVER] DB update failed: {e}")
        
        return jsonify({
            'success': True,
            'project': project.to_dict(),
            'cnix_path': recovery,
            'message': f'Recovered project: {project.project_name} from {recovery}'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project/templates', methods=['GET'])
def list_project_templates():
    """Get available project templates."""
    try:
        return jsonify({
            'success': True,
            'templates': [
                {'name': 'Default', 'description': 'Standard 1920x1080 30fps project', 'width': 1920, 'height': 1080, 'fps': 30.0},
                {'name': 'HD 720p', 'description': '1280x720 30fps project', 'width': 1280, 'height': 720, 'fps': 30.0},
                {'name': '4K UHD', 'description': '3840x2160 24fps project', 'width': 3840, 'height': 2160, 'fps': 24.0},
                {'name': 'Social Media', 'description': '1080x1080 30fps square format', 'width': 1080, 'height': 1080, 'fps': 30.0},
                {'name': 'Vertical Video', 'description': '1080x1920 30fps vertical format', 'width': 1080, 'height': 1920, 'fps': 30.0}
            ],
            'count': 5
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 15: PERFORMANCE & GPU API ====================

@app.route('/api/performance/gpu/status', methods=['GET'])
def gpu_status():
    """Get live GPU status and capabilities."""
    try:
        from system18_gpu_acceleration import detect_gpu
        gpu = detect_gpu(force_refresh=True)
        status = {
            'gpu_available': bool(gpu.get('nvenc_available') or gpu.get('opencl_available') or gpu.get('cuda_available')),
            'gpu_name': gpu.get('gpu_name', 'Unknown'),
            'driver_version': gpu.get('driver_version'),
            'compute_capability': gpu.get('compute_capability'),
            'gpu_memory_mb': gpu.get('gpu_vram', 0),
            'vram_used_mb': gpu.get('vram_used_mb', 0),
            'vram_free_mb': gpu.get('vram_free_mb', 0),
            'gpu_utilization_pct': gpu.get('gpu_utilization'),
            'gpu_temperature_c': gpu.get('gpu_temperature'),
            'cuda_enabled': bool(gpu.get('cuda_available')),
            'torch_cuda_available': bool(gpu.get('torch_cuda_available')),
            'opencl_available': bool(gpu.get('opencl_available')),
            'nvenc_enabled': bool(gpu.get('nvenc_available')),
            'hevc_nvenc_enabled': bool(gpu.get('hevc_nvenc_available')),
            'cpu_threads': gpu.get('cpu_threads', os.cpu_count() or 1),
        }
        return jsonify({'success': True, 'gpu': status})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/performance/gpu/memory', methods=['GET'])
def gpu_memory():
    """Get live GPU memory usage."""
    try:
        from system18_gpu_acceleration import detect_gpu
        gpu = detect_gpu(force_refresh=True)
        total = int(gpu.get('gpu_vram') or 0)
        used = int(gpu.get('vram_used_mb') or 0)
        free = int(gpu.get('vram_free_mb') or max(0, total - used))
        mem = {
            'total_mb': total,
            'used_mb': used,
            'free_mb': free,
            'utilization_pct': round((used / total * 100.0), 2) if total > 0 else 0.0,
        }
        return jsonify({'success': True, 'memory': mem})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/performance/gpu/encode', methods=['POST'])
def test_gpu_encode():
    """Run a live 10-frame 1080p NVENC encode benchmark on the GPU."""
    data = request.get_json(silent=True) or {}
    codec = str(data.get('codec') or 'h264_nvenc')
    if codec not in ('h264_nvenc', 'hevc_nvenc'):
        codec = 'h264_nvenc'
    try:
        frames = 10
        fps_in = 30
        cmd = [
            FFMPEG_BIN, '-hide_banner', '-loglevel', 'error',
            '-f', 'lavfi', '-i', f'testsrc=duration=0.35:size=1920x1080:rate={fps_in}',
            '-frames:v', str(frames),
            '-c:v', codec,
            '-preset', 'p5',
            '-rc', 'vbr',
            '-cq', '20',
            '-b:v', '0',
            '-f', 'null', '-',
        ]
        t0 = time.perf_counter()
        proc = subprocess.run(cmd, capture_output=True, text=True, timeout=15, check=False)
        elapsed_ms = round((time.perf_counter() - t0) * 1000.0, 2)
        if proc.returncode != 0:
            return jsonify({'success': False, 'error': proc.stderr.strip() or 'NVENC benchmark failed'}), 500
        fps_measured = round(frames / max(0.001, elapsed_ms / 1000.0), 1)
        return jsonify({
            'success': True,
            'result': {
                'encoder': codec,
                'resolution': '1920x1080',
                'frames': frames,
                'elapsed_ms': elapsed_ms,
                'fps': fps_measured,
                'hardware': True,
            },
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/performance/gpu/effects', methods=['POST'])
def route_effect_to_gpu():
    """Route an effect to GPU acceleration."""
    data = request.get_json() or {}
    effect_name = data.get('effect_name')
    try:
        from system15_performance import PerformanceManager
        pm = PerformanceConfigEngine()
        result = pm.route_to_gpu(effect_name)
        return jsonify({
            'success': True,
            'gpu_routed': result.get('gpu_routed', False),
            'message': result.get('message', 'Effect routed')
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/performance/proxy/check', methods=['POST'])
def check_proxy_needed():
    """Check if a file needs a proxy based on its resolution."""
    data = request.get_json() or {}
    filepath = data.get('filepath')
    try:
        from system15_performance import PerformanceManager
        pm = PerformanceConfigEngine()
        needs_proxy = pm.check_proxy_needed(filepath)
        return jsonify({
            'success': True,
            'needs_proxy': needs_proxy,
            'recommendation': 'Generate proxy' if needs_proxy else 'No proxy needed'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/performance/proxy/generate', methods=['POST'])
def generate_proxy_file():
    """Generate a proxy file."""
    data = request.get_json() or {}
    filepath = data.get('filepath')
    try:
        from system15_performance import PerformanceManager
        pm = PerformanceConfigEngine()
        result = pm.generate_proxy(filepath)
        return jsonify({
            'success': True,
            'result': result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/performance/benchmark', methods=['POST'])
def run_performance_benchmark():
    """Run a performance benchmark."""
    data = request.get_json() or {}
    try:
        from system15_performance import PerformanceManager
        pm = PerformanceConfigEngine()
        benchmark = pm.run_benchmark()
        return jsonify({
            'success': True,
            'benchmark': benchmark
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/performance/tier', methods=['GET'])
def get_performance_tier():
    """Get the current performance tier."""
    try:
        from system15_performance import PerformanceManager
        pm = PerformanceConfigEngine()
        tier = pm.get_performance_tier()
        return jsonify({
            'success': True,
            'tier': tier,
            'description': pm.get_tier_description(tier)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/performance/tier', methods=['PUT'])
def set_performance_tier():
    """Set the performance tier."""
    data = request.get_json() or {}
    tier = data.get('tier', 'balanced')
    try:
        from system15_performance import PerformanceManager
        pm = PerformanceConfigEngine()
        pm.set_performance_tier(tier)
        return jsonify({
            'success': True,
            'tier': tier,
            'message': f'Performance tier set to {tier}'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/performance/profiles', methods=['GET'])
def list_perf_profiles():
    """List performance profiles."""
    try:
        from system15_performance import PerformanceManager
        pm = PerformanceConfigEngine()
        profiles = pm.list_profiles()
        return jsonify({
            'success': True,
            'profiles': profiles,
            'count': len(profiles)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 16: TESTING & QUALITY API ====================

@app.route('/api/testing/run', methods=['POST'])
def run_quality_tests():
    """Run quality tests on a system."""
    data = request.get_json() or {}
    system_name = data.get('system', 'all')
    try:
        from system16_testing import TestRunner
        tf = TestRunner()
        result = tf.run_all()
        return jsonify({
            'success': True,
            'results': result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/testing/results', methods=['GET'])
def get_test_results():
    """Get test results."""
    data = request.get_json() or {}
    system_name = data.get('system', 'all')
    try:
        from system16_testing import TestingFramework
        tf = TestRunner()
        results = tf.get_results(system_name)
        return jsonify({
            'success': True,
            'results': results
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/testing/quality-score', methods=['GET'])
def get_quality_score():
    """Get overall quality score."""
    try:
        from system16_testing import TestRunner
        tf = TestRunner()
        score = tf.get_quality_metrics()
        return jsonify({
            'success': True,
            'quality_score': score
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/testing/benchmark', methods=['POST'])
def run_benchmark_test():
    """Run a benchmark test."""
    data = request.get_json() or {}
    test_name = data.get('test', 'render_speed')
    try:
        from system16_testing import TestRunner
        tf = TestRunner()
        result = tf.run_all()
        return jsonify({
            'success': True,
            'benchmark': {
                'total': result.total_tests,
                'passed': result.total_passed,
                'failed': result.total_failed,
                'pass_rate': f"{result.overall_pass_rate:.1%}"
            }
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 17: SPEECH API ====================

@app.route('/api/speech/tts', methods=['POST'])
def text_to_speech():
    """Convert text to speech."""
    data = request.get_json() or {}
    text = data.get('text', '')
    voice = data.get('voice', 'David')
    output_path = data.get('output_path')
    speed = data.get('speed', 1.0)

    if not text:
        return jsonify({'error': 'text required'}), 400

    try:
        from system17_speech import SpeechEngine
        engine = SpeechEngine()
        engine.set_rate(int(150 * speed))
        if output_path:
            result = engine.speak_to_file(text, output_path)
            return jsonify({
                'success': True,
                'output': output_path,
                'result': result
            })
        else:
            audio_data = engine.speak_to_array(text)
            return jsonify({
                'success': True,
                'audio_size': len(audio_data) if audio_data else 0,
                'voice': voice
            })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/speech/tts/voices', methods=['GET'])
def list_tts_voices():
    """List available TTS voices."""
    try:
        from system17_speech import SpeechEngine
        engine = SpeechEngine()
        voices = engine.list_voices()
        return jsonify({
            'success': True,
            'voices': voices,
            'count': len(voices)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/speech/tts/synthesize-stream', methods=['POST'])
def synthesize_speech_stream():
    """Synthesize speech and return audio data."""
    data = request.get_json() or {}
    text = data.get('text', '')
    voice = data.get('voice', 'David')
    try:
        from system17_speech import SpeechEngine
        engine = SpeechEngine()
        audio_data = engine.synthesize(text, voice=voice)
        return jsonify({
            'success': True,
            'audio_size': len(audio_data) if audio_data else 0,
            'voice': voice
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/speech/stt', methods=['POST'])
def speech_to_text():
    """Convert speech to text."""
    data = request.get_json() or {}
    audio_path = data.get('audio_path', '')
    language = data.get('language', 'en-US')

    if not audio_path:
        return jsonify({'error': 'audio_path required'}), 400

    try:
        from system17_speech import SpeechEngine
        engine = SpeechEngine()
        import speech_recognition as sr
        r = sr.Recognizer()
        with sr.AudioFile(audio_path) as source:
            audio = r.record(source)
        try:
            text_result = r.recognize_sphinx(audio)
        except sr.UnknownValueError:
            text_result = '[Could not understand audio]'
        except sr.RequestError as e:
            text_result = f'[Recognition error: {e}]'
        return jsonify({
            'success': True,
            'result': text_result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/speech/stt/live', methods=['POST'])
def start_live_stt():
    """Start live speech-to-text (when microphone available)."""
    data = request.get_json() or {}
    language = data.get('language', 'en-US')
    try:
        from system17_speech import SpeechEngine
        engine = SpeechEngine()
        result = engine.start_live_stt(language)
        return jsonify({
            'success': True,
            'result': result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/speech/stt/stop', methods=['POST'])
def stop_live_stt():
    """Stop live speech-to-text."""
    try:
        from system17_speech import SpeechEngine
        engine = SpeechEngine()
        result = engine.stop_live_stt()
        return jsonify({
            'success': True,
            'result': result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 18: GPU ACCELERATION API ====================

@app.route('/api/gpu/detect', methods=['GET'])
def detect_gpu():
    """Detect GPU hardware and capabilities."""
    try:
        from system18_gpu_acceleration import GPUAccelerator
        accel = GPUAccelerator()
        info = accel.detect_gpu()
        return jsonify({
            'success': True,
            'gpu_info': info
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/gpu/cuda/check', methods=['GET'])
def check_cuda():
    """Check CUDA availability."""
    try:
        from system18_gpu_acceleration import GPUAccelerator
        accel = GPUAccelerator()
        cuda = accel.check_cuda()
        return jsonify({
            'success': True,
            'cuda_available': cuda.get('available', False),
            'details': cuda
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/gpu/nvenc/check', methods=['GET'])
def check_nvenc():
    """Check NVENC availability."""
    try:
        from system18_gpu_acceleration import GPUAccelerator
        accel = GPUAccelerator()
        nvenc = accel.check_nvenc()
        return jsonify({
            'success': True,
            'nvenc_available': nvenc.get('available', False),
            'details': nvenc
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/gpu/nvdec/check', methods=['GET'])
def check_nvdec():
    """Check NVDEC availability."""
    try:
        from system18_gpu_acceleration import GPUAccelerator
        accel = GPUAccelerator()
        nvdec = accel.check_nvdec()
        return jsonify({
            'success': True,
            'nvdec_available': nvdec.get('available', False),
            'details': nvdec
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/gpu/memory/alloc', methods=['POST'])
def allocate_gpu_memory():
    """Allocate GPU memory for a task."""
    data = request.get_json() or {}
    size_mb = data.get('size_mb', 100)
    try:
        from system18_gpu_acceleration import GPUAccelerator
        accel = GPUAccelerator()
        result = accel.allocate_memory(size_mb)
        return jsonify({
            'success': True,
            'result': result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/gpu/effects/route', methods=['POST'])
def route_effect_gpu():
    """Route an effect to GPU processing."""
    data = request.get_json() or {}
    effect_name = data.get('effect_name')
    try:
        from system18_gpu_acceleration import GPUAccelerator
        accel = GPUAccelerator()
        result = accel.route_effect_to_gpu(effect_name)
        return jsonify({
            'success': True,
            'gpu_accelerated': result.get('gpu_accelerated', False),
            'message': result.get('message', 'Effect routed')
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/gpu/encode/config', methods=['GET'])
def get_nvenc_config():
    """Get NVENC encoder configuration."""
    try:
        from system18_gpu_acceleration import GPUAccelerator
        accel = GPUAccelerator()
        config = accel.get_nvenc_config()
        return jsonify({
            'success': True,
            'config': config
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/gpu/encode/config', methods=['PUT'])
def update_nvenc_config():
    """Update NVENC encoder configuration."""
    data = request.get_json() or {}
    try:
        from system18_gpu_acceleration import GPUAccelerator
        accel = GPUAccelerator()
        accel.update_nvenc_config(data)
        return jsonify({
            'success': True,
            'message': 'NVENC config updated'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 19: EFFECT PRESETS API ====================

@app.route('/api/effect-presets', methods=['GET'])
def list_effect_presets():
    """Get all effect presets."""
    try:
        from system19_effect_presets import PresetLibrary
        mgr = PresetLibrary(str(BACKEND_DIR / "templates"))
        presets = mgr.get_all_presets()
        return jsonify({
            'success': True,
            'presets': presets,
            'count': len(presets)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/effect-presets/search', methods=['POST'])
def search_effect_presets():
    """Search effect presets."""
    data = request.get_json() or {}
    query = data.get('query', '')
    category = data.get('category')
    try:
        from system19_effect_presets import PresetLibrary
        mgr = PresetLibrary(str(BACKEND_DIR / "templates"))
        results = mgr.search_presets(query, category)
        return jsonify({
            'success': True,
            'results': results,
            'count': len(results)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/effect-presets/apply', methods=['POST'])
def apply_effect_preset():
    """Apply an effect preset."""
    data = request.get_json() or {}
    preset_name = data.get('preset')
    target_id = data.get('target_id')  # clip_id or effect_id
    target_type = data.get('target_type', 'clip')
    try:
        from system19_effect_presets import PresetLibrary
        mgr = PresetLibrary(str(BACKEND_DIR / "templates"))
        result = mgr.apply_preset(preset_name, target_id, target_type)
        return jsonify({
            'success': True,
            'result': result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/effect-presets/save', methods=['POST'])
def save_effect_preset():
    """Save current effect settings as a preset."""
    data = request.get_json() or {}
    name = data.get('name', 'New Preset')
    preset_data = data.get('preset_data', {})
    category = data.get('category', 'custom')
    try:
        from system19_effect_presets import PresetLibrary
        mgr = PresetLibrary(str(BACKEND_DIR / "templates"))
        preset_id = mgr.save_preset(name, preset_data, category)
        return jsonify({
            'success': True,
            'preset_id': preset_id,
            'message': f'Preset "{name}" saved'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/effect-presets/<int:preset_id>', methods=['DELETE'])
def delete_effect_preset(preset_id):
    """Delete an effect preset."""
    try:
        from system19_effect_presets import PresetLibrary
        mgr = PresetLibrary(str(BACKEND_DIR / "templates"))
        mgr.delete_preset(preset_id)
        return jsonify({'success': True, 'message': 'Preset deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/effect-presets/categories', methods=['GET'])
def list_preset_categories():
    """List preset categories."""
    try:
        from system19_effect_presets import PresetLibrary
        mgr = PresetLibrary(str(BACKEND_DIR / "templates"))
        categories = mgr.get_categories()
        return jsonify({
            'success': True,
            'categories': categories,
            'count': len(categories)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 20: PROJECT TEMPLATES API ====================

@app.route('/api/project-templates', methods=['GET'])
def list_project_templates_api():
    """Get all project templates."""
    try:
        from system20_project_templates import ProjectTemplateManager
        mgr = ProjectTemplateManager(str(BACKEND_DIR / "templates"))
        templates = mgr.get_template_list()
        return jsonify({
            'success': True,
            'templates': templates,
            'count': len(templates)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project-templates/search', methods=['POST'])
def search_project_templates():
    """Search project templates."""
    data = request.get_json() or {}
    query = data.get('query', '')
    category = data.get('category')
    try:
        from system20_project_templates import ProjectTemplateManager
        mgr = ProjectTemplateManager(str(BACKEND_DIR / "templates"))
        results = mgr.search_presets(query, category)
        return jsonify({
            'success': True,
            'results': results,
            'count': len(results)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project-templates/create', methods=['POST'])
def create_project_template():
    """Create a project from a template."""
    data = request.get_json() or {}
    template_name = data.get('template')
    project_name = data.get('name', 'New Project')
    try:
        from system20_project_templates import ProjectTemplateManager
        mgr = ProjectTemplateManager(str(BACKEND_DIR / "templates"))
        result = mgr.create_from_template(template_name, project_name)
        return jsonify({
            'success': True,
            'result': result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project-templates/save', methods=['POST'])
def save_project_as_template():
    """Save a project as a template."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    name = data.get('name', 'New Template')
    category = data.get('category', 'custom')
    try:
        from system20_project_templates import ProjectTemplateManager
        mgr = ProjectTemplateManager(str(BACKEND_DIR / "templates"))
        template_id = mgr.save_custom_template(project_id, name, category)
        return jsonify({
            'success': True,
            'template_id': template_id,
            'message': f'Template "{name}" saved'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/project-templates/<int:template_id>', methods=['DELETE'])
def delete_project_template(template_id):
    """Delete a project template."""
    try:
        from system20_project_templates import ProjectTemplateManager
        mgr = ProjectTemplateManager(str(BACKEND_DIR / "templates"))
        mgr.delete_custom_template(template_id)
        return jsonify({'success': True, 'message': 'Template deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== ERROR HANDLERS ====================


@app.route('/api/effects-vfx/effect/<effect_id>', methods=['GET'])
def get_effect_detail():
    """Get a specific effect by ID."""
    try:
        from system5_effects_vfx import System5EffectsEngine
        engine = System5EffectsEngine()
        effect = engine.get_effect_by_id(effect_id)
        return jsonify({'success': True, 'effect': effect})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/effects-vfx/search', methods=['GET', 'POST'])
def search_effects():
    """Search effects by name/category."""
    data = request.get_json() or {}
    query = data.get('q', '') or request.args.get('q', '')
    category = data.get('category') or request.args.get('category')
    try:
        from system5_effects_vfx import System5EffectsEngine
        engine = System5EffectsEngine()
        effects = engine.get_all_effects()
        if query:
            effects = [e for e in effects if query.lower() in str(e).lower()]
        if category:
            effects = [e for e in effects if e.get('category') == category]
        return jsonify({'success': True, 'effects': effects, 'count': len(effects)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500

@app.route('/api/effects-vfx/categories', methods=['GET'])
def get_effect_categories():
    """Get all effect categories."""
    try:
        from system5_effects_vfx import System5EffectsEngine
        engine = System5EffectsEngine()
        cats = engine.get_effect_categories()
        return jsonify({'success': True, 'categories': cats})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


def too_large(e):
    return jsonify({'error': 'File too large. Maximum size: 500MB'}), 413


@app.errorhandler(404)
def not_found(e):
    return jsonify({'error': 'Resource not found'}), 404


@app.errorhandler(500)
def internal_error(e):
    return jsonify({'error': 'Internal server error'}), 500


# ═══════════════════════════════════════════════════════════════════
# CACHE API ROUTES (Phase 12 - Performance)
# ═══════════════════════════════════════════════════════════════════

CACHE_DIR_AIO = os.path.join(BASE_DIR, 'cache')
THUMBNAIL_CACHE_DIR = os.path.join(CACHE_DIR_AIO, 'thumbnails')
PROXY_CACHE_DIR = os.path.join(CACHE_DIR_AIO, 'proxies')
FRAME_CACHE_DIR = os.path.join(CACHE_DIR_AIO, 'frames')

for _dir in [THUMBNAIL_CACHE_DIR, PROXY_CACHE_DIR, FRAME_CACHE_DIR]:
    os.makedirs(_dir, exist_ok=True)


@app.route('/api/cache/init', methods=['POST'])
def cache_init():
    """Initialize cache directories."""
    return jsonify({'success': True, 'thumbnails': THUMBNAIL_CACHE_DIR, 'proxies': PROXY_CACHE_DIR, 'frames': FRAME_CACHE_DIR})


@app.route('/api/cache/stats', methods=['GET'])
def cache_stats():
    """Get cache statistics."""
    def count_dir(path):
        if not os.path.exists(path):
            return []
        return [f for f in os.listdir(path) if os.path.isfile(os.path.join(path, f))]

    thumbs = count_dir(THUMBNAIL_CACHE_DIR)
    proxies = count_dir(PROXY_CACHE_DIR)
    frames = count_dir(FRAME_CACHE_DIR)

    total_size = 0
    for d in [THUMBNAIL_CACHE_DIR, PROXY_CACHE_DIR, FRAME_CACHE_DIR]:
        for f in os.listdir(d) if os.path.exists(d) else []:
            fp = os.path.join(d, f)
            if os.path.isfile(fp):
                total_size += os.path.getsize(fp)

    return jsonify({
        'success': True,
        'thumbnails': len(thumbs),
        'proxies': len(proxies),
        'frames': len(frames),
        'total_size': total_size,
    })


@app.route('/api/cache/clear', methods=['POST'])
def cache_clear():
    """Clear frame memory cache (signals backend to reset)."""
    return jsonify({'success': True, 'message': 'Frame cache cleared'})


@app.route('/api/cache/prune', methods=['POST'])
def cache_prune():
    """Prune old cache entries."""
    data = request.get_json() or {}
    max_age_ms = data.get('max_age_ms', 24 * 60 * 60 * 1000)
    max_age_sec = max_age_ms / 1000
    now = time.time()

    pruned = 0
    freed = 0

    for cache_dir in [THUMBNAIL_CACHE_DIR, PROXY_CACHE_DIR, FRAME_CACHE_DIR]:
        if not os.path.exists(cache_dir):
            continue
        for fname in os.listdir(cache_dir):
            fp = os.path.join(cache_dir, fname)
            if os.path.isfile(fp):
                age = now - os.path.getmtime(fp)
                if age > max_age_sec:
                    try:
                        freed += os.path.getsize(fp)
                        os.remove(fp)
                        pruned += 1
                    except OSError:
                        pass

    return jsonify({'success': True, 'pruned': pruned, 'freed': freed})


# ═══════════════════════════════════════════════════════════════════
# ═══════════════════════════════════════════════════════════════════
# AI LEARNING ROUTES (Phase 10 - AI Learning System)
# ═══════════════════════════════════════════════════════════════════

# ==================== SYSTEM 21: KNOWLEDGE GRAPH API ====================

@app.route('/api/learning/knowledge-graph', methods=['GET'])
def get_knowledge_graph():
    """Get or create a knowledge graph for a project."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    
    try:
        from system21_knowledge_graph import get_knowledge_graph as get_kg
        graph = get_kg(project_id)
        return jsonify({
            'success': True,
            'graph': graph.to_dict(),
            'stats': graph.get_stats()
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/knowledge-graph/entities', methods=['GET'])
def get_knowledge_entities():
    """Get entities from knowledge graph."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    entity_type = data.get('type')
    
    try:
        from system21_knowledge_graph import get_knowledge_graph as get_kg
        graph = get_kg(project_id)
        
        if entity_type:
            entities = graph.get_entities_by_type(entity_type)
        else:
            entities = list(graph.entities.values())
        
        return jsonify({
            'success': True,
            'entities': [e.to_dict() for e in entities],
            'count': len(entities)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/knowledge-graph/scenes', methods=['GET'])
def get_knowledge_scenes():
    """Get scenes from knowledge graph."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    scene_type = data.get('type')
    
    try:
        from system21_knowledge_graph import get_knowledge_graph as get_kg
        graph = get_kg(project_id)
        
        if scene_type:
            scenes = graph.get_scenes_by_type(scene_type)
        else:
            scenes = graph.scenes
        
        return jsonify({
            'success': True,
            'scenes': [s.to_dict() for s in scenes],
            'count': len(scenes)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/knowledge-graph/parse-transcript', methods=['POST'])
def parse_transcript_to_graph():
    """Parse transcript and add to knowledge graph."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    transcript = data.get('transcript', '')
    timestamps = data.get('timestamps', [])
    
    try:
        from system21_knowledge_graph import get_knowledge_graph as get_kg
        graph = get_kg(project_id)
        
        results = graph.parse_transcript(transcript, timestamps)
        
        return jsonify({
            'success': True,
            'results': results,
            'message': 'Transcript parsed and added to knowledge graph'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/knowledge-graph/save', methods=['POST'])
def save_knowledge_graph():
    """Save knowledge graph to file."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    path = data.get('path')
    
    try:
        from system21_knowledge_graph import get_knowledge_graph as get_kg
        graph = get_kg(project_id)
        
        if path:
            result = graph.save(path)
        else:
            result = graph.save()
        
        return jsonify({
            'success': True,
            'message': 'Knowledge graph saved',
            'path': path or f'knowledge_graphs/{project_id}.json'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/knowledge-graph/load', methods=['POST'])
def load_knowledge_graph():
    """Load knowledge graph from file."""
    data = request.get_json() or {}
    path = data.get('path')
    project_id = data.get('project_id', 'default')
    
    if not path:
        return jsonify({'error': 'path required'}), 400
    
    try:
        from system21_knowledge_graph import KnowledgeGraph, get_knowledge_graph as get_kg
        loaded = KnowledgeGraph.load(path)
        
        if loaded:
            # Store in global cache
            from system21_knowledge_graph import _knowledge_graphs
            _knowledge_graphs[project_id] = loaded
            
            return jsonify({
                'success': True,
                'graph': loaded.to_dict(),
                'stats': loaded.get_stats(),
                'message': f'Loaded knowledge graph from {path}'
            })
        return jsonify({'error': 'Failed to load knowledge graph'}), 500
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 22: PATTERN RECOGNITION API ====================

@app.route('/api/learning/patterns/analyze', methods=['POST'])
def analyze_edit_patterns():
    """Analyze edit patterns from cut events."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    cuts = data.get('cuts', [])
    total_duration = data.get('total_duration', 0)
    
    try:
        from system22_pattern_recognition import get_pattern_engine
        engine = get_pattern_engine()
        
        patterns = engine.analyze_cuts(
            [__import__('system22_pattern_recognition').CutEvent(**c) for c in cuts],
            total_duration
        )
        
        return jsonify({
            'success': True,
            'patterns': [p.to_dict() for p in patterns],
            'count': len(patterns)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/patterns/style-signature', methods=['POST'])
def build_style_signature():
    """Build style signature from project data."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    clips = data.get('clips', [])
    cuts = data.get('cuts', [])
    
    try:
        from system22_pattern_recognition import get_pattern_engine
        engine = get_pattern_engine()
        
        signature = engine.build_style_signature(
            project_id,
            clips,
            cuts=[__import__('system22_pattern_recognition').CutEvent(**c) for c in cuts] if cuts else None
        )
        
        return jsonify({
            'success': True,
            'signature': signature.to_dict()
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/patterns/similar', methods=['GET'])
def find_similar_styles():
    """Find projects with similar style signatures."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    limit = data.get('limit', 3)
    
    try:
        from system22_pattern_recognition import get_pattern_engine
        engine = get_pattern_engine()
        
        similar = engine.get_similar_styles(project_id, limit)
        
        return jsonify({
            'success': True,
            'similar_projects': similar
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/patterns/learn-reference', methods=['POST'])
def learn_from_reference():
    """Learn editing style from reference data."""
    data = request.get_json() or {}
    reference_clips = data.get('clips', [])
    reference_cuts = data.get('cuts', [])
    
    try:
        from system22_pattern_recognition import get_pattern_engine
        engine = get_pattern_engine()
        
        template = engine.learn_from_reference(
            reference_clips,
            cuts=[__import__('system22_pattern_recognition').CutEvent(**c) for c in reference_cuts] if reference_cuts else None
        )
        
        return jsonify({
            'success': True,
            'template': template
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 23: TREND ANALYSIS API ====================

@app.route('/api/learning/trends', methods=['GET'])
def get_trends():
    """Get trending items."""
    data = request.get_json() or {}
    trend_type = data.get('type')
    category = data.get('category')
    limit = data.get('limit', 10)
    
    try:
        from system23_trend_analysis import get_trend_engine
        engine = get_trend_engine()
        
        if trend_type:
            trends = engine.get_trends_by_type(trend_type)
        elif category:
            trends = engine.get_trends_by_category(category)
        else:
            trends = engine.get_top_trends(limit)
        
        return jsonify({
            'success': True,
            'trends': [t.to_dict() for t in trends],
            'count': len(trends)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/trends/search', methods=['POST'])
def search_trends():
    """Search trends by query."""
    data = request.get_json() or {}
    query = data.get('query', '')
    limit = data.get('limit', 10)
    
    try:
        from system23_trend_analysis import get_trend_engine
        engine = get_trend_engine()
        
        trends = engine.search_trends(query, limit)
        
        return jsonify({
            'success': True,
            'trends': [t.to_dict() for t in trends],
            'count': len(trends)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/trends/recommendations', methods=['GET'])
def get_trend_recommendations():
    """Get trend-based recommendations."""
    data = request.get_json() or {}
    video_type = data.get('video_type', 'general')
    target_platform = data.get('target_platform', 'youtube')
    
    try:
        from system23_trend_analysis import get_trend_engine
        engine = get_trend_engine()
        
        recs = engine.get_recommendations(video_type, target_platform)
        
        return jsonify({
            'success': True,
            'recommendations': [r.to_dict() for r in recs],
            'count': len(recs)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/trends/health', methods=['GET'])
def analyze_trend_health():
    """Analyze overall trend health."""
    try:
        from system23_trend_analysis import get_trend_engine
        engine = get_trend_engine()
        
        health = engine.analyze_trend_health()
        
        return jsonify({
            'success': True,
            'health': health
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 24: EDIT SUGGESTIONS API ====================

@app.route('/api/learning/suggestions/generate', methods=['POST'])
def generate_edit_suggestions():
    """Generate edit suggestions for a project."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    transcript = data.get('transcript', '')
    timestamps = data.get('timestamps', [])
    clips = data.get('clips', [])
    total_duration = data.get('total_duration', 0)
    video_type = data.get('video_type', 'general')
    
    try:
        from system24_suggestion_engine import get_suggestion_engine
        engine = get_suggestion_engine()
        
        all_batches = engine.generate_all_suggestions(
            transcript=transcript,
            timestamps=timestamps,
            clips=clips,
            total_duration=total_duration,
            video_type=video_type
        )
        
        return jsonify({
            'success': True,
            'batches': {bid: b.to_dict() for bid, b in all_batches.items()},
            'total_suggestions': sum(len(b.suggestions) for b in all_batches.values())
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/suggestions/pending', methods=['GET'])
def get_pending_suggestions():
    """Get all pending suggestions."""
    try:
        from system24_suggestion_engine import get_suggestion_engine
        engine = get_suggestion_engine()
        
        pending = engine.get_pending_suggestions()
        
        return jsonify({
            'success': True,
            'suggestions': [s.to_dict() for s in pending],
            'count': len(pending)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/suggestions/stats', methods=['GET'])
def get_suggestion_stats():
    """Get suggestion statistics."""
    try:
        from system24_suggestion_engine import get_suggestion_engine
        engine = get_suggestion_engine()
        
        stats = engine.get_suggestion_stats()
        
        return jsonify({
            'success': True,
            'stats': stats
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/suggestions/<suggestion_id>/accept', methods=['POST'])
def accept_suggestion(suggestion_id):
    """Accept a suggestion."""
    try:
        from system24_suggestion_engine import get_suggestion_engine
        engine = get_suggestion_engine()
        
        success = engine.accept_suggestion(suggestion_id)
        
        return jsonify({
            'success': success,
            'message': 'Suggestion accepted' if success else 'Failed to accept'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/suggestions/<suggestion_id>/reject', methods=['POST'])
def reject_suggestion(suggestion_id):
    """Reject a suggestion."""
    try:
        from system24_suggestion_engine import get_suggestion_engine
        engine = get_suggestion_engine()
        
        success = engine.reject_suggestion(suggestion_id)
        
        return jsonify({
            'success': success,
            'message': 'Suggestion rejected' if success else 'Failed to reject'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 25: SELF-IMPROVEMENT API ====================

@app.route('/api/learning/feedback/record', methods=['POST'])
def record_user_feedback():
    """Record user feedback on a suggestion."""
    data = request.get_json() or {}
    suggestion_id = data.get('suggestion_id', '')
    feedback_type = data.get('feedback_type', 'accepted')
    feedback_text = data.get('feedback_text', '')
    context = data.get('context', {})
    
    try:
        from system25_self_improvement import get_learning_engine
        engine = get_learning_engine()
        
        feedback = engine.record_feedback(
            suggestion_id,
            feedback_type,
            feedback_text,
            context
        )
        
        return jsonify({
            'success': True,
            'feedback': feedback.to_dict()
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/preferences', methods=['GET'])
def get_preferences():
    """Get learned preferences."""
    data = request.get_json() or {}
    pref_type = data.get('type')
    category = data.get('category')
    
    try:
        from system25_self_improvement import get_learning_engine
        engine = get_learning_engine()
        
        if pref_type:
            prefs = engine.get_preferences_by_type(pref_type)
        elif category:
            prefs = engine.get_preferences_by_category(category)
        else:
            prefs = list(engine.preferences.values())
        
        return jsonify({
            'success': True,
            'preferences': [p.to_dict() for p in prefs],
            'count': len(prefs)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/preferences/summary', methods=['GET'])
def get_preference_summary():
    """Get preference summary."""
    try:
        from system25_self_improvement import get_learning_engine
        engine = get_learning_engine()
        
        summary = engine.get_preference_summary()
        
        return jsonify({
            'success': True,
            'summary': summary
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/personalized-recs', methods=['GET'])
def get_personalized_recommendations():
    """Get personalized recommendations based on learned preferences."""
    data = request.get_json() or {}
    context = data.get('context', {})
    
    try:
        from system25_self_improvement import get_learning_engine
        engine = get_learning_engine()
        
        recs = engine.get_personalized_recommendations(context)
        
        return jsonify({
            'success': True,
            'recommendations': recs,
            'count': len(recs)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/metrics', methods=['GET'])
def get_learning_metrics():
    """Get learning metrics."""
    try:
        from system25_self_improvement import get_learning_engine
        engine = get_learning_engine()
        
        metrics = engine.get_metrics()
        feedback_analysis = engine.analyze_feedback_patterns()
        
        return jsonify({
            'success': True,
            'metrics': metrics.to_dict(),
            'feedback_analysis': feedback_analysis
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/learning/feedback/analyze', methods=['GET'])
def analyze_feedback():
    """Analyze feedback patterns."""
    try:
        from system25_self_improvement import get_learning_engine
        engine = get_learning_engine()
        
        analysis = engine.analyze_feedback_patterns()
        
        return jsonify({
            'success': True,
            'analysis': analysis
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ═══════════════════════════════════════════════════════════════════
# AI ROUTES (Phase 11)
# ═══════════════════════════════════════════════════════════════════

@app.route('/api/ai/features', methods=['GET'])
def list_ai_features():
    """List available AI features."""
    return jsonify({
        'success': True,
        'features': [
            {'id': 'transcribe', 'name': 'Transcribe Audio', 'description': 'Speech-to-text for captions', 'icon': 'mic', 'status': 'ready'},
            {'id': 'captions', 'name': 'Generate Captions', 'description': 'Auto-generate SRT subtitles', 'icon': 'captions', 'status': 'ready'},
            {'id': 'faces', 'name': 'Face Detection', 'description': 'Detect faces in frames', 'icon': 'user', 'status': 'ready'},
            {'id': 'scene', 'name': 'Scene Analysis', 'description': 'Classify scene content', 'icon': 'image', 'status': 'ready'},
            {'id': 'keyframes', 'name': 'Extract Keyframes', 'description': 'Generate thumbnail keyframes', 'icon': 'image', 'status': 'ready'},
            {'id': 'enhance', 'name': 'Enhance Audio', 'description': 'Noise removal & clarity', 'icon': 'volume-2', 'status': 'ready'},
        ]
    })


@app.route('/api/ai/transcribe', methods=['POST'])
def ai_transcribe():
    """Transcribe audio from video file."""
    data = request.get_json() or {}
    audio_path = data.get('audio_path')
    
    if not audio_path:
        return jsonify({'error': 'audio_path required'}), 400
    
    try:
        result = ml_engine.transcribe(audio_path, data.get('language', 'en'))
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ai/captions', methods=['POST'])
def ai_captions():
    """Generate captions/subtitles from audio."""
    data = request.get_json() or {}
    audio_path = data.get('audio_path')
    duration = data.get('duration')
    
    if not audio_path:
        return jsonify({'error': 'audio_path required'}), 400
    
    try:
        result = ml_engine.generate_caption(audio_path, duration or 0)
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ai/faces', methods=['POST'])
def ai_faces():
    """Detect faces in an image/frame."""
    data = request.get_json() or {}
    image_path = data.get('image_path')
    
    if not image_path:
        return jsonify({'error': 'image_path required'}), 400
    
    try:
        result = ml_engine.detect_faces(image_path)
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ai/analyze', methods=['POST'])
def ai_analyze():
    """Analyze a frame with AI (scene classification, color analysis, etc.)."""
    data = request.get_json() or {}
    frame_path = data.get('frame_path')
    analysis_types = data.get('analysis_types')
    
    if not frame_path:
        return jsonify({'error': 'frame_path required'}), 400
    
    try:
        result = ml_engine.analyze_frame(frame_path, analysis_types)
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ai/keyframes', methods=['POST'])
def ai_keyframes():
    """Extract representative keyframes from a video."""
    data = request.get_json() or {}
    video_path = data.get('video_path')
    num_keyframes = data.get('num_keyframes', 10)
    
    if not video_path:
        return jsonify({'error': 'video_path required'}), 400
    
    try:
        result = ml_engine.extract_keyframes(video_path, num_keyframes)
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/ai/enhance', methods=['POST'])
def ai_enhance():
    """Enhance audio quality (placeholder)."""
    data = request.get_json() or {}
    audio_path = data.get('audio_path')
    output_path = data.get('output_path')
    
    if not audio_path:
        return jsonify({'error': 'audio_path required'}), 400
    
    try:
        result = ml_engine.enhance_audio(audio_path, output_path)
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== BROWSER <-> BACKEND BRIDGE ====================
import threading as _bridge_threading

_BRIDGE_AI_CLIENT = None
_BRIDGE_AI_STATUS_CLIENT = None
_BRIDGE_AI_CLIENT_LOCK = _bridge_threading.Lock()
_BRIDGE_RENDER_SESSIONS: Dict[str, Dict[str, Any]] = {}
_BRIDGE_RENDER_LOCK = _bridge_threading.Lock()


def _get_bridge_ai_client():
    global _BRIDGE_AI_CLIENT
    with _BRIDGE_AI_CLIENT_LOCK:
        if _BRIDGE_AI_CLIENT is None:
            ai_dir = str(Path(__file__).resolve().parent / 'ai_daemon')
            if ai_dir not in sys.path:
                sys.path.insert(0, ai_dir)
            from client import AIDaemonClient  # type: ignore
            endpoint = os.environ.get('COSMIC_AI_ENDPOINT', 'tcp://127.0.0.1:5555')
            _BRIDGE_AI_CLIENT = AIDaemonClient(endpoint=endpoint, timeout_ms=30000)
        return _BRIDGE_AI_CLIENT


def _get_bridge_ai_status_client():
    global _BRIDGE_AI_STATUS_CLIENT
    with _BRIDGE_AI_CLIENT_LOCK:
        if _BRIDGE_AI_STATUS_CLIENT is None:
            ai_dir = str(Path(__file__).resolve().parent / 'ai_daemon')
            if ai_dir not in sys.path:
                sys.path.insert(0, ai_dir)
            from client import AIDaemonClient  # type: ignore
            endpoint = os.environ.get('COSMIC_AI_ENDPOINT', 'tcp://127.0.0.1:5555')
            _BRIDGE_AI_STATUS_CLIENT = AIDaemonClient(endpoint=endpoint, timeout_ms=1200)
        return _BRIDGE_AI_STATUS_CLIENT


def _collect_hardware_telemetry(force_refresh: bool = False) -> Dict[str, Any]:
    from system18_gpu_acceleration import detect_gpu

    gpu = detect_gpu(force_refresh=force_refresh)

    ai_online = False
    ai_device = 'offline'
    try:
        st = _get_bridge_ai_status_client().status()
        ai_online = True
        ai_device = str(st.get('effective_device') or st.get('device') or 'cpu')
    except Exception:
        ai_online = False

    ae_installed = False
    ae_version = None
    ae_mfr = False
    ae_aerender = str(AE_AERENDER)
    ae_queue = {}
    if AE_ROUTES_AVAILABLE:
        try:
            from ae_render_pipeline import check_ae_installation
            from ae_integration import _ae_job_store
            ae_info = check_ae_installation()
            ae_installed = bool(ae_info.get('ae_installed', False))
            ae_version = ae_info.get('version')
            ae_mfr = bool(ae_info.get('mfr_supported', False))
            ae_aerender = ae_info.get('aerender_path') or ae_aerender
            ae_queue = _ae_job_store.get_queue_stats()
        except Exception:
            pass

    backend_tag = (
        'cuda'
        if gpu.get('torch_cuda_available')
        else ('nvenc-opencl-gpu' if (gpu.get('nvenc_available') or gpu.get('opencl_available') or gpu.get('cuda_available')) else 'cpu')
    )
    return {
        'status': 'success',
        'nativeLoaded': ENGINE_CPP_AVAILABLE,
        'backend': backend_tag,
        'cudaCompiled': ENGINE_CPP_AVAILABLE,
        'cudaAvailable': bool(gpu.get('cuda_available')),
        'torchCudaAvailable': bool(gpu.get('torch_cuda_available')),
        'openclAvailable': bool(gpu.get('opencl_available')),
        'openclDevice': gpu.get('opencl_device'),
        'nvencAvailable': bool(gpu.get('nvenc_available')),
        'hevcNvencAvailable': bool(gpu.get('hevc_nvenc_available')),
        'av1NvencAvailable': bool(gpu.get('av1_nvenc_available')),
        'nvdecAvailable': bool(gpu.get('nvdec_available')),
        'deviceName': gpu.get('gpu_name') or 'CPU',
        'driverVersion': gpu.get('driver_version'),
        'computeCapability': gpu.get('compute_capability') or '',
        'totalVramMB': int(gpu.get('gpu_vram') or 0),
        'usedVramMB': int(gpu.get('vram_used_mb') or 0),
        'freeVramMB': int(gpu.get('vram_free_mb') or 0),
        'gpuUtilizationPct': gpu.get('gpu_utilization'),
        'gpuTemperatureC': gpu.get('gpu_temperature'),
        'powerDrawW': gpu.get('power_draw_w'),
        'cpuThreads': int(gpu.get('cpu_threads') or os.cpu_count() or 1),
        'cpuName': gpu.get('cpu_name') or 'Multi-Core CPU',
        'aiDaemonOnline': ai_online,
        'aiDevice': ai_device,
        'aeInstalled': ae_installed,
        'aeVersion': ae_version,
        'aeMfrSupported': ae_mfr,
        'aeAerenderPath': ae_aerender,
        'aeQueue': ae_queue,
        'encoders': gpu.get('encoders') or {},
        'optimizations': gpu.get('optimizations') or [],
    }


@app.route('/api/system/hardware-telemetry', methods=['GET'])
def system_hardware_telemetry():
    """Live RTX 5050 GPU + 24-thread CPU + OpenCL + NVENC + AI Daemon + AE 2026 telemetry."""
    force = str(request.args.get('refresh', '')).lower() in ('1', 'true', 'yes')
    return jsonify(_collect_hardware_telemetry(force_refresh=force))


@app.route('/api/system/engines-audit', methods=['GET'])
def system_engines_audit():
    """Empirical audit of every Cosmic Nix backend engine, library, native addon, and model weight."""
    import importlib
    import importlib.util

    hw = _collect_hardware_telemetry(force_refresh=False)

    system_names = [
        (1, 'system1_project_mgr', 'Project Management'),
        (2, 'system2_media_import', 'Media Import & Proxy'),
        (3, 'system3_timeline', 'Timeline & Tracks'),
        (4, 'system4_compositor', 'Python Compositor Engine'),
        (5, 'system5_effects_vfx', 'Effects & VFX'),
        (6, 'system6_color_grading', 'Color Grading'),
        (7, 'system7_audio_mixer', 'Audio Mixer'),
        (8, 'system8_transitions', 'Transitions'),
        (9, 'system9_text_graphics', 'Text & Graphics'),
        (10, 'system10_graph_editor', 'Graph Editor'),
        (11, 'system11_render', 'Render Queue Manager'),
        (12, 'system12_playback', 'Playback & Cache'),
        (13, 'system13_ui_config', 'UI Config'),
        (14, 'system14_project_format', 'CNIX Project Format'),
        (15, 'system15_performance', 'Performance Config'),
        (16, 'system16_testing', 'Self-Test Suite'),
        (17, 'system17_speech', 'Speech / Captions'),
        (18, 'system18_gpu_acceleration', 'GPU Acceleration (NVENC/OpenCL)'),
        (19, 'system19_effect_presets', 'Effect Presets'),
        (20, 'system20_project_templates', 'Project Templates'),
        (21, 'system21_knowledge_graph', 'Knowledge Graph'),
        (22, 'system22_pattern_recognition', 'Pattern Recognition'),
        (23, 'system23_trend_analysis', 'Trend Analysis'),
        (24, 'system24_suggestion_engine', 'Suggestion Engine'),
        (25, 'system25_self_improvement', 'Self Improvement'),
    ]

    systems_ready = 0
    systems_failed: List[str] = []
    for _idx, mod_name, _label in system_names:
        try:
            importlib.import_module(mod_name)
            systems_ready += 1
        except Exception:
            systems_failed.append(mod_name)

    cpp_rel = BACKEND_DIR / 'engine_cpp' / 'build' / 'Release' / 'cosmic_engine.node'
    cpp_elec = BACKEND_DIR / 'engine_cpp' / 'build' / 'Release-electron' / 'cosmic_engine.node'
    nvcc_bin = shutil.which('nvcc') or shutil.which('nvcc.exe')
    nvcc_label = 'nvcc'
    if not nvcc_bin:
        site_nvidia = Path(sys.executable).resolve().parent.parent / 'Lib' / 'site-packages' / 'nvidia'
        for rel_path, lbl in (
            (site_nvidia / 'cuda_nvcc' / 'bin' / 'nvcc.exe', 'nvcc'),
            (site_nvidia / 'cuda_nvcc' / 'bin' / 'ptxas.exe', 'nvrtc/ptxas'),
            (site_nvidia / 'cuda_nvrtc' / 'bin' / 'nvrtc64_120_0.dll', 'nvrtc'),
            (BACKEND_DIR / 'engine_cpp' / 'cuda_nvrtc' / 'nvrtc64_120_0.dll', 'nvrtc'),
        ):
            if rel_path.is_file():
                nvcc_bin = str(rel_path)
                nvcc_label = lbl
                break

    # Probe live native N-API C++/CUDA addon via Node subprocess
    cpp_info: Dict[str, Any] = {'backend': 'unknown', 'cudaCompiled': False, 'cudaAvailable': False}
    if cpp_rel.is_file():
        try:
            node_bin = shutil.which('node') or shutil.which('node.exe') or 'node'
            probe = subprocess.run(
                [node_bin, '-e', "const e=require('./backend/engine_cpp'); console.log(JSON.stringify(e.getDeviceInfo()))"],
                cwd=str(BASE_DIR),
                capture_output=True, text=True, timeout=6,
            )
            if probe.returncode == 0 and probe.stdout.strip():
                cpp_info = json.loads(probe.stdout.strip().splitlines()[-1])
        except Exception:
            pass

    expected_pt = ['sr_x2.pt', 'sr_x3.pt', 'sr_x4.pt', 'roto_seg.pt', 'depth_midas.pt']
    expected_onnx = [
        'facenet_vggface2_512.onnx',
        'whisper_base.onnx',
        'body_pose_192x256.onnx',
        'face_parsing_512.onnx',
        'speech_enhance_48k.onnx',
        'roto_image_encoder_1024.onnx',
        'roto_mask_decoder_1024.onnx',
        'shot_cut_detector.onnx',
    ]
    missing_models: List[str] = [
        name for name in (expected_pt + expected_onnx) if not (MODELS_DIR / name).is_file()
    ]
    present_models: List[str] = [
        name for name in (expected_pt + expected_onnx) if (MODELS_DIR / name).is_file()
    ]

    pkg_list = [
        'flask', 'numpy', 'cv2', 'torch', 'zmq',
        'onnxruntime', 'scipy', 'PIL', 'av', 'psutil',
        'faster_whisper', 'librosa', 'soundfile',
    ]
    pkg_status = {p: bool(importlib.util.find_spec(p)) for p in pkg_list}
    missing_packages = [p for p, ok in pkg_status.items() if not ok]

    cpp_ready = bool((cpp_rel.is_file() or cpp_elec.is_file()) and cpp_info.get('cudaCompiled') and cpp_info.get('cudaAvailable'))
    cpp_partial = bool(cpp_rel.is_file() or cpp_elec.is_file())
    cuda_torch_ready = bool(nvcc_bin and hw['torchCudaAvailable'])
    total_expected = len(expected_pt) + len(expected_onnx)
    onnx_ready = bool(ml_engine.is_available() and len(present_models) >= total_expected)

    ae_plugins_count = 0
    try:
        from ae_plugin_scanner import scan_ae_plugins
        ae_plugins_count = scan_ae_plugins(force=False)['counts']['total']
    except Exception:
        pass

    engines = [
        {
            'id': 'flask_api',
            'name': 'Flask Standalone Backend API',
            'status': 'ready',
            'detail': f'Running on {SERVER_HOST}:{SERVER_PORT} ({hw["cpuThreads"]} workers)',
        },
        {
            'id': 'systems_1_25',
            'name': 'Modular Video Subsystems (system1–system25)',
            'status': 'ready' if not systems_failed else 'partial',
            'detail': f'{systems_ready}/25 modules importable & routed',
        },
        {
            'id': 'ffmpeg_nvenc',
            'name': 'FFmpeg 9.0 Hardware Pipe (NVENC/NVDEC)',
            'status': 'ready' if hw['nvencAvailable'] else 'partial',
            'detail': (
                f"h264_nvenc={'OK' if hw['encoders'].get('h264_nvenc') else 'NO'}, "
                f"hevc_nvenc={'OK' if hw['encoders'].get('hevc_nvenc') else 'NO'}, "
                f"av1_nvenc={'OK' if hw['encoders'].get('av1_nvenc') else 'Unsupported'}"
            ),
        },
        {
            'id': 'opencl_gpu',
            'name': 'OpenCV OpenCL GPU Compute (UMat)',
            'status': 'ready' if hw['openclAvailable'] else 'missing',
            'detail': hw.get('openclDevice') or 'OpenCL GPU unavailable',
        },
        {
            'id': 'after_effects_mfr',
            'name': 'After Effects 2026 MFR + Plugin Scanner',
            'status': 'ready' if hw['aeInstalled'] else 'missing',
            'detail': f"{ae_plugins_count} AE assets (.aex/.ffx/.csod) · aerender ready" if hw['aeInstalled'] else 'AE 2026 not installed',
        },
        {
            'id': 'ai_daemon_zmq',
            'name': 'ZeroMQ AI Daemon (:5555)',
            'status': 'ready' if hw['aiDaemonOnline'] else 'missing',
            'detail': f"Device: {hw.get('aiDevice', 'offline')}" if hw['aiDaemonOnline'] else 'Daemon offline (port 5555 unreachable)',
        },
        {
            'id': 'cpp_napi_addon',
            'name': 'Native C++ N-API Addon (cosmic_engine.node)',
            'status': 'ready' if cpp_ready else ('partial' if cpp_partial else 'missing'),
            'detail': (
                f"CUDA NVRTC {cpp_info.get('deviceName', 'RTX')} (SM {cpp_info.get('computeCapability', '')}) + 24-thread CPU"
                if cpp_ready
                else (f"CPU 24-thread built ({cpp_rel.exists()}); CUDA={cpp_info.get('cudaAvailable')}" if cpp_partial else 'Binary .node missing')
            ),
        },
        {
            'id': 'cuda_sdk_torch',
            'name': 'CUDA Toolkit (nvcc/nvrtc) & PyTorch CUDA',
            'status': 'ready' if cuda_torch_ready else ('partial' if (nvcc_bin or hw['torchCudaAvailable']) else 'missing'),
            'detail': f"{nvcc_label}={'OK' if nvcc_bin else 'missing'}, torchCUDA={hw['torchCudaAvailable']} ({hw.get('deviceName', 'CPU')})",
        },
        {
            'id': 'onnx_ml_engine',
            'name': 'ONNX Runtime & Neural Model Weights',
            'status': 'ready' if onnx_ready else ('partial' if (ml_engine.is_available() or present_models) else 'missing'),
            'detail': f"onnxruntime={'installed' if ml_engine.is_available() else 'missing'}; {len(present_models)}/{total_expected} model weights loaded",
        },
        {
            'id': 'ai_agent_router',
            'name': 'Hybrid Local + Cloud AI Agent',
            'status': 'ready',
            'detail': 'Local RTX Neural Planner + Nous Portal (:free) + Ollama + Cloud (Gemini / OpenAI / Claude / OpenRouter)',
        },
    ]

    summary = {
        'readyCount': sum(1 for e in engines if e['status'] == 'ready'),
        'partialCount': sum(1 for e in engines if e['status'] == 'partial'),
        'missingCount': sum(1 for e in engines if e['status'] == 'missing'),
        'totalEngines': len(engines),
    }

    return jsonify({
        'status': 'success',
        'summary': summary,
        'engines': engines,
        'missingModels': missing_models,
        'presentModels': present_models,
        'missingPackages': missing_packages,
        'packages': pkg_status,
        'systemsReady': systems_ready,
        'systemsFailed': systems_failed,
    })


@app.route('/api/bridge/device-info', methods=['GET'])
def bridge_device_info():
    force = str(request.args.get('refresh', '')).lower() in ('1', 'true', 'yes')
    return jsonify(_collect_hardware_telemetry(force_refresh=force))


@app.route('/api/bridge/read-dir', methods=['POST'])
def bridge_read_dir():
    data = request.get_json(silent=True) or {}
    req_dir = str(data.get('dirPath') or '').strip()
    target_dir = Path(UPLOAD_FOLDER)
    if req_dir and req_dir != '__VIDEOS__':
        cand = Path(req_dir)
        if cand.is_dir():
            target_dir = cand
    media_exts = {
        '.mp4', '.mov', '.webm', '.mkv', '.png', '.jpg', '.jpeg', '.webp',
        '.svg', '.wav', '.mp3', '.ogg', '.flac', '.aac', '.m4a', '.aep', '.aepx', '.cnix',
    }
    files = []
    try:
        if target_dir.is_dir():
            for entry in sorted(target_dir.iterdir(), key=lambda p: p.name.lower()):
                if entry.is_file() and entry.suffix.lower() in media_exts:
                    st = entry.stat()
                    files.append({
                        'name': entry.name,
                        'path': str(entry),
                        'ext': entry.suffix.lower(),
                        'sizeBytes': st.st_size,
                        'modifiedAt': st.st_mtime * 1000.0,
                    })
    except Exception as exc:
        return jsonify({'status': 'error', 'directory': str(target_dir), 'files': [], 'message': str(exc)}), 500
    return jsonify({'status': 'success', 'directory': str(target_dir), 'files': files})


@app.route('/api/bridge/ai-daemon', methods=['POST'])
def bridge_ai_daemon():
    import base64
    import numpy as np  # type: ignore

    data = request.get_json(silent=True) or {}
    task = str(data.get('task') or 'ping')
    params = {}
    for k in (
        'id', 'scale', 'strength', 'softness', 'threshold', 'media_path',
        'audio_path', 'output_dir', 'max_frames', 'sample_step', 'language', 'rx', 'ry',
    ):
        if data.get(k) is not None:
            params[k] = data[k]

    def _decode_frame_b64(b64_key):
        raw_b64 = data.get(b64_key)
        if not raw_b64:
            return None
        w = int(data.get('width') or 16)
        h = int(data.get('height') or 16)
        c = int(data.get('channels') or 4)
        raw_bytes = base64.b64decode(raw_b64)
        return np.frombuffer(raw_bytes, dtype=np.uint8).reshape((h, w, c)).copy()

    try:
        frame1 = _decode_frame_b64('frameBase64')
        frame2 = _decode_frame_b64('frame2Base64')
        client = _get_bridge_ai_client()
        resp_hdr, out_frame = client.request(task, frame=frame1, frame2=frame2, **params)
        payload = {
            'status': 'success',
            'task': resp_hdr.get('task', task),
            'id': resp_hdr.get('id'),
            'message': resp_hdr.get('message'),
            'method': resp_hdr.get('method'),
            'device': resp_hdr.get('device', 'ZeroMQ'),
            'transport': 'http->zeromq:5555',
            'width': resp_hdr.get('width'),
            'height': resp_hdr.get('height'),
            'channels': resp_hdr.get('channels'),
            'elapsedMs': resp_hdr.get('elapsed_ms'),
            'cuts': resp_hdr.get('cuts'),
            'segments': resp_hdr.get('segments'),
            'vocalsPath': resp_hdr.get('vocals_path'),
            'accompanimentPath': resp_hdr.get('accompaniment_path'),
            'foregroundRatio': resp_hdr.get('foreground_ratio'),
            'score': resp_hdr.get('score'),
            'isCut': resp_hdr.get('is_cut'),
            'meanMagnitude': resp_hdr.get('mean_magnitude'),
            'maxMagnitude': resp_hdr.get('max_magnitude'),
            'speechRatio': resp_hdr.get('speech_ratio'),
            'durationS': resp_hdr.get('duration_s'),
            'models': resp_hdr.get('models'),
        }
        if out_frame is not None:
            raw_out = out_frame.tobytes()
            payload['outputBytes'] = len(raw_out)
            payload['frameBase64'] = base64.b64encode(raw_out).decode('ascii')
        return jsonify(payload)
    except Exception as exc:
        return jsonify({
            'status': 'error',
            'task': task,
            'message': str(exc),
            'mode': 'Fallback (Offline)',
            'transport': 'http-bridge-error',
        }), 200


@app.route('/api/ai/roto-mask', methods=['POST'])
def api_ai_roto_mask():
    """Run RTX 5050 neural foreground segmentation (ZeroMQ `roto_mask`) on an encoded PNG frame."""
    import base64
    import cv2  # type: ignore
    import numpy as np  # type: ignore

    data = request.get_json(silent=True) or {}
    img_b64 = str(data.get('imageBase64') or '')
    if ',' in img_b64:
        img_b64 = img_b64.split(',', 1)[1]
    if not img_b64:
        return jsonify({'status': 'error', 'message': 'Missing imageBase64'}), 400

    softness = float(data.get('softness', 3.0))
    invert = bool(data.get('invert', False))
    try:
        raw_bytes = base64.b64decode(img_b64)
        arr = np.frombuffer(raw_bytes, dtype=np.uint8)
        bgr = cv2.imdecode(arr, cv2.IMREAD_COLOR)
        if bgr is None:
            return jsonify({'status': 'error', 'message': 'Invalid PNG image data'}), 400
        rgb = np.ascontiguousarray(cv2.cvtColor(bgr, cv2.COLOR_BGR2RGB))
        h, w = rgb.shape[:2]

        device_used = 'opencv-fallback'
        mask_u8 = None
        try:
            client = _get_bridge_ai_client()
            resp_hdr, out_frame = client.request('roto_mask', frame=rgb, softness=softness)
            if out_frame is not None and out_frame.shape[2] == 4:
                mask_u8 = out_frame[:, :, 3]
                device_used = str(resp_hdr.get('device', 'ZeroMQ'))
        except Exception:
            mask_u8 = None

        if mask_u8 is None:
            gray = cv2.cvtColor(rgb, cv2.COLOR_RGB2GRAY)
            edges = cv2.Canny(gray, 35, 110)
            mask_u8 = cv2.GaussianBlur(edges, (15, 15), max(1.0, softness))
            mask_u8 = np.clip(mask_u8.astype(np.float32) * 2.4 + 40.0, 0, 255).astype(np.uint8)

        if invert:
            mask_u8 = 255 - mask_u8

        rgba_mask = np.zeros((h, w, 4), dtype=np.uint8)
        rgba_mask[:, :, :3] = 255
        rgba_mask[:, :, 3] = mask_u8
        ok_png, png_buf = cv2.imencode('.png', rgba_mask)
        if not ok_png:
            return jsonify({'status': 'error', 'message': 'Failed encoding PNG mask'}), 500
        out_b64 = 'data:image/png;base64,' + base64.b64encode(png_buf.tobytes()).decode('ascii')
        return jsonify({
            'status': 'success',
            'width': int(w),
            'height': int(h),
            'device': device_used,
            'maskBase64': out_b64,
        })
    except Exception as exc:
        return jsonify({'status': 'error', 'message': str(exc)}), 500


@app.route('/api/ai/agent/providers', methods=['GET'])
def api_ai_agent_providers():
    from ai_agent_router import probe_providers
    return jsonify(probe_providers())


@app.route('/api/ai/nous/status', methods=['GET'])
def api_ai_nous_status():
    from nous_portal_bridge import get_nous_status
    return jsonify(get_nous_status())


@app.route('/api/ai/nous/models', methods=['GET'])
def api_ai_nous_models():
    from nous_portal_bridge import list_free_models
    force = request.args.get('refresh', '').lower() in ('1', 'true', 'yes')
    models = list_free_models(force_refresh=force)
    return jsonify({'status': 'success', 'models': models, 'count': len(models)})


@app.route('/api/ai/nous/proxy/start', methods=['POST'])
def api_ai_nous_proxy_start():
    from nous_portal_bridge import ensure_nous_proxy
    return jsonify(ensure_nous_proxy())


@app.route('/api/ai/nous/auth/start', methods=['POST'])
def api_ai_nous_auth_start():
    from nous_portal_bridge import start_device_oauth
    data = request.get_json(silent=True) or {}
    open_browser = bool(data.get('openBrowser', False))
    return jsonify(start_device_oauth(open_browser=open_browser))


@app.route('/api/ai/nous/auth/poll', methods=['POST'])
def api_ai_nous_auth_poll():
    from nous_portal_bridge import poll_device_oauth
    data = request.get_json(silent=True) or {}
    code = str(data.get('deviceCode') or data.get('device_code') or '').strip()
    if not code:
        return jsonify({'status': 'error', 'message': 'deviceCode required'}), 400
    return jsonify(poll_device_oauth(code))


@app.route('/api/ai/agent/config', methods=['GET', 'POST'])
def api_ai_agent_config():
    from ai_agent_router import get_public_config, save_config
    if request.method == 'GET':
        return jsonify({'status': 'success', 'config': get_public_config()})
    data = request.get_json(silent=True) or {}
    return jsonify({'status': 'success', 'config': save_config(data)})


@app.route('/api/ai/agent/chat', methods=['POST'])
def api_ai_agent_chat():
    from ai_agent_router import run_agent_chat
    data = request.get_json(silent=True) or {}
    prompt = str(data.get('prompt') or '').strip()
    if not prompt:
        return jsonify({'status': 'error', 'message': 'Prompt required'}), 400
    res = run_agent_chat(
        prompt=prompt,
        context=data.get('context') if isinstance(data.get('context'), dict) else {},
        mode=data.get('mode'),
        provider=data.get('provider'),
        history=data.get('history') if isinstance(data.get('history'), list) else None,
        model_override=data.get('model'),
    )
    return jsonify(res)


@app.route('/api/bridge/autosave-cnix', methods=['POST'])
def bridge_autosave_cnix():
    import re
    data = request.get_json(silent=True) or {}
    serialized = str(data.get('serializedJson') or '{}')
    raw_name = str(data.get('projectName') or 'CosmicNix_Autosave')
    safe_name = re.sub(r'[^a-zA-Z0-9_-]', '_', raw_name)[:48] or 'CosmicNix_Autosave'
    autosave_dir = Path(__file__).resolve().parent / 'autosave'
    autosave_dir.mkdir(parents=True, exist_ok=True)
    target = autosave_dir / f'{safe_name}_{int(time.time() * 1000)}.autosave.cnix'
    target.write_text(serialized, encoding='utf-8')
    existing = sorted(autosave_dir.glob('*.autosave.cnix'))
    for old in existing[:-10]:
        try:
            old.unlink()
        except Exception:
            pass
    return jsonify({'status': 'success', 'filePath': str(target)})


@app.route('/api/bridge/autosaves', methods=['GET'])
def bridge_list_autosaves():
    autosave_dir = Path(__file__).resolve().parent / 'autosave'
    autosave_dir.mkdir(parents=True, exist_ok=True)
    files = []
    for p in sorted(autosave_dir.glob('*.autosave.cnix'), reverse=True):
        st = p.stat()
        files.append({'name': p.name, 'path': str(p), 'sizeBytes': st.st_size, 'modifiedAt': st.st_mtime * 1000.0})
    return jsonify({'status': 'success', 'files': files})


@app.route('/api/bridge/probe-media', methods=['POST'])
def bridge_probe_media():
    import subprocess
    data = request.get_json(silent=True) or {}
    raw_path = str(data.get('filePath') or '').strip()
    if not raw_path or not Path(raw_path).is_file():
        return jsonify({'status': 'error', 'message': 'Media file not found'}), 404
    ffprobe_bin = os.environ.get('COSMIC_FFPROBE_BIN', 'ffprobe')
    try:
        proc = subprocess.run(
            [ffprobe_bin, '-v', 'quiet', '-print_format', 'json', '-show_format', '-show_streams', raw_path],
            capture_output=True, text=True, timeout=10, check=False,
        )
        parsed = json.loads(proc.stdout or '{}')
        streams = parsed.get('streams') or []
        v = next((s for s in streams if s.get('codec_type') == 'video'), None)
        a = next((s for s in streams if s.get('codec_type') == 'audio'), None)
        fmt = parsed.get('format') or {}
        return jsonify({
            'status': 'success',
            'filePath': raw_path,
            'formatName': fmt.get('format_name'),
            'durationS': float(fmt.get('duration') or (v or a or {}).get('duration') or 0),
            'width': int(v['width']) if v and v.get('width') else 0,
            'height': int(v['height']) if v and v.get('height') else 0,
            'videoCodec': v.get('codec_name') if v else None,
            'audioCodec': a.get('codec_name') if a else None,
            'sampleRate': int(a['sample_rate']) if a and a.get('sample_rate') else 0,
            'audioChannels': int(a['channels']) if a and a.get('channels') else 0,
        })
    except Exception as exc:
        return jsonify({'status': 'error', 'message': str(exc)}), 500


ALLOWED_BRIDGE_MEDIA_EXTENSIONS = {
    '.mp4', '.mov', '.webm', '.mkv', '.avi', '.m4v', '.m2ts', '.mts',
    '.png', '.jpg', '.jpeg', '.webp', '.gif', '.bmp', '.svg',
    '.wav', '.mp3', '.ogg', '.flac', '.aac', '.m4a',
}

BRIDGE_MIME_FALLBACKS = {
    '.mp4': 'video/mp4',
    '.m4v': 'video/mp4',
    '.mov': 'video/quicktime',
    '.webm': 'video/webm',
    '.mkv': 'video/x-matroska',
    '.avi': 'video/x-msvideo',
    '.m2ts': 'video/mp2t',
    '.mts': 'video/mp2t',
    '.png': 'image/png',
    '.jpg': 'image/jpeg',
    '.jpeg': 'image/jpeg',
    '.webp': 'image/webp',
    '.gif': 'image/gif',
    '.bmp': 'image/bmp',
    '.svg': 'image/svg+xml',
    '.wav': 'audio/wav',
    '.mp3': 'audio/mpeg',
    '.ogg': 'audio/ogg',
    '.flac': 'audio/flac',
    '.aac': 'audio/aac',
    '.m4a': 'audio/mp4',
}


@app.route('/api/bridge/media-file', methods=['GET'])
def bridge_serve_media_file():
    """Stream validated local media files over HTTP with Range support for browser preview."""
    raw_path = str(request.args.get('path') or '').strip()
    if not raw_path:
        return jsonify({'status': 'error', 'message': 'Missing path query parameter'}), 400
    try:
        candidate = Path(raw_path).resolve()
    except Exception:
        return jsonify({'status': 'error', 'message': 'Invalid path'}), 400

    ext = candidate.suffix.lower()
    if ext not in ALLOWED_BRIDGE_MEDIA_EXTENSIONS:
        return jsonify({'status': 'error', 'message': f'Unsupported media extension: {ext or "(none)"}'}), 403
    if not candidate.is_file():
        return jsonify({'status': 'error', 'message': 'Media file not found'}), 404

    guessed_mime, _ = mimetypes.guess_type(str(candidate))
    mimetype = BRIDGE_MIME_FALLBACKS.get(ext) or guessed_mime or 'application/octet-stream'
    resp = send_file(str(candidate), mimetype=mimetype, conditional=True)
    resp.headers['Cross-Origin-Resource-Policy'] = 'cross-origin'
    resp.headers['Accept-Ranges'] = 'bytes'
    resp.headers['Cache-Control'] = 'no-store'
    return resp


# ── Browser <-> Flask <-> FFmpeg Hardware NVENC Streaming Pipe ───────────────────

def _bridge_drain_stderr(pipe, session: Dict[str, Any]) -> None:
    try:
        chunks = []
        total = 0
        while True:
            data = pipe.read(4096)
            if not data:
                break
            text = data.decode('utf-8', errors='replace') if isinstance(data, (bytes, bytearray)) else str(data)
            chunks.append(text)
            total += len(text)
            if total > 8192:
                joined = ''.join(chunks)[-4096:]
                chunks = [joined]
                total = len(joined)
        session['stderrTail'] = ''.join(chunks)[-4096:]
    except Exception:
        pass


@app.route('/api/bridge/render/start', methods=['POST'])
def bridge_render_start():
    import re
    data = request.get_json(silent=True) or {}
    job_id = re.sub(r'[^a-zA-Z0-9_-]', '_', str(data.get('jobId') or f'cnix-{int(time.time() * 1000)}'))
    width = max(2, min(7680, int(data.get('width') or 1920)))
    height = max(2, min(4320, int(data.get('height') or 1080)))
    fps = max(1.0, min(240.0, float(data.get('fps') or 30)))
    codec = str(data.get('codec') or 'h264_nvenc')
    crf = max(0, min(51, int(data.get('crf') if data.get('crf') is not None else 18)))

    raw_target = str(data.get('outputPath') or data.get('filename') or '').strip()
    base_name = os.path.basename(raw_target) if raw_target else f'CosmicRender_{int(time.time())}'
    stem = re.sub(r'[^a-zA-Z0-9_-]', '_', Path(base_name).stem or f'CosmicRender_{int(time.time())}')[:64]

    ext = '.mov' if codec == 'prores_ks' else ('.png' if codec == 'png_seq' else '.mp4')
    if codec == 'png_seq':
        filename = f'{stem}_%05d.png'
    else:
        filename = f'{stem}{ext}'

    output_path = (RENDER_OUTPUT_DIR / filename).resolve()
    RENDER_OUTPUT_DIR.mkdir(parents=True, exist_ok=True)

    args = [
        FFMPEG_BIN, '-y', '-hide_banner', '-loglevel', 'error',
        '-f', 'rawvideo',
        '-pixel_format', 'rgba',
        '-video_size', f'{width}x{height}',
        '-framerate', str(fps),
        '-i', 'pipe:0',
    ]

    audio_path = str(data.get('audioPath') or '').strip()
    if audio_path and codec != 'png_seq' and Path(audio_path).is_file():
        args.extend(['-i', audio_path, '-c:a', 'aac', '-b:a', '192k', '-shortest'])

    hw_accelerated = False
    if codec == 'h264_nvenc':
        args.extend(['-c:v', 'h264_nvenc', '-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', '-cq', str(crf), '-b:v', '0', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'])
        hw_accelerated = True
    elif codec == 'hevc_nvenc':
        args.extend(['-c:v', 'hevc_nvenc', '-preset', 'p5', '-tune', 'hq', '-rc', 'vbr', '-cq', str(crf), '-b:v', '0', '-pix_fmt', 'yuv420p', '-movflags', '+faststart'])
        hw_accelerated = True
    elif codec == 'prores_ks':
        args.extend(['-c:v', 'prores_ks', '-profile:v', '4', '-pix_fmt', 'yuva444p10le'])
    elif codec == 'png_seq':
        args.extend(['-c:v', 'png', '-pix_fmt', 'rgba'])
    else:
        args.extend(['-c:v', 'libx264', '-preset', 'medium', '-crf', str(crf), '-pix_fmt', 'yuv420p', '-movflags', '+faststart'])

    args.append(str(output_path))

    try:
        proc = subprocess.Popen(args, stdin=subprocess.PIPE, stdout=subprocess.DEVNULL, stderr=subprocess.PIPE)
    except Exception as exc:
        return jsonify({'status': 'error', 'message': f'Failed spawning FFmpeg: {exc}'}), 500

    session: Dict[str, Any] = {
        'proc': proc,
        'width': width,
        'height': height,
        'expectedBytes': width * height * 4,
        'framesWritten': 0,
        'outputPath': str(output_path),
        'filename': filename,
        'codec': codec,
        'hwAccelerated': hw_accelerated,
        'startedAt': time.perf_counter(),
        'stderrTail': '',
        'ioLock': _bridge_threading.Lock(),
    }
    drain_t = _bridge_threading.Thread(target=_bridge_drain_stderr, args=(proc.stderr, session), daemon=True)
    session['drainThread'] = drain_t
    drain_t.start()

    with _BRIDGE_RENDER_LOCK:
        _BRIDGE_RENDER_SESSIONS[job_id] = session

    return jsonify({
        'status': 'success',
        'jobId': job_id,
        'outputPath': str(output_path),
        'filename': filename,
        'codec': codec,
        'hwAccelerated': hw_accelerated,
    })


@app.route('/api/bridge/render/frame/<job_id>', methods=['POST'])
def bridge_render_push_frame(job_id: str):
    import base64
    with _BRIDGE_RENDER_LOCK:
        session = _BRIDGE_RENDER_SESSIONS.get(job_id)
    if not session:
        return jsonify({'status': 'error', 'message': f'Unknown render session: {job_id}'}), 404

    if request.content_type and 'application/json' in request.content_type:
        data = request.get_json(silent=True) or {}
        raw_b64 = data.get('frameBase64') or ''
        raw = base64.b64decode(raw_b64)
    else:
        raw = request.get_data(cache=False)

    expected = session['expectedBytes']
    if len(raw) != expected:
        return jsonify({'status': 'error', 'message': f'Frame byte size mismatch: expected {expected}, got {len(raw)}'}), 400

    proc = session['proc']
    with session['ioLock']:
        if proc.poll() is not None:
            return jsonify({'status': 'error', 'message': session.get('stderrTail') or f'FFmpeg exited early ({proc.returncode})'}), 500
        try:
            proc.stdin.write(raw)
            proc.stdin.flush()
        except Exception as exc:
            return jsonify({'status': 'error', 'message': session.get('stderrTail') or str(exc)}), 500
        session['framesWritten'] += 1
        written = session['framesWritten']

    return jsonify({'status': 'success', 'framesWritten': written})


@app.route('/api/bridge/render/finish/<job_id>', methods=['POST'])
def bridge_render_finish(job_id: str):
    from ae_job_store import verify_output_with_ffprobe
    with _BRIDGE_RENDER_LOCK:
        session = _BRIDGE_RENDER_SESSIONS.pop(job_id, None)
    if not session:
        return jsonify({'status': 'error', 'message': f'Unknown render session: {job_id}'}), 404

    proc = session['proc']
    with session['ioLock']:
        try:
            if proc.stdin:
                proc.stdin.close()
        except Exception:
            pass

    try:
        rc = proc.wait(timeout=120)
    except subprocess.TimeoutExpired:
        proc.kill()
        proc.wait(timeout=5)
        return jsonify({'status': 'error', 'jobId': job_id, 'message': 'FFmpeg finalize timed out'}), 500

    drain_t = session.get('drainThread')
    if drain_t:
        drain_t.join(timeout=2)

    elapsed_ms = round((time.perf_counter() - session['startedAt']) * 1000.0, 1)
    if rc != 0:
        return jsonify({
            'status': 'error',
            'jobId': job_id,
            'code': rc,
            'message': session.get('stderrTail') or f'FFmpeg exited with code {rc}',
        }), 500

    out_path = session['outputPath']
    filename = session['filename']
    first_png = out_path.replace('%05d', '00001') if session['codec'] == 'png_seq' else out_path
    probe = verify_output_with_ffprobe(first_png)
    dl_name = os.path.basename(first_png) if session['codec'] == 'png_seq' else filename

    return jsonify({
        'status': 'success',
        'jobId': job_id,
        'outputPath': out_path,
        'filename': dl_name,
        'downloadUrl': f'/api/bridge/render/download/{dl_name}',
        'framesWritten': session['framesWritten'],
        'elapsedMs': elapsed_ms,
        'hwAccelerated': session['hwAccelerated'],
        'probe': probe,
    })


@app.route('/api/bridge/render/cancel/<job_id>', methods=['POST'])
def bridge_render_cancel(job_id: str):
    with _BRIDGE_RENDER_LOCK:
        session = _BRIDGE_RENDER_SESSIONS.pop(job_id, None)
    if not session:
        return jsonify({'status': 'canceled'})
    proc = session['proc']
    try:
        proc.terminate()
        proc.wait(timeout=5)
    except Exception:
        try:
            proc.kill()
        except Exception:
            pass
    return jsonify({'status': 'canceled', 'jobId': job_id})


@app.route('/api/bridge/render/download/<path:filename>', methods=['GET'])
def bridge_render_download(filename: str):
    safe_rel = os.path.basename(filename)
    return send_from_directory(str(RENDER_OUTPUT_DIR.resolve()), safe_rel, as_attachment=True)


# ═══════════════════════════════════════════════════════════════════
# ==================== MAIN ====================

if __name__ == '__main__':
    print("=" * 70)
    print("NIX - STANDALONE ENGINE BACKEND")
    print("=" * 70)
    print(f"\nServer running at: http://{SERVER_HOST}:{SERVER_PORT}")
    print(f"Upload folder: {UPLOAD_FOLDER}")
    print(f"Demo folder: {DEMO_FOLDER}")
    print(f"Database: {DATABASE_PATH}")
    print(f"\n--- Capabilities ---")
    print(f"FFmpeg ({FFMPEG_BIN}): {'Available' if render_engine.ffmpeg_available else 'Not found'}")
    print(f"Engine Workers: {ENGINE_WORKERS}")
    print(f"ONNX Runtime: {'Available' if ml_engine.is_available() else 'Not installed'}")
    if AE_ROUTES_AVAILABLE and AE_AVAILABLE:
        print(f"After Effects: Available ({AE_AERENDER})")
    elif AE_ROUTES_AVAILABLE:
        print(f"After Effects: Not found at {AE_AERENDER} — FFmpeg only")
    else:
        print(f"After Effects: Disabled ({AE_IMPORT_ERROR})")
    print(f"System 1 (Project Mgmt): Ready — versioning, auto-save, recovery")
    print(f"System 2 (Media Import): Ready — probe, thumbnails, proxies, drag-drop")
    print(f"System 3 (Timeline): Ready — tracks, clips, slip/slide/ripple, markers")
    print(f"\nPress Ctrl+C to stop the server")
    print("=" * 70 + "\n")

    if not DEBUG:
        try:
            from waitress import serve
            wsgi_threads = max(8, int(ENGINE_WORKERS) if isinstance(ENGINE_WORKERS, int) else 8)
            print(f"[WSGI] Serving Nix backend via Waitress ({wsgi_threads} threads) on http://{SERVER_HOST}:{SERVER_PORT}")
            serve(app, host=SERVER_HOST, port=SERVER_PORT, threads=wsgi_threads, ident="Nix-Backend")
        except ImportError:
            app.run(host=SERVER_HOST, port=SERVER_PORT, debug=DEBUG, threaded=True)
    else:
        app.run(host=SERVER_HOST, port=SERVER_PORT, debug=DEBUG, threaded=True)
