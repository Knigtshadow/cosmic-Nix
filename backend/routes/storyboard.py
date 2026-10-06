"""
Blueprint: storyboard
URL prefix: /api/script
"""

from flask import Blueprint

bp = Blueprint("storyboard", __name__, url_prefix="/api/script")

from flask import jsonify
from flask import request
import os
from config import (
    BASE_DIR
)

# ==================== STORYBOARD/API (Original) ====================

@bp.route('/api/script/generate', methods=['POST'])
def generate_storyboard():
    """Generate storyboard from script (placeholder)."""
    data = request.get_json() or {}
    script = data.get('script', '')
    
    if not script.strip():
        return jsonify({'error': 'No script provided'}), 400
    
    storyboard = [
        {'id': 1, 'type': 'video', 'description': script[:100] + '...' if len(script) > 100 else script},
        {'id': 2, 'type': 'script', 'description': script[100:200] if len(script) > 100 else ''},
        {'id': 3, 'type': 'fx', 'description': 'Color grade and transitions'},
    ]
    
    return jsonify({'success': True, 'storyboard': storyboard})


@bp.route('/api/video/analyze', methods=['POST'])
def analyze_video():
    """Analyze video and suggest edits (placeholder)."""
    data = request.get_json() or {}
    video_path = data.get('path', '')
    
    if not os.path.isabs(video_path):
        video_path = os.path.join(str(BASE_DIR), video_path)
    
    if not os.path.exists(video_path):
        return jsonify({'error': 'File not found'}), 404
    
    return jsonify({
        'success': True,
        'analysis': {
            'scenes': [
                {'start': 0, 'end': 5, 'description': 'Opening scene'},
                {'start': 5, 'end': 10, 'description': 'Middle scene'},
                {'start': 10, 'end': 15, 'description': 'Closing scene'},
            ],
            'suggestions': [
                'Add transition: Motion Blur Whip',
                'Color grade: Teal/Orange LUT',
                'VFX: Subtle eye glow tracking'
            ]
        }
    })


