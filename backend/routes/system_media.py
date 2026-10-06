"""
Blueprint: system_media
URL prefix: (none)
"""

from flask import Blueprint

bp = Blueprint("system_media", __name__)

from flask import jsonify
from flask import request
import os
import time
from datetime import datetime
from config import (
    BASE_DIR
)
from state import (
    db, generate_thumbnail, get_project_manager, get_media_importer, get_asset_browser, get_drag_drop_handler, get_timeline, ProjectManager, MediaImporter, AssetBrowser, DragDropHandler, Timeline, Track, Clip
)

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


# ==================== SYSTEM 1: PROJECT MANAGEMENT API ====================

@bp.route('/api/project/<int:project_id>/versions', methods=['POST'])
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


@bp.route('/api/project/<int:project_id>/versions', methods=['GET'])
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


@bp.route('/api/project/<int:project_id>/restore', methods=['POST'])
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


@bp.route('/api/project/<int:project_id>/dirty', methods=['GET'])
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


@bp.route('/api/project/<int:project_id>/autosave', methods=['POST'])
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


@bp.route('/api/recovery/candidates', methods=['GET'])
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

@bp.route('/api/media/probe', methods=['POST'])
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


@bp.route('/api/media/thumbnail', methods=['POST'])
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


@bp.route('/api/media/proxy', methods=['POST'])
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


@bp.route('/api/media/library', methods=['GET'])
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


@bp.route('/api/media/scan', methods=['POST'])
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


@bp.route('/api/media/storyboard', methods=['POST'])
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


@bp.route('/api/media/drop', methods=['POST'])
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


@bp.route('/api/media/smart-collection', methods=['POST'])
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

@bp.route('/api/timeline/<int:project_id>', methods=['GET'])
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


@bp.route('/api/timeline/<int:project_id>/track', methods=['POST'])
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


@bp.route('/api/timeline/<int:project_id>/track/<int:track_id>', methods=['DELETE'])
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


@bp.route('/api/timeline/<int:project_id>/clip', methods=['POST'])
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


@bp.route('/api/timeline/<int:project_id>/clip/<int:clip_id>', methods=['PUT'])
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


@bp.route('/api/timeline/<int:project_id>/clip/<int:clip_id>', methods=['DELETE'])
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


@bp.route('/api/timeline/<int:project_id>/clip/<int:clip_id>/split', methods=['POST'])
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


@bp.route('/api/timeline/<int:project_id>/edit/ripple-delete', methods=['POST'])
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


@bp.route('/api/timeline/<int:project_id>/edit/slip', methods=['POST'])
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


@bp.route('/api/timeline/<int:project_id>/edit/slide', methods=['POST'])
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


@bp.route('/api/timeline/<int:project_id>/playhead', methods=['PUT'])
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


@bp.route('/api/timeline/<int:project_id>/playhead', methods=['GET'])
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


@bp.route('/api/timeline/<int:project_id>/play', methods=['POST'])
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


@bp.route('/api/timeline/<int:project_id>/pause', methods=['POST'])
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


@bp.route('/api/timeline/<int:project_id>/stop', methods=['POST'])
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


@bp.route('/api/timeline/<int:project_id>/step', methods=['POST'])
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


@bp.route('/api/timeline/<int:project_id>/marker', methods=['POST'])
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


@bp.route('/api/timeline/<int:project_id>/markers', methods=['GET'])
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


@bp.route('/api/timeline/<int:project_id>/clips-at-time', methods=['POST'])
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


@bp.route('/api/timeline/<int:project_id>/duration', methods=['GET'])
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


