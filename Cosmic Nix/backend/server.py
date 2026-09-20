#!/usr/bin/env python3
"""
Video Editor AI - Flask Backend Server
Complete backend with video upload, metadata extraction, effects, rendering, ML features.
Integrates: SQLite database, effects engine, render engine (AE + FFmpeg), ML engine.
"""

import os
import sys
import json
import subprocess
import sqlite3
from pathlib import Path
from flask import Flask, request, jsonify, send_from_directory, render_template
from werkzeug.utils import secure_filename
from datetime import datetime

# ==================== IMPORTS - NEW MODULES ====================

from config import (
    BASE_DIR, BACKEND_DIR, UPLOAD_FOLDER, DEMO_FOLDER,
    DATABASE_PATH, MODELS_DIR, THUMBNAILS_DIR, RENDER_OUTPUT_DIR,
    SECRET_KEY, MAX_CONTENT_LENGTH, DEBUG, SERVER_HOST, SERVER_PORT,
    ALLOWED_VIDEO_EXTENSIONS, AE_AVAILABLE, AE_AERENDER,
    DEFAULT_RENDER_SETTINGS, MFR_SETTINGS, GPU_CONFIG, ML_CONFIG,
    PROJECT_DEFAULTS, PROJECT_PRESETS, TIMELINE_DEFAULTS,
    EXPORT_DEFAULTS, THUMBNAIL_SETTINGS
)

from database import Database, get_db
from effects_engine import EffectsEngine, get_effects_engine, EFFECT_DEFINITIONS
from render_engine import RenderEngine, get_render_engine
from ml_engine import MLEngine, get_ml_engine, MLFeatures

# ==================== FLASK APP SETUP ====================

app = Flask(__name__)
app.config['UPLOAD_FOLDER'] = str(UPLOAD_FOLDER)
app.config['MAX_CONTENT_LENGTH'] = MAX_CONTENT_LENGTH
app.config['SECRET_KEY'] = SECRET_KEY

# Ensure required directories exist
for folder in [UPLOAD_FOLDER, DEMO_FOLDER, MODELS_DIR, THUMBNAILS_DIR, RENDER_OUTPUT_DIR]:
    folder.mkdir(parents=True, exist_ok=True)

# ==================== DATABASE INITIALIZATION ====================

# Initialize database
db = get_db()

# ==================== ENGINE INITIALIZATION ====================

# Initialize engines (lazy-load to avoid import issues)
effects_engine = get_effects_engine()
render_engine = get_render_engine()
ml_engine = get_ml_engine()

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
def index():
    """Serve the main HTML page."""
    return render_template('index.html')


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

@ app.route('/api/effects/list', methods=['GET'])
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
    """Get available render capabilities."""
    try:
        caps = render_engine.get_render_capabilities()
        return jsonify({
            'success': True,
            'capabilities': caps
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@app.route('/api/render', methods=['POST'])
def render_project():
    """Render project using AE or FFmpeg."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    output_path = data.get('output_path')
    settings = data.get('settings', {})
    
    try:
        project = db.get_project(project_id)
        if not project:
            return jsonify({'error': 'Project not found'}), 404
        
        # Determine output path
        if not output_path:
            output_path = str(RENDER_OUTPUT_DIR / f"project_{project_id}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.{settings.get('format', 'mp4')}")
        
        # Use AE if available and project has AE data
        if AE_AVAILABLE:
            # Generate JSX for AE
            project_data = {
                'comp_name': project['name'],
                'width': project['width'],
                'height': project['height'],
                'fps': project['fps'],
                'duration': project['duration'],
                'background_color': project['background_color']
            }
            
            project_path = str(BACKEND_DIR / 'temp_render.aep')
            jsx = render_engine.generate_project_jsx(project_data, project_path)
            
            # Write JSX to file
            jsx_path = BACKEND_DIR / 'temp_render.jsx'
            with open(jsx_path, 'w') as f:
                f.write(jsx)
            
            # Render with AE
            result = render_engine.render_with_ae(
                project_path=project_path,
                comp_name=project['name'],
                output_path=output_path,
                settings={**settings, **MFR_SETTINGS}
            )
            
            # Clean up temp files
            if jsx_path.exists():
                jsx_path.unlink()
        
        else:
            # Use FFmpeg
            # First, we'd need to export timeline to a video file
            # For now, create test video as placeholder
            result = render_engine.create_test_render(
                output_path=output_path,
                duration=project.get('duration', 10),
                resolution=f"{project['width']}x{project['height']}",
                fps=project['fps']
            )
        
        return jsonify({
            'success': result['success'],
            'output': result.get('path') or output_path,
            'message': result.get('message', 'Render complete'),
            'error': result.get('error')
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


# ==================== ERROR HANDLERS ====================

@app.errorhandler(413)
def too_large(e):
    return jsonify({'error': 'File too large. Maximum size: 500MB'}), 413


@app.errorhandler(404)
def not_found(e):
    return jsonify({'error': 'Resource not found'}), 404


@app.errorhandler(500)
def internal_error(e):
    return jsonify({'error': 'Internal server error'}), 500


# ==================== MAIN ====================

if __name__ == '__main__':
    print("=" * 70)
    print("VIDEO EDITOR AI - FLASK SERVER")
    print("=" * 70)
    print(f"\nServer running at: http://{SERVER_HOST}:{SERVER_PORT}")
    print(f"Upload folder: {UPLOAD_FOLDER}")
    print(f"Demo folder: {DEMO_FOLDER}")
    print(f"Database: {DATABASE_PATH}")
    print(f"\n--- Capabilities ---")
    print(f"After Effects: {'Available' if AE_AVAILABLE else 'Not found'}")
    print(f"FFmpeg: {'Available' if render_engine.ffmpeg_available else 'Not found'}")
    print(f"ONNX Runtime: {'Available' if ml_engine.is_available() else 'Not installed'}")
    print(f"\nPress Ctrl+C to stop the server")
    print("=" * 70 + "\n")
    
    app.run(host=SERVER_HOST, port=SERVER_PORT, debug=DEBUG)
