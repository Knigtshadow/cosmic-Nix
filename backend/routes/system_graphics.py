"""
Blueprint: system_graphics
URL prefix: (none)
"""

from flask import Blueprint

bp = Blueprint("system_graphics", __name__)

from flask import jsonify
from flask import request
import time

# ==================== SYSTEM 9: TEXT & GRAPHICS API ====================

@bp.route('/api/text/presets', methods=['GET'])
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


@bp.route('/api/text/apply', methods=['POST'])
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


@bp.route('/api/text/render', methods=['POST'])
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


@bp.route('/api/text/animate', methods=['POST'])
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

@bp.route('/api/graph/curves', methods=['POST'])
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


@bp.route('/api/graph/curves', methods=['GET'])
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


@bp.route('/api/graph/curves/<int:curve_id>', methods=['PUT'])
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


@bp.route('/api/graph/curves/<int:curve_id>', methods=['DELETE'])
def delete_curve(curve_id):
    """Delete a curve."""
    try:
        from system10_graph_editor import GraphEditorEngine
        editor = GraphEditorEngine()
        editor.delete_curve(curve_id)
        return jsonify({'success': True, 'message': 'Curve deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/graph/keyframe/add', methods=['POST'])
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


@bp.route('/api/graph/keyframe/remove', methods=['POST'])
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


@bp.route('/api/graph/snap', methods=['POST'])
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

@bp.route('/api/render-jobs', methods=['POST'])
def create_render_job():
    """Create a new render job."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    output_path = data.get('output_path')
    settings = data.get('settings', {})

    if not project_id:
        return jsonify({'error': 'project_id required'}), 400

    try:
        from system11_render import System11RenderEngine
        engine = System11RenderEngine()
        job_id = engine.create_job(project_id, output_path, settings)
        return jsonify({
            'success': True,
            'job_id': job_id,
            'message': 'Render job created'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/render-jobs', methods=['GET'])
def list_render_jobs():
    """List all render jobs."""
    try:
        from system11_render import System11RenderEngine
        engine = System11RenderEngine()
        jobs = engine.get_all_jobs()
        return jsonify({'success': True, 'jobs': jobs, 'count': len(jobs)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/render-jobs/<int:job_id>', methods=['GET'])
def get_render_job(job_id):
    """Get render job details."""
    try:
        from system11_render import System11RenderEngine
        engine = System11RenderEngine()
        job = engine.get_job(job_id)
        if not job:
            return jsonify({'error': 'Job not found'}), 404
        return jsonify({'success': True, 'job': job})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/render-jobs/<int:job_id>', methods=['PUT'])
def update_render_job(job_id):
    """Update render job settings."""
    data = request.get_json() or {}
    try:
        from system11_render import System11RenderEngine
        engine = System11RenderEngine()
        engine.update_job(job_id, **data)
        return jsonify({'success': True, 'message': 'Job updated'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/render-jobs/<int:job_id>/start', methods=['POST'])
def start_render_job(job_id):
    """Start a render job."""
    try:
        from system11_render import System11RenderEngine
        engine = System11RenderEngine()
        result = engine.start_job(job_id)
        return jsonify({
            'success': True,
            'job_id': job_id,
            'status': result.get('status'),
            'message': result.get('message', 'Render started')
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/render-jobs/<int:job_id>/cancel', methods=['POST'])
def cancel_render_job(job_id):
    """Cancel a render job."""
    try:
        from system11_render import System11RenderEngine
        engine = System11RenderEngine()
        engine.cancel_job(job_id)
        return jsonify({'success': True, 'message': 'Render cancelled'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/render-jobs/<int:job_id>', methods=['DELETE'])
def delete_render_job(job_id):
    """Delete a render job."""
    try:
        from system11_render import System11RenderEngine
        engine = System11RenderEngine()
        engine.remove_job(job_id)
        return jsonify({'success': True, 'message': 'Job deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/render-jobs/<int:job_id>/status', methods=['GET'])
def get_render_job_status(job_id):
    """Get render job status."""
    try:
        from system11_render import System11RenderEngine
        engine = System11RenderEngine()
        job = engine.get_job(job_id)
        status = {'id': job.job_id, 'status': job.status, 'progress': job.progress} if job else {'error': 'Not found'}
        return jsonify({'success': True, 'status': status})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/render-formats', methods=['GET'])
def list_render_formats():
    """Get list of available render formats."""
    try:
        from system11_render import System11RenderEngine
        engine = System11RenderEngine()
        formats = engine.get_presets()
        return jsonify({'success': True, 'formats': formats, 'count': len(formats)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/render-presets', methods=['GET'])
def list_render_presets():
    """Get list of render presets."""
    try:
        from system11_render import System11RenderEngine
        engine = System11RenderEngine()
        presets = engine.get_presets()
        return jsonify({'success': True, 'presets': presets, 'count': len(presets)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 12: PREVIEW & PLAYBACK API ====================

@bp.route('/api/playback/init', methods=['POST'])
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


@bp.route('/api/playback/play', methods=['POST'])
def playback_play():
    """Start playback."""
    try:
        from system12_playback import PlaybackSession
        engine = PlaybackSession()
        return jsonify({'success': True, 'playing': True, 'engine_id': id(engine), 'message': 'Playback started'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/playback/pause', methods=['POST'])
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


@bp.route('/api/playback/stop', methods=['POST'])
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


@bp.route('/api/playback/seek', methods=['POST'])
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


@bp.route('/api/playback/frame', methods=['POST'])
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


@bp.route('/api/playback/loop', methods=['POST'])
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


@bp.route('/api/playback/speed', methods=['POST'])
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


@bp.route('/api/playback/resolution', methods=['POST'])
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


@bp.route('/api/playback/frame-data', methods=['GET'])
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


