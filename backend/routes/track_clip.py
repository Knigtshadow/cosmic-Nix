"""
Blueprint: track_clip
URL prefix: /api/track
"""

from flask import Blueprint

bp = Blueprint("track_clip", __name__, url_prefix="/api/track")

from flask import jsonify
from flask import request
import os
import json
from state import (
    db, generate_thumbnail, Track, Clip
)

# ==================== TRACK API (NEW) ====================

@bp.route('/api/project/<int:project_id>/tracks', methods=['POST'])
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


@bp.route('/api/track/<int:track_id>', methods=['GET'])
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


@bp.route('/api/track/<int:track_id>', methods=['PUT'])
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


@bp.route('/api/track/<int:track_id>', methods=['DELETE'])
def delete_track(track_id):
    """Delete track (cascades to clips)."""
    try:
        db.delete_track(track_id)
        return jsonify({'success': True, 'message': 'Track deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== CLIP API (NEW) ====================

@bp.route('/api/track/<int:track_id>/clips', methods=['POST'])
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


@bp.route('/api/clip/<int:clip_id>', methods=['GET'])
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


@bp.route('/api/clip/<int:clip_id>', methods=['PUT'])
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


@bp.route('/api/clip/<int:clip_id>', methods=['DELETE'])
def delete_clip(clip_id):
    """Delete clip."""
    try:
        db.delete_clip(clip_id)
        return jsonify({'success': True, 'message': 'Clip deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/clip/<int:clip_id>/move', methods=['POST'])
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


