#!/usr/bin/env python3
"""
Cosmic Nix — System 22: AI Learning — Pattern Recognition Engine
Phase 10.2: Detect recurring visual patterns, editing rhythm preferences,
learn style from reference videos, build style signatures per project.
"""

import json
import os
import re
import math
from pathlib import Path
from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, field
from datetime import datetime
from collections import defaultdict, Counter
import statistics


# ===========================================================================
# Pattern Data Structures
# ===========================================================================

@dataclass
class EditPattern:
    """Represents a detected editing pattern."""
    id: str
    pattern_type: str  # 'cut_frequency', 'transition_type', 'shot_duration', 
                       # 'pacing', 'camera_movement', 'color_pattern', 
                       # 'audio_pattern', 'text_overlay', 'broll_usage'
    description: str = ""
    frequency: float = 0.0  # How often this pattern appears (0-1)
    confidence: float = 0.0  # How confident we are in this detection
    timestamps: List[float] = field(default_factory=list)  # When pattern occurs
    parameters: Dict = field(default_factory=dict)  # Pattern-specific parameters
    first_seen: str = ""
    last_seen: str = ""
    
    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'pattern_type': self.pattern_type,
            'description': self.description,
            'frequency': self.frequency,
            'confidence': self.confidence,
            'timestamps': self.timestamps,
            'parameters': self.parameters,
            'first_seen': self.first_seen,
            'last_seen': self.last_seen
        }
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'EditPattern':
        return cls(
            id=data.get('id', ''),
            pattern_type=data.get('pattern_type', ''),
            description=data.get('description', ''),
            frequency=data.get('frequency', 0.0),
            confidence=data.get('confidence', 0.0),
            timestamps=data.get('timestamps', []),
            parameters=data.get('parameters', {}),
            first_seen=data.get('first_seen', ''),
            last_seen=data.get('last_seen', '')
        )


@dataclass
class StyleSignature:
    """Represents the style signature of a project/video."""
    id: str
    name: str = ""
    signature_type: str = "custom"  # 'custom', 'cinematic', 'vlog', 'documentary', 
                                     # 'tutorial', 'interview', 'music_video', 'commercial'
    attributes: Dict = field(default_factory=dict)  # Style attributes and scores
    clip_count: int = 0
    total_duration: float = 0.0
    created_at: str = ""
    
    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'name': self.name,
            'signature_type': self.signature_type,
            'attributes': self.attributes,
            'clip_count': self.clip_count,
            'total_duration': self.total_duration,
            'created_at': self.created_at
        }
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'StyleSignature':
        return cls(
            id=data.get('id', ''),
            name=data.get('name', ''),
            signature_type=data.get('signature_type', 'custom'),
            attributes=data.get('attributes', {}),
            clip_count=data.get('clip_count', 0),
            total_duration=data.get('total_duration', 0.0),
            created_at=data.get('created_at', '')
        )


@dataclass
class CutEvent:
    """Represents a cut/transition event."""
    timestamp: float  # When the cut occurs
    cut_type: str = "hard_cut"  # 'hard_cut', 'dissolve', 'fade', 'wipe', 'slide'
    from_clip: Optional[str] = None
    to_clip: Optional[str] = None
    duration: float = 0.0  # Duration of transition if not hard cut
    
    def to_dict(self) -> Dict:
        return {
            'timestamp': self.timestamp,
            'cut_type': self.cut_type,
            'from_clip': self.from_clip,
            'to_clip': self.to_clip,
            'duration': self.duration
        }
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'CutEvent':
        return cls(
            timestamp=data.get('timestamp', 0),
            cut_type=data.get('cut_type', 'hard_cut'),
            from_clip=data.get('from_clip'),
            to_clip=data.get('to_clip'),
            duration=data.get('duration', 0.0)
        )


