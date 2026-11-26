#!/usr/bin/env python3
"""
Cosmic Nix — System 24: AI Learning — Edit Suggestion Generator
Phase 10.4: Recommend cuts, suggest B-roll sequences, propose transition points,
generate on-screen text suggestions based on content analysis.
"""

import json
import os
import re
import hashlib
from pathlib import Path
from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, field
from datetime import datetime
from collections import defaultdict


# ===========================================================================
# Suggestion Data Structures
# ===========================================================================

@dataclass
class EditSuggestion:
    """A suggested edit for the user to consider."""
    id: str
    suggestion_type: str  # 'cut_point', 'transition', 'broll', 'text_overlay',
                           # 'color_grade', 'music', 'effect', 'trim', 'split'
    title: str = ""
    description: str = ""
    rationale: str = ""  # Why this suggestion is made
    time_range: Tuple[float, float] = (0, 0)  # Start and end time in seconds
    priority: float = 0.0  # 0-1, higher = more important
    confidence: float = 0.0  # How confident in this suggestion
    status: str = "pending"  # 'pending', 'accepted', 'rejected', 'applied'
    metadata: Dict = field(default_factory=dict)
    created_at: str = ""
    
    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'suggestion_type': self.suggestion_type,
            'title': self.title,
            'description': self.description,
            'rationale': self.rationale,
            'time_range': list(self.time_range),
            'priority': self.priority,
            'confidence': self.confidence,
            'status': self.status,
            'metadata': self.metadata,
            'created_at': self.created_at
        }
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'EditSuggestion':
        return cls(
            id=data.get('id', ''),
            suggestion_type=data.get('suggestion_type', ''),
            title=data.get('title', ''),
            description=data.get('description', ''),
            rationale=data.get('rationale', ''),
            time_range=tuple(data.get('time_range', [0, 0])),
            priority=data.get('priority', 0.0),
            confidence=data.get('confidence', 0.0),
            status=data.get('status', 'pending'),
            metadata=data.get('metadata', {}),
            created_at=data.get('created_at', '')
        )


@dataclass
class SuggestionBatch:
    """A batch of related suggestions."""
    id: str
    batch_type: str  # 'scene_analysis', 'pacing', 'transition', 'text', 'audio'
    description: str = ""
    suggestions: List[EditSuggestion] = field(default_factory=list)
    generated_at: str = ""
    project_context: Dict = field(default_factory=dict)
    
    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'batch_type': self.batch_type,
            'description': self.description,
            'suggestions': [s.to_dict() for s in self.suggestions],
            'generated_at': self.generated_at,
            'project_context': self.project_context
        }
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'SuggestionBatch':
        return cls(
            id=data.get('id', ''),
            batch_type=data.get('batch_type', ''),
            description=data.get('description', ''),
            suggestions=[EditSuggestion.from_dict(s) for s in data.get('suggestions', [])],
            generated_at=data.get('generated_at', ''),
            project_context=data.get('project_context', {})
        )


# ===========================================================================
# Edit Suggestion Engine
# ===========================================================================

