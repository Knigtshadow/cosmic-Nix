"""
Blueprint: system_learning
URL prefix: (none)
"""

from flask import Blueprint

bp = Blueprint("system_learning", __name__)

from flask import jsonify
from flask import request

# ==================== SYSTEM 21: KNOWLEDGE GRAPH API ====================

@bp.route('/api/learning/knowledge-graph', methods=['GET'])
def get_knowledge_graph():
    """Get or create a knowledge graph for a project."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    
    try:
        from system21_knowledge_graph import get_knowledge_graph as get_kg
        graph = get_kg(project_id)
        return jsonify({
            'success': True,
            'graph': graph.to_dict(),
            'stats': graph.get_stats()
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/knowledge-graph/entities', methods=['GET'])
def get_knowledge_entities():
    """Get entities from knowledge graph."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    entity_type = data.get('type')
    
    try:
        from system21_knowledge_graph import get_knowledge_graph as get_kg
        graph = get_kg(project_id)
        
        if entity_type:
            entities = graph.get_entities_by_type(entity_type)
        else:
            entities = list(graph.entities.values())
        
        return jsonify({
            'success': True,
            'entities': [e.to_dict() for e in entities],
            'count': len(entities)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/knowledge-graph/scenes', methods=['GET'])
def get_knowledge_scenes():
    """Get scenes from knowledge graph."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    scene_type = data.get('type')
    
    try:
        from system21_knowledge_graph import get_knowledge_graph as get_kg
        graph = get_kg(project_id)
        
        if scene_type:
            scenes = graph.get_scenes_by_type(scene_type)
        else:
            scenes = graph.scenes
        
        return jsonify({
            'success': True,
            'scenes': [s.to_dict() for s in scenes],
            'count': len(scenes)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/knowledge-graph/parse-transcript', methods=['POST'])
def parse_transcript_to_graph():
    """Parse transcript and add to knowledge graph."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    transcript = data.get('transcript', '')
    timestamps = data.get('timestamps', [])
    
    try:
        from system21_knowledge_graph import get_knowledge_graph as get_kg
        graph = get_kg(project_id)
        
        results = graph.parse_transcript(transcript, timestamps)
        
        return jsonify({
            'success': True,
            'results': results,
            'message': 'Transcript parsed and added to knowledge graph'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/knowledge-graph/save', methods=['POST'])
def save_knowledge_graph():
    """Save knowledge graph to file."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    path = data.get('path')
    
    try:
        from system21_knowledge_graph import get_knowledge_graph as get_kg
        graph = get_kg(project_id)
        
        if path:
            result = graph.save(path)
        else:
            result = graph.save()
        
        return jsonify({
            'success': True,
            'message': 'Knowledge graph saved',
            'path': path or f'knowledge_graphs/{project_id}.json'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/knowledge-graph/load', methods=['POST'])
def load_knowledge_graph():
    """Load knowledge graph from file."""
    data = request.get_json() or {}
    path = data.get('path')
    project_id = data.get('project_id', 'default')
    
    if not path:
        return jsonify({'error': 'path required'}), 400
    
    try:
        from system21_knowledge_graph import KnowledgeGraph, get_knowledge_graph as get_kg
        loaded = KnowledgeGraph.load(path)
        
        if loaded:
            # Store in global cache
            from system21_knowledge_graph import _knowledge_graphs
            _knowledge_graphs[project_id] = loaded
            
            return jsonify({
                'success': True,
                'graph': loaded.to_dict(),
                'stats': loaded.get_stats(),
                'message': f'Loaded knowledge graph from {path}'
            })
        return jsonify({'error': 'Failed to load knowledge graph'}), 500
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 22: PATTERN RECOGNITION API ====================

@bp.route('/api/learning/patterns/analyze', methods=['POST'])
def analyze_edit_patterns():
    """Analyze edit patterns from cut events."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    cuts = data.get('cuts', [])
    total_duration = data.get('total_duration', 0)
    
    try:
        from system22_pattern_recognition import get_pattern_engine
        engine = get_pattern_engine()
        
        patterns = engine.analyze_cuts(
            [__import__('system22_pattern_recognition').CutEvent(**c) for c in cuts],
            total_duration
        )
        
        return jsonify({
            'success': True,
            'patterns': [p.to_dict() for p in patterns],
            'count': len(patterns)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/patterns/style-signature', methods=['POST'])
def build_style_signature():
    """Build style signature from project data."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    clips = data.get('clips', [])
    cuts = data.get('cuts', [])
    
    try:
        from system22_pattern_recognition import get_pattern_engine
        engine = get_pattern_engine()
        
        signature = engine.build_style_signature(
            project_id,
            clips,
            cuts=[__import__('system22_pattern_recognition').CutEvent(**c) for c in cuts] if cuts else None
        )
        
        return jsonify({
            'success': True,
            'signature': signature.to_dict()
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/patterns/similar', methods=['GET'])
def find_similar_styles():
    """Find projects with similar style signatures."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    limit = data.get('limit', 3)
    
    try:
        from system22_pattern_recognition import get_pattern_engine
        engine = get_pattern_engine()
        
        similar = engine.get_similar_styles(project_id, limit)
        
        return jsonify({
            'success': True,
            'similar_projects': similar
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/patterns/learn-reference', methods=['POST'])
def learn_from_reference():
    """Learn editing style from reference data."""
    data = request.get_json() or {}
    reference_clips = data.get('clips', [])
    reference_cuts = data.get('cuts', [])
    
    try:
        from system22_pattern_recognition import get_pattern_engine
        engine = get_pattern_engine()
        
        template = engine.learn_from_reference(
            reference_clips,
            cuts=[__import__('system22_pattern_recognition').CutEvent(**c) for c in reference_cuts] if reference_cuts else None
        )
        
        return jsonify({
            'success': True,
            'template': template
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 23: TREND ANALYSIS API ====================

@bp.route('/api/learning/trends', methods=['GET'])
def get_trends():
    """Get trending items."""
    data = request.get_json() or {}
    trend_type = data.get('type')
    category = data.get('category')
    limit = data.get('limit', 10)
    
    try:
        from system23_trend_analysis import get_trend_engine
        engine = get_trend_engine()
        
        if trend_type:
            trends = engine.get_trends_by_type(trend_type)
        elif category:
            trends = engine.get_trends_by_category(category)
        else:
            trends = engine.get_top_trends(limit)
        
        return jsonify({
            'success': True,
            'trends': [t.to_dict() for t in trends],
            'count': len(trends)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/trends/search', methods=['POST'])
def search_trends():
    """Search trends by query."""
    data = request.get_json() or {}
    query = data.get('query', '')
    limit = data.get('limit', 10)
    
    try:
        from system23_trend_analysis import get_trend_engine
        engine = get_trend_engine()
        
        trends = engine.search_trends(query, limit)
        
        return jsonify({
            'success': True,
            'trends': [t.to_dict() for t in trends],
            'count': len(trends)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/trends/recommendations', methods=['GET'])
def get_trend_recommendations():
    """Get trend-based recommendations."""
    data = request.get_json() or {}
    video_type = data.get('video_type', 'general')
    target_platform = data.get('target_platform', 'youtube')
    
    try:
        from system23_trend_analysis import get_trend_engine
        engine = get_trend_engine()
        
        recs = engine.get_recommendations(video_type, target_platform)
        
        return jsonify({
            'success': True,
            'recommendations': [r.to_dict() for r in recs],
            'count': len(recs)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/trends/health', methods=['GET'])
def analyze_trend_health():
    """Analyze overall trend health."""
    try:
        from system23_trend_analysis import get_trend_engine
        engine = get_trend_engine()
        
        health = engine.analyze_trend_health()
        
        return jsonify({
            'success': True,
            'health': health
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 24: EDIT SUGGESTIONS API ====================

@bp.route('/api/learning/suggestions/generate', methods=['POST'])
def generate_edit_suggestions():
    """Generate edit suggestions for a project."""
    data = request.get_json() or {}
    project_id = data.get('project_id', 'default')
    transcript = data.get('transcript', '')
    timestamps = data.get('timestamps', [])
    clips = data.get('clips', [])
    total_duration = data.get('total_duration', 0)
    video_type = data.get('video_type', 'general')
    
    try:
        from system24_suggestion_engine import get_suggestion_engine
        engine = get_suggestion_engine()
        
        all_batches = engine.generate_all_suggestions(
            transcript=transcript,
            timestamps=timestamps,
            clips=clips,
            total_duration=total_duration,
            video_type=video_type
        )
        
        return jsonify({
            'success': True,
            'batches': {bid: b.to_dict() for bid, b in all_batches.items()},
            'total_suggestions': sum(len(b.suggestions) for b in all_batches.values())
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/suggestions/pending', methods=['GET'])
def get_pending_suggestions():
    """Get all pending suggestions."""
    try:
        from system24_suggestion_engine import get_suggestion_engine
        engine = get_suggestion_engine()
        
        pending = engine.get_pending_suggestions()
        
        return jsonify({
            'success': True,
            'suggestions': [s.to_dict() for s in pending],
            'count': len(pending)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/suggestions/stats', methods=['GET'])
def get_suggestion_stats():
    """Get suggestion statistics."""
    try:
        from system24_suggestion_engine import get_suggestion_engine
        engine = get_suggestion_engine()
        
        stats = engine.get_suggestion_stats()
        
        return jsonify({
            'success': True,
            'stats': stats
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/suggestions/<suggestion_id>/accept', methods=['POST'])
def accept_suggestion(suggestion_id):
    """Accept a suggestion."""
    try:
        from system24_suggestion_engine import get_suggestion_engine
        engine = get_suggestion_engine()
        
        success = engine.accept_suggestion(suggestion_id)
        
        return jsonify({
            'success': success,
            'message': 'Suggestion accepted' if success else 'Failed to accept'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/suggestions/<suggestion_id>/reject', methods=['POST'])
def reject_suggestion(suggestion_id):
    """Reject a suggestion."""
    try:
        from system24_suggestion_engine import get_suggestion_engine
        engine = get_suggestion_engine()
        
        success = engine.reject_suggestion(suggestion_id)
        
        return jsonify({
            'success': success,
            'message': 'Suggestion rejected' if success else 'Failed to reject'
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ==================== SYSTEM 25: SELF-IMPROVEMENT API ====================

@bp.route('/api/learning/feedback/record', methods=['POST'])
def record_user_feedback():
    """Record user feedback on a suggestion."""
    data = request.get_json() or {}
    suggestion_id = data.get('suggestion_id', '')
    feedback_type = data.get('feedback_type', 'accepted')
    feedback_text = data.get('feedback_text', '')
    context = data.get('context', {})
    
    try:
        from system25_self_improvement import get_learning_engine
        engine = get_learning_engine()
        
        feedback = engine.record_feedback(
            suggestion_id,
            feedback_type,
            feedback_text,
            context
        )
        
        return jsonify({
            'success': True,
            'feedback': feedback.to_dict()
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/preferences', methods=['GET'])
def get_preferences():
    """Get learned preferences."""
    data = request.get_json() or {}
    pref_type = data.get('type')
    category = data.get('category')
    
    try:
        from system25_self_improvement import get_learning_engine
        engine = get_learning_engine()
        
        if pref_type:
            prefs = engine.get_preferences_by_type(pref_type)
        elif category:
            prefs = engine.get_preferences_by_category(category)
        else:
            prefs = list(engine.preferences.values())
        
        return jsonify({
            'success': True,
            'preferences': [p.to_dict() for p in prefs],
            'count': len(prefs)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/preferences/summary', methods=['GET'])
def get_preference_summary():
    """Get preference summary."""
    try:
        from system25_self_improvement import get_learning_engine
        engine = get_learning_engine()
        
        summary = engine.get_preference_summary()
        
        return jsonify({
            'success': True,
            'summary': summary
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/personalized-recs', methods=['GET'])
def get_personalized_recommendations():
    """Get personalized recommendations based on learned preferences."""
    data = request.get_json() or {}
    context = data.get('context', {})
    
    try:
        from system25_self_improvement import get_learning_engine
        engine = get_learning_engine()
        
        recs = engine.get_personalized_recommendations(context)
        
        return jsonify({
            'success': True,
            'recommendations': recs,
            'count': len(recs)
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/metrics', methods=['GET'])
def get_learning_metrics():
    """Get learning metrics."""
    try:
        from system25_self_improvement import get_learning_engine
        engine = get_learning_engine()
        
        metrics = engine.get_metrics()
        feedback_analysis = engine.analyze_feedback_patterns()
        
        return jsonify({
            'success': True,
            'metrics': metrics.to_dict(),
            'feedback_analysis': feedback_analysis
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


@bp.route('/api/learning/feedback/analyze', methods=['GET'])
def analyze_feedback():
    """Analyze feedback patterns."""
    try:
        from system25_self_improvement import get_learning_engine
        engine = get_learning_engine()
        
        analysis = engine.analyze_feedback_patterns()
        
        return jsonify({
            'success': True,
            'analysis': analysis
        })
    except Exception as e:
        return jsonify({'error': str(e)}), 500


# ═══════════════════════════════════════════════════════════════════
# AI ROUTES (Phase 11)
# ═══════════════════════════════════════════════════════════════════

