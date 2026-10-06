"""
Route blueprints for the Cosmic Nix backend.

Each module defines a Flask Blueprint with a specific URL prefix.
All blueprints are registered in server.py.
"""

from .core import bp as core_bp
from .video import bp as video_bp
from .project import bp as project_bp
from .composition import bp as composition_bp
from .asset import bp as asset_bp
from .layer import bp as layer_bp
from .track_clip import bp as track_clip_bp
from .effects import bp as effects_bp
from .render_ml import bp as render_ml_bp
from .storyboard import bp as storyboard_bp
from .system_media import bp as system_media_bp
from .system_compositor import bp as system_compositor_bp
from .system_graphics import bp as system_graphics_bp
from .system_ui import bp as system_ui_bp
from .system_speech import bp as system_speech_bp
from .errors import bp as errors_bp
from .cache import bp as cache_bp
from .system_learning import bp as system_learning_bp
from .ai import bp as ai_bp
from .system import bp as system_bp

__all__ = [
    "core_bp", "video_bp", "project_bp", "composition_bp", "asset_bp",
    "layer_bp", "track_clip_bp", "effects_bp", "render_ml_bp", "storyboard_bp",
    "system_media_bp", "system_compositor_bp", "system_graphics_bp",
    "system_ui_bp", "system_speech_bp", "errors_bp", "cache_bp",
    "system_learning_bp", "ai_bp", "system_bp",
]
