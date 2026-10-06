"""
Blueprint: layer
URL prefix: /api/layer
"""

from flask import Blueprint

bp = Blueprint("layer", __name__, url_prefix="/api/layer")

from flask import jsonify
from flask import request

# ==================== LAYER API ====================

@bp.route('/api/composition/<int:comp_id>/layers', methods=['GET'])
def list_layers(comp_id):
    """List all layers in a composition."""
    try:
        from system6a_layer_model import get_layer_model
        model = get_layer_model()
        include_hidden = request.args.get('include_hidden', 'false').lower() == 'true'
        layers = model.get_layers(comp_id, include_hidden=include_hidden)
        return jsonify({
            'success': True,
            'layers': [l.to_dict() for l in layers],
            'count': len(layers)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/composition/<int:comp_id>/layers', methods=['POST'])
def create_layer(comp_id):
    """Create a new layer in a composition."""
    data = request.get_json() or {}
    name = data.get('name', 'Layer 1')
    layer_type = data.get('layer_type', 'footage')
    parent_id = data.get('parent_id')
    source_asset_id = data.get('source_asset_id')
    source_comp_id = data.get('source_comp_id')
    try:
        from system6a_layer_model import get_layer_model
        model = get_layer_model()
        layer_id = model.create_layer(comp_id, name, layer_type, parent_id, source_asset_id, source_comp_id)
        return jsonify({
            'success': True,
            'layer_id': layer_id,
            'message': f'Layer "{name}" created (ID: {layer_id})'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/layer/<int:layer_id>', methods=['GET'])
def get_layer(layer_id):
    """Get a layer by ID."""
    try:
        from system6a_layer_model import get_layer_model
        model = get_layer_model()
        layer = model.get_layer(layer_id)
        if not layer:
            return jsonify({'error': 'Layer not found'}), 404
        return jsonify({'success': True, 'layer': layer.to_dict()})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/layer/<int:layer_id>', methods=['PUT'])
def update_layer(layer_id):
    """Update a layer."""
    data = request.get_json() or {}
    try:
        from system6a_layer_model import get_layer_model, SWITCH_TO_COLUMN
        model = get_layer_model()
        layer = model.get_layer(layer_id)
        if not layer:
            return jsonify({'error': 'Layer not found'}), 404
        # Map switch names to column names
        updates = {}
        for key, value in data.items():
            column = SWITCH_TO_COLUMN.get(key, key)
            updates[column] = value
        model.update_layer(layer_id, **updates)
        return jsonify({'success': True, 'message': 'Layer updated'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/layer/<int:layer_id>', methods=['DELETE'])
def delete_layer(layer_id):
    """Delete a layer."""
    try:
        from system6a_layer_model import get_layer_model
        model = get_layer_model()
        model.delete_layer(layer_id)
        return jsonify({'success': True, 'message': 'Layer deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/layer/<int:layer_id>/duplicate', methods=['POST'])
def duplicate_layer(layer_id):
    """Duplicate a layer."""
    data = request.get_json() or {}
    new_name = data.get('name')
    try:
        from system6a_layer_model import get_layer_model
        model = get_layer_model()
        new_id = model.duplicate_layer(layer_id, new_name)
        return jsonify({
            'success': True,
            'layer_id': new_id,
            'message': f'Layer duplicated (ID: {new_id})'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/layer/<int:layer_id>/parent', methods=['POST'])
def set_layer_parent(layer_id):
    """Set or change the parent of a layer."""
    data = request.get_json() or {}
    parent_id = data.get('parent_id')
    try:
        from system6a_layer_model import get_layer_model
        model = get_layer_model()
        model.set_parent(layer_id, parent_id)
        return jsonify({'success': True, 'message': f'Layer {layer_id} parent set to {parent_id}'})
    except Exception as e:
        return jsonify({'error': str(e)}), 400


@bp.route('/api/layer/<int:layer_id>/switch/<switch_name>', methods=['POST'])
def toggle_layer_switch(layer_id, switch_name):
    """Toggle a switch on a layer."""
    data = request.get_json() or {}
    value = data.get('value')
    try:
        from system6a_layer_model import get_layer_model
        model = get_layer_model()
        if value is not None:
            model.set_switch(layer_id, switch_name, bool(value))
        else:
            model.toggle_switch(layer_id, switch_name)
        return jsonify({'success': True, 'message': f'Switch "{switch_name}" toggled'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/layer/<int:layer_id>/timing', methods=['POST'])
def set_layer_timing(layer_id):
    """Set timing properties of a layer."""
    data = request.get_json() or {}
    try:
        from system6a_layer_model import get_layer_model
        model = get_layer_model()
        model.set_timing(
            layer_id,
            in_point=data.get('in_point'),
            out_point=data.get('out_point'),
            start_time=data.get('start_time'),
            stretch=data.get('stretch')
        )
        return jsonify({'success': True, 'message': 'Layer timing updated'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/composition/<int:comp_id>/layers/reorder', methods=['POST'])
def reorder_layers(comp_id):
    """Reorder layers in a composition."""
    data = request.get_json() or {}
    layer_ids = data.get('layer_ids', [])
    if not layer_ids:
        return jsonify({'error': 'layer_ids required'}), 400
    try:
        from system6a_layer_model import get_layer_model
        model = get_layer_model()
        model.reorder_layers(comp_id, layer_ids)
        return jsonify({'success': True, 'message': 'Layers reordered'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/composition/<int:comp_id>/layers/integrity', methods=['GET'])
def check_layer_integrity(comp_id):
    """Check layer integrity for a composition."""
    try:
        from system6a_layer_model import get_layer_model
        model = get_layer_model()
        result = model.check_integrity(comp_id)
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== LAYER TRANSFORM API ====================

@bp.route('/api/layer/<int:layer_id>/transform', methods=['GET'])
def get_layer_transform(layer_id):
    """Get current transform properties of a layer."""
    try:
        from system6a_layer_model import get_layer_model
        model = get_layer_model()
        transform = model.get_transform(layer_id)
        return jsonify({'success': True, 'transform': transform})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/layer/<int:layer_id>/transform', methods=['POST'])
def set_layer_transform(layer_id):
    """Set transform properties of a layer."""
    data = request.get_json() or {}
    try:
        from system6a_layer_model import get_layer_model
        model = get_layer_model()
        success = model.set_transform(layer_id, **data)
        if success:
            return jsonify({'success': True, 'message': 'Transform updated'})
        return jsonify({'error': 'No transform properties to update'}), 400
    except Exception as e:
        return jsonify({'error': str(e)}), 500