class EditSuggestionEngine:
    """
    Generates edit suggestions based on video content analysis.
    Covers: cut points, transitions, B-roll, text overlays, color, music.
    """
    
    def __init__(self, suggestions_file: str = None):
        self.suggestions: Dict[str, EditSuggestion] = {}
        self.batches: Dict[str, SuggestionBatch] = {}
        self.suggestions_file = Path(suggestions_file) if suggestions_file else None
        self._suggestion_id_counter = 0
        self._batch_id_counter = 0
        self._acceptance_history: List[Dict] = []
    
    def _generate_suggestion_id(self, suggestion_type: str) -> str:
        """Generate unique suggestion ID."""
        self._suggestion_id_counter += 1
        slug = re.sub(r'[^a-zA-Z0-9]', '', suggestion_type.lower())[:15]
        return f"sug_{slug}_{self._suggestion_id_counter:04d}"
    
    def _generate_batch_id(self, batch_type: str) -> str:
        """Generate unique batch ID."""
        self._batch_id_counter += 1
        slug = re.sub(r'[^a-zA-Z0-9]', '', batch_type.lower())[:15]
        return f"batch_{slug}_{self._batch_id_counter:04d}"
    
    # ==================== SUGGESTION GENERATION ====================
    
    def generate_cut_point_suggestions(self, transcript: str = None,
                                       timestamps: List[Tuple[float, float, str]] = None,
                                       total_duration: float = 0) -> SuggestionBatch:
        """
        Generate suggestions for cut points based on transcript analysis.
        
        Args:
            transcript: Full transcript text
            timestamps: List of (start, end, text) tuples
            total_duration: Total video duration
        
        Returns:
            SuggestionBatch with cut point suggestions
        """
        batch = SuggestionBatch(
            id=self._generate_batch_id('cut_points'),
            batch_type='cut_points',
            description='Suggested cut points based on content analysis',
            generated_at=datetime.now().isoformat()
        )
        
        if not transcript and not timestamps:
            return batch
        
        # Analyze transcript for natural break points
        if transcript:
            # Look for sentence endings, topic changes
            sentences = re.split(r'(?<=[.!?])\s+', transcript)
            
            # Generate suggestions at sentence boundaries
            if timestamps and len(timestamps) > 1:
                for i in range(1, len(timestamps)):
                    prev_text = timestamps[i-1][2]
                    curr_text = timestamps[i][2]
                    curr_time = timestamps[i][0]
                    
                    # Check if this is a natural break
                    if self._is_natural_break(prev_text, curr_text):
                        suggestion = EditSuggestion(
                            id=self._generate_suggestion_id('cut_point'),
                            suggestion_type='cut_point',
                            title=f'Cut at {curr_time:.1f}s',
                            description=f'Natural break between topics',
                            rationale=f"Topic change detected: '{prev_text[:50]}...' → '{curr_text[:50]}...'",
                            time_range=(curr_time - 0.5, curr_time + 0.5),
                            priority=0.7,
                            confidence=0.6,
                            created_at=datetime.now().isoformat()
                        )
                        batch.suggestions.append(suggestion)
        
        # Add generic pacing suggestions
        if total_duration > 0 and len(batch.suggestions) < 3:
            # Suggest cuts every 15-30 seconds for pacing
            interval = 20  # seconds
            num_suggestions = min(5, int(total_duration / interval))
            
            for i in range(num_suggestions):
                cut_time = (i + 1) * interval
                if cut_time < total_duration:
                    suggestion = EditSuggestion(
                        id=self._generate_suggestion_id('cut_point'),
                        suggestion_type='cut_point',
                        title=f'Pacing cut at {cut_time:.1f}s',
                        description='Suggested cut for pacing',
                        rationale=f'Consider cutting around {cut_time:.0f}s to maintain viewer engagement',
                        time_range=(cut_time - 2, cut_time + 2),
                        priority=0.5,
                        confidence=0.4,
                        created_at=datetime.now().isoformat(),
                        metadata={'suggestion_type': 'pacing', 'interval': interval}
                    )
                    batch.suggestions.append(suggestion)
        
        self.batches[batch.id] = batch
        for s in batch.suggestions:
            self.suggestions[s.id] = s
        
        return batch
    
    def _is_natural_break(self, prev_text: str, curr_text: str) -> bool:
        """Check if two text segments represent a natural break."""
        prev_lower = prev_text.lower()
        curr_lower = curr_text.lower()
        
        # Check for topic words that indicate change
        change_indicators = [
            'now', 'next', 'then', 'finally', 'lastly', 'after that',
            'moving on', 'let\'s talk about', 'another thing', 'also',
            'in addition', 'moreover', 'furthermore', 'on the other hand',
            'however', 'but', 'although', 'therefore', 'so', 'thus',
            'first', 'second', 'third', 'step', 'point'
        ]
        
        # Check if next segment starts with a transition word
        first_words = curr_lower.split()[:5]
        for word in first_words:
            if word in change_indicators:
                return True
        
        # Check for significant word difference (topic change)
        prev_words = set(re.findall(r'\b[a-zA-Z]{4,}\b', prev_lower))
        curr_words = set(re.findall(r'\b[a-zA-Z]{4,}\b', curr_lower))
        
        if prev_words and curr_words:
            overlap = len(prev_words & curr_words) / max(len(prev_words), len(curr_words))
            if overlap < 0.3:  # Less than 30% word overlap suggests topic change
                return True
        
        return False
    
    def generate_transition_suggestions(self, clips: List[Dict],
                                        cut_points: List[float] = None,
                                        video_type: str = 'general') -> SuggestionBatch:
        """
        Generate transition suggestions between clips.
        
        Args:
            clips: List of clip dictionaries
            cut_points: List of timestamps where cuts occur
            video_type: Type of video content
        
        Returns:
            SuggestionBatch with transition suggestions
        """
        batch = SuggestionBatch(
            id=self._generate_batch_id('transitions'),
            batch_type='transitions',
            description='Suggested transitions between clips',
            generated_at=datetime.now().isoformat(),
            project_context={'video_type': video_type}
        )
        
        if not clips or len(clips) < 2:
            return batch
        
        # Determine suitable transitions based on video type
        transition_suggestions = {
            'tutorial': [
                ('crossfade', 0.8, 'Smooth transition for educational content'),
                ('slide', 0.7, 'Clean slide for step transitions'),
            ],
            'vlog': [
                ('jump_cut', 0.9, 'Energetic jump cuts for vlog pacing'),
                ('zoom', 0.7, 'Dynamic zoom for emphasis'),
            ],
            'commercial': [
                ('dissolve', 0.85, 'Professional dissolve for polished look'),
                ('push', 0.75, 'Camera push for product reveals'),
            ],
            'interview': [
                ('crossfade', 0.9, 'Smooth crossfade for interview cuts'),
                ('dip_to_black', 0.7, 'Dip to black for scene separation'),
            ],
            'general': [
                ('crossfade', 0.7, 'Versatile crossfade for most content'),
                ('dissolve', 0.65, 'Soft dissolve for smooth transitions'),
            ]
        }
        
        suggestions = transition_suggestions.get(video_type, transition_suggestions['general'])
        
        # Generate transition suggestions for each clip boundary
        for i in range(len(clips) - 1):
            clip_end = clips[i].get('end_time', clips[i].get('duration', 0))
            if clip_end <= 0:
                continue
            
            # Pick a transition suggestion
            suggestion_data = suggestions[i % len(suggestions)]
            transition_name, priority, rationale = suggestion_data
            
            suggestion = EditSuggestion(
                id=self._generate_suggestion_id('transition'),
                suggestion_type='transition',
                title=f'Add {transition_name} after clip {i+1}',
                description=f'{transition_name} transition',
                rationale=f'{rationale}. Current cut at {clip_end:.1f}s may benefit from transition.',
                time_range=(clip_end - 0.5, clip_end + 0.5),
                priority=priority,
                confidence=0.6,
                created_at=datetime.now().isoformat(),
                metadata={
                    'transition_type': transition_name,
                    'suggested_duration': 0.5,
                    'clip_index': i
                }
            )
            batch.suggestions.append(suggestion)
        
        self.batches[batch.id] = batch
        for s in batch.suggestions:
            self.suggestions[s.id] = s
        
        return batch
    
    def generate_broll_suggestions(self, transcript: str = None,
                                   timestamps: List[Tuple[float, float, str]] = None,
                                   total_duration: float = 0) -> SuggestionBatch:
        """
        Generate B-roll suggestions based on transcript content.
        
        Args:
            transcript: Full transcript text
            timestamps: List of (start, end, text) tuples
            total_duration: Total video duration
        
        Returns:
            SuggestionBatch with B-roll suggestions
        """
        batch = SuggestionBatch(
            id=self._generate_batch_id('broll'),
            batch_type='broll',
            description='Suggested B-roll insertion points',
            generated_at=datetime.now().isoformat()
        )
        
        if not transcript:
            return batch
        
        # Keywords that suggest B-roll opportunities
        broll_keywords = {
            'talking_head': ['talking', 'discussing', 'explaining', 'saying', 'mentioning'],
            'process': ['process', 'step', 'how to', 'make', 'create', 'build', 'do'],
            'location': ['place', 'location', 'here', 'there', 'visit', 'go'],
            'product': ['product', 'item', 'thing', 'object', 'use', 'buy'],
            'action': ['action', 'activity', 'exercise', 'workout', 'run', 'walk'],
            'food': ['food', 'eat', 'drink', 'cook', 'recipe', 'meal'],
            'nature': ['nature', 'outdoor', 'park', 'beach', 'mountain', 'forest'],
            'tech': ['software', 'app', 'computer', 'phone', 'device', 'technology'],
        }
        
        # B-roll suggestions by category
        broll_suggestions = {
            'talking_head': [
                ('close_up', 'Close-up of speaker'),
                ('expression', 'Speaker expression shot'),
                ('hand_gesture', 'Hand gesture detail'),
            ],
            'process': [
                ('hands_working', 'Hands performing the process'),
                ('full_shot', 'Full view of the process'),
                ('detail_shot', 'Close-up of key detail'),
                ('finished_result', 'Final result reveal'),
            ],
            'location': [
                ('establishing_shot', 'Wide establishing shot of location'),
                ('detail', 'Location detail/interest point'),
                ('people', 'People at location'),
            ],
            'product': [
                ('product_shot', 'Clean product shot'),
                ('product_use', 'Product being used'),
                ('product_detail', 'Product detail/close-up'),
            ],
            'action': [
                ('action_shot', 'Action in progress'),
                ('reaction', 'Participant reaction'),
                ('result', 'Action result/outcome'),
            ],
            'food': [
                ('cooking', 'Cooking process'),
                ('plating', 'Food plating/presentation'),
                ('eating', 'Food being enjoyed'),
            ],
            'nature': [
                ('landscape', 'Wide landscape view'),
                ('detail', 'Nature detail (leaf, flower, etc.)'),
                ('wildlife', 'Wildlife/animal if present'),
            ],
            'tech': [
                ('screen_capture', 'Screen capture of software'),
                ('device', 'Device in use'),
                ('interface', 'UI/interface close-up'),
            ],
        }
        
        # Analyze transcript for B-roll opportunities
        sentences = re.split(r'(?<=[.!?])\s+', transcript) if transcript else []
        
        for i, sentence in enumerate(sentences):
            if not sentence or len(sentence.strip()) < 10:
                continue
            
            sentence_lower = sentence.lower()
            time_start = timestamps[i][0] if timestamps and i < len(timestamps) else i * 5
            time_end = timestamps[i][1] if timestamps and i < len(timestamps) else time_start + 5
            
            # Check for B-roll keywords
            for category, keywords in broll_keywords.items():
                if any(kw in sentence_lower for kw in keywords):
                    suggestions = broll_suggestions.get(category, [('generic', 'Generic B-roll')])
                    
                    # Add 1-2 B-roll suggestions for this segment
                    for s in suggestions[:2]:
                        suggestion = EditSuggestion(
                            id=self._generate_suggestion_id('broll'),
                            suggestion_type='broll',
                            title=f'B-roll: {s[1]}',
                            description=f'Insert {s[0]} B-roll while discussing: "{sentence[:60]}..."',
                            rationale=f'This segment discusses {category.replace("_", " ")}. '
                                     f'{s[1]} would enhance visual interest.',
                            time_range=(time_start, time_end),
                            priority=0.75,
                            confidence=0.65,
                            created_at=datetime.now().isoformat(),
                            metadata={
                                'category': category,
                                'broll_type': s[0],
                                'description': s[1],
                                'duration_hint': min(3, time_end - time_start)
                            }
                        )
                        batch.suggestions.append(suggestion)
                    
                    break  # One category per sentence
        
        self.batches[batch.id] = batch
        for s in batch.suggestions:
            self.suggestions[s.id] = s
        
        return batch
    
    def generate_text_overlay_suggestions(self, transcript: str = None,
                                          timestamps: List[Tuple[float, float, str]] = None,
                                          total_duration: float = 0) -> SuggestionBatch:
        """
        Generate on-screen text overlay suggestions.
        
        Args:
            transcript: Full transcript text
            timestamps: List of (start, end, text) tuples
            total_duration: Total video duration
        
        Returns:
            SuggestionBatch with text overlay suggestions
        """
        batch = SuggestionBatch(
            id=self._generate_batch_id('text_overlay'),
            batch_type='text_overlay',
            description='Suggested text overlays and captions',
            generated_at=datetime.now().isoformat()
        )
        
        if not transcript:
            return batch
        
        # Patterns that suggest text overlays
        text_patterns = [
            (r'\b(key point|important|remember|note that|keep in mind)\b', 
             'key_point', 'Key Point', 0.9),
            (r'\b(pro tip|helpful hint|did you know|trick|secret)\b',
             'pro_tip', 'Pro Tip', 0.95),
            (r'\b(summary|in conclusion|to summarize|in short)\b',
             'summary', 'Summary', 0.85),
            (r'\b(definition|means|is where|refers to)\b',
             'definition', 'Definition', 0.8),
            (r'\b(stat|statistic|according to|study shows|research)\b',
             'statistic', 'Statistic', 0.85),
            (r'\b(watch out|warning|caution|be careful|avoid)\b',
             'warning', 'Warning', 0.9),
            (r'\b(question|ask yourself|think about)\b',
             'question', 'Question', 0.7),
        ]
        
        sentences = re.split(r'(?<=[.!?])\s+', transcript) if transcript else []
        
        for i, sentence in enumerate(sentences):
            if not sentence or len(sentence.strip()) < 10:
                continue
            
            time_start = timestamps[i][0] if timestamps and i < len(timestamps) else i * 5
            
            for pattern, text_type, title, priority in text_patterns:
                match = re.search(pattern, sentence, re.IGNORECASE)
                if match:
                    # Extract the key text for the overlay
                    overlay_text = sentence[:80].strip()
                    if len(overlay_text) > 60:
                        overlay_text = overlay_text[:57] + '...'
                    
                    suggestion = EditSuggestion(
                        id=self._generate_suggestion_id('text_overlay'),
                        suggestion_type='text_overlay',
                        title=f'{title}: "{overlay_text}"',
                        description=f'{title} text overlay',
                        rationale=f'This segment contains a {text_type.replace("_", " ")} '
                                 f'that would benefit from on-screen text reinforcement.',
                        time_range=(time_start, min(time_start + 5, total_duration)),
                        priority=priority,
                        confidence=0.7,
                        created_at=datetime.now().isoformat(),
                        metadata={
                            'text_type': text_type,
                            'suggested_text': overlay_text,
                            'style_suggestion': self._get_text_style(text_type)
                        }
                    )
                    batch.suggestions.append(suggestion)
                    
                    # Only one text suggestion per sentence
                    break
        
        self.batches[batch.id] = batch
        for s in batch.suggestions:
            self.suggestions[s.id] = s
        
        return batch
    
    def _get_text_style(self, text_type: str) -> str:
        """Get suggested text style for a text type."""
        styles = {
            'key_point': 'Bold, accent color, center-bottom',
            'pro_tip': 'Highlighted box, accent border, lower-third',
            'summary': 'Simple text, white, bottom of screen',
            'definition': 'Italic, slightly larger, centered',
            'statistic': 'Large bold number, colored, center',
            'warning': 'Highlighted with warning color, bold',
            'question': 'Italic, question mark icon, lower-third',
        }
        return styles.get(text_type, 'Standard lower-third')
    
    def generate_all_suggestions(self, transcript: str = None,
                                 timestamps: List[Tuple[float, float, str]] = None,
                                 clips: List[Dict] = None,
                                 total_duration: float = 0,
                                 video_type: str = 'general') -> Dict[str, SuggestionBatch]:
        """
        Generate all types of suggestions for a video.
        
        Returns:
            Dict of batch_id -> SuggestionBatch
        """
        all_batches = {}
        
        # Generate cut point suggestions
        if transcript or timestamps:
            cut_batch = self.generate_cut_point_suggestions(
                transcript, timestamps, total_duration
            )
            all_batches[cut_batch.id] = cut_batch
        
        # Generate transition suggestions
        if clips:
            trans_batch = self.generate_transition_suggestions(
                clips, video_type=video_type
            )
            all_batches[trans_batch.id] = trans_batch
        
        # Generate B-roll suggestions
        if transcript or timestamps:
            broll_batch = self.generate_broll_suggestions(
                transcript, timestamps, total_duration
            )
            all_batches[broll_batch.id] = broll_batch
        
        # Generate text overlay suggestions
        if transcript or timestamps:
            text_batch = self.generate_text_overlay_suggestions(
                transcript, timestamps, total_duration
            )
            all_batches[text_batch.id] = text_batch
        
        return all_batches
    
    # ==================== SUGGESTION MANAGEMENT ====================
    
    def accept_suggestion(self, suggestion_id: str) -> bool:
        """Mark a suggestion as accepted."""
        if suggestion_id in self.suggestions:
            self.suggestions[suggestion_id].status = 'accepted'
            self.suggestions[suggestion_id].created_at = datetime.now().isoformat()
            self._acceptance_history.append({
                'suggestion_id': suggestion_id,
                'action': 'accepted',
                'timestamp': datetime.now().isoformat()
            })
            return True
        return False
    
    def reject_suggestion(self, suggestion_id: str) -> bool:
        """Mark a suggestion as rejected."""
        if suggestion_id in self.suggestions:
            self.suggestions[suggestion_id].status = 'rejected'
            self.suggestions[suggestion_id].created_at = datetime.now().isoformat()
            self._acceptance_history.append({
                'suggestion_id': suggestion_id,
                'action': 'rejected',
                'timestamp': datetime.now().isoformat()
            })
            return True
        return False
    
    def apply_suggestion(self, suggestion_id: str) -> bool:
        """Mark a suggestion as applied (implemented in the project)."""
        if suggestion_id in self.suggestions:
            self.suggestions[suggestion_id].status = 'applied'
            self.suggestions[suggestion_id].created_at = datetime.now().isoformat()
            self._acceptance_history.append({
                'suggestion_id': suggestion_id,
                'action': 'applied',
                'timestamp': datetime.now().isoformat()
            })
            return True
        return False
    
    def get_suggestions_by_status(self, status: str) -> List[EditSuggestion]:
        """Get suggestions filtered by status."""
        return [s for s in self.suggestions.values() if s.status == status]
    
    def get_suggestions_by_type(self, suggestion_type: str) -> List[EditSuggestion]:
        """Get suggestions filtered by type."""
        return [s for s in self.suggestions.values() if s.suggestion_type == suggestion_type]
    
    def get_pending_suggestions(self) -> List[EditSuggestion]:
        """Get all pending suggestions sorted by priority."""
        pending = [s for s in self.suggestions.values() if s.status == 'pending']
        pending.sort(key=lambda s: s.priority, reverse=True)
        return pending
    
    def get_suggestion_stats(self) -> Dict:
        """Get suggestion statistics."""
        total = len(self.suggestions)
        if total == 0:
            return {'total': 0}
        
        status_counts = defaultdict(int)
        type_counts = defaultdict(int)
        
        for s in self.suggestions.values():
            status_counts[s.status] += 1
            type_counts[s.suggestion_type] += 1
        
        # Calculate acceptance rate
        accepted = status_counts.get('accepted', 0) + status_counts.get('applied', 0)
        acceptance_rate = (accepted / total * 100) if total > 0 else 0
        
        return {
            'total': total,
            'by_status': dict(status_counts),
            'by_type': dict(type_counts),
            'acceptance_rate': round(acceptance_rate, 1),
            'pending_count': status_counts.get('pending', 0),
            'accepted_count': status_counts.get('accepted', 0),
            'rejected_count': status_counts.get('rejected', 0),
            'applied_count': status_counts.get('applied', 0),
        }
    
    # ==================== SERIALIZATION ====================
    
    def to_dict(self) -> Dict:
        """Serialize all suggestions and batches."""
        return {
            'suggestions': [s.to_dict() for s in self.suggestions.values()],
            'batches': {k: v.to_dict() for k, v in self.batches.items()},
            'acceptance_history': self._acceptance_history,
            'stats': self.get_suggestion_stats(),
            'timestamp': datetime.now().isoformat()
        }
    
    def to_json(self, indent: int = 2) -> str:
        """Serialize to JSON string."""
        return json.dumps(self.to_dict(), indent=indent, default=str)
    
    def save(self, path: str = None) -> bool:
        """Save suggestions to file."""
        save_path = Path(path) if path else self.suggestions_file
        if not save_path:
            return False
        
        try:
            save_path.parent.mkdir(parents=True, exist_ok=True)
            save_path.write_text(self.to_json())
            self.suggestions_file = save_path
            return True
        except Exception as e:
            print(f"[SuggestionEngine] Save failed: {e}")
            return False
    
    @classmethod
    def load(cls, path: str) -> Optional['EditSuggestionEngine']:
        """Load suggestions from file."""
        try:
            data = json.loads(Path(path).read_text())
            engine = cls(path)
            
            for sug_data in data.get('suggestions', []):
                sug = EditSuggestion.from_dict(sug_data)
                engine.suggestions[sug.id] = sug
            
            for batch_id, batch_data in data.get('batches', {}).items():
                batch = SuggestionBatch.from_dict(batch_data)
                engine.batches[batch_id] = batch
            
            engine._acceptance_history = data.get('acceptance_history', [])
            
            return engine
        except Exception as e:
            print(f"[SuggestionEngine] Load failed: {e}")
            return None
    
    def clear(self):
        """Clear all suggestions and batches."""
        self.suggestions.clear()
        self.batches.clear()
        self._acceptance_history.clear()
        self._suggestion_id_counter = 0
        self._batch_id_counter = 0


