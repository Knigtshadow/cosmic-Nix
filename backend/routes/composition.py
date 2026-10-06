"""
Blueprint: composition
URL prefix: /api/composition
"""

from flask import Blueprint

bp = Blueprint("composition", __name__, url_prefix="/api/composition")

from flask import jsonify
from flask import request

# ==================== COMPOSITION API ====================

@bp.route('/api/project/<int:project_id>/compositions', methods=['GET'])
def list_compositions(project_id):
    """List all compositions in a project."""
    try:
        from system4a_composition import get_composition_manager
        mgr = get_composition_manager()
        comps = mgr.get_compositions(project_id)
        return jsonify({
            'success': True,
            'compositions': [c.to_dict() for c in comps],
            'count': len(comps)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/<int:project_id>/compositions', methods=['POST'])
def create_composition(project_id):
    """Create a new composition."""
    data = request.get_json() or {}
    name = data.get('name', 'Comp 1')
    width = data.get('width', 1920)
    height = data.get('height', 1080)
    fps = data.get('fps', 30.0)
    duration = data.get('duration', 10.0)
    parent_comp_id = data.get('parent_comp_id')
    try:
        from system4a_composition import get_composition_manager
        mgr = get_composition_manager()
        comp_id = mgr.create_composition(project_id, name, width, height, fps, duration, parent_comp_id)
        return jsonify({
            'success': True,
            'composition_id': comp_id,
            'message': f'Composition "{name}" created (ID: {comp_id})'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/composition/<int:comp_id>', methods=['GET'])
def get_composition(comp_id):
    """Get a composition by ID."""
    try:
        from system4a_composition import get_composition_manager
        mgr = get_composition_manager()
        comp = mgr.get_composition(comp_id)
        if not comp:
            return jsonify({'error': 'Composition not found'}), 404
        return jsonify({'success': True, 'composition': comp.to_dict()})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/composition/<int:comp_id>', methods=['PUT'])
def update_composition(comp_id):
    """Update a composition."""
    data = request.get_json() or {}
    try:
        from system4a_composition import get_composition_manager
        mgr = get_composition_manager()
        comp = mgr.get_composition(comp_id)
        if not comp:
            return jsonify({'error': 'Composition not found'}), 404
        allowed = ['name', 'width', 'height', 'fps', 'duration', 'pixel_aspect',
                   'background', 'display_offset', 'work_area_start', 'work_area_end',
                   'parent_comp_id', 'status']
        updates = {k: v for k, v in data.items() if k in allowed}
        mgr.update_composition(comp_id, **updates)
        return jsonify({'success': True, 'message': 'Composition updated'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/composition/<int:comp_id>', methods=['DELETE'])
def delete_composition(comp_id):
    """Delete a composition."""
    try:
        from system4a_composition import get_composition_manager
        mgr = get_composition_manager()
        mgr.delete_composition(comp_id)
        return jsonify({'success': True, 'message': 'Composition deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/composition/<int:comp_id>/duplicate', methods=['POST'])
def duplicate_composition(comp_id):
    """Duplicate a composition."""
    data = request.get_json() or {}
    new_name = data.get('name')
    try:
        from system4a_composition import get_composition_manager
        mgr = get_composition_manager()
        new_id = mgr.duplicate_composition(comp_id, new_name)
        return jsonify({
            'success': True,
            'composition_id': new_id,
            'message': f'Composition duplicated (ID: {new_id})'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/composition/<int:comp_id>/nest', methods=['POST'])
def nest_composition(comp_id):
    """Nest a composition inside another."""
    data = request.get_json() or {}
    parent_comp_id = data.get('parent_comp_id')
    if parent_comp_id is None:
        return jsonify({'error': 'parent_comp_id required'}), 400
    try:
        from system4a_composition import get_composition_manager
        mgr = get_composition_manager()
        mgr.set_parent(comp_id, parent_comp_id)
        return jsonify({'success': True, 'message': f'Composition {comp_id} nested inside {parent_comp_id}'})
    except Exception as e:
        return jsonify({'error': str(e)}), 400


@bp.route('/api/composition/<int:comp_id>/ancestors', methods=['GET'])
def get_composition_ancestors(comp_id):
    """Get all ancestor compositions."""
    try:
        from system4a_composition import get_composition_manager
        mgr = get_composition_manager()
        ancestors = mgr.get_ancestors(comp_id)
        return jsonify({
            'success': True,
            'ancestors': [a.to_dict() for a in ancestors]
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/composition/<int:comp_id>/descendants', methods=['GET'])
def get_composition_descendants(comp_id):
    """Get all descendant compositions."""
    try:
        from system4a_composition import get_composition_manager
        mgr = get_composition_manager()
        descendants = mgr.get_descendants(comp_id)
        return jsonify({
            'success': True,
            'descendants': [d.to_dict() for d in descendants]
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/composition/<int:comp_id>/layers', methods=['GET'])
def get_composition_layers(comp_id):
    """Get all layers in a composition."""
    try:
        from system4a_composition import get_composition_manager
        mgr = get_composition_manager()
        layers = mgr.get_layers(comp_id)
        return jsonify({'success': True, 'layers': layers})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/composition/<int:comp_id>/layers', methods=['POST'])
def add_composition_layer(comp_id):
    """Add a layer to a composition."""
    data = request.get_json() or {}
    layer_type = data.get('layer_type', 'video')
    name = data.get('name', f'Layer {layer_type}')
    source_comp_id = data.get('source_comp_id')
    source_node_id = data.get('source_node_id')
    try:
        from system4a_composition import get_composition_manager
        mgr = get_composition_manager()
        layer_id = mgr.add_layer(comp_id, layer_type, name, source_comp_id, source_node_id)
        return jsonify({
            'success': True,
            'layer_id': layer_id,
            'message': f'Layer "{name}" added to composition {comp_id}'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/composition/<int:comp_id>/integrity', methods=['GET'])
def check_composition_integrity(comp_id):
    """Check composition integrity."""
    try:
        from system4a_composition import get_composition_manager
        mgr = get_composition_manager()
        comp = mgr.get_composition(comp_id)
        if not comp:
            return jsonify({'error': 'Composition not found'}), 404
        result = mgr.check_integrity(comp.project_id)
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


