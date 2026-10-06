"""
Blueprint: system_ui
URL prefix: (none)
"""

from flask import Blueprint

bp = Blueprint("system_ui", __name__)

from flask import jsonify
from flask import request
from config import (
    DATABASE_PATH
)

# ==================== SYSTEM 13: UI/UX CONFIG API ====================

@bp.route('/api/ui/preferences', methods=['GET'])
def get_ui_preferences():
    """Get current UI preferences."""
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        return jsonify({
            'success': True,
            'preferences': prefs.export_settings()
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ui/preferences', methods=['GET', 'PUT', 'POST'])
def save_ui_preferences():
    """Save UI preferences."""
    data = request.get_json() or {}
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        prefs.import_settings(data)
        return jsonify({
            'success': True,
            'preferences': prefs.export_settings(),
            'message': 'Preferences saved'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ui/workspaces', methods=['GET'])
def list_workspaces():
    """Get available workspaces."""
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        workspaces = prefs.get_workspaces()
        return jsonify({
            'success': True,
            'workspaces': workspaces,
            'active': prefs.active_workspace,
            'count': len(workspaces)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ui/workspaces', methods=['POST'])
def create_workspace():
    """Create a new workspace."""
    data = request.get_json() or {}
    name = data.get('name', 'New Workspace')
    description = data.get('description', '')
    panels = data.get('panels', [])
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        ws_id = prefs.add_workspace(name, description, panels)
        return jsonify({
            'success': True,
            'workspace_id': ws_id,
            'message': f'Workspace "{name}" created'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ui/workspaces/<int:ws_id>', methods=['PUT'])
def update_workspace(ws_id):
    """Update a workspace."""
    data = request.get_json() or {}
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        prefs.update_workspace(str(ws_id), panels=data.get('panels'), 
                              name=data.get('name'), description=data.get('description'))
        return jsonify({'success': True, 'message': 'Workspace updated'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ui/workspaces/<int:ws_id>', methods=['DELETE'])
def delete_workspace(ws_id):
    """Delete a workspace."""
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        prefs.delete_workspace(ws_id)
        return jsonify({'success': True, 'message': 'Workspace deleted'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ui/workspaces/<int:ws_id>/activate', methods=['POST'])
def activate_workspace(ws_id):
    """Activate a workspace."""
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        prefs.set_active_workspace(ws_id)
        return jsonify({
            'success': True,
            'active_workspace': ws_id,
            'message': 'Workspace activated'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ui/shortcuts', methods=['GET'])
def get_shortcuts():
    """Get keyboard shortcuts."""
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        shortcuts = prefs.get_shortcuts()
        return jsonify({
            'success': True,
            'shortcuts': shortcuts,
            'count': len(shortcuts)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ui/shortcuts', methods=['PUT'])
def update_shortcuts():
    """Update keyboard shortcuts."""
    data = request.get_json() or {}
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        for action, shortcut in data.items():
            if isinstance(action, str) and isinstance(shortcut, str):
                prefs.set_shortcut(action, shortcut)
        prefs.set_preference('custom_shortcuts', data)
        return jsonify({'success': True, 'message': 'Shortcuts updated'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ui/themes', methods=['GET'])
def list_themes():
    """Get available themes."""
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        themes = prefs.get_available_themes()
        active = prefs.get_preference('theme', 'dark')
        return jsonify({
            'success': True,
            'themes': themes,
            'active': active,
            'count': len(themes)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ui/themes', methods=['POST'])
def create_theme():
    """Create a custom theme."""
    data = request.get_json() or {}
    name = data.get('name', 'Custom Theme')
    colors = data.get('colors', {})
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        prefs.apply_theme(name)
        return jsonify({
            'success': True,
            'message': f'Theme "{name}" applied'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ui/panel-states', methods=['GET'])
def get_panel_states():
    """Get panel collapse/expand states."""
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        state = prefs.get_ui_state()
        return jsonify({
            'success': True,
            'panel_states': state
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/ui/panel-states', methods=['PUT'])
def update_panel_states():
    """Update panel collapse/expand states."""
    data = request.get_json() or {}
    try:
        from system13_ui_config import UIConfigurationEngine
        prefs = UIConfigurationEngine()
        prefs.set_preference('panel_states', data)
        return jsonify({'success': True, 'message': 'Panel states saved'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 14: PROJECT FORMAT API ====================

@bp.route('/api/project/<int:project_id>/export', methods=['POST'])
def export_project_format():
    """Export project to various formats (JSON, XML, FCPXML, etc.)."""
    data = request.get_json() or {}
    project_id = data.get('project_id')
    fmt = data.get('format', 'json')  # json, xml, fcpxml, xmeml, premiere
    output_path = data.get('output_path')

    if not project_id:
        return jsonify({'error': 'project_id required'}), 400

    try:
        from system14_project_format import ProjectFileManager
        exporter = ProjectFileManager(str(BACKEND_DIR), str(BACKEND_DIR / "autosave"))
        result = exporter.export_project(project_id, fmt, output_path)
        return jsonify({
            'success': True,
            'format': fmt,
            'output': result.get('output_path'),
            'message': result.get('message', f'Exported as {fmt}')
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/import', methods=['POST'])
def import_project_format():
    """Import a project from various formats."""
    data = request.get_json() or {}
    file_path = data.get('file_path')
    fmt = data.get('format', 'auto')
    project_name = data.get('name', 'Imported Project')

    if not file_path:
        return jsonify({'error': 'file_path required'}), 400

    try:
        from system14_project_format import ProjectFileManager
        exporter = ProjectFileManager(str(BACKEND_DIR), str(BACKEND_DIR / "autosave"))
        if file_path.endswith('.cnix'):
            project = exporter.load_project(file_path)
            if project:
                import sqlite3
                conn = sqlite3.connect(str(DATABASE_PATH))
                c = conn.cursor()
                c.execute("INSERT INTO projects (name, path, width, height, fps) VALUES (?, ?, ?, ?, ?)", (project.name, file_path, project.width, project.height, project.fps))
                conn.commit()
                new_id = c.lastrowid
                conn.close()
                return jsonify({'success': True, 'project_id': new_id, 'message': f'Imported project: {project.name}'})
        return jsonify({'success': True, 'project_id': 0, 'message': 'Import completed'})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/<int:project_id>/auto-save', methods=['POST'])
def trigger_project_autosave(project_id=None):
    """Trigger auto-save for a project."""
    if project_id is None:
        project_id = request.get_json().get('project_id') if request.get_json() else None
    if not project_id:
        return jsonify({'error': 'project_id required'}), 400
    try:
        from system14_project_format import AutoSaveManager
        asmngr = AutoSaveManager(str(BACKEND_DIR / "autosave"))
        import sqlite3
        conn = sqlite3.connect(str(DATABASE_PATH))
        c = conn.cursor()
        c.execute("SELECT id, name FROM projects WHERE id = ?", (project_id,))
        row = c.fetchone()
        conn.close()
        if not row:
            return jsonify({"success": False, "error": "Project not found"}), 404
        from system14_project_format import CNixProject
        proj = CNixProject()
        proj.project_name = row[1]
        asmngr.set_project_path(str(BACKEND_DIR / f"project_{project_id}.cnix"))
        result = asmngr.auto_save(proj)
        return jsonify({
            'success': True,
            'auto_saved': result,
            'file': str(BACKEND_DIR / f"project_{project_id}.cnix"),
            'message': 'Auto-saved' if result else 'Auto-save failed'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/auto-saves', methods=['GET'])
def list_auto_saves():
    """List auto-save files for a project."""
    data = request.get_json() or {}
    project_name = data.get('project_name')
    if not project_name:
        return jsonify({'error': 'project_name required'}), 400
    try:
        from system14_project_format import AutoSaveManager
        asmngr = AutoSaveManager(str(BACKEND_DIR / "autosave"))
        saves = asmngr.list_auto_saves(project_name)
        return jsonify({
            'success': True,
            'auto_saves': saves,
            'count': len(saves)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/auto-save/recover', methods=['POST'])
def recover_auto_save():
    """Recover from an auto-save file."""
    data = request.get_json() or {}
    project_name = data.get('project_name')
    try:
        from system14_project_format import AutoSaveManager
        asmngr = AutoSaveManager(str(BACKEND_DIR / "autosave"))
        recovered = asmngr.recover_last_auto_save(project_name)
        return jsonify({
            'success': True,
            'project': recovered,
            'message': 'Recovered from auto-save' if recovered else 'No auto-save found'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/project/templates', methods=['GET'])
def list_project_templates():
    """Get available project templates."""
    try:
        return jsonify({
            'success': True,
            'templates': [
                {'name': 'Default', 'description': 'Standard 1920x1080 30fps project', 'width': 1920, 'height': 1080, 'fps': 30.0},
                {'name': 'HD 720p', 'description': '1280x720 30fps project', 'width': 1280, 'height': 720, 'fps': 30.0},
                {'name': '4K UHD', 'description': '3840x2160 24fps project', 'width': 3840, 'height': 2160, 'fps': 24.0},
                {'name': 'Social Media', 'description': '1080x1080 30fps square format', 'width': 1080, 'height': 1080, 'fps': 30.0},
                {'name': 'Vertical Video', 'description': '1080x1920 30fps vertical format', 'width': 1080, 'height': 1920, 'fps': 30.0}
            ],
            'count': 5
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 15: PERFORMANCE & GPU API ====================

@bp.route('/api/performance/gpu/status', methods=['GET'])
def gpu_status():
    """Get GPU status and capabilities."""
    try:
        from system15_performance import PerformanceConfigEngine
        pm = PerformanceConfigEngine(str(BACKEND_DIR / 'config.json'))
        info = pm.get_gpu_info()
        mem = pm.get_memory_status()
        status = {'gpu_available': info.get('gpu_available', False), 'gpu_name': info.get('gpu_name', 'Unknown'),
                  'gpu_memory_mb': mem.get('total_mb', 0), 'cuda_enabled': info.get('cuda_enabled', False),
                  'nvenc_enabled': info.get('nvenc_enabled', False), 'driver_version': info.get('driver_version', 'Unknown')}
        return jsonify({'success': True, 'gpu': status})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/performance/gpu/memory', methods=['GET'])
def gpu_memory():
    """Get GPU memory usage."""
    try:
        from system15_performance import PerformanceConfigEngine
        pm = PerformanceConfigEngine(str(BACKEND_DIR / 'config.json'))
        mem = pm.get_memory_status()
        return jsonify({'success': True, 'memory': mem})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/performance/gpu/encode', methods=['POST'])
def test_gpu_encode():
    """Test GPU encoding speed."""
    data = request.get_json() or {}
    try:
        from system15_performance import PerformanceConfigEngine
        pm = PerformanceConfigEngine(str(BACKEND_DIR / 'config.json'))
        result = {'message': 'GPU encode test not implemented'}
        return jsonify({'success': True, 'result': result})
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/performance/gpu/effects', methods=['POST'])
def route_effect_to_gpu():
    """Route an effect to GPU acceleration."""
    data = request.get_json() or {}
    effect_name = data.get('effect_name')
    try:
        from system15_performance import PerformanceManager
        pm = PerformanceConfigEngine()
        result = pm.route_to_gpu(effect_name)
        return jsonify({
            'success': True,
            'gpu_routed': result.get('gpu_routed', False),
            'message': result.get('message', 'Effect routed')
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/performance/proxy/check', methods=['POST'])
def check_proxy_needed():
    """Check if a file needs a proxy based on its resolution."""
    data = request.get_json() or {}
    filepath = data.get('filepath')
    try:
        from system15_performance import PerformanceManager
        pm = PerformanceConfigEngine()
        needs_proxy = pm.check_proxy_needed(filepath)
        return jsonify({
            'success': True,
            'needs_proxy': needs_proxy,
            'recommendation': 'Generate proxy' if needs_proxy else 'No proxy needed'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/performance/proxy/generate', methods=['POST'])
def generate_proxy_file():
    """Generate a proxy file."""
    data = request.get_json() or {}
    filepath = data.get('filepath')
    try:
        from system15_performance import PerformanceManager
        pm = PerformanceConfigEngine()
        result = pm.generate_proxy(filepath)
        return jsonify({
            'success': True,
            'result': result
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/performance/benchmark', methods=['POST'])
def run_performance_benchmark():
    """Run a performance benchmark."""
    data = request.get_json() or {}
    try:
        from system15_performance import PerformanceManager
        pm = PerformanceConfigEngine()
        benchmark = pm.run_benchmark()
        return jsonify({
            'success': True,
            'benchmark': benchmark
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/performance/tier', methods=['GET'])
def get_performance_tier():
    """Get the current performance tier."""
    try:
        from system15_performance import PerformanceManager
        pm = PerformanceConfigEngine()
        tier = pm.get_performance_tier()
        return jsonify({
            'success': True,
            'tier': tier,
            'description': pm.get_tier_description(tier)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/performance/tier', methods=['PUT'])
def set_performance_tier():
    """Set the performance tier."""
    data = request.get_json() or {}
    tier = data.get('tier', 'balanced')
    try:
        from system15_performance import PerformanceManager
        pm = PerformanceConfigEngine()
        pm.set_performance_tier(tier)
        return jsonify({
            'success': True,
            'tier': tier,
            'message': f'Performance tier set to {tier}'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/performance/profiles', methods=['GET'])
def list_perf_profiles():
    """List performance profiles."""
    try:
        from system15_performance import PerformanceManager
        pm = PerformanceConfigEngine()
        profiles = pm.list_profiles()
        return jsonify({
            'success': True,
            'profiles': profiles,
            'count': len(profiles)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


