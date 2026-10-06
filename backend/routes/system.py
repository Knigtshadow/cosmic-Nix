"""
Blueprint: system
URL prefix: (none)
"""

from flask import Blueprint

bp = Blueprint("system", __name__)

from flask import jsonify
from flask import request
import os
import subprocess
import time
from config import (
    AE_AVAILABLE, DEBUG, SERVER_HOST, SERVER_PORT
)
from state import (
    app, render_engine, ml_engine
)

@bp.route('/api/health', methods=['GET'])
def health_check():
    """Health check endpoint."""
    return jsonify({
        'status': 'healthy',
        'timestamp': time.time(),
        'version': '1.0.0',
        'server': 'Cosmic Nix Backend'
    })


@bp.route('/api/server/state', methods=['GET'])
def get_server_state():
    """Get complete server state including all registered routes and configs."""
    routes = []
    for rule in app.url_map.iter_rules():
        routes.append({
            'rule': rule.rule,
            'methods': list(rule.methods - {'HEAD', 'OPTIONS'}),
            'endpoint': rule.endpoint
        })
    
    return jsonify({
        'status': 'running',
        'routes': routes,
        'config': {
            'host': SERVER_HOST,
            'port': SERVER_PORT,
            'debug': DEBUG,
            'ai_available': ml_engine.is_available(),
            'ffmpeg_available': render_engine.ffmpeg_available,
            'ae_available': AE_AVAILABLE
        },
        'capabilities': [
            'video-import', 'timeline-editing', 'effects', 'ai-enhancement',
            'transcription', 'keyframe-animation', 'rendering', 'project-management'
        ]
    })


@bp.route('/api/version', methods=['GET'])
def get_version():
    """Get current server version and update availability."""
    return jsonify({
        'version': '1.0.0',
        'build': '2025.10.01',
        'frontend_url': '/static/index.html',
        'backend_url': '/api/version',
        'updates_available': {
            'frontend': False,
            'backend': False,
            'models': False
        },
        'last_update_check': time.time()
    })


@bp.route('/api/update/check', methods=['POST'])
def check_updates():
    """Check for available updates for frontend, backend, and models."""
    data = request.get_json() or {}
    component = data.get('component', 'all')
    current_version = data.get('current_version', '1.0.0')
    
    results = {}
    
    if component in ('all', 'frontend'):
        frontend_path = os.path.join(BACKEND_DIR, 'static', 'index.html')
        frontend_update = False
        
        try:
            if os.path.exists(frontend_path):
                file_stat = os.stat(frontend_path)
                file_hash = hashlib.md5(open(frontend_path, 'rb').read()).hexdigest()[:8]
                
                results['frontend'] = {
                    'available': frontend_update,
                    'current_version': current_version,
                    'latest_version': '1.0.0',
                    'file_info': {
                        'path': frontend_path,
                        'size': file_stat.st_size,
                        'modified': file_stat.st_mtime,
                        'hash': file_hash
                    }
                }
            else:
                results['frontend'] = {
                    'available': False,
                    'error': 'Frontend file not found'
                }
        except Exception as e:
            results['frontend'] = {'available': False, 'error': str(e)}
    
    if component in ('all', 'backend'):
        backend_path = os.path.join(BACKEND_DIR, 'server.py')
        backend_update = False
        
        try:
            if os.path.exists(backend_path):
                file_stat = os.stat(backend_path)
                file_hash = hashlib.md5(open(backend_path, 'rb').read()).hexdigest()[:8]
                
                results['backend'] = {
                    'available': backend_update,
                    'current_version': current_version,
                    'latest_version': '1.0.0',
                    'file_info': {
                        'path': backend_path,
                        'size': file_stat.st_size,
                        'modified': file_stat.st_mtime,
                        'hash': file_hash
                    }
                }
            else:
                results['backend'] = {
                    'available': False,
                    'error': 'Backend file not found'
                }
        except Exception as e:
            results['backend'] = {'available': False, 'error': str(e)}
    
    if component in ('all', 'models'):
        results['models'] = {
            'available': False,
            'current_models': list(ml_engine.models.keys()) if hasattr(ml_engine, 'models') else []
        }
    
    return jsonify({
        'success': True,
        'components': results,
        'timestamp': time.time()
    })


@bp.route('/api/update/frontend', methods=['POST'])
def update_frontend():
    """Update frontend files from the backend."""
    data = request.get_json() or {}
    source = data.get('source', 'local')
    version = data.get('version')
    
    frontend_dir = os.path.join(BACKEND_DIR, 'static')
    frontend_file = os.path.join(frontend_dir, 'index.html')
    
    try:
        if source == 'local':
            sync_script = os.path.join(os.path.dirname(BACKEND_DIR), 'sync_design.py')
            
            if os.path.exists(sync_script):
                result = subprocess.run(
                    ['python', sync_script],
                    capture_output=True,
                    text=True,
                    timeout=60
                )
                
                if result.returncode == 0:
                    return jsonify({
                        'success': True,
                        'message': 'Frontend updated successfully',
                        'method': 'sync_script',
                        'output': result.stdout[:200]
                    })
                else:
                    return jsonify({
                        'success': False,
                        'error': result.stderr[:200],
                        'method': 'sync_script'
                    }), 500
        
        return jsonify({
            'current_path': frontend_file,
            'current_version': version or '1.0.0',
            'last_modified': os.path.getmtime(frontend_file) if os.path.exists(frontend_file) else None
        })
        
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500


@bp.route('/api/update/backend', methods=['POST'])
def update_backend():
    """Handle backend updates."""
    data = request.get_json() or {}
    action = data.get('action', 'status')
    
    if action == 'status':
        backend_file = os.path.join(BACKEND_DIR, 'server.py')
        file_stat = os.stat(backend_file) if os.path.exists(backend_file) else None
        
        return jsonify({
            'status': 'running',
            'file': backend_file,
            'last_modified': file_stat.st_mtime if file_stat else None,
            'pid': os.getpid()
        })
    
    return jsonify({
        'success': False,
        'message': 'Backend updates require server restart. Download new codebase and restart manually.'
    })


@bp.route('/api/sync/frontend', methods=['POST'])
def sync_frontend():
    """Sync frontend files synchronously."""
    try:
        sync_script = os.path.join(os.path.dirname(BACKEND_DIR), 'sync_design.py')
        
        if not os.path.exists(sync_script):
            return jsonify({
                'success': False,
                'error': 'sync_design.py not found at project root'
            }), 404
        
        result = subprocess.run(
            ['python', sync_script],
            capture_output=True,
            text=True,
            timeout=60,
            cwd=os.path.dirname(BACKEND_DIR)
        )
        
        return jsonify({
            'success': result.returncode == 0,
            'output': result.stdout.strip(),
            'error': result.stderr.strip() if result.returncode != 0 else None,
            'command': 'python sync_design.py',
            'cwd': os.path.dirname(BACKEND_DIR)
        })
        
    except subprocess.TimeoutExpired:
        return jsonify({
            'success': False,
            'error': 'Sync timed out after 60 seconds'
        }), 500
    except Exception as e:
        return jsonify({
            'success': False,
            'error': str(e)
        }), 500


# ═══════════════════════════════════════════════════════════════════