# ===========================================================================
# Global Instance
# ===========================================================================

_suggestion_engine: Optional[EditSuggestionEngine] = None

def get_suggestion_engine(suggestions_file: str = None) -> EditSuggestionEngine:
    """Get or create the suggestion engine."""
    global _suggestion_engine
    if _suggestion_engine is None:
        _suggestion_engine = EditSuggestionEngine(suggestions_file)
    return _suggestion_engine

def reset_suggestion_engine():
    """Reset the suggestion engine (for testing)."""
    global _suggestion_engine
    _suggestion_engine = EditSuggestionEngine()


# ===========================================================================
# Tests
# ===========================================================================

def run_tests():
    """Run suggestion engine tests."""
    print("=== System 24: Edit Suggestion Tests ===\n")
    
    # Test 1: Generate cut point suggestions
    print("[1] Generate cut point suggestions...")
    engine = EditSuggestionEngine()
    
    transcript = """
    Hello and welcome to this video. Today we're going to talk about video editing.
    First, let's discuss the basics of cutting. A good cut should feel natural.
    Now let's move on to transitions. Transitions help connect your clips smoothly.
    Next, we'll cover color grading. Color grading sets the mood of your video.
    Finally, let's talk about audio. Good audio is essential for quality videos.
    """
    
    timestamps = [
        (0, 5, "Hello and welcome to this video. Today we're going to talk about video editing."),
        (5, 10, "First, let's discuss the basics of cutting. A good cut should feel natural."),
        (10, 15, "Now let's move on to transitions. Transitions help connect your clips smoothly."),
        (15, 20, "Next, we'll cover color grading. Color grading sets the mood of your video."),
        (20, 25, "Finally, let's talk about audio. Good audio is essential for quality videos."),
    ]
    
    batch = engine.generate_cut_point_suggestions(transcript, timestamps, 25)
    assert batch.id.startswith('batch_')
    assert len(batch.suggestions) > 0
    print(f"    Generated {len(batch.suggestions)} cut point suggestions")
    for s in batch.suggestions[:3]:
        print(f"      - {s.title} (priority: {s.priority})")
    print("    ✓ Cut point suggestions work")
    
    # Test 2: Generate transition suggestions
    print("\n[2] Generate transition suggestions...")
    clips = [
        {'id': 'c1', 'start_time': 0, 'end_time': 5, 'duration': 5},
        {'id': 'c2', 'start_time': 5, 'end_time': 10, 'duration': 5},
        {'id': 'c3', 'start_time': 10, 'end_time': 15, 'duration': 5},
    ]
    
    trans_batch = engine.generate_transition_suggestions(clips, video_type='tutorial')
    assert trans_batch.id.startswith('batch_')
    assert len(trans_batch.suggestions) > 0
    print(f"    Generated {len(trans_batch.suggestions)} transition suggestions")
    for s in trans_batch.suggestions:
        print(f"      - {s.title} [{s.metadata.get('transition_type')}]")
    print("    ✓ Transition suggestions work")
    
    # Test 3: Generate B-roll suggestions
    print("\n[3] Generate B-roll suggestions...")
    broll_batch = engine.generate_broll_suggestions(transcript, timestamps, 25)
    assert len(broll_batch.suggestions) > 0
    print(f"    Generated {len(broll_batch.suggestions)} B-roll suggestions")
    for s in broll_batch.suggestions[:3]:
        print(f"      - {s.title}")
    print("    ✓ B-roll suggestions work")
    
    # Test 4: Generate text overlay suggestions
    print("\n[4] Generate text overlay suggestions...")
    text_batch = engine.generate_text_overlay_suggestions(transcript, timestamps, 25)
    # Transcript may or may not have text overlay-worthy content
    print(f"    Generated {len(text_batch.suggestions)} text overlay suggestions")
    if text_batch.suggestions:
        for s in text_batch.suggestions[:3]:
            print(f"      - {s.title}")
    print("    ✓ Text overlay suggestions work")
    
    # Test 4b: Generate with content that has overlay-worthy text
    print("\n[4b] Test with overlay-worthy content...")
    overlay_transcript = """
        Here's a key point: always save your project frequently.
        Pro tip: Use keyboard shortcuts to speed up your workflow.
        Did you know that AI can help with editing?
        In conclusion, video editing is both art and science.
        The definition of a cut is a transition between clips.
        Watch out for audio levels that are too high!
        What questions should you ask when editing?
    """
    overlay_timestamps = [
        (0, 4, "Here's a key point: always save your project frequently."),
        (4, 8, "Pro tip: Use keyboard shortcuts to speed up your workflow."),
        (8, 12, "Did you know that AI can help with editing?"),
        (12, 16, "In conclusion, video editing is both art and science."),
        (16, 20, "The definition of a cut is a transition between clips."),
        (20, 24, "Watch out for audio levels that are too high!"),
        (24, 28, "What questions should you ask when editing?"),
    ]
    text_batch2 = engine.generate_text_overlay_suggestions(overlay_transcript, overlay_timestamps, 28)
    assert len(text_batch2.suggestions) > 0, "Should find overlay-worthy text"
    print(f"    Generated {len(text_batch2.suggestions)} text overlay suggestions")
    for s in text_batch2.suggestions[:3]:
        print(f"      - {s.title}")
    
    # Test 5: Generate all suggestions
    print("\n[5] Generate all suggestions...")
    all_batches = engine.generate_all_suggestions(
        transcript, timestamps, clips, 25, 'tutorial'
    )
    assert len(all_batches) > 0
    print(f"    Generated {len(all_batches)} suggestion batches:")
    for batch_id, batch in all_batches.items():
        print(f"      - {batch.batch_type}: {len(batch.suggestions)} suggestions")
    print("    ✓ All suggestions generated")
    
    # Test 6: Accept/reject suggestions
    print("\n[6] Test suggestion acceptance...")
    pending = engine.get_pending_suggestions()
    if pending:
        sug_id = pending[0].id
        engine.accept_suggestion(sug_id)
        assert engine.suggestions[sug_id].status == 'accepted'
        print(f"    Accepted suggestion: {sug_id}")
        
        # Test rejection
        sug_id2 = pending[1].id if len(pending) > 1 else pending[0].id
        engine.reject_suggestion(sug_id2)
        assert engine.suggestions[sug_id2].status == 'rejected'
        print(f"    Rejected suggestion: {sug_id2}")
    print("    ✓ Suggestion acceptance/rejection works")
    
    # Test 7: Get stats
    print("\n[7] Get suggestion stats...")
    stats = engine.get_suggestion_stats()
    print(f"    Total: {stats['total']}")
    print(f"    By status: {stats['by_status']}")
    print(f"    Acceptance rate: {stats['acceptance_rate']}%")
    print("    ✓ Stats work")
    
    # Test 8: Serialization
    print("\n[8] Test serialization...")
    import tempfile
    import os
    
    with tempfile.TemporaryDirectory() as tmpdir:
        save_path = os.path.join(tmpdir, 'suggestions.json')
        assert engine.save(save_path)
        assert os.path.exists(save_path)
        
        loaded = EditSuggestionEngine.load(save_path)
        assert loaded is not None
        assert len(loaded.suggestions) == len(engine.suggestions)
        assert len(loaded.batches) == len(engine.batches)
        print(f"    ✓ Saved and loaded: {len(loaded.suggestions)} suggestions")
    
    print("\n=== ALL SYSTEM 24 TESTS PASSED ===")


if __name__ == '__main__':
    run_tests()
