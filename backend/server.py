#!/usr/bin/env python3
"""
Cosmic Nix - Flask Backend Server

This is the minimal server file that registers all route blueprints.
All route handlers are now in backend/routes/*.py modules.
"""

from flask import Flask
from config import (
    BASE_DIR, BACKEND_DIR, UPLOAD_FOLDER, DEMO_FOLDER,
    DATABASE_PATH, MODELS_DIR, THUMBNAILS_DIR, RENDER_OUTPUT_DIR,
    SECRET_KEY, MAX_CONTENT_LENGTH, DEBUG, SERVER_HOST, SERVER_PORT,
    ALLOWED_VIDEO_EXTENSIONS, AE_AVAILABLE, AE_AERENDER,
    DEFAULT_RENDER_SETTINGS, MFR_SETTINGS, GPU_CONFIG, ML_CONFIG,
    PROJECT_DEFAULTS, PROJECT_PRESETS, TIMELINE_DEFAULTS,
    EXPORT_DEFAULTS, THUMBNAIL_SETTINGS, DESIGN_FILE_DIR
)
from database import Database, get_db
from state import create_app
from effects_engine import LegacyEffectsEngine, get_legacy_effects_engine
from render_engine import AERenderEngine, get_render_engine
from ml_engine import MLEngine, get_ml_engine, MLFeatures
from ae_integration import register_ae_routes

# ==============================================================================
# APP INITIALIZATION
# ==============================================================================

app = create_app()


# ==============================================================================
# DATABASE INITIALIZATION
# ==============================================================================

db = get_db()


# ==============================================================================
# ENGINE INITIALIZATION
# ==============================================================================

effects_engine = get_legacy_effects_engine()
render_engine = get_render_engine()
ml_engine = get_ml_engine()


# ==============================================================================
# REGISTER ROUTE BLUEPRINTS
# ==============================================================================

from routes.core import bp as core_bp
from routes.video import bp as video_bp
from routes.project import bp as project_bp
from routes.composition import bp as composition_bp
from routes.asset import bp as asset_bp
from routes.layer import bp as layer_bp
from routes.track_clip import bp as track_clip_bp
from routes.effects import bp as effects_bp
from routes.render_ml import bp as render_ml_bp
from routes.storyboard import bp as storyboard_bp
from routes.system_media import bp as system_media_bp
from routes.system_compositor import bp as system_compositor_bp
from routes.system_graphics import bp as system_graphics_bp
from routes.system_ui import bp as system_ui_bp
from routes.system_speech import bp as system_speech_bp
from routes.errors import bp as errors_bp
from routes.cache import bp as cache_bp
from routes.system_learning import bp as system_learning_bp
from routes.ai import bp as ai_bp
from routes.system import bp as system_bp

# Register all blueprints
app.register_blueprint(core_bp)
app.register_blueprint(video_bp)
app.register_blueprint(project_bp)
app.register_blueprint(composition_bp)
app.register_blueprint(asset_bp)
app.register_blueprint(layer_bp)
app.register_blueprint(track_clip_bp)
app.register_blueprint(effects_bp)
app.register_blueprint(render_ml_bp)
app.register_blueprint(storyboard_bp)
app.register_blueprint(system_media_bp)
app.register_blueprint(system_compositor_bp)
app.register_blueprint(system_graphics_bp)
app.register_blueprint(system_ui_bp)
app.register_blueprint(system_speech_bp)
app.register_blueprint(errors_bp)
app.register_blueprint(cache_bp)
app.register_blueprint(system_learning_bp)
app.register_blueprint(ai_bp)
app.register_blueprint(system_bp)

# ==============================================================================
# REGISTER AE INTEGRATION ROUTES
# ==============================================================================

register_ae_routes(app)


# ==============================================================================
# MAIN ENTRY POINT
# ==============================================================================

if __name__ == '__main__':
    print("=" * 70)
    print("VIDEO EDITOR AI - FLASK SERVER")
    print("=" * 70)
    print(f"\nServer running at: http://{SERVER_HOST}:{SERVER_PORT}")
    print(f"Upload folder: {UPLOAD_FOLDER}")
    print(f"Demo folder: {DEMO_FOLDER}")
    print(f"Database: {DATABASE_PATH}")
    print(f"\n--- Capabilities ---")
    print(f"After Effects: {'Available' if AE_AVAILABLE else 'Not found'}")
    print(f"FFmpeg: {'Available' if render_engine.ffmpeg_available else 'Not found'}")
    print(f"ONNX Runtime: {'Available' if ml_engine.is_available() else 'Not installed'}")
    print(f"System 1 (Project Mgmt): Ready — versioning, auto-save, recovery")
    print(f"System 2 (Media Import): Ready — probe, thumbnails, proxies, drag-drop")
    print(f"System 3 (Timeline): Ready — tracks, clips, slip/slide/ripple, markers")
    print(f"\nPress Ctrl+C to stop the server")
    print("=" * 70 + "\n")

    app.run(host=SERVER_HOST, port=SERVER_PORT, debug=DEBUG)
