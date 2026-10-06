"""
Blueprint: errors
URL prefix: (none)
"""

from flask import Blueprint, jsonify

bp = Blueprint("errors", __name__)

# ==================== ERROR HANDLERS ====================


@bp.app_errorhandler(413)
def too_large(e):
    return jsonify({'error': 'File too large. Maximum size: 500MB'}), 413


@bp.app_errorhandler(404)
def not_found(e):
    return jsonify({'error': 'Not found'}), 404


@bp.app_errorhandler(500)
def internal_error(e):
    return jsonify({'error': 'Internal server error'}), 500


