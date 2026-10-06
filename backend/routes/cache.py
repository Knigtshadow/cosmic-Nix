"""
Blueprint: cache
URL prefix: /api/cache
"""

from flask import Blueprint

bp = Blueprint("cache", __name__, url_prefix="/api/cache")

from flask import jsonify
from flask import request
import os
import time
from config import (
    BASE_DIR, CACHE_DIR_AIO, THUMBNAIL_CACHE_DIR, PROXY_CACHE_DIR, FRAME_CACHE_DIR
)

# ═══════════════════════════════════════════════════════════════════
# CACHE API ROUTES (Phase 12 - Performance)
# ═══════════════════════════════════════════════════════════════════

CACHE_DIR_AIO = os.path.join(BASE_DIR, 'cache')
THUMBNAIL_CACHE_DIR = os.path.join(CACHE_DIR_AIO, 'thumbnails')
PROXY_CACHE_DIR = os.path.join(CACHE_DIR_AIO, 'proxies')
FRAME_CACHE_DIR = os.path.join(CACHE_DIR_AIO, 'frames')

for _dir in [THUMBNAIL_CACHE_DIR, PROXY_CACHE_DIR, FRAME_CACHE_DIR]:
    os.makedirs(_dir, exist_ok=True)


@bp.route('/api/cache/init', methods=['POST'])
def cache_init():
    """Initialize cache directories."""
    return jsonify({'success': True, 'thumbnails': THUMBNAIL_CACHE_DIR, 'proxies': PROXY_CACHE_DIR, 'frames': FRAME_CACHE_DIR})


@bp.route('/api/cache/stats', methods=['GET'])
def cache_stats():
    """Get cache statistics."""
    def count_dir(path):
        if not os.path.exists(path):
            return []
        return [f for f in os.listdir(path) if os.path.isfile(os.path.join(path, f))]

    thumbs = count_dir(THUMBNAIL_CACHE_DIR)
    proxies = count_dir(PROXY_CACHE_DIR)
    frames = count_dir(FRAME_CACHE_DIR)

    total_size = 0
    for d in [THUMBNAIL_CACHE_DIR, PROXY_CACHE_DIR, FRAME_CACHE_DIR]:
        for f in os.listdir(d) if os.path.exists(d) else []:
            fp = os.path.join(d, f)
            if os.path.isfile(fp):
                total_size += os.path.getsize(fp)

    return jsonify({
        'success': True,
        'thumbnails': len(thumbs),
        'proxies': len(proxies),
        'frames': len(frames),
        'total_size': total_size,
    })


@bp.route('/api/cache/clear', methods=['POST'])
def cache_clear():
    """Clear frame memory cache (signals backend to reset)."""
    return jsonify({'success': True, 'message': 'Frame cache cleared'})


@bp.route('/api/cache/prune', methods=['POST'])
def cache_prune():
    """Prune old cache entries."""
    data = request.get_json() or {}
    max_age_ms = data.get('max_age_ms', 24 * 60 * 60 * 1000)
    max_age_sec = max_age_ms / 1000
    now = time.time()

    pruned = 0
    freed = 0

    for cache_dir in [THUMBNAIL_CACHE_DIR, PROXY_CACHE_DIR, FRAME_CACHE_DIR]:
        if not os.path.exists(cache_dir):
            continue
        for fname in os.listdir(cache_dir):
            fp = os.path.join(cache_dir, fname)
            if os.path.isfile(fp):
                age = now - os.path.getmtime(fp)
                if age > max_age_sec:
                    try:
                        freed += os.path.getsize(fp)
                        os.remove(fp)
                        pruned += 1
                    except OSError:
                        pass

    return jsonify({'success': True, 'pruned': pruned, 'freed': freed})


# ═══════════════════════════════════════════════════════════════════
# ═══════════════════════════════════════════════════════════════════
# AI LEARNING ROUTES (Phase 10 - AI Learning System)
# ═══════════════════════════════════════════════════════════════════

