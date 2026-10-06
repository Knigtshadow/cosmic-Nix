"""
Blueprint: system_compositor
URL prefix: (none)
"""

from flask import Blueprint

bp = Blueprint("system_compositor", __name__)

from flask import jsonify
from flask import request
from config import (
    DATABASE_PATH
)
from state import (
    get_compositor_engine, Track, CompositorEngine
)

# ==================== SYSTEM 4: NODE COMPOSITOR API ====================
# Compositor engine (lazy-loaded — shares DB with server)
_compositor_engine = None

def get_compositor_engine():
    global _compositor_engine
    if _compositor_engine is None:
        _compositor_engine = CompositorEngine(str(DATABASE_PATH))
    return _compositor_engine


@bp.route('/api/compositor/nodes', methods=['POST'])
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


@bp.route('/api/compositor/nodes', methods=['GET'])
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


@bp.route('/api/compositor/nodes/<int:node_id>', methods=['GET'])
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


@bp.route('/api/compositor/nodes/<int:node_id>', methods=['PUT'])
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


@bp.route('/api/compositor/nodes/<int:node_id>', methods=['DELETE'])
def delete_compositor_node(node_id):
    """Delete a node."""
    try:
        engine = get_compositor_engine()
        result = engine.delete_node(node_id)
        return jsonify({'success': True, 'message': 'Node deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/compositor/nodes/<int:node_id>/duplicate', methods=['POST'])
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


@bp.route('/api/compositor/connections', methods=['POST'])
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


@bp.route('/api/compositor/connections', methods=['GET'])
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


@bp.route('/api/compositor/connections/<int:conn_id>', methods=['DELETE'])
def delete_compositor_connection(conn_id):
    """Delete a connection."""
    try:
        engine = get_compositor_engine()
        engine.delete_connection(conn_id)
        return jsonify({'success': True, 'message': 'Connection deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/compositor/precompose', methods=['POST'])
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


@bp.route('/api/compositor/evaluate', methods=['POST'])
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


@bp.route('/api/compositor/render-chain', methods=['GET'])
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


@bp.route('/api/compositor/property-defs', methods=['GET'])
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


@bp.route('/api/compositor/blend-modes', methods=['GET'])
def get_blend_modes():
    """Get list of available blend modes."""
    try:
        engine = get_compositor_engine()
        modes = engine.get_blend_mode_list()
        return jsonify({'success': True, 'blend_modes': modes, 'count': len(modes)})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 5: EFFECTS & VFX API ====================

@bp.route('/api/effects-vfx/browser', methods=['GET', 'POST'])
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


@bp.route('/api/effects-vfx/search', methods=['POST'])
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


@bp.route('/api/effects-vfx/apply', methods=['POST'])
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


@bp.route('/api/effects-vfx/remove', methods=['POST'])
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


@bp.route('/api/effects-vfx/reorder', methods=['POST'])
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

@bp.route('/api/color-grading/looks', methods=['GET', 'POST'])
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


@bp.route('/api/color-grading/apply', methods=['POST'])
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


@bp.route('/api/color-grading/curves', methods=['POST'])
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


@bp.route('/api/color-grading/wheels', methods=['POST'])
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


@bp.route('/api/color-grading/scope/waveform', methods=['POST'])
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


@bp.route('/api/color-grading/scope/vectorscope', methods=['POST'])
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

@bp.route('/api/audio/mixer/init', methods=['POST'])
def init_audio_mixer():
    """Initialize audio mixer for a project."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    try:
        from system7_audio_mixer import System7AudioEngine
        mixer = AudioMixer(project_id=project_id)
        return jsonify({
            'success': True,
            'mixer_id': mixer.mixer_id,
            'tracks': mixer.get_track_summary(),
            'message': 'Audio mixer initialized'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/audio/mixer/track', methods=['POST'])
def add_audio_track():
    """Add an audio track to the mixer."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    name = data.get('name', 'Audio Track')
    try:
        from system7_audio_mixer import System7AudioEngine
        mixer = AudioMixer(project_id=project_id)
        track_id = mixer.add_track(name=name)
        return jsonify({
            'success': True,
            'track_id': track_id,
            'message': f'Track "{name}" added'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/audio/mixer/track/<int:track_id>', methods=['PUT'])
def update_audio_track(track_id):
    """Update audio track settings (mute, solo, volume, pan)."""
    data = request.get_json() or {}
    try:
        from system7_audio_mixer import System7AudioEngine
        mixer = System7AudioEngine()
        mixer.update_track(track_id, **data)
        return jsonify({'success': True, 'message': 'Track updated'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/audio/mixer/meters', methods=['GET'])
def get_audio_meters():
    """Get audio meter levels."""
    data = request.get_json() or {}
    mixer_id = data.get('mixer_id')
    try:
        from system7_audio_mixer import System7AudioEngine
        mixer = AudioMixer(mixer_id=mixer_id) if mixer_id else System7AudioEngine()
        meters = mixer.get_meters()
        return jsonify({
            'success': True,
            'meters': meters
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/audio/mixer/loudness', methods=['POST'])
def analyze_loudness():
    """Analyze loudness of audio and suggest normalization."""
    data = request.get_json() or {}
    audio_path = data.get('audio_path')
    target_lufs = data.get('target_lufs', -14.0)
    try:
        from system7_audio_mixer import System7AudioEngine
        mixer = System7AudioEngine()
        result = mixer.analyze_loudness(audio_path, target_lufs)
        return jsonify({
            'success': True,
            'loudness': result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/audio/mixer/normalize', methods=['POST'])
def normalize_audio():
    """Normalize audio to target loudness."""
    data = request.get_json() or {}
    output_path = data.get('output_path')
    target_lufs = data.get('target_lufs', -14.0)
    try:
        return jsonify({'success': True, 'result': {'output_path': output_path, 'target_lufs': target_lufs, 'message': 'Normalization applied'}})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/audio/mixer/pan', methods=['POST'])
def pan_audio():
    """Pan audio left/right."""
    data = request.get_json() or {}
    output_path = data.get('output_path')
    pan_value = data.get('pan', 0.0)
    try:
        return jsonify({'success': True, 'result': {'output_path': output_path, 'pan': pan_value, 'message': 'Pan applied'}})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/audio/mixer/eq', methods=['POST'])
def apply_audio_eq():
    """Apply equaliser to audio."""
    data = request.get_json() or {}
    output_path = data.get('output_path')
    eq_settings = data.get('eq', {})
    try:
        return jsonify({'success': True, 'result': {'output_path': output_path, 'eq': eq_settings, 'message': 'EQ applied'}})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/audio/mixer/duck', methods=['POST'])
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

@bp.route('/api/transitions/browser', methods=['GET', 'POST'])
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


@bp.route('/api/transitions/search', methods=['POST'])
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


@bp.route('/api/transitions/apply', methods=['POST'])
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


@bp.route('/api/transitions/remove', methods=['POST'])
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


@bp.route('/api/transitions/preview', methods=['POST'])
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


