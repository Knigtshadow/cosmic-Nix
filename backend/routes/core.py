"""
Blueprint: core
URL prefix: (none)
"""

from flask import Blueprint

bp = Blueprint("core", __name__)

from flask import send_from_directory
import os
from config import (
    UPLOAD_FOLDER, DEMO_FOLDER, THUMBNAILS_DIR, RENDER_OUTPUT_DIR, DESIGN_FILE_DIR
)

# ==================== ROUTES ====================

@bp.route('/')
def index():
    """Serve the Phoenix design (index.html — the file sync_design.py maintains)."""
    return send_from_directory(str(DESIGN_FILE_DIR), 'index.html')


@bp.route('/uploads/<path:filename>')
def serve_upload(filename):
    """Serve uploaded video files."""
    return send_from_directory(str(UPLOAD_FOLDER), filename)


@bp.route('/demo_test/<path:filename>')
def serve_demo(filename):
    """Serve demo test videos."""
    return send_from_directory(str(DEMO_FOLDER), filename)


@bp.route('/thumbnails/<path:filename>')
def serve_thumbnail(filename):
    """Serve generated thumbnails."""
    return send_from_directory(str(THUMBNAILS_DIR), filename)


@bp.route('/renders/<path:filename>')
def serve_render(filename):
    """Serve rendered output files."""
    return send_from_directory(str(RENDER_OUTPUT_DIR), filename)