@dataclass
class RhythmAnalysis:
    """Result of rhythm analysis."""
    average_shot_length: float = 0.0  # Average clip duration in seconds
    median_shot_length: float = 0.0
    shot_length_stddev: float = 0.0
    cuts_per_minute: float = 0.0
    bpm_estimate: float = 0.0  # Beats per minute (editing rhythm)
    rhythm_pattern: str = "variable"  # 'steady', 'accelerating', 'decelerating', 'variable'
    longest_shot: float = 0.0
    shortest_shot: float = 0.0
    shot_length_histogram: Dict[str, int] = field(default_factory=dict)  # bucket -> count
    
    def to_dict(self) -> Dict:
        return {
            'average_shot_length': self.average_shot_length,
            'median_shot_length': self.median_shot_length,
            'shot_length_stddev': self.shot_length_stddev,
            'cuts_per_minute': self.cuts_per_minute,
            'bpm_estimate': self.bpm_estimate,
            'rhythm_pattern': self.rhythm_pattern,
            'longest_shot': self.longest_shot,
            'shortest_shot': self.shortest_shot,
            'shot_length_histogram': self.shot_length_histogram
        }


# ===========================================================================
# Pattern Recognition Engine
# ===========================================================================

class PatternRecognitionEngine:
    """
    Detects editing patterns, learning style from video content.
    Analyzes cuts, transitions, pacing, and visual patterns.
    """
    
    def __init__(self):
        self.patterns: List[EditPattern] = []
        self.style_signatures: Dict[str, StyleSignature] = {}
        self._pattern_id_counter = 0
    
    def _generate_pattern_id(self, pattern_type: str) -> str:
        """Generate unique pattern ID."""
        self._pattern_id_counter += 1
        slug = re.sub(r'[^a-zA-Z0-9]', '', pattern_type.lower())[:20]
        return f"pat_{slug}_{self._pattern_id_counter:04d}"
    
    # ==================== CUT ANALYSIS ====================
    
    def analyze_cuts(self, cuts: List[CutEvent], total_duration: float) -> List[EditPattern]:
        """
        Analyze cut patterns from a list of cut events.
        
        Args:
            cuts: List of CutEvent objects
            total_duration: Total video duration in seconds
        
        Returns:
            List of detected EditPattern objects
        """
        if not cuts:
            return []
        
        patterns = []
        cut_times = sorted([c.timestamp for c in cuts])
        
        # Calculate intervals between cuts
        intervals = []
        for i in range(1, len(cut_times)):
            interval = cut_times[i] - cut_times[i-1]
            intervals.append(interval)
        
        if not intervals:
            return []
        
        # Pattern 1: Average shot length
        avg_shot = statistics.mean(intervals) if intervals else 0
        pattern = EditPattern(
            id=self._generate_pattern_id('cut_frequency'),
            pattern_type='cut_frequency',
            description=f'Average shot length: {avg_shot:.2f}s',
            frequency=min(1.0, avg_shot / 10.0),  # Normalize
            confidence=0.9 if len(intervals) > 5 else 0.5,
            timestamps=cut_times,
            parameters={
                'average_shot_length': round(avg_shot, 2),
                'total_cuts': len(cuts),
                'total_duration': total_duration
            }
        )
        patterns.append(pattern)
        
        # Pattern 2: Cuts per minute
        if total_duration > 0:
            cpm = (len(cuts) / total_duration) * 60
            pattern = EditPattern(
                id=self._generate_pattern_id('cuts_per_minute'),
                pattern_type='cuts_per_minute',
                description=f'{cpm:.1f} cuts per minute',
                frequency=min(1.0, cpm / 20.0),  # Normalize (20 cuts/min = high)
                confidence=0.9 if len(intervals) > 5 else 0.5,
                timestamps=cut_times,
                parameters={
                    'cuts_per_minute': round(cpm, 2),
                    'total_cuts': len(cuts)
                }
            )
            patterns.append(pattern)
        
        # Pattern 3: Shot length distribution
        if intervals:
            # Create histogram buckets
            buckets = {'<1s': 0, '1-3s': 0, '3-5s': 0, '5-10s': 0, '10-30s': 0, '>30s': 0}
            for interval in intervals:
                if interval < 1:
                    buckets['<1s'] += 1
                elif interval < 3:
                    buckets['1-3s'] += 1
                elif interval < 5:
                    buckets['3-5s'] += 1
                elif interval < 10:
                    buckets['5-10s'] += 1
                elif interval < 30:
                    buckets['10-30s'] += 1
                else:
                    buckets['>30s'] += 1
            
            total = sum(buckets.values()) or 1
            dominant_bucket = max(buckets, key=buckets.get)
            
            pattern = EditPattern(
                id=self._generate_pattern_id('shot_length_distribution'),
                pattern_type='shot_length_distribution',
                description=f'Dominant shot length: {dominant_bucket}',
                frequency=buckets[dominant_bucket] / total,
                confidence=0.8 if len(intervals) > 10 else 0.4,
                timestamps=cut_times,
                parameters={
                    'histogram': buckets,
                    'dominant_length': dominant_bucket,
                    'distribution': {k: round(v/total, 2) for k, v in buckets.items()}
                }
            )
            patterns.append(pattern)
        
        # Pattern 4: Rhythm pattern analysis
        if len(intervals) >= 3:
            rhythm = self._analyze_rhythm(intervals, total_duration)
            pattern = EditPattern(
                id=self._generate_pattern_id('pacing'),
                pattern_type='pacing',
                description=f'Editing rhythm: {rhythm.rhythm_pattern}',
                frequency=0.7,
                confidence=rhythm.bpm_estimate / 200.0 if rhythm.bpm_estimate > 0 else 0.3,
                timestamps=cut_times,
                parameters=rhythm.to_dict()
            )
            patterns.append(pattern)
        
        # Pattern 5: Transition type distribution
        transition_counts = Counter(c.cut_type for c in cuts)
        if transition_counts:
            most_common = transition_counts.most_common(1)[0]
            pattern = EditPattern(
                id=self._generate_pattern_id('transition_type'),
                pattern_type='transition_type',
                description=f'Preferred transition: {most_common[0]} ({most_common[1]} uses)',
                frequency=most_common[1] / len(cuts),
                confidence=0.7,
                timestamps=cut_times,
                parameters={
                    'transition_counts': dict(transition_counts),
                    'preferred_transition': most_common[0],
                    'transition_distribution': {k: v/len(cuts) for k, v in transition_counts.items()}
                }
            )
            patterns.append(pattern)
        
        self.patterns.extend(patterns)
        return patterns
    
    def _analyze_rhythm(self, intervals: List[float], total_duration: float) -> RhythmAnalysis:
        """Analyze editing rhythm from shot intervals."""
        if not intervals:
            return RhythmAnalysis()
        
        avg = statistics.mean(intervals)
        median = statistics.median(intervals)
        stddev = statistics.stdev(intervals) if len(intervals) > 1 else 0
        
        # Calculate cuts per minute
        cpm = (len(intervals) / total_duration) * 60 if total_duration > 0 else 0
        
        # Estimate BPM (editing rhythm)
        # If average shot is 2s, that's 30 "beats" per minute
        bpm = 60 / avg if avg > 0 else 0
        
        # Determine rhythm pattern
        if stddev == 0:
            rhythm_pattern = 'steady'
        elif stddev < avg * 0.2:
            rhythm_pattern = 'steady'
        elif stddev < avg * 0.5:
            rhythm_pattern = 'variable'
        else:
            # Check for trend (accelerating or decelerating)
            if len(intervals) >= 4:
                first_half = intervals[:len(intervals)//2]
                second_half = intervals[len(intervals)//2:]
                if first_half and second_half:
                    first_avg = statistics.mean(first_half)
                    second_avg = statistics.mean(second_half)
                    if second_avg < first_avg * 0.8:
                        rhythm_pattern = 'accelerating'
                    elif second_avg > first_avg * 1.2:
                        rhythm_pattern = 'decelerating'
                    else:
                        rhythm_pattern = 'variable'
                else:
                    rhythm_pattern = 'variable'
            else:
                rhythm_pattern = 'variable'
        
        # Create histogram
        histogram = {}
        for interval in intervals:
            if interval < 1:
                bucket = '<1s'
            elif interval < 2:
                bucket = '1-2s'
            elif interval < 3:
                bucket = '2-3s'
            elif interval < 5:
                bucket = '3-5s'
            elif interval < 10:
                bucket = '5-10s'
            else:
                bucket = '>10s'
            histogram[bucket] = histogram.get(bucket, 0) + 1
        
        return RhythmAnalysis(
            average_shot_length=round(avg, 2),
            median_shot_length=round(median, 2),
            shot_length_stddev=round(stddev, 2),
            cuts_per_minute=round(cpm, 2),
            bpm_estimate=round(bpm, 1),
            rhythm_pattern=rhythm_pattern,
            longest_shot=round(max(intervals), 2),
            shortest_shot=round(min(intervals), 2),
            shot_length_histogram=histogram
        )
    
    # ==================== STYLE SIGNATURE ====================
    
    def build_style_signature(self, project_id: str, clips: List[Dict],
                              cuts: List[CutEvent] = None,
                              transitions: List[Dict] = None) -> StyleSignature:
        """
        Build a style signature from project data.
        
        Args:
            project_id: Unique project identifier
            clips: List of clip dictionaries with duration, type, etc.
            cuts: Optional list of cut events
            transitions: Optional list of transition dictionaries
        
        Returns:
            StyleSignature object
        """
        signature = StyleSignature(
            id=f"sig_{project_id}_{datetime.now().strftime('%Y%m%d_%H%M%S')}",
            name=f"Style Signature - {project_id}",
            created_at=datetime.now().isoformat()
        )
        
        if not clips:
            signature.signature_type = 'unknown'
            self.style_signatures[project_id] = signature
            return signature
        
        # Analyze clip durations
        durations = [c.get('duration', 0) for c in clips if c.get('duration', 0) > 0]
        
        if durations:
            signature.clip_count = len(durations)
            signature.total_duration = sum(durations)
            
            avg_duration = statistics.mean(durations)
            median_duration = statistics.median(durations)
            
            # Classify based on average shot length
            if avg_duration < 2:
                signature.signature_type = 'fast_paced'
            elif avg_duration < 5:
                signature.signature_type = 'dynamic'
            elif avg_duration < 10:
                signature.signature_type = 'balanced'
            else:
                signature.signature_type = 'slow_paced'
            
            # Check for clip type diversity
            clip_types = Counter(c.get('clip_type', 'unknown') for c in clips)
            has_video = clip_types.get('video', 0) > 0
            has_audio = clip_types.get('audio', 0) > 0
            has_text = clip_types.get('text', 0) > 0
            has_fx = clip_types.get('fx', 0) > 0
            
            signature.attributes.update({
                'average_clip_duration': round(avg_duration, 2),
                'median_clip_duration': round(median_duration, 2),
                'clip_type_distribution': dict(clip_types),
                'has_video': has_video,
                'has_audio': has_audio,
                'has_text_overlays': has_text,
                'has_effects': has_fx,
                'video_ratio': round(clip_types.get('video', 0) / len(clips), 2),
                'audio_ratio': round(clip_types.get('audio', 0) / len(clips), 2),
                'text_ratio': round(clip_types.get('text', 0) / len(clips), 2),
            })
        
        # Analyze transitions if available
        if transitions:
            transition_types = Counter(t.get('transition_type', 'unknown') for t in transitions)
            signature.attributes['transition_types'] = dict(transition_types)
            if 'dissolve' in transition_types:
                signature.attributes['uses_dissolves'] = True
            if 'fade' in transition_types:
                signature.attributes['uses_fades'] = True
        
        # Analyze cut patterns if available
        if cuts:
            cut_times = [c.timestamp for c in cuts]
            if cut_times:
                signature.attributes['cuts_per_minute'] = round(
                    (len(cut_times) / signature.total_duration) * 60, 2
                ) if signature.total_duration > 0 else 0
        
        self.style_signatures[project_id] = signature
        return signature
    
    def get_style_signature(self, project_id: str) -> Optional[StyleSignature]:
        """Get style signature for a project."""
        return self.style_signatures.get(project_id)
    
    def get_similar_styles(self, project_id: str, 
                          limit: int = 3) -> List[Tuple[str, float]]:
        """
        Find projects with similar style signatures.
        
        Returns list of (project_id, similarity_score) tuples.
        """
        target = self.style_signatures.get(project_id)
        if not target:
            return []
        
        similarities = []
        for pid, sig in self.style_signatures.items():
            if pid == project_id:
                continue
            
            # Simple similarity based on signature type and attributes
            score = 0.0
            
            # Same signature type = higher similarity
            if sig.signature_type == target.signature_type:
                score += 0.4
            
            # Compare average duration
            if 'average_clip_duration' in target.attributes and \
               'average_clip_duration' in sig.attributes:
                target_avg = target.attributes['average_clip_duration']
                sig_avg = sig.attributes['average_clip_duration']
                if target_avg > 0:
                    diff = abs(target_avg - sig_avg) / target_avg
                    score += max(0, 0.3 * (1 - diff))
            
            # Compare clip type ratios
            if 'video_ratio' in target.attributes and 'video_ratio' in sig.attributes:
                diff = abs(target.attributes['video_ratio'] - sig.attributes['video_ratio'])
                score += max(0, 0.3 * (1 - diff))
            
            if score > 0.1:
                similarities.append((pid, round(score, 2)))
        
        similarities.sort(key=lambda x: x[1], reverse=True)
        return similarities[:limit]
    
    # ==================== PATTERN DETECTION ====================
    
    def detect_recurring_patterns(self, patterns: List[EditPattern],
                                  min_frequency: float = 0.3) -> List[EditPattern]:
        """
        Identify recurring patterns from a list of detected patterns.
        
        Args:
            patterns: List of EditPattern objects
            min_frequency: Minimum frequency threshold
        
        Returns:
            List of recurring patterns
        """
        # Group patterns by type
        by_type = defaultdict(list)
        for pattern in patterns:
            by_type[pattern.pattern_type].append(pattern)
        
        recurring = []
        for pattern_type, type_patterns in by_type.items():
            if len(type_patterns) < 2:
                continue
            
            # Calculate aggregate stats
            avg_frequency = statistics.mean(p.frequency for p in type_patterns)
            avg_confidence = statistics.mean(p.confidence for p in type_patterns)
            
            if avg_frequency >= min_frequency:
                # Merge timestamps
                all_timestamps = []
                for p in type_patterns:
                    all_timestamps.extend(p.timestamps)
                
                recurring.append(EditPattern(
                    id=self._generate_pattern_id(f'recurring_{pattern_type}'),
                    pattern_type=f'recurring_{pattern_type}',
                    description=f'Recurring {pattern_type} pattern detected',
                    frequency=avg_frequency,
                    confidence=avg_confidence,
                    timestamps=sorted(set(all_timestamps)),
                    parameters={
                        'occurrences': len(type_patterns),
                        'average_frequency': round(avg_frequency, 2),
                        'average_confidence': round(avg_confidence, 2)
                    }
                ))
        
        return recurring
    
    # ==================== LEARNING FROM REFERENCE ====================
    
    def learn_from_reference(self, reference_clips: List[Dict],
                            reference_cuts: List[CutEvent] = None) -> Dict:
        """
        Learn editing style from a reference video.
        
        Args:
            reference_clips: Clip data from reference video
            reference_cuts: Cut events from reference video
        
        Returns:
            Style template that can be applied to new projects
        """
        template = {
            'learned_at': datetime.now().isoformat(),
            'clip_count': len(reference_clips),
            'average_duration': 0,
            'preferred_transition': 'hard_cut',
            'rhythm_profile': {},
            'suggested_settings': {}
        }
        
        if reference_clips:
            durations = [c.get('duration', 0) for c in reference_clips if c.get('duration', 0) > 0]
            if durations:
                template['average_duration'] = round(statistics.mean(durations), 2)
        
        if reference_cuts:
            cut_intervals = []
            sorted_cuts = sorted(reference_cuts, key=lambda c: c.timestamp)
            for i in range(1, len(sorted_cuts)):
                cut_intervals.append(sorted_cuts[i].timestamp - sorted_cuts[i-1].timestamp)
            
            if cut_intervals:
                template['rhythm_profile'] = {
                    'average_interval': round(statistics.mean(cut_intervals), 2),
                    'median_interval': round(statistics.median(cut_intervals), 2),
                    'min_interval': round(min(cut_intervals), 2),
                    'max_interval': round(max(cut_intervals), 2),
                }
                
                # Suggest settings based on learned style
                avg_interval = template['rhythm_profile']['average_interval']
                if avg_interval < 2:
                    template['suggested_settings'] = {
                        'default_shot_length': '1-2 seconds',
                        'pacing': 'fast',
                        'transition_duration': '0.5s',
                        'suitable_for': ['short_form', 'social_media', 'high_energy']
                    }
                elif avg_interval < 5:
                    template['suggested_settings'] = {
                        'default_shot_length': '2-5 seconds',
                        'pacing': 'medium',
                        'transition_duration': '1s',
                        'suitable_for': ['general', 'documentary', 'tutorial']
                    }
                else:
                    template['suggested_settings'] = {
                        'default_shot_length': '5-10 seconds',
                        'pacing': 'slow',
                        'transition_duration': '1.5s',
                        'suitable_for': ['cinematic', 'drama', 'interview']
                    }
                
                # Preferred transition
                transition_counts = Counter(c.cut_type for c in reference_cuts)
                if transition_counts:
                    template['preferred_transition'] = transition_counts.most_common(1)[0][0]
        
        return template
    
    # ==================== SERIALIZATION ====================
    
    def to_dict(self) -> Dict:
        """Serialize all patterns and signatures."""
        return {
            'patterns': [p.to_dict() for p in self.patterns],
            'style_signatures': {k: v.to_dict() for k, v in self.style_signatures.items()}
        }
    
    def to_json(self, indent: int = 2) -> str:
        """Serialize to JSON string."""
        return json.dumps(self.to_dict(), indent=indent, default=str)
    
    def save(self, path: str) -> bool:
        """Save patterns to file."""
        try:
            Path(path).parent.mkdir(parents=True, exist_ok=True)
            Path(path).write_text(self.to_json())
            return True
        except Exception as e:
            print(f"[PatternEngine] Save failed: {e}")
            return False
    
    @classmethod
    def load(cls, path: str) -> Optional['PatternRecognitionEngine']:
        """Load patterns from file."""
        try:
            data = json.loads(Path(path).read_text())
            engine = cls()
            
            for pattern_data in data.get('patterns', []):
                pattern = EditPattern.from_dict(pattern_data)
                engine.patterns.append(pattern)
            
            for pid, sig_data in data.get('style_signatures', {}).items():
                sig = StyleSignature.from_dict(sig_data)
                engine.style_signatures[pid] = sig
            
            return engine
        except Exception as e:
            print(f"[PatternEngine] Load failed: {e}")
            return None
    
    def clear(self):
        """Clear all patterns and signatures."""
        self.patterns.clear()
        self.style_signatures.clear()
        self._pattern_id_counter = 0


# ===========================================================================
# Global Instance
# ===========================================================================

_pattern_engine: Optional[PatternRecognitionEngine] = None

def get_pattern_engine() -> PatternRecognitionEngine:
    """Get or create the pattern recognition engine."""
    global _pattern_engine
    if _pattern_engine is None:
        _pattern_engine = PatternRecognitionEngine()
    return _pattern_engine

def reset_pattern_engine():
    """Reset the pattern engine (for testing)."""
    global _pattern_engine
    _pattern_engine = PatternRecognitionEngine()


# ===========================================================================
# Tests
# ===========================================================================

def run_tests():
    """Run pattern recognition tests."""
    print("=== System 22: Pattern Recognition Tests ===\n")
    
    # Test 1: Analyze cuts
    print("[1] Analyze cut patterns...")
    engine = PatternRecognitionEngine()
    
    cuts = [
        CutEvent(timestamp=1.0, cut_type='hard_cut'),
        CutEvent(timestamp=3.0, cut_type='hard_cut'),
        CutEvent(timestamp=5.0, cut_type='dissolve', duration=0.5),
        CutEvent(timestamp=8.0, cut_type='hard_cut'),
        CutEvent(timestamp=12.0, cut_type='dissolve', duration=0.5),
        CutEvent(timestamp=15.0, cut_type='hard_cut'),
        CutEvent(timestamp=18.0, cut_type='hard_cut'),
        CutEvent(timestamp=22.0, cut_type='wipe'),
        CutEvent(timestamp=25.0, cut_type='hard_cut'),
        CutEvent(timestamp=28.0, cut_type='hard_cut'),
    ]
    
    patterns = engine.analyze_cuts(cuts, total_duration=30)
    assert len(patterns) > 0
    print(f"    Found {len(patterns)} patterns:")
    for p in patterns:
        print(f"      - {p.pattern_type}: {p.description}")
    print("    ✓ Cut analysis works")
    
    # Test 2: Build style signature
    print("\n[2] Build style signature...")
    clips = [
        {'id': 'c1', 'duration': 2.0, 'clip_type': 'video'},
        {'id': 'c2', 'duration': 3.5, 'clip_type': 'video'},
        {'id': 'c3', 'duration': 1.5, 'clip_type': 'text'},
        {'id': 'c4', 'duration': 4.0, 'clip_type': 'video'},
        {'id': 'c5', 'duration': 2.5, 'clip_type': 'audio'},
        {'id': 'c6', 'duration': 3.0, 'clip_type': 'video'},
    ]
    
    signature = engine.build_style_signature('test_project', clips, cuts)
    assert signature is not None
    print(f"    Signature type: {signature.signature_type}")
    print(f"    Avg duration: {signature.attributes.get('average_clip_duration')}s")
    print(f"    Clip count: {signature.clip_count}")
    assert signature.clip_count == 6
    print("    ✓ Style signature built")
    
    # Test 3: Rhythm analysis
    print("\n[3] Rhythm analysis...")
    for p in patterns:
        if p.pattern_type == 'pacing':
            assert 'rhythm_pattern' in p.parameters
            print(f"    Rhythm pattern: {p.parameters['rhythm_pattern']}")
            print(f"    BPM estimate: {p.parameters.get('bpm_estimate')}")
            print("    ✓ Rhythm analysis works")
            break
    
    # Test 4: Learn from reference
    print("\n[4] Learn from reference...")
    ref_clips = [
        {'id': 'r1', 'duration': 1.5},
        {'id': 'r2', 'duration': 2.0},
        {'id': 'r3', 'duration': 1.0},
        {'id': 'r4', 'duration': 2.5},
        {'id': 'r5', 'duration': 1.5},
    ]
    ref_cuts = [
        CutEvent(timestamp=1.5, cut_type='hard_cut'),
        CutEvent(timestamp=3.5, cut_type='hard_cut'),
        CutEvent(timestamp=4.5, cut_type='dissolve'),
        CutEvent(timestamp=6.0, cut_type='hard_cut'),
        CutEvent(timestamp=7.5, cut_type='hard_cut'),
    ]
    
    template = engine.learn_from_reference(ref_clips, ref_cuts)
    print(f"    Avg duration: {template['average_duration']}s")
    print(f"    Preferred transition: {template['preferred_transition']}")
    print(f"    Suggested pacing: {template['suggested_settings'].get('pacing')}")
    assert template['suggested_settings']['pacing'] == 'fast'
    print("    ✓ Reference learning works")
    
    # Test 5: Serialization
    print("\n[5] Test serialization...")
    import tempfile
    import os
    
    with tempfile.TemporaryDirectory() as tmpdir:
        save_path = os.path.join(tmpdir, 'patterns.json')
        assert engine.save(save_path)
        assert os.path.exists(save_path)
        
        loaded = PatternRecognitionEngine.load(save_path)
        assert loaded is not None
        assert len(loaded.patterns) == len(engine.patterns)
        assert len(loaded.style_signatures) == len(engine.style_signatures)
        print(f"    ✓ Saved and loaded: {len(loaded.patterns)} patterns")
    
    # Test 6: Detect recurring patterns
    print("\n[6] Detect recurring patterns...")
    # Create more patterns to find recurring ones
    for i in range(5):
        engine.patterns.append(EditPattern(
            id=f"test_{i}",
            pattern_type='cut_frequency',
            frequency=0.5 + i * 0.1,
            confidence=0.7,
            timestamps=[1.0, 3.0, 5.0]
        ))
    
    recurring = engine.detect_recurring_patterns(engine.patterns, min_frequency=0.3)
    print(f"    Found {len(recurring)} recurring patterns")
    if recurring:
        print(f"    Type: {recurring[0].pattern_type}")
        print(f"    Frequency: {recurring[0].frequency}")
    print("    ✓ Recurring pattern detection works")
    
    # Test 7: Similar styles
    print("\n[7] Find similar styles...")
    # Add another project with similar style
    engine.style_signatures['project_b'] = StyleSignature(
        id='sig_project_b',
        name='Project B',
        signature_type='dynamic',
        attributes={'average_clip_duration': 2.8, 'video_ratio': 0.67},
        clip_count=5,
        total_duration=14.0
    )
    
    similar = engine.get_similar_styles('test_project', limit=2)
    print(f"    Similar projects: {similar}")
    print("    ✓ Similarity matching works")
    
    print("\n=== ALL SYSTEM 22 TESTS PASSED ===")


if __name__ == '__main__':
    run_tests()
