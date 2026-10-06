"""
Blueprint: render_ml
URL prefix: /api/render
"""

from flask import Blueprint

bp = Blueprint("render_ml", __name__, url_prefix="/api/render")

from flask import jsonify
from flask import request
import time
from datetime import datetime
from config import (
    AE_AVAILABLE, RENDER_OUTPUT_DIR, ML_CONFIG, MFR_SETTINGS
)
from state import (
    db, render_engine, ml_engine, MLFeatures, get_ml_engine
)

# ==================== RENDER API (NEW) ====================

@bp.route('/api/render/capabilities', methods=['GET'])
def render_capabilities():
    """Get available render capabilities."""
    try:
        caps = render_engine.get_render_capabilities()
        return jsonify({
            'success': True,
            'capabilities': caps
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/render', methods=['POST'])
def render_project():
    """Render project using AE or FFmpeg."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    output_path = data.get('output_path')
    settings = data.get('settings', {})
    
    try:
        project = db.get_project(project_id)
        if not project:
            return jsonify({'error': 'Project not found'}), 404
        
        # Determine output path
        if not output_path:
            output_path = str(RENDER_OUTPUT_DIR / f"project_{project_id}_{datetime.now().strftime('%Y%m%d_%H%M%S')}.{settings.get('format', 'mp4')}")
        
        # Use AE if available and project has AE data
        if AE_AVAILABLE:
            # Generate JSX for AE
            project_data = {
                'comp_name': project['name'],
                'width': project['width'],
                'height': project['height'],
                'fps': project['fps'],
                'duration': project['duration'],
                'background_color': project['background_color']
            }
            
            project_path = str(BACKEND_DIR / 'temp_render.aep')
            jsx = render_engine.generate_project_jsx(project_data, project_path)
            
            # Write JSX to file
            jsx_path = BACKEND_DIR / 'temp_render.jsx'
            with open(jsx_path, 'w') as f:
                f.write(jsx)
            
            # Render with AE
            result = render_engine.render_with_ae(
                project_path=project_path,
                comp_name=project['name'],
                output_path=output_path,
                settings={**settings, **MFR_SETTINGS}
            )
            
            # Clean up temp files
            if jsx_path.exists():
                jsx_path.unlink()
        
        else:
            # Use FFmpeg
            # First, we'd need to export timeline to a video file
            # For now, create test video as placeholder
            result = render_engine.create_test_render(
                output_path=output_path,
                duration=project.get('duration', 10),
                resolution=f"{project['width']}x{project['height']}",
                fps=project['fps']
            )
        
        return jsonify({
            'success': result['success'],
            'output': result.get('path') or output_path,
            'message': result.get('message', 'Render complete'),
            'error': result.get('error')
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/render/test', methods=['POST'])
def render_test():
    """Create a test render."""
    data = request.get_json() or {}
    output_path = data.get('output_path')
    duration = data.get('duration', 10)
    resolution = data.get('resolution', '1920x1080')
    fps = data.get('fps', 30)
    
    if not output_path:
        output_path = str(RENDER_OUTPUT_DIR / f'test_{datetime.now().strftime("%Y%m%d_%H%M%S")}.mp4')
    
    result = render_engine.create_test_render(output_path, duration, resolution, fps)
    
    return jsonify(result)


@bp.route('/api/render/<int:job_id>/status', methods=['GET'])
def get_render_status(job_id):
    """Get status of a render job."""
    try:
        status = render_engine.get_job_status(job_id)
        if status:
            return jsonify({'success': True, 'status': status})
        return jsonify({'success': False, 'error': 'Job not found'}), 404
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== ML API (NEW) ====================

@bp.route('/api/ml/capabilities', methods=['GET'])
def ml_capabilities():
    """Get available ML capabilities."""
    try:
        engine = get_ml_engine()
        models = engine.get_available_models()
        
        return jsonify({
            'success': True,
            'ml_available': engine.is_available(),
            'models': models
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ml/transcribe', methods=['POST'])
def transcribe_audio():
    """Transcribe audio to text."""
    data = request.get_json() or {}
    audio_path = data.get('audio_path', '')
    language = data.get('language', ML_CONFIG['default_language'])
    
    try:
        result = MLFeatures.transcribe({'audio_path': audio_path, 'language': language})
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ml/face-detect', methods=['POST'])
def detect_faces():
    """Detect faces in image."""
    data = request.get_json() or {}
    image_path = data.get('image_path', '')
    
    try:
        result = MLFeatures.detect_faces({'image_path': image_path})
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ml/analyze-frame', methods=['POST'])
def analyze_frame():
    """Analyze video frame with AI."""
    data = request.get_json() or {}
    frame_path = data.get('frame_path', '')
    analysis_types = data.get('analysis_types', ['face_detect'])
    
    try:
        result = MLFeatures.analyze_frame({
            'frame_path': frame_path,
            'analysis_types': analysis_types
        })
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ml/generate-caption', methods=['POST'])
def generate_caption():
    """Generate captions from audio."""
    data = request.get_json() or {}
    audio_path = data.get('audio_path', '')
    duration = data.get('duration', 0)
    
    try:
        result = MLFeatures.generate_caption({
            'audio_path': audio_path,
            'duration': duration
        })
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ml/enhance-audio', methods=['POST'])
def enhance_audio():
    """Enhance audio quality."""
    data = request.get_json() or {}
    audio_path = data.get('audio_path', '')
    output_path = data.get('output_path', '')
    
    try:
        result = MLFeatures.enhance_audio({
            'audio_path': audio_path,
            'output_path': output_path
        })
        return jsonify(result)
    except Exception as e:
        return jsonify({'error': str(e)}), 500


