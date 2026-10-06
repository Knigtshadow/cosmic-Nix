"""
Blueprint: ai
URL prefix: /api/ai
"""

from flask import Blueprint

bp = Blueprint("ai", __name__, url_prefix="/api/ai")

from flask import jsonify
from flask import request
from state import (
    ml_engine
)

@bp.route('/api/ai/features', methods=['GET'])
def list_ai_features():
    """List available AI features."""
    return jsonify({
        'success': True,
        'features': [
            {'id': 'transcribe', 'name': 'Transcribe Audio', 'description': 'Speech-to-text for captions', 'icon': 'mic', 'status': 'ready'},
            {'id': 'captions', 'name': 'Generate Captions', 'description': 'Auto-generate SRT subtitles', 'icon': 'captions', 'status': 'ready'},
            {'id': 'faces', 'name': 'Face Detection', 'description': 'Detect faces in frames', 'icon': 'user', 'status': 'ready'},
            {'id': 'scene', 'name': 'Scene Analysis', 'description': 'Classify scene content', 'icon': 'image', 'status': 'ready'},
            {'id': 'keyframes', 'name': 'Extract Keyframes', 'description': 'Generate thumbnail keyframes', 'icon': 'image', 'status': 'ready'},
            {'id': 'enhance', 'name': 'Enhance Audio', 'description': 'Noise removal & clarity', 'icon': 'volume-2', 'status': 'ready'},
        ]
    })


@bp.route('/api/ai/transcribe', methods=['POST'])
def ai_transcribe():
    """Transcribe audio from video file."""
    data = request.get_json() or {}
    audio_path = data.get('audio_path')
    
    if not audio_path:
        return jsonify({'error': 'audio_path required'}), 400
    
    try:
        result = ml_engine.transcribe(audio_path, data.get('language', 'en'))
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ai/captions', methods=['POST'])
def ai_captions():
    """Generate captions/subtitles from audio."""
    data = request.get_json() or {}
    audio_path = data.get('audio_path')
    duration = data.get('duration')
    
    if not audio_path:
        return jsonify({'error': 'audio_path required'}), 400
    
    try:
        result = ml_engine.generate_caption(audio_path, duration or 0)
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ai/faces', methods=['POST'])
def ai_faces():
    """Detect faces in an image/frame."""
    data = request.get_json() or {}
    image_path = data.get('image_path')
    
    if not image_path:
        return jsonify({'error': 'image_path required'}), 400
    
    try:
        result = ml_engine.detect_faces(image_path)
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ai/analyze', methods=['POST'])
def ai_analyze():
    """Analyze a frame with AI (scene classification, color analysis, etc.)."""
    data = request.get_json() or {}
    frame_path = data.get('frame_path')
    analysis_types = data.get('analysis_types')
    
    if not frame_path:
        return jsonify({'error': 'frame_path required'}), 400
    
    try:
        result = ml_engine.analyze_frame(frame_path, analysis_types)
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ai/keyframes', methods=['POST'])
def ai_keyframes():
    """Extract representative keyframes from a video."""
    data = request.get_json() or {}
    video_path = data.get('video_path')
    num_keyframes = data.get('num_keyframes', 10)
    
    if not video_path:
        return jsonify({'error': 'video_path required'}), 400
    
    try:
        result = ml_engine.extract_keyframes(video_path, num_keyframes)
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ai/enhance', methods=['POST'])
def ai_enhance():
    """Enhance audio quality (placeholder)."""
    data = request.get_json() or {}
    audio_path = data.get('audio_path')
    output_path = data.get('output_path')
    
    if not audio_path:
        return jsonify({'error': 'audio_path required'}), 400
    
    try:
        result = ml_engine.enhance_audio(audio_path, output_path)
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ═══════════════════════════════════════════════════════════════════
# UPDATE & SYNC API ROUTES
# ═══════════════════════════════════════════════════════════════════

import hashlib


