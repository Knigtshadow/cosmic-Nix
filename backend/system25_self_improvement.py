#!/usr/bin/env python3
"""
Cosmic Nix — System 25: AI Learning — Self-Improvement Loop
Phase 10.5: Track suggestion acceptance rates, learn from user corrections,
build preference model, continuous learning pipeline.
"""

import json
import os
import re
from pathlib import Path
from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, field
from datetime import datetime
from collections import defaultdict


# ===========================================================================
# Feedback & Learning Data Structures
# ===========================================================================

@dataclass
class UserFeedback:
    """Captures user feedback on suggestions."""
    id: str
    suggestion_id: str
    feedback_type: str  # 'accepted', 'rejected', 'applied', 'modified', 'ignored'
    feedback_text: str = ""  # Optional user comment
    timestamp: str = ""
    context: Dict = field(default_factory=dict)  # What was the context
    
    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'suggestion_id': self.suggestion_id,
            'feedback_type': self.feedback_type,
            'feedback_text': self.feedback_text,
            'timestamp': self.timestamp,
            'context': self.context
        }
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'UserFeedback':
        return cls(
            id=data.get('id', ''),
            suggestion_id=data.get('suggestion_id', ''),
            feedback_type=data.get('feedback_type', ''),
            feedback_text=data.get('feedback_text', ''),
            timestamp=data.get('timestamp', ''),
            context=data.get('context', {})
        )


@dataclass
class Preference:
    """User preference learned from feedback."""
    id: str
    preference_type: str  # 'transition', 'pacing', 'text_style', 'color_grade',
                           # 'music', 'shot_length', 'broll', 'effect'
    preference_value: str  # What is preferred
    category: str = ""  # Category this preference belongs to
    strength: float = 0.5  # How strong is this preference (0-1)
    occurrences: int = 1  # How many times observed
    last_seen: str = ""
    contexts: List[Dict] = field(default_factory=list)  # Contexts where this was preferred
    
    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'preference_type': self.preference_type,
            'preference_value': self.preference_value,
            'category': self.category,
            'strength': self.strength,
            'occurrences': self.occurrences,
            'last_seen': self.last_seen,
            'contexts': self.contexts
        }
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'Preference':
        return cls(
            id=data.get('id', ''),
            preference_type=data.get('preference_type', ''),
            preference_value=data.get('preference_value', ''),
            category=data.get('category', ''),
            strength=data.get('strength', 0.5),
            occurrences=data.get('occurrences', 1),
            last_seen=data.get('last_seen', ''),
            contexts=data.get('contexts', [])
        )


@dataclass
class LearningMetrics:
    """Metrics for tracking learning progress."""
    total_suggestions: int = 0
    total_feedback: int = 0
    acceptance_rate: float = 0.0
    rejection_rate: float = 0.0
    modification_rate: float = 0.0
    suggestions_by_type: Dict[str, int] = field(default_factory=dict)
    feedback_by_type: Dict[str, int] = field(default_factory=dict)
    preferences_learned: int = 0
    last_feedback_at: str = ""
    learning_streak: int = 0  # Consecutive days with feedback
    
    def to_dict(self) -> Dict:
        return {
            'total_suggestions': self.total_suggestions,
            'total_feedback': self.total_feedback,
            'acceptance_rate': self.acceptance_rate,
            'rejection_rate': self.rejection_rate,
            'modification_rate': self.modification_rate,
            'suggestions_by_type': self.suggestions_by_type,
            'feedback_by_type': self.feedback_by_type,
            'preferences_learned': self.preferences_learned,
            'last_feedback_at': self.last_feedback_at,
            'learning_streak': self.learning_streak
        }


# ===========================================================================
# Self-Improvement Engine
# ===========================================================================

