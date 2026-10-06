"""
Blueprint: effects
URL prefix: /api/effects
"""

from flask import Blueprint

bp = Blueprint("effects", __name__, url_prefix="/api/effects")

from flask import jsonify
from flask import request
import json
from state import (
    db, effects_engine, EFFECT_DEFINITIONS, Clip
)

# ==================== EFFECTS API (NEW) ====================

@bp.route('/api/effects/list', methods=['GET'])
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


@bp.route('/api/effects/categories', methods=['GET'])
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


@bp.route('/api/clip/<int:clip_id>/effects', methods=['POST'])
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


@bp.route('/api/clip/<int:clip_id>/effects/<int:effect_index>', methods=['PUT'])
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


@bp.route('/api/clip/<int:clip_id>/effects/<int:effect_index>', methods=['DELETE'])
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

@bp.route('/api/clip/<int:clip_id>/keyframes', methods=['POST'])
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


@bp.route('/api/clip/<int:clip_id>/keyframes', methods=['GET'])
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


@bp.route('/api/clip/<int:clip_id>/keyframes/<int:keyframe_id>', methods=['PUT'])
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


@bp.route('/api/clip/<int:clip_id>/keyframes/<int:keyframe_id>', methods=['DELETE'])
def delete_keyframe(clip_id, keyframe_id):
    """Delete keyframe."""
    try:
        db.delete_keyframe(keyframe_id)
        return jsonify({'success': True, 'message': 'Keyframe deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== MARKER API (NEW) ====================

@bp.route('/api/project/<int:project_id>/markers', methods=['POST'])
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


@bp.route('/api/project/<int:project_id>/markers', methods=['GET'])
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


