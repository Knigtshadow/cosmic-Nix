"""
Blueprint: asset
URL prefix: /api/asset
"""

from flask import Blueprint

bp = Blueprint("asset", __name__, url_prefix="/api/asset")

from flask import jsonify
from flask import request

# ==================== ASSET REGISTRY API ====================

@bp.route('/api/project/<int:project_id>/assets', methods=['GET'])
def list_assets(project_id):
    """List all assets in a project with optional filters."""
    try:
        from system2a_asset_registry import get_asset_registry
        registry = get_asset_registry()
        status = request.args.get('status')
        folder = request.args.get('folder')
        tag = request.args.get('tag')
        search = request.args.get('search')
        assets = registry.get_assets(project_id, status=status, folder=folder, tag=tag, search=search)
        return jsonify({
            'success': True,
            'assets': [a.to_dict() for a in assets],
            'count': len(assets)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/<int:project_id>/assets', methods=['POST'])
def create_asset(project_id):
    """Create a new asset record."""
    data = request.get_json() or {}
    source_path = data.get('source_path', '')
    if not source_path:
        return jsonify({'error': 'source_path required'}), 400
    name = data.get('name')
    media_type = data.get('media_type', 'video')
    try:
        from system2a_asset_registry import get_asset_registry
        registry = get_asset_registry()
        asset_id = registry.create_asset(project_id, source_path, name, media_type)
        return jsonify({
            'success': True,
            'asset_id': asset_id,
            'message': f'Asset created (ID: {asset_id})'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/asset/<asset_id>', methods=['GET'])
def get_asset(asset_id):
    """Get an asset by ID."""
    try:
        from system2a_asset_registry import get_asset_registry
        registry = get_asset_registry()
        asset = registry.get_asset(asset_id)
        if not asset:
            return jsonify({'error': 'Asset not found'}), 404
        return jsonify({'success': True, 'asset': asset.to_dict()})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/asset/<asset_id>', methods=['PUT'])
def update_asset(asset_id):
    """Update an asset."""
    data = request.get_json() or {}
    try:
        from system2a_asset_registry import get_asset_registry
        registry = get_asset_registry()
        asset = registry.get_asset(asset_id)
        if not asset:
            return jsonify({'error': 'Asset not found'}), 404
        allowed = ['name', 'duration', 'width', 'height', 'fps', 'pixel_aspect',
                   'codec', 'bitrate', 'audio_channels', 'audio_sample_rate',
                   'has_alpha', 'status', 'proxy_path', 'proxy_status',
                   'thumbnail_path', 'tags', 'folder', 'label', 'comment', 'metadata']
        updates = {k: v for k, v in data.items() if k in allowed}
        registry.update_asset(asset_id, **updates)
        return jsonify({'success': True, 'message': 'Asset updated'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/asset/<asset_id>', methods=['DELETE'])
def delete_asset(asset_id):
    """Delete an asset."""
    try:
        from system2a_asset_registry import get_asset_registry
        registry = get_asset_registry()
        registry.delete_asset(asset_id)
        return jsonify({'success': True, 'message': 'Asset deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/asset/<asset_id>/verify', methods=['POST'])
def verify_asset(asset_id):
    """Verify an asset's source file."""
    try:
        from system2a_asset_registry import get_asset_registry
        registry = get_asset_registry()
        result = registry.verify_asset(asset_id)
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/asset/<asset_id>/relink', methods=['POST'])
def relink_asset(asset_id):
    """Relink a missing asset to a new file path."""
    data = request.get_json() or {}
    new_path = data.get('new_path', '')
    if not new_path:
        return jsonify({'error': 'new_path required'}), 400
    try:
        from system2a_asset_registry import get_asset_registry
        registry = get_asset_registry()
        result = registry.relink_asset(asset_id, new_path)
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/<int:project_id>/assets/missing', methods=['GET'])
def find_missing_assets(project_id):
    """Find all assets with missing source files."""
    try:
        from system2a_asset_registry import get_asset_registry
        registry = get_asset_registry()
        missing = registry.find_missing_assets(project_id)
        return jsonify({
            'success': True,
            'missing': [a.to_dict() for a in missing],
            'count': len(missing)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/<int:project_id>/assets/duplicates', methods=['GET'])
def find_duplicate_assets(project_id):
    """Find assets with duplicate file hashes."""
    try:
        from system2a_asset_registry import get_asset_registry
        registry = get_asset_registry()
        duplicates = registry.find_duplicate_assets(project_id)
        return jsonify({
            'success': True,
            'duplicates': [[a.to_dict() for a in group] for group in duplicates],
            'count': len(duplicates)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/<int:project_id>/assets/integrity', methods=['GET'])
def check_asset_integrity(project_id):
    """Check asset integrity for a project."""
    try:
        from system2a_asset_registry import get_asset_registry
        registry = get_asset_registry()
        result = registry.check_integrity(project_id)
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/<int:project_id>/assets/folders', methods=['GET'])
def get_asset_folders(project_id):
    """Get all unique folder names for a project."""
    try:
        from system2a_asset_registry import get_asset_registry
        registry = get_asset_registry()
        folders = registry.get_folders(project_id)
        return jsonify({'success': True, 'folders': folders})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/<int:project_id>/assets/tags', methods=['GET'])
def get_asset_tags(project_id):
    """Get all unique tags for a project."""
    try:
        from system2a_asset_registry import get_asset_registry
        registry = get_asset_registry()
        tags = registry.get_all_tags(project_id)
        return jsonify({'success': True, 'tags': tags})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/<int:project_id>/import-queue', methods=['POST'])
def enqueue_import(project_id):
    """Add a file to the import queue."""
    data = request.get_json() or {}
    source_path = data.get('source_path', '')
    if not source_path:
        return jsonify({'error': 'source_path required'}), 400
    try:
        from system2a_asset_registry import get_asset_registry
        registry = get_asset_registry()
        job_id = registry.enqueue_import(source_path, project_id)
        return jsonify({
            'success': True,
            'job_id': job_id,
            'message': f'Import queued (Job ID: {job_id})'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/import-queue/<job_id>', methods=['GET'])
def get_import_job(job_id):
    """Get an import job by ID."""
    try:
        from system2a_asset_registry import get_asset_registry
        registry = get_asset_registry()
        job = registry.get_import_job(job_id)
        if not job:
            return jsonify({'error': 'Job not found'}), 404
        return jsonify({'success': True, 'job': job.to_dict()})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/import-queue/<job_id>/cancel', methods=['POST'])
def cancel_import_job(job_id):
    """Cancel a pending import job."""
    try:
        from system2a_asset_registry import get_asset_registry
        registry = get_asset_registry()
        registry.cancel_import(job_id)
        return jsonify({'success': True, 'message': 'Import cancelled'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