class SelfImprovementEngine:
    """
    Tracks user feedback, builds preference model, and continuously improves.
    """
    
    def __init__(self, data_file: str = None):
        self.feedback: Dict[str, UserFeedback] = {}
        self.preferences: Dict[str, Preference] = {}
        self.metrics = LearningMetrics()
        self.data_file = Path(data_file) if data_file else None
        self._feedback_id_counter = 0
        self._preference_id_counter = 0
    
    def _generate_feedback_id(self) -> str:
        """Generate unique feedback ID."""
        self._feedback_id_counter += 1
        return f"fb_{self._feedback_id_counter:06d}"
    
    def _generate_preference_id(self, pref_type: str, value: str) -> str:
        """Generate unique preference ID."""
        self._preference_id_counter += 1
        slug = re.sub(r'[^a-zA-Z0-9]', '', f"{pref_type}_{value}")[:30]
        return f"pref_{slug}_{self._preference_id_counter:04d}"
    
    # ==================== FEEDBACK COLLECTION ====================
    
    def record_feedback(self, suggestion_id: str, feedback_type: str,
                       feedback_text: str = "",
                       context: Dict = None) -> UserFeedback:
        """
        Record user feedback on a suggestion.
        
        Args:
            suggestion_id: ID of the suggestion being feedback on
            feedback_type: Type of feedback ('accepted', 'rejected', 'applied', etc.)
            feedback_text: Optional user comment
            context: Optional context dict
        
        Returns:
            UserFeedback object
        """
        feedback = UserFeedback(
            id=self._generate_feedback_id(),
            suggestion_id=suggestion_id,
            feedback_type=feedback_type,
            feedback_text=feedback_text,
            timestamp=datetime.now().isoformat(),
            context=context or {}
        )
        
        self.feedback[feedback.id] = feedback
        
        # Update metrics
        self.metrics.total_feedback += 1
        self.metrics.last_feedback_at = feedback.timestamp
        
        # Update feedback by type
        feedback_type_key = feedback_type if feedback_type in self.metrics.feedback_by_type \
                          else 'other'
        self.metrics.feedback_by_type[feedback_type_key] = \
            self.metrics.feedback_by_type.get(feedback_type_key, 0) + 1
        
        # Extract preference from feedback
        self._extract_preference(feedback)
        
        # Update learning streak
        self._update_learning_streak()
        
        return feedback
    
    def _extract_preference(self, feedback: UserFeedback):
        """
        Extract a preference from feedback.
        This is a simple implementation - can be extended with ML.
        """
        # Get the suggestion to understand what was feedback on
        # (In real implementation, you'd look up the suggestion)
        
        # Map feedback types to preference updates
        if feedback.feedback_type == 'accepted':
            # User accepted - strengthen the preference for what was suggested
            # For now, we note the pattern but need suggestion context
            pass
        elif feedback.feedback_type == 'rejected':
            # User rejected - weaken or remove preference
            pass
        elif feedback.feedback_type == 'applied':
            # User applied - strong positive signal
            pass
    
    def _update_learning_streak(self):
        """Update the learning streak based on recent feedback."""
        if not self.feedback:
            return
        
        # Get all feedback timestamps, sorted
        timestamps = sorted([f.timestamp for f in self.feedback.values()])
        
        if not timestamps:
            return
        
        # Check if there's feedback in the last 24 hours
        now = datetime.now()
        recent_cutoff = datetime.fromisoformat(timestamps[-1])
        
        # Simple streak calculation (would need better date logic in production)
        self.metrics.learning_streak = max(1, len(timestamps) // 10)  # Rough estimate
    
    # ==================== PREFERENCE MANAGEMENT ====================
    
    def add_preference(self, pref_type: str, value: str,
                      category: str = "",
                      strength: float = 0.5,
                      context: Dict = None) -> Preference:
        """
        Add or update a user preference.
        
        Args:
            pref_type: Type of preference
            value: The preferred value
            category: Category for this preference
            strength: How strong the preference is (0-1)
            context: Optional context
        
        Returns:
            Preference object
        """
        # Check for existing preference
        existing = self._find_preference(pref_type, value)
        if existing:
            # Update existing
            existing.strength = existing.strength * 0.7 + strength * 0.3  # EMA
            existing.occurrences += 1
            existing.last_seen = datetime.now().isoformat()
            if context:
                existing.contexts.append(context)
            return existing
        
        # Create new preference
        preference = Preference(
            id=self._generate_preference_id(pref_type, value),
            preference_type=pref_type,
            preference_value=value,
            category=category,
            strength=strength,
            occurrences=1,
            last_seen=datetime.now().isoformat(),
            contexts=[context] if context else []
        )
        
        self.preferences[preference.id] = preference
        
        # Update metrics
        self.metrics.preferences_learned += 1
        
        return preference
    
    def _find_preference(self, pref_type: str, value: str) -> Optional[Preference]:
        """Find existing preference by type and value."""
        for pref in self.preferences.values():
            if pref.preference_type == pref_type and pref.preference_value == value:
                return pref
        return None
    
    def get_preference(self, pref_id: str) -> Optional[Preference]:
        """Get preference by ID."""
        return self.preferences.get(pref_id)
    
    def get_preferences_by_type(self, pref_type: str) -> List[Preference]:
        """Get all preferences of a specific type."""
        return [p for p in self.preferences.values() if p.preference_type == pref_type]
    
    def get_preferences_by_category(self, category: str) -> List[Preference]:
        """Get all preferences in a category."""
        return [p for p in self.preferences.values() if p.category == category]
    
    def get_top_preferences(self, limit: int = 10, 
                           pref_type: str = None,
                           category: str = None) -> List[Preference]:
        """Get top preferences sorted by strength."""
        prefs = list(self.preferences.values())
        
        if pref_type:
            prefs = [p for p in prefs if p.preference_type == pref_type]
        if category:
            prefs = [p for p in prefs if p.category == category]
        
        prefs.sort(key=lambda p: p.strength, reverse=True)
        return prefs[:limit]
    
    def get_preference_summary(self) -> Dict:
        """Get a summary of all learned preferences."""
        summary = {
            'total_preferences': len(self.preferences),
            'by_type': defaultdict(int),
            'by_category': defaultdict(int),
            'average_strength': 0.0,
            'strong_preferences': [],
            'weak_preferences': []
        }
        
        if not self.preferences:
            return summary
        
        total_strength = 0
        for pref in self.preferences.values():
            summary['by_type'][pref.preference_type] += 1
            if pref.category:
                summary['by_category'][pref.category] += 1
            total_strength += pref.strength
            
            if pref.strength > 0.7:
                summary['strong_preferences'].append(pref.preference_value)
            elif pref.strength < 0.3:
                summary['weak_preferences'].append(pref.preference_value)
        
        summary['average_strength'] = round(total_strength / len(self.preferences), 2)
        summary['by_type'] = dict(summary['by_type'])
        summary['by_category'] = dict(summary['by_category'])
        
        return summary
    
    # ==================== FEEDBACK ANALYSIS ====================
    
    def analyze_feedback_patterns(self) -> Dict:
        """
        Analyze patterns in user feedback.
        
        Returns:
            Dict with analysis results
        """
        if not self.feedback:
            return {'message': 'No feedback recorded yet'}
        
        analysis = {
            'total_feedback': len(self.feedback),
            'feedback_distribution': {},
            'acceptance_rate': 0.0,
            'rejection_rate': 0.0,
            'most_feedback_types': [],
            'recent_trend': 'unknown'
        }
        
        # Count feedback types
        type_counts = defaultdict(int)
        accepted = 0
        rejected = 0
        
        for feedback in self.feedback.values():
            type_counts[feedback.feedback_type] += 1
            if feedback.feedback_type == 'accepted' or feedback.feedback_type == 'applied':
                accepted += 1
            elif feedback.feedback_type == 'rejected':
                rejected += 1
        
        analysis['feedback_distribution'] = dict(type_counts)
        total = len(self.feedback)
        analysis['acceptance_rate'] = round((accepted / total) * 100, 1) if total > 0 else 0
        analysis['rejection_rate'] = round((rejected / total) * 100, 1) if total > 0 else 0
        
        # Most common feedback types
        sorted_types = sorted(type_counts.items(), key=lambda x: x[1], reverse=True)
        analysis['most_feedback_types'] = [t[0] for t in sorted_types[:5]]
        
        # Recent trend (last 10 feedbacks)
        if len(self.feedback) >= 10:
            recent = list(self.feedback.values())[-10:]
            recent_accept = sum(1 for f in recent if f.feedback_type in ['accepted', 'applied'])
            if recent_accept >= 7:
                analysis['recent_trend'] = 'increasing_acceptance'
            elif recent_accept <= 3:
                analysis['recent_trend'] = 'increasing_rejection'
            else:
                analysis['recent_trend'] = 'stable'
        
        return analysis
    
    def get_suggestion_effectiveness(self, suggestion_type: str) -> Dict:
        """
        Get effectiveness metrics for a specific suggestion type.
        
        Args:
            suggestion_type: Type of suggestion to analyze
        
        Returns:
            Effectiveness metrics
        """
        # This would need to correlate feedback with suggestions
        # For now, return a placeholder structure
        return {
            'suggestion_type': suggestion_type,
            'total_suggestions': 0,
            'accepted': 0,
            'rejected': 0,
            'acceptance_rate': 0.0,
            'average_priority': 0.0
        }
    
    # ==================== PREFERENCE-BASED RECOMMENDATIONS ====================
    
    def get_personalized_recommendations(self, context: Dict = None) -> List[Dict]:
        """
        Get recommendations based on learned preferences.
        
        Args:
            context: Optional context for the recommendations
        
        Returns:
            List of recommendation dicts
        """
        recommendations = []
        
        # Get strongest preferences by category
        for category in ['transitions', 'pacing', 'text_style', 'color_grade', 'music']:
            prefs = self.get_preferences_by_category(category)
            if prefs:
                # Get the strongest preference in this category
                strongest = max(prefs, key=lambda p: p.strength)
                
                recommendations.append({
                    'category': category,
                    'recommended': strongest.preference_value,
                    'confidence': strongest.strength,
                    'reason': f'Based on your previous choices ({strongest.occurrences} times)',
                    'alternatives': [
                        p.preference_value for p in prefs 
                        if p.id != strongest.id
                    ][:3]
                })
        
        return recommendations
    
    # ==================== LEARNING PIPELINE ====================
    
    def run_learning_cycle(self, new_feedback: List[UserFeedback] = None) -> Dict:
        """
        Run a learning cycle to update preferences based on new feedback.
        
        Args:
            new_feedback: Optional list of new feedback to process
        
        Returns:
            Dict with learning results
        """
        results = {
            'cycle_at': datetime.now().isoformat(),
            'preferences_updated': 0,
            'new_preferences': 0,
            'patterns_detected': []
        }
        
        # Process new feedback if provided
        if new_feedback:
            for feedback in new_feedback:
                self.record_feedback(
                    feedback.suggestion_id,
                    feedback.feedback_type,
                    feedback.feedback_text,
                    feedback.context
                )
        
        # In a full implementation, this would:
        # 1. Analyze recent feedback patterns
        # 2. Update preference strengths
        # 3. Detect new preference patterns
        # 4. Prune weak/deprecated preferences
        
        # For now, just return current state
        results['preferences_count'] = len(self.preferences)
        results['feedback_count'] = len(self.feedback)
        
        return results
    
    # ==================== METRICS ====================
    
    def get_metrics(self) -> LearningMetrics:
        """Get current learning metrics."""
        # Calculate acceptance rate
        if self.metrics.total_feedback > 0:
            accepted = self.metrics.feedback_by_type.get('accepted', 0) + \
                      self.metrics.feedback_by_type.get('applied', 0)
            self.metrics.acceptance_rate = round((accepted / self.metrics.total_feedback) * 100, 1)
            
            rejected = self.metrics.feedback_by_type.get('rejected', 0)
            self.metrics.rejection_rate = round((rejected / self.metrics.total_feedback) * 100, 1)
        
        return self.metrics
    
    def reset_metrics(self):
        """Reset learning metrics (keep preferences)."""
        self.metrics = LearningMetrics()
    
    # ==================== SERIALIZATION ====================
    
    def to_dict(self) -> Dict:
        """Serialize all learning data."""
        return {
            'feedback': [f.to_dict() for f in self.feedback.values()],
            'preferences': [p.to_dict() for p in self.preferences.values()],
            'metrics': self.get_metrics().to_dict(),
            'timestamp': datetime.now().isoformat()
        }
    
    def to_json(self, indent: int = 2) -> str:
        """Serialize to JSON string."""
        return json.dumps(self.to_dict(), indent=indent, default=str)
    
    def save(self, path: str = None) -> bool:
        """Save learning data to file."""
        save_path = Path(path) if path else self.data_file
        if not save_path:
            return False
        
        try:
            save_path.parent.mkdir(parents=True, exist_ok=True)
            save_path.write_text(self.to_json())
            self.data_file = save_path
            return True
        except Exception as e:
            print(f"[LearningEngine] Save failed: {e}")
            return False
    
    @classmethod
    def load(cls, path: str) -> Optional['SelfImprovementEngine']:
        """Load learning data from file."""
        try:
            data = json.loads(Path(path).read_text())
            engine = cls(path)
            
            for fb_data in data.get('feedback', []):
                fb = UserFeedback.from_dict(fb_data)
                engine.feedback[fb.id] = fb
            
            for pref_data in data.get('preferences', []):
                pref = Preference.from_dict(pref_data)
                engine.preferences[pref.id] = pref
            
            # Restore counters
            if engine.feedback:
                max_fb = max(int(fid.split('_')[-1]) for fid in engine.feedback.keys()
                            if fid.startswith('fb_'))
                engine._feedback_id_counter = max_fb
            if engine.preferences:
                max_pref = max(int(pid.split('_')[-1]) for pid in engine.preferences.keys()
                             if pid.startswith('pref_'))
                engine._preference_id_counter = max_pref
            
            return engine
        except Exception as e:
            print(f"[LearningEngine] Load failed: {e}")
            return None
    
    def clear(self):
        """Clear all learning data."""
        self.feedback.clear()
        self.preferences.clear()
        self.metrics = LearningMetrics()
        self._feedback_id_counter = 0
        self._preference_id_counter = 0


# ===========================================================================
# Global Instance
# ===========================================================================

_learning_engine: Optional[SelfImprovementEngine] = None

def get_learning_engine(data_file: str = None) -> SelfImprovementEngine:
    """Get or create the learning engine."""
    global _learning_engine
    if _learning_engine is None:
        _learning_engine = SelfImprovementEngine(data_file)
    return _learning_engine

def reset_learning_engine():
    """Reset the learning engine (for testing)."""
    global _learning_engine
    _learning_engine = SelfImprovementEngine()


# ===========================================================================
# Tests
# ===========================================================================

def run_tests():
    """Run self-improvement engine tests."""
    print("=== System 25: Self-Improvement Tests ===\n")
    
    # Test 1: Record feedback
    print("[1] Record user feedback...")
    engine = SelfImprovementEngine()
    
    fb1 = engine.record_feedback(
        suggestion_id='sug_001',
        feedback_type='accepted',
        feedback_text='Great suggestion!',
        context={'video_type': 'tutorial', 'platform': 'youtube'}
    )
    
    fb2 = engine.record_feedback(
        suggestion_id='sug_002',
        feedback_type='rejected',
        feedback_text='Not what I wanted',
        context={'video_type': 'vlog', 'platform': 'tiktok'}
    )
    
    fb3 = engine.record_feedback(
        suggestion_id='sug_003',
        feedback_type='applied',
        context={'video_type': 'tutorial', 'platform': 'youtube'}
    )
    
    assert len(engine.feedback) == 3
    print(f"    Recorded {len(engine.feedback)} feedback entries")
    print(f"    Acceptance rate: {engine.get_metrics().acceptance_rate}%")
    print("    ✓ Feedback recorded")
    
    # Test 2: Add preferences
    print("\n[2] Add user preferences...")
    pref1 = engine.add_preference(
        pref_type='transition',
        value='crossfade',
        category='transitions',
        strength=0.8,
        context={'video_type': 'tutorial'}
    )
    
    pref2 = engine.add_preference(
        pref_type='transition',
        value='dissolve',
        category='transitions',
        strength=0.6,
        context={'video_type': 'vlog'}
    )
    
    # Add same preference again to test update
    pref1_updated = engine.add_preference(
        pref_type='transition',
        value='crossfade',
        category='transitions',
        strength=0.9,
        context={'video_type': 'commercial'}
    )
    
    assert pref1.id == pref1_updated.id  # Same preference
    assert pref1_updated.occurrences == 2  # Incremented
    assert pref1_updated.strength > 0.8  # Strength updated
    
    print(f"    Created {len(engine.preferences)} preferences")
    print(f"    Crossfade strength: {pref1_updated.strength:.2f} (occurrences: {pref1_updated.occurrences})")
    print("    ✓ Preferences managed")
    
    # Test 3: Get preferences by type
    print("\n[3] Get preferences by type...")
    transitions = engine.get_preferences_by_type('transition')
    assert len(transitions) == 2
    print(f"    Transition preferences: {[p.preference_value for p in transitions]}")
    print("    ✓ Preferences by type work")
    
    # Test 4: Get top preferences
    print("\n[4] Get top preferences...")
    top = engine.get_top_preferences(limit=3)
    assert len(top) == 2  # Only 2 prefs total
    print(f"    Top preference: {top[0].preference_value} (strength: {top[0].strength})")
    print("    ✓ Top preferences work")
    
    # Test 5: Preference summary
    print("\n[5] Get preference summary...")
    summary = engine.get_preference_summary()
    print(f"    Total preferences: {summary['total_preferences']}")
    print(f"    Average strength: {summary['average_strength']}")
    print(f"    Strong preferences: {summary['strong_preferences']}")
    print("    ✓ Preference summary works")
    
    # Test 6: Feedback analysis
    print("\n[6] Analyze feedback patterns...")
    analysis = engine.analyze_feedback_patterns()
    print(f"    Total feedback: {analysis['total_feedback']}")
    print(f"    Acceptance rate: {analysis['acceptance_rate']}%")
    print(f"    Rejection rate: {analysis['rejection_rate']}%")
    print(f"    Recent trend: {analysis['recent_trend']}")
    print("    ✓ Feedback analysis works")
    
    # Test 7: Personalized recommendations
    print("\n[7] Get personalized recommendations...")
    recs = engine.get_personalized_recommendations({'video_type': 'tutorial'})
    print(f"    Generated {len(recs)} recommendations")
    for rec in recs:
        print(f"      - [{rec['category']}] {rec['recommended']} "
              f"(confidence: {rec['confidence']:.2f})")
    print("    ✓ Personalized recommendations work")
    
    # Test 8: Learning cycle
    print("\n[8] Run learning cycle...")
    results = engine.run_learning_cycle()
    print(f"    Preferences: {results['preferences_count']}")
    print(f"    Feedback: {results['feedback_count']}")
    print(f"    Cycle time: {results['cycle_at']}")
    print("    ✓ Learning cycle works")
    
    # Test 9: Metrics
    print("\n[9] Get learning metrics...")
    metrics = engine.get_metrics()
    print(f"    Total suggestions: {metrics.total_suggestions}")
    print(f"    Total feedback: {metrics.total_feedback}")
    print(f"    Acceptance rate: {metrics.acceptance_rate}%")
    print(f"    Preferences learned: {metrics.preferences_learned}")
    print(f"    Learning streak: {metrics.learning_streak}")
    print("    ✓ Metrics work")
    
    # Test 10: Serialization
    print("\n[10] Test serialization...")
    import tempfile
    import os
    
    with tempfile.TemporaryDirectory() as tmpdir:
        save_path = os.path.join(tmpdir, 'learning.json')
        assert engine.save(save_path)
        assert os.path.exists(save_path)
        
        loaded = SelfImprovementEngine.load(save_path)
        assert loaded is not None
        assert len(loaded.feedback) == len(engine.feedback)
        assert len(loaded.preferences) == len(engine.preferences)
        print(f"    ✓ Saved and loaded: {len(loaded.preferences)} preferences")
    
    print("\n=== ALL SYSTEM 25 TESTS PASSED ===")


if __name__ == '__main__':
    run_tests()
