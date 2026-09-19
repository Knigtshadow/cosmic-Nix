#!/usr/bin/env python3
"""
Video Editor AI - Flask Backend Server
Complete backend with video upload, metadata extraction, and API endpoints.
"""
import os
import sys
import json
import subprocess
from pathlib import Path
from flask import Flask, request, jsonify, send_from_directory, render_template
from werkzeug.utils import secure_filename
from datetime import datetime

# Configuration
BASE_DIR = Path(__file__).parent.parent  # workspace/
UPLOAD_FOLDER = BASE_DIR / 'uploads'
DEMO_FOLDER = BASE_DIR / 'demo_test'
MAX_CONTENT_LENGTH = 500 * 1024 * 1024  # 500MB
ALLOWED_EXTENSIONS = {'.mp4', '.mov', '.avi', '.mkv', '.webm', '.m4v', '.mpeg', '.mpg'}
SECRET_KEY = os.environ.get('SECRET_KEY', 'dev-key-change-in-production')

# Ensure folders exist
UPLOAD_FOLDER.mkdir(parents=True, exist_ok=True)
DEMO_FOLDER.mkdir(parents=True, exist_ok=True)

# Create Flask app
app = Flask(__name__)
app.config['UPLOAD_FOLDER'] = str(UPLOAD_FOLDER)
app.config['MAX_CONTENT_LENGTH'] = MAX_CONTENT_LENGTH
app.config['SECRET_KEY'] = SECRET_KEY


# ==================== VIDEO INFO SERVICE ====================

def get_video_metadata(video_path: str) -> dict:
    """
    Extract video metadata using ffprobe.
    Returns dict with format, video_stream, audio_stream info.
    """
    cmd = [
        'ffprobe', '-v', 'quiet', '-print_format', 'json',
        '-show_format', '-show_streams', video_path
    ]
    
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
        if result.returncode != 0:
            return {'error': f'ffprobe failed: {result.stderr[:200]}'}
        
        data = json.loads(result.stdout)
        
        # Extract format info
        format_info = data.get('format', {})
        
        # Extract video/audio streams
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
    """
    Create a test video using FFmpeg test sources.
    """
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

def allowed_file(filename: str) -> bool:
    """Check if file extension is allowed."""
    return '.' in filename and \
           filename.rsplit('.', 1)[1].lower() in ALLOWED_EXTENSIONS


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


@app.route('/api/video/metadata', methods=['POST'])
def get_metadata():
    """Get video metadata from file path."""
    data = request.get_json() or {}
    video_path = data.get('path', '')
    
    # Handle relative paths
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
        
        return jsonify({
            'success': True,
            'path': filepath,
            'filename': filename,
            'metadata': metadata
        })
    else:
        return jsonify({
            'error': f'File type not allowed. Allowed: {", ".join(ALLOWED_EXTENSIONS)}'
        }), 400


@app.route('/api/video/library', methods=['GET'])
def get_library():
    """Get list of uploaded videos."""
    videos = []
    
    if os.path.exists(UPLOAD_FOLDER):
        for filename in os.listdir(UPLOAD_FOLDER):
            filepath = os.path.join(UPLOAD_FOLDER, filename)
            if os.path.isfile(filepath) and allowed_file(filename):
                try:
                    metadata = get_video_metadata(filepath)
                    stat = os.stat(filepath)
                    videos.append({
                        'path': filepath,
                        'filename': filename,
                        'size': stat.st_size,
                        'size_formatted': f'{stat.st_size / (1024*1024):.2f} MB',
                        'metadata': metadata
                    })
                except Exception as e:
                    stat = os.stat(filepath)
                    videos.append({
                        'path': filepath,
                        'filename': filename,
                        'size': stat.st_size,
                        'size_formatted': f'{stat.st_size / (1024*1024):.2f} MB',
                        'metadata': {'error': str(e)}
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
        os.remove(video_path)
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


@app.route('/api/script/generate', methods=['POST'])
def generate_storyboard():
    """Generate storyboard from script (placeholder)."""
    data = request.get_json() or {}
    script = data.get('script', '')
    
    if not script.strip():
        return jsonify({'error': 'No script provided'}), 400
    
    # Placeholder storyboard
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


@app.errorhandler(413)
def too_large(e):
    return jsonify({'error': 'File too large. Maximum size: 500MB'}), 413


@app.errorhandler(404)
def not_found(e):
    return jsonify({'error': 'Resource not found'}), 404


# ==================== MAIN ====================

if __name__ == '__main__':
    print("=" * 70)
    print("VIDEO EDITOR AI - FLASK SERVER")
    print("=" * 70)
    print(f"\nServer running at: http://127.0.0.1:5000")
    print(f"Upload folder: {UPLOAD_FOLDER}")
    print(f"Demo folder: {DEMO_FOLDER}")
    print("\nPress Ctrl+C to stop the server")
    print("=" * 70 + "\n")
    
    app.run(host='127.0.0.1', port=5000, debug=True)
