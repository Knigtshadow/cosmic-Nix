"""
Blueprint: video
URL prefix: /api/video
"""

from flask import Blueprint

bp = Blueprint("video", __name__, url_prefix="/api/video")

from flask import jsonify
from flask import request
from werkzeug.utils import secure_filename
import os
from config import (
    UPLOAD_FOLDER, DEMO_FOLDER, THUMBNAILS_DIR, BASE_DIR, THUMBNAIL_SETTINGS, ALLOWED_VIDEO_EXTENSIONS
)
from state import (
    db, get_video_metadata, create_test_video, allowed_file, generate_thumbnail, Database
)

# ==================== VIDEO API ====================

@bp.route('/api/video/metadata', methods=['POST'])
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


@bp.route('/api/video/upload', methods=['POST'])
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


@bp.route('/api/video/library', methods=['GET'])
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


@bp.route('/api/video/delete', methods=['POST'])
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


@bp.route('/api/video/create-test', methods=['POST'])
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


@bp.route('/api/video/thumbnail', methods=['POST'])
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


