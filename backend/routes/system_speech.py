"""
Blueprint: system_speech
URL prefix: (none)
"""

from flask import Blueprint

bp = Blueprint("system_speech", __name__)

from flask import jsonify
from flask import request

# ==================== SYSTEM 16: TESTING & QUALITY API ====================

@bp.route('/api/testing/run', methods=['POST'])
def run_quality_tests():
    """Run quality tests on a system."""
    data = request.get_json() or {}
    system_name = data.get('system', 'all')
    try:
        from system16_testing import TestRunner
        tf = TestRunner()
        result = tf.run_all()
        return jsonify({
            'success': True,
            'results': result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/testing/results', methods=['GET'])
def get_test_results():
    """Get test results."""
    data = request.get_json() or {}
    system_name = data.get('system', 'all')
    try:
        from system16_testing import TestingFramework
        tf = TestRunner()
        results = tf.get_results(system_name)
        return jsonify({
            'success': True,
            'results': results
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/testing/quality-score', methods=['GET'])
def get_quality_score():
    """Get overall quality score."""
    try:
        from system16_testing import TestRunner
        tf = TestRunner()
        score = tf.get_quality_metrics()
        return jsonify({
            'success': True,
            'quality_score': score
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/testing/benchmark', methods=['POST'])
def run_benchmark_test():
    """Run a benchmark test."""
    data = request.get_json() or {}
    test_name = data.get('test', 'render_speed')
    try:
        from system16_testing import TestRunner
        tf = TestRunner()
        result = tf.run_all()
        return jsonify({
            'success': True,
            'benchmark': {
                'total': result.total_tests,
                'passed': result.total_passed,
                'failed': result.total_failed,
                'pass_rate': f"{result.overall_pass_rate:.1%}"
            }
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 17: SPEECH API ====================

@bp.route('/api/speech/tts', methods=['POST'])
def text_to_speech():
    """Convert text to speech."""
    data = request.get_json() or {}
    text = data.get('text', '')
    voice = data.get('voice', 'David')
    output_path = data.get('output_path')
    speed = data.get('speed', 1.0)

    if not text:
        return jsonify({'error': 'text required'}), 400

    try:
        from system17_speech import SpeechEngine
        engine = SpeechEngine()
        engine.set_rate(int(150 * speed))
        if output_path:
            result = engine.speak_to_file(text, output_path)
            return jsonify({
                'success': True,
                'output': output_path,
                'result': result
            })
        else:
            audio_data = engine.speak_to_array(text)
            return jsonify({
                'success': True,
                'audio_size': len(audio_data) if audio_data else 0,
                'voice': voice
            })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/speech/tts/voices', methods=['GET'])
def list_tts_voices():
    """List available TTS voices."""
    try:
        from system17_speech import SpeechEngine
        engine = SpeechEngine()
        voices = engine.list_voices()
        return jsonify({
            'success': True,
            'voices': voices,
            'count': len(voices)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/speech/tts/synthesize-stream', methods=['POST'])
def synthesize_speech_stream():
    """Synthesize speech and return audio data."""
    data = request.get_json() or {}
    text = data.get('text', '')
    voice = data.get('voice', 'David')
    try:
        from system17_speech import SpeechEngine
        engine = SpeechEngine()
        audio_data = engine.synthesize(text, voice=voice)
        return jsonify({
            'success': True,
            'audio_size': len(audio_data) if audio_data else 0,
            'voice': voice
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/speech/stt', methods=['POST'])
def speech_to_text():
    """Convert speech to text."""
    data = request.get_json() or {}
    audio_path = data.get('audio_path', '')
    language = data.get('language', 'en-US')

    if not audio_path:
        return jsonify({'error': 'audio_path required'}), 400

    try:
        from system17_speech import SpeechEngine
        engine = SpeechEngine()
        import speech_recognition as sr
        r = sr.Recognizer()
        with sr.AudioFile(audio_path) as source:
            audio = r.record(source)
        try:
            text_result = r.recognize_sphinx(audio)
        except sr.UnknownValueError:
            text_result = '[Could not understand audio]'
        except sr.RequestError as e:
            text_result = f'[Recognition error: {e}]'
        return jsonify({
            'success': True,
            'result': text_result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/speech/stt/live', methods=['POST'])
def start_live_stt():
    """Start live speech-to-text (when microphone available)."""
    data = request.get_json() or {}
    language = data.get('language', 'en-US')
    try:
        from system17_speech import SpeechEngine
        engine = SpeechEngine()
        result = engine.start_live_stt(language)
        return jsonify({
            'success': True,
            'result': result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/speech/stt/stop', methods=['POST'])
def stop_live_stt():
    """Stop live speech-to-text."""
    try:
        from system17_speech import SpeechEngine
        engine = SpeechEngine()
        result = engine.stop_live_stt()
        return jsonify({
            'success': True,
            'result': result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 18: GPU ACCELERATION API ====================

@bp.route('/api/gpu/detect', methods=['GET'])
def detect_gpu():
    """Detect GPU hardware and capabilities."""
    try:
        from system18_gpu_acceleration import GPUAccelerator
        accel = GPUAccelerator()
        info = accel.detect_gpu()
        return jsonify({
            'success': True,
            'gpu_info': info
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/gpu/cuda/check', methods=['GET'])
def check_cuda():
    """Check CUDA availability."""
    try:
        from system18_gpu_acceleration import GPUAccelerator
        accel = GPUAccelerator()
        cuda = accel.check_cuda()
        return jsonify({
            'success': True,
            'cuda_available': cuda.get('available', False),
            'details': cuda
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/gpu/nvenc/check', methods=['GET'])
def check_nvenc():
    """Check NVENC availability."""
    try:
        from system18_gpu_acceleration import GPUAccelerator
        accel = GPUAccelerator()
        nvenc = accel.check_nvenc()
        return jsonify({
            'success': True,
            'nvenc_available': nvenc.get('available', False),
            'details': nvenc
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/gpu/nvdec/check', methods=['GET'])
def check_nvdec():
    """Check NVDEC availability."""
    try:
        from system18_gpu_acceleration import GPUAccelerator
        accel = GPUAccelerator()
        nvdec = accel.check_nvdec()
        return jsonify({
            'success': True,
            'nvdec_available': nvdec.get('available', False),
            'details': nvdec
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/gpu/memory/alloc', methods=['POST'])
def allocate_gpu_memory():
    """Allocate GPU memory for a task."""
    data = request.get_json() or {}
    size_mb = data.get('size_mb', 100)
    try:
        from system18_gpu_acceleration import GPUAccelerator
        accel = GPUAccelerator()
        result = accel.allocate_memory(size_mb)
        return jsonify({
            'success': True,
            'result': result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/gpu/effects/route', methods=['POST'])
def route_effect_gpu():
    """Route an effect to GPU processing."""
    data = request.get_json() or {}
    effect_name = data.get('effect_name')
    try:
        from system18_gpu_acceleration import GPUAccelerator
        accel = GPUAccelerator()
        result = accel.route_effect_to_gpu(effect_name)
        return jsonify({
            'success': True,
            'gpu_accelerated': result.get('gpu_accelerated', False),
            'message': result.get('message', 'Effect routed')
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/gpu/encode/config', methods=['GET'])
def get_nvenc_config():
    """Get NVENC encoder configuration."""
    try:
        from system18_gpu_acceleration import GPUAccelerator
        accel = GPUAccelerator()
        config = accel.get_nvenc_config()
        return jsonify({
            'success': True,
            'config': config
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/gpu/encode/config', methods=['PUT'])
def update_nvenc_config():
    """Update NVENC encoder configuration."""
    data = request.get_json() or {}
    try:
        from system18_gpu_acceleration import GPUAccelerator
        accel = GPUAccelerator()
        accel.update_nvenc_config(data)
        return jsonify({
            'success': True,
            'message': 'NVENC config updated'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 19: EFFECT PRESETS API ====================

@bp.route('/api/effect-presets', methods=['GET'])
def list_effect_presets():
    """Get all effect presets."""
    try:
        from system19_effect_presets import PresetLibrary
        mgr = PresetLibrary(str(BACKEND_DIR / "templates"))
        presets = mgr.get_all_presets()
        return jsonify({
            'success': True,
            'presets': presets,
            'count': len(presets)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/effect-presets/search', methods=['POST'])
def search_effect_presets():
    """Search effect presets."""
    data = request.get_json() or {}
    query = data.get('query', '')
    category = data.get('category')
    try:
        from system19_effect_presets import PresetLibrary
        mgr = PresetLibrary(str(BACKEND_DIR / "templates"))
        results = mgr.search_presets(query, category)
        return jsonify({
            'success': True,
            'results': results,
            'count': len(results)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/effect-presets/apply', methods=['POST'])
def apply_effect_preset():
    """Apply an effect preset."""
    data = request.get_json() or {}
    preset_name = data.get('preset')
    target_id = data.get('target_id')  # clip_id or effect_id
    target_type = data.get('target_type', 'clip')
    try:
        from system19_effect_presets import PresetLibrary
        mgr = PresetLibrary(str(BACKEND_DIR / "templates"))
        result = mgr.apply_preset(preset_name, target_id, target_type)
        return jsonify({
            'success': True,
            'result': result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/effect-presets/save', methods=['POST'])
def save_effect_preset():
    """Save current effect settings as a preset."""
    data = request.get_json() or {}
    name = data.get('name', 'New Preset')
    preset_data = data.get('preset_data', {})
    category = data.get('category', 'custom')
    try:
        from system19_effect_presets import PresetLibrary
        mgr = PresetLibrary(str(BACKEND_DIR / "templates"))
        preset_id = mgr.save_preset(name, preset_data, category)
        return jsonify({
            'success': True,
            'preset_id': preset_id,
            'message': f'Preset "{name}" saved'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/effect-presets/<int:preset_id>', methods=['DELETE'])
def delete_effect_preset(preset_id):
    """Delete an effect preset."""
    try:
        from system19_effect_presets import PresetLibrary
        mgr = PresetLibrary(str(BACKEND_DIR / "templates"))
        mgr.delete_preset(preset_id)
        return jsonify({'success': True, 'message': 'Preset deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/effect-presets/categories', methods=['GET'])
def list_preset_categories():
    """List preset categories."""
    try:
        from system19_effect_presets import PresetLibrary
        mgr = PresetLibrary(str(BACKEND_DIR / "templates"))
        categories = mgr.get_categories()
        return jsonify({
            'success': True,
            'categories': categories,
            'count': len(categories)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 20: PROJECT TEMPLATES API ====================

@bp.route('/api/project-templates', methods=['GET'])
def list_project_templates_api():
    """Get all project templates."""
    try:
        from system20_project_templates import ProjectTemplateManager
        mgr = ProjectTemplateManager(str(BACKEND_DIR / "templates"))
        templates = mgr.get_template_list()
        return jsonify({
            'success': True,
            'templates': templates,
            'count': len(templates)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project-templates/search', methods=['POST'])
def search_project_templates():
    """Search project templates."""
    data = request.get_json() or {}
    query = data.get('query', '')
    category = data.get('category')
    try:
        from system20_project_templates import ProjectTemplateManager
        mgr = ProjectTemplateManager(str(BACKEND_DIR / "templates"))
        results = mgr.search_presets(query, category)
        return jsonify({
            'success': True,
            'results': results,
            'count': len(results)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project-templates/create', methods=['POST'])
def create_project_template():
    """Create a project from a template."""
    data = request.get_json() or {}
    template_name = data.get('template')
    project_name = data.get('name', 'New Project')
    try:
        from system20_project_templates import ProjectTemplateManager
        mgr = ProjectTemplateManager(str(BACKEND_DIR / "templates"))
        result = mgr.create_from_template(template_name, project_name)
        return jsonify({
            'success': True,
            'result': result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project-templates/save', methods=['POST'])
def save_project_as_template():
    """Save a project as a template."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    name = data.get('name', 'New Template')
    category = data.get('category', 'custom')
    try:
        from system20_project_templates import ProjectTemplateManager
        mgr = ProjectTemplateManager(str(BACKEND_DIR / "templates"))
        template_id = mgr.save_custom_template(project_id, name, category)
        return jsonify({
            'success': True,
            'template_id': template_id,
            'message': f'Template "{name}" saved'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project-templates/<int:template_id>', methods=['DELETE'])
def delete_project_template(template_id):
    """Delete a project template."""
    try:
        from system20_project_templates import ProjectTemplateManager
        mgr = ProjectTemplateManager(str(BACKEND_DIR / "templates"))
        mgr.delete_custom_template(template_id)
        return jsonify({'success': True, 'message': 'Template deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


