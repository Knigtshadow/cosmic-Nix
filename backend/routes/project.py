"""
Blueprint: project
URL prefix: /api/project
"""

from flask import Blueprint

bp = Blueprint("project", __name__, url_prefix="/api/project")

from flask import jsonify
from flask import request
import os
import json
import time
from datetime import datetime
from config import (
    PROJECT_DEFAULTS, PROJECT_PRESETS
)
from state import (
    db, get_project_manager, Clip
)

# ==================== PROJECT API (NEW) ====================

@bp.route('/api/project', methods=['GET'])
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


@bp.route('/api/project', methods=['POST'])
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


@bp.route('/api/project/<int:project_id>', methods=['GET'])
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


@bp.route('/api/project/<int:project_id>', methods=['PUT'])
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


@bp.route('/api/project/<int:project_id>', methods=['DELETE'])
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


@bp.route('/api/project/<int:project_id>/save-as', methods=['POST'])
def save_project_as(project_id):
    """Save project as a new copy with a different name."""
    data = request.get_json() or {}
    new_name = data.get('name', '').strip()
    if not new_name:
        return jsonify({'error': 'name required'}), 400
    try:
        pm = get_project_manager()
        state = pm.serialize_project(project_id)
        new_id = db.create_project(
            name=new_name,
            width=state['project']['width'],
            height=state['project']['height'],
            fps=state['project']['fps'],
            description=state['project'].get('description', '')
        )
        pm.apply_state(new_id, state)
        pm.mark_clean(new_id)
        return jsonify({
            'success': True,
            'project_id': new_id,
            'message': f'Project saved as "{new_name}" (ID: {new_id})'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/<int:project_id>/duplicate', methods=['POST'])
def duplicate_project(project_id):
    """Duplicate a project with all its tracks, clips, effects, keyframes, markers."""
    try:
        pm = get_project_manager()
        state = pm.serialize_project(project_id)
        orig_name = state['project']['name']
        new_name = f"{orig_name} (Copy)"
        new_id = db.create_project(
            name=new_name,
            width=state['project']['width'],
            height=state['project']['height'],
            fps=state['project']['fps'],
            description=state['project'].get('description', '')
        )
        pm.apply_state(new_id, state)
        pm.mark_clean(new_id)
        return jsonify({
            'success': True,
            'project_id': new_id,
            'name': new_name,
            'message': f'Project duplicated as "{new_name}" (ID: {new_id})'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/<int:project_id>/integrity', methods=['GET'])
def check_project_integrity(project_id):
    """Check project for missing references and integrity issues."""
    try:
        issues = []
        project = db.get_project(project_id)
        if not project:
            return jsonify({'error': 'Project not found'}), 404

        tracks = db.get_tracks(project_id)
        clips = db.get_clips(project_id=project_id)
        transitions = db.get_transitions(project_id)
        markers = db.get_markers(project_id)

        # Check for clips referencing missing tracks
        track_ids = {t['id'] for t in tracks}
        for clip in clips:
            if clip['track_id'] not in track_ids:
                issues.append({
                    'type': 'missing_track',
                    'severity': 'error',
                    'message': f"Clip '{clip['name']}' (ID: {clip['id']}) references missing track {clip['track_id']}"
                })

        # Check for transitions referencing missing clips
        clip_ids = {c['id'] for c in clips}
        for trans in transitions:
            if trans['from_clip_id'] not in clip_ids:
                issues.append({
                    'type': 'missing_clip',
                    'severity': 'error',
                    'message': f"Transition '{trans['name']}' references missing from_clip {trans['from_clip_id']}"
                })
            if trans['to_clip_id'] not in clip_ids:
                issues.append({
                    'type': 'missing_clip',
                    'severity': 'error',
                    'message': f"Transition '{trans['name']}' references missing to_clip {trans['to_clip_id']}"
                })

        # Check for missing source files
        for clip in clips:
            source_path = clip.get('source_path', '')
            if source_path and not os.path.exists(source_path):
                issues.append({
                    'type': 'missing_file',
                    'severity': 'warning',
                    'message': f"Clip '{clip['name']}' source file not found: {source_path}"
                })

        # Check for orphaned keyframes
        for clip in clips:
            kfs = db.get_keyframes(clip['id'])
            for kf in kfs:
                if kf.get('effect_id'):
                    effect = db.get_effect(kf['effect_id'])
                    if not effect:
                        issues.append({
                            'type': 'orphaned_keyframe',
                            'severity': 'warning',
                            'message': f"Keyframe {kf['id']} on clip '{clip['name']}' references missing effect {kf['effect_id']}"
                        })

        return jsonify({
            'success': True,
            'project_id': project_id,
            'project_name': project['name'],
            'issues': issues,
            'issue_count': len(issues),
            'error_count': sum(1 for i in issues if i['severity'] == 'error'),
            'warning_count': sum(1 for i in issues if i['severity'] == 'warning'),
            'is_valid': len([i for i in issues if i['severity'] == 'error']) == 0
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/<int:project_id>/lock', methods=['POST'])
def lock_project(project_id):
    """Acquire a concurrent-save lock for a project."""
    data = request.get_json() or {}
    client_id = data.get('client_id', '')
    if not client_id:
        return jsonify({'error': 'client_id required'}), 400
    try:
        lock_key = f'project_{project_id}_lock'
        existing = db.get_setting(lock_key)
        if existing:
            lock_info = json.loads(existing)
            if lock_info.get('client_id') != client_id:
                return jsonify({
                    'error': 'Project is locked by another client',
                    'locked_by': lock_info.get('client_id'),
                    'locked_at': lock_info.get('locked_at')
                }), 423
        db.set_setting(lock_key, json.dumps({
            'client_id': client_id,
            'locked_at': datetime.now().isoformat()
        }))
        return jsonify({'success': True, 'message': 'Lock acquired'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/<int:project_id>/unlock', methods=['POST'])
def unlock_project(project_id):
    """Release a concurrent-save lock."""
    data = request.get_json() or {}
    client_id = data.get('client_id', '')
    if not client_id:
        return jsonify({'error': 'client_id required'}), 400
    try:
        lock_key = f'project_{project_id}_lock'
        existing = db.get_setting(lock_key)
        if existing:
            lock_info = json.loads(existing)
            if lock_info.get('client_id') == client_id:
                db.set_setting(lock_key, '')
        return jsonify({'success': True, 'message': 'Lock released'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/<int:project_id>/migrate', methods=['POST'])
def migrate_project(project_id):
    """Migrate project to the current schema version."""
    try:
        project = db.get_project(project_id)
        if not project:
            return jsonify({'error': 'Project not found'}), 404

        settings = json.loads(project.get('settings', '{}'))
        current_version = '1.0'
        project_version = settings.get('schema_version', '0.9')

        if project_version == current_version:
            return jsonify({
                'success': True,
                'message': 'Project is already at current version',
                'version': current_version
            })

        # Migration: 0.9 -> 1.0
        if project_version == '0.9':
            # Add missing columns defaults
            settings['schema_version'] = '1.0'
            settings['migration_history'] = settings.get('migration_history', [])
            settings['migration_history'].append({
                'from': '0.9',
                'to': '1.0',
                'timestamp': datetime.now().isoformat()
            })
            db.update_project(project_id, settings=json.dumps(settings))
            return jsonify({
                'success': True,
                'message': 'Migrated from 0.9 to 1.0',
                'version': '1.0'
            })

        return jsonify({
            'error': f'Unsupported migration path from {project_version} to {current_version}'
        }), 400
    except Exception as e:
        return jsonify({'error': str(e)}), 500


