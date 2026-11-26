#!/usr/bin/env python3
"""
Cosmic Nix — System 23: AI Learning — Trend Analysis System
Phase 10.3: Analyze trending content, editing techniques, music/audio patterns,
build trend recommendation engine for edit suggestions.
"""

import json
import os
import re
import time
from pathlib import Path
from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, field
from datetime import datetime
from collections import defaultdict
import hashlib


# ===========================================================================
# Trend Data Structures
# ===========================================================================

@dataclass
class TrendEntry:
    """Represents a trending item."""
    id: str
    trend_type: str  # 'editing_technique', 'transition', 'effect', 'music_genre',
                     # 'text_style', 'color_grade', 'thumbnail_style', 'format'
    name: str
    description: str = ""
    popularity: float = 0.0  # 0-1 scale
    trend_score: float = 0.0  # Combined trend score
    category: str = ""
    tags: List[str] = field(default_factory=list)
    first_detected: str = ""
    last_updated: str = ""
    source: str = ""  # Where this trend was detected
    metadata: Dict = field(default_factory=dict)
    
    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'trend_type': self.trend_type,
            'name': self.name,
            'description': self.description,
            'popularity': self.popularity,
            'trend_score': self.trend_score,
            'category': self.category,
            'tags': self.tags,
            'first_detected': self.first_detected,
            'last_updated': self.last_updated,
            'source': self.source,
            'metadata': self.metadata
        }
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'TrendEntry':
        return cls(
            id=data.get('id', ''),
            trend_type=data.get('trend_type', ''),
            name=data.get('name', ''),
            description=data.get('description', ''),
            popularity=data.get('popularity', 0.0),
            trend_score=data.get('trend_score', 0.0),
            category=data.get('category', ''),
            tags=data.get('tags', []),
            first_detected=data.get('first_detected', ''),
            last_updated=data.get('last_updated', ''),
            source=data.get('source', ''),
            metadata=data.get('metadata', {})
        )


@dataclass
class TrendCategory:
    """Trend category with aggregated stats."""
    name: str
    trend_count: int = 0
    average_popularity: float = 0.0
    top_trends: List[str] = field(default_factory=list)  # Trend IDs
    description: str = ""
    
    def to_dict(self) -> Dict:
        return {
            'name': self.name,
            'trend_count': self.trend_count,
            'average_popularity': self.average_popularity,
            'top_trends': self.top_trends,
            'description': self.description
        }
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'TrendCategory':
        return cls(
            name=data.get('name', ''),
            trend_count=data.get('trend_count', 0),
            average_popularity=data.get('average_popularity', 0.0),
            top_trends=data.get('top_trends', []),
            description=data.get('description', '')
        )


@dataclass
class TrendRecommendation:
    """A trend-based recommendation for edits."""
    id: str
    recommendation_type: str  # 'transition', 'effect', 'text_style', 'music',
                               # 'color_grade', 'shot_length', 'pacing'
    suggested_item: str  # What to use
    reason: str = ""  # Why this is recommended
    confidence: float = 0.0
    trend_strength: float = 0.0  # How strong is this trend
    compatibility: float = 0.0  # How well it fits the current project
    alternatives: List[str] = field(default_factory=list)
    timestamp: str = ""
    
    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'recommendation_type': self.recommendation_type,
            'suggested_item': self.suggested_item,
            'reason': self.reason,
            'confidence': self.confidence,
            'trend_strength': self.trend_strength,
            'compatibility': self.compatibility,
            'alternatives': self.alternatives,
            'timestamp': self.timestamp
        }
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'TrendRecommendation':
        return cls(
            id=data.get('id', ''),
            recommendation_type=data.get('recommendation_type', ''),
            suggested_item=data.get('suggested_item', ''),
            reason=data.get('reason', ''),
            confidence=data.get('confidence', 0.0),
            trend_strength=data.get('trend_strength', 0.0),
            compatibility=data.get('compatibility', 0.0),
            alternatives=data.get('alternatives', []),
            timestamp=data.get('timestamp', '')
        )


# ===========================================================================
# Trend Analysis Engine
# ===========================================================================

class TrendAnalysisEngine:
    """
    Analyzes trending content and provides recommendations based on trends.
    Tracks editing techniques, transitions, effects, music styles, etc.
    """
    
    def __init__(self, trends_file: str = None):
        self.trends: Dict[str, TrendEntry] = {}
        self.categories: Dict[str, TrendCategory] = {}
        self.recommendations_cache: Dict[str, List[TrendRecommendation]] = {}
        self.trends_file = Path(trends_file) if trends_file else None
        self._trend_id_counter = 0
        self._last_analysis: Dict = {}
    
    def _generate_trend_id(self, trend_type: str, name: str) -> str:
        """Generate unique trend ID."""
        self._trend_id_counter += 1
        slug = re.sub(r'[^a-zA-Z0-9]', '', name.lower())[:25]
        type_slug = re.sub(r'[^a-zA-Z0-9]', '', trend_type.lower())[:15]
        hash_suffix = hashlib.md5(f"{type_slug}_{slug}".encode()).hexdigest()[:8]
        return f"trend_{type_slug}_{slug}_{hash_suffix}"
    
    # ==================== TREND MANAGEMENT ====================
    
    def add_trend(self, trend_type: str, name: str, 
                  description: str = "",
                  popularity: float = 0.5,
                  category: str = "",
                  tags: List[str] = None,
                  source: str = "internal",
                  metadata: Dict = None) -> TrendEntry:
        """Add or update a trend."""
        # Check if trend exists
        existing_id = self._find_trend_id(trend_type, name)
        if existing_id and existing_id in self.trends:
            trend = self.trends[existing_id]
            # Update popularity with exponential moving average
            trend.popularity = trend.popularity * 0.7 + popularity * 0.3
            trend.trend_score = self._calculate_trend_score(trend)
            trend.last_updated = datetime.now().isoformat()
            trend.source = source
            if metadata:
                trend.metadata.update(metadata)
            return trend
        
        # Create new trend
        trend = TrendEntry(
            id=self._generate_trend_id(trend_type, name),
            trend_type=trend_type,
            name=name,
            description=description,
            popularity=popularity,
            trend_score=self._calculate_trend_score(TrendEntry(
                id='', trend_type=trend_type, name=name, popularity=popularity
            )),
            category=category,
            tags=tags or [],
            first_detected=datetime.now().isoformat(),
            last_updated=datetime.now().isoformat(),
            source=source,
            metadata=metadata or {}
        )
        trend.trend_score = self._calculate_trend_score(trend)
        self.trends[trend.id] = trend
        
        # Update category
        if category:
            self._update_category(category, trend)
        
        return trend
    
    def _find_trend_id(self, trend_type: str, name: str) -> Optional[str]:
        """Find existing trend ID by type and name."""
        name_lower = name.lower().strip()
        for trend_id, trend in self.trends.items():
            if trend.trend_type == trend_type and trend.name.lower() == name_lower:
                return trend_id
        return None
    
    def _calculate_trend_score(self, trend: TrendEntry) -> float:
        """Calculate combined trend score from popularity and recency."""
        # Base score from popularity
        try:
            score = float(trend.popularity)
        except (TypeError, ValueError):
            score = 0.5
        
        # Boost for recently updated trends
        try:
            last_update = datetime.fromisoformat(trend.last_updated)
            hours_since_update = (datetime.now() - last_update).total_seconds() / 3600
            if hours_since_update < 24:
                score *= 1.2  # 20% boost for trends updated in last 24h
            elif hours_since_update < 72:
                score *= 1.1
        except:
            pass
        
        return min(1.0, score)
    
    def _update_category(self, category: str, trend: TrendEntry):
        """Update category with new trend."""
        if category not in self.categories:
            self.categories[category] = TrendCategory(
                name=category,
                description=self._get_category_description(category)
            )
        
        cat = self.categories[category]
        cat.trend_count = len([t for t in self.trends.values() 
                              if t.category == category])
        
        # Update top trends by trend_score
        cat_trends = [(tid, t) for tid, t in self.trends.items() 
                     if t.category == category]
        cat_trends.sort(key=lambda x: x[1].trend_score, reverse=True)
        cat.top_trends = [tid for tid, _ in cat_trends[:5]]
        
        # Calculate average popularity
        if cat_trends:
            cat.average_popularity = sum(t.trend_score for _, t in cat_trends) / len(cat_trends)
    
    def _get_category_description(self, category: str) -> str:
        """Get category description."""
        descriptions = {
            'transitions': 'Video transition techniques and effects',
            'effects': 'Visual effects and VFX techniques',
            'text_styles': 'On-screen text and typography styles',
            'music': 'Music genres and audio trends',
            'color_grading': 'Color grading and film look trends',
            'thumbnails': 'Thumbnail design and click-through optimization',
            'formats': 'Video formats and aspect ratios',
            'editing_techniques': 'General editing techniques and patterns',
        }
        return descriptions.get(category, f'{category} trends')
    
    def get_trend(self, trend_id: str) -> Optional[TrendEntry]:
        """Get trend by ID."""
        return self.trends.get(trend_id)
    
    def get_trends_by_type(self, trend_type: str) -> List[TrendEntry]:
        """Get all trends of a specific type."""
        return [t for t in self.trends.values() if t.trend_type == trend_type]
    
    def get_trends_by_category(self, category: str) -> List[TrendEntry]:
        """Get all trends in a category."""
        return [t for t in self.trends.values() if t.category == category]
    
    def get_top_trends(self, limit: int = 10, trend_type: str = None,
                      category: str = None) -> List[TrendEntry]:
        """Get top trending items sorted by trend score."""
        trends = list(self.trends.values())
        
        if trend_type:
            trends = [t for t in trends if t.trend_type == trend_type]
        if category:
            trends = [t for t in trends if t.category == category]
        
        trends.sort(key=lambda t: t.trend_score, reverse=True)
        return trends[:limit]
    
    def search_trends(self, query: str, limit: int = 10) -> List[TrendEntry]:
        """Search trends by name or tags."""
        query_lower = query.lower()
        results = []
        
        for trend in self.trends.values():
            if query_lower in trend.name.lower():
                results.append(trend)
            elif any(query_lower in tag.lower() for tag in trend.tags):
                results.append(trend)
            elif query_lower in trend.description.lower():
                results.append(trend)
        
        results.sort(key=lambda t: t.trend_score, reverse=True)
        return results[:limit]
    
    # ==================== TREND ANALYSIS ====================
    
    def analyze_trend_health(self) -> Dict:
        """Analyze overall trend health and statistics."""
        if not self.trends:
            return {'status': 'empty', 'message': 'No trends tracked yet'}
        
        total_trends = len(self.trends)
        by_type = defaultdict(int)
        by_category = defaultdict(int)
        
        for trend in self.trends.values():
            by_type[trend.trend_type] += 1
            if trend.category:
                by_category[trend.category] += 1
        
        # Calculate average popularity
        avg_popularity = sum(t.popularity for t in self.trends.values()) / total_trends
        
        # Count trending vs declining
        trending = sum(1 for t in self.trends.values() if t.trend_score > 0.6)
        stable = sum(1 for t in self.trends.values() if 0.3 <= t.trend_score <= 0.6)
        declining = sum(1 for t in self.trends.values() if t.trend_score < 0.3)
        
        return {
            'total_trends': total_trends,
            'average_popularity': round(avg_popularity, 2),
            'by_type': dict(by_type),
            'by_category': dict(by_category),
            'trending_count': trending,
            'stable_count': stable,
            'declining_count': declining,
            'categories': len(self.categories)
        }
    
    # ==================== RECOMMENDATIONS ====================
    
    def generate_recommendations(self, project_context: Dict = None) -> List[TrendRecommendation]:
        """
        Generate trend-based recommendations for a project.
        
        Args:
            project_context: Optional dict with project info like:
                - video_type: 'tutorial', 'vlog', 'commercial', etc.
                - target_platform: 'youtube', 'tiktok', 'instagram', etc.
                - duration: video duration in seconds
                - style_preferences: dict of user preferences
        
        Returns:
            List of TrendRecommendation objects
        """
        recommendations = []
        now = datetime.now().isoformat()
        
        # Get project context
        video_type = project_context.get('video_type', 'general') if project_context else 'general'
        target_platform = project_context.get('target_platform', 'youtube') if project_context else 'youtube'
        
        # Recommended transitions based on video type
        if video_type == 'tutorial':
            transition_trends = self.get_top_trends(limit=5, trend_type='transition',
                                                    category='transitions')
            for trend in transition_trends[:3]:
                recommendations.append(TrendRecommendation(
                    id=f"rec_{datetime.now().strftime('%Y%m%d_%H%M%S')}_{len(recommendations)}",
                    recommendation_type='transition',
                    suggested_item=trend.name,
                    reason=f"Trending transition for tutorials: {trend.description}",
                    confidence=trend.trend_score * 0.8,
                    trend_strength=trend.trend_score,
                    compatibility=0.7 if 'dissolve' in trend.name.lower() else 0.5,
                    alternatives=[t.name for t in transition_trends[3:5]],
                    timestamp=now
                ))
        
        # Recommended text styles
        text_trends = self.get_top_trends(limit=5, trend_type='text_style',
                                         category='text_styles')
        for trend in text_trends[:2]:
            recommendations.append(TrendRecommendation(
                id=f"rec_{datetime.now().strftime('%Y%m%d_%H%M%S')}_{len(recommendations)}",
                recommendation_type='text_style',
                suggested_item=trend.name,
                reason=f"Popular text style: {trend.description}",
                confidence=trend.trend_score * 0.7,
                trend_strength=trend.trend_score,
                compatibility=0.6,
                alternatives=[t.name for t in text_trends[2:3]],
                timestamp=now
            ))
        
        # Platform-specific recommendations
        if target_platform == 'tiktok':
            recommendations.append(TrendRecommendation(
                id=f"rec_{datetime.now().strftime('%Y%m%d_%H%M%S')}_{len(recommendations)}",
                recommendation_type='shot_length',
                suggested_item='Quick cuts (1-3 seconds)',
                reason='TikTok favors fast-paced content with quick cuts',
                confidence=0.85,
                trend_strength=0.9,
                compatibility=0.9,
                timestamp=now
            ))
        elif target_platform == 'youtube':
            recommendations.append(TrendRecommendation(
                id=f"rec_{datetime.now().strftime('%Y%m%d_%H%M%S')}_{len(recommendations)}",
                recommendation_type='shot_length',
                suggested_item='Medium shots (3-8 seconds)',
                reason='YouTube content benefits from medium-paced editing',
                confidence=0.75,
                trend_strength=0.7,
                compatibility=0.8,
                timestamp=now
            ))
        elif target_platform == 'instagram':
            recommendations.append(TrendRecommendation(
                id=f"rec_{datetime.now().strftime('%Y%m%d_%H%M%S')}_{len(recommendations)}",
                recommendation_type='shot_length',
                suggested_item='Vertical format, quick cuts',
                reason='Instagram Reels prefer vertical format with fast pacing',
                confidence=0.8,
                trend_strength=0.8,
                compatibility=0.85,
                timestamp=now
            ))
        
        # Color grading recommendations based on video type
        if video_type == 'vlog':
            self.add_trend('color_grade', 'Warm & Filmic', 
                          'Warm color tone with filmic look, popular for vlogs',
                          popularity=0.8, category='color_grading',
                          tags=['warm', 'filmic', 'vlog', 'golden'])
            
            recommendations.append(TrendRecommendation(
                id=f"rec_{datetime.now().strftime('%Y%m%d_%H%M%S')}_{len(recommendations)}",
                recommendation_type='color_grade',
                suggested_item='Warm & Filmic',
                reason='Popular color grade for vlog-style content',
                confidence=0.75,
                trend_strength=0.8,
                compatibility=0.7,
                alternatives=['Cool & Modern', 'Vivid & Saturated'],
                timestamp=now
            ))
        
        # Deduplicate by recommendation_type (keep highest confidence)
        seen_types = set()
        unique_recs = []
        for rec in recommendations:
            if rec.recommendation_type not in seen_types:
                seen_types.add(rec.recommendation_type)
                unique_recs.append(rec)
        
        self.recommendations_cache[f"{video_type}_{target_platform}"] = unique_recs
        return unique_recs
    
    def get_recommendations(self, video_type: str = 'general',
                           target_platform: str = 'youtube') -> List[TrendRecommendation]:
        """Get cached recommendations for a video type and platform."""
        cache_key = f"{video_type}_{target_platform}"
        if cache_key in self.recommendations_cache:
            return self.recommendations_cache[cache_key]
        
        context = {'video_type': video_type, 'target_platform': target_platform}
        return self.generate_recommendations(context)
    
    # ==================== SEED TRENDS ====================
    
    def seed_initial_trends(self):
        """Seed initial trends for common categories."""
        if self.trends:
            return  # Already has trends
        
        # Editing techniques
        techniques = [
            ('Jump Cut', 'Abrupt cut between similar shots, popular in vlogs', 
             0.7, 'editing_techniques', ['fast', 'jump', 'vlog']),
            ('Match Cut', 'Cut between matching visual elements',
             0.6, 'editing_techniques', ['visual', 'match', 'seamless']),
            ('L-Cut', 'Audio from next shot starts before video cuts',
             0.5, 'editing_techniques', ['audio', 'overlap', 'dialogue']),
            ('J-Cut', 'Audio from previous shot continues into next',
             0.5, 'editing_techniques', ['audio', 'overlap', 'dialogue']),
            ('Crossfade/Dissolve', 'Gradual transition between shots',
             0.8, 'editing_techniques', ['smooth', 'dissolve', 'fade']),
            ('Fade In', 'Gradual appearance from black',
             0.75, 'transitions', ['fade', 'intro', 'opening']),
            ('Fade Out', 'Gradual disappearance to black',
             0.75, 'transitions', ['fade', 'outro', 'closing']),
            ('Dip to Black', 'Quick dip to black between scenes',
             0.65, 'transitions', ['dip', 'black', 'scene_change']),
            ('Dip to White', 'Quick dip to white between scenes',
             0.55, 'transitions', ['dip', 'white', 'clean']),
            ('Wipe Transition', 'Linear wipe from one side',
             0.5, 'transitions', ['wipe', 'linear', 'classic']),
            ('Clock Wipe', 'Rotational wipe effect',
             0.45, 'transitions', ['clock', 'rotational', 'creative']),
            ('Iris Transition', 'Circle iris open/close',
             0.5, 'transitions', ['iris', 'circle', 'classic']),
        ]
        
        for item in techniques:
            self.add_trend('editing_technique', *item)  # Tuples: (name, desc, pop, cat, tags)
        
        # Transitions
        transitions = [
            ('push', 'Push In/Out', 'Camera push effect between clips', 0.6, 
             'transitions', ['camera', 'movement', 'dynamic']),
            ('slide', 'Slide Transition', 'Slide one clip over another', 0.5,
             'transitions', ['slide', 'wipe', 'clean']),
            ('zoom', 'Zoom Transition', 'Zoom through to next clip', 0.7,
             'transitions', ['zoom', 'dynamic', 'energy']),
            ('blur', 'Blur Transition', 'Blur into next scene', 0.6,
             'transitions', ['blur', 'smooth', 'artistic']),
            ('glitch', 'Glitch Transition', 'Digital glitch effect between clips', 0.7,
             'transitions', ['glitch', 'tech', 'distorted']),
            ('morph', 'Morph Cut', 'Optical flow morph between similar shots', 0.5,
             'transitions', ['morph', 'smooth', 'advanced']),
        ]
        
        for item in transitions:
            self.add_trend('transition', *item[1:])  # Skip slug, pass name, desc, pop, cat, tags
        
        # Effects
        effects = [
            ('speed_ramp', 'Speed Ramp', 'Variable speed within a clip', 0.8,
             'effects', ['speed', 'dynamic', 'action']),
            ('time_lapse', 'Time Lapse', 'Compressed time sequence', 0.7,
             'effects', ['time', 'fast', 'progress']),
            ('slow_motion', 'Slow Motion', 'Smooth slow-motion effect', 0.6,
             'effects', ['slow', 'dramatic', 'beautiful']),
            ('reverse', 'Reverse Effect', 'Play clip backwards', 0.5,
             'effects', ['reverse', 'creative', 'surprising']),
            ('overlay', 'Text Overlay', 'Text positioned over video', 0.85,
             'effects', ['text', 'subtitles', 'info']),
            ('picture_in_picture', 'Picture in Picture', 'Secondary video in corner', 0.6,
             'effects', ['pip', 'overlay', 'reaction']),
        ]
        
        for item in effects:
            self.add_trend('effect', *item[1:])  # Skip slug, pass name, desc, pop, cat, tags
        
        # Text styles
        text_styles = [
            ('lower_thirds', 'Lower Thirds', 'Name/title graphics at bottom', 0.9,
             'text_styles', ['name', 'intro', 'professional']),
            ('kinetic_typography', 'Kinetic Typography', 'Animated text that moves', 0.7,
             'text_styles', ['animated', 'dynamic', 'text_video']),
            ('minimal_text', 'Minimal Text', 'Clean, simple text overlays', 0.75,
             'text_styles', ['clean', 'simple', 'modern']),
            ('bold_typography', 'Bold Typography', 'Large, bold text for emphasis', 0.65,
             'text_styles', ['bold', 'impact', 'emphasis']),
        ]
        
        for item in text_styles:
            self.add_trend('text_style', *item[1:])  # Skip slug, pass name, desc, pop, cat, tags
        
        # Color grading
        color_grades = [
            ('teal_orange', 'Teal & Orange', 'Classic Hollywood color look', 0.9,
             'color_grading', ['teal', 'orange', 'cinematic', 'hollywood']),
            ('warm_vlog', 'Warm Vlog Look', 'Warm, inviting color for lifestyle', 0.8,
             'color_grading', ['warm', 'vlog', 'lifestyle', 'golden']),
            ('cool_modern', 'Cool & Modern', 'Clean, cool tones for tech/business', 0.7,
             'color_grading', ['cool', 'modern', 'tech', 'clean']),
            ('vintage_film', 'Vintage Film', 'Old film look with grain', 0.65,
             'color_grading', ['vintage', 'film', 'retro', 'grain']),
            ('black_white', 'Black & White', 'Monochrome dramatic look', 0.6,
             'color_grading', ['monochrome', 'dramatic', 'artistic']),
        ]
        
        for item in color_grades:
            self.add_trend('color_grading', *item[1:])  # Skip slug, pass name, desc, pop, cat, tags
        
        # Music genres
        music = [
            ('upbeat_pop', 'Upbeat Pop', 'Energetic pop music for general content', 0.8,
             'music', ['pop', 'upbeat', 'energetic']),
            ('lofi_chill', 'Lo-fi Chill', 'Relaxed lo-fi beats for calm content', 0.75,
             'music', ['lofi', 'chill', 'relaxed', 'study']),
            ('electronic', 'Electronic/EDM', 'High-energy electronic music', 0.7,
             'music', ['electronic', 'edm', 'energy', 'drop']),
            ('ambient', 'Ambient/Atmospheric', 'Background atmospheric sounds', 0.65,
             'music', ['ambient', 'atmospheric', 'background', 'calm']),
            ('acoustic', 'Acoustic/Instrumental', 'Organic acoustic sounds', 0.7,
             'music', ['acoustic', 'instrumental', 'organic', 'natural']),
            ('hip_hop', 'Hip-Hop/Rap', 'Hip-hop beats for urban content', 0.65,
             'music', ['hiphop', 'rap', 'beats', 'urban']),
        ]
        
        for item in music:
            self.add_trend('music_genre', *item[1:])  # Skip slug, pass name, desc, pop, cat, tags
        
        # Formats
        formats = [
            ('vertical_9x16', 'Vertical 9:16', 'Vertical format for mobile-first', 0.9,
             'formats', ['vertical', 'mobile', 'tiktok', 'reels']),
            ('horizontal_16x9', 'Horizontal 16:9', 'Standard widescreen format', 0.85,
             'formats', ['horizontal', 'standard', 'youtube', 'tv']),
            ('square_1x1', 'Square 1:1', 'Square format for social posts', 0.6,
             'formats', ['square', 'social', 'instagram']),
        ]
        
        for item in formats:
            self.add_trend('format', *item[1:])  # Skip slug, pass name, desc, pop, cat, tags
    
    # ==================== SERIALIZATION ====================
    
    def to_dict(self) -> Dict:
        """Serialize all trends and categories."""
        return {
            'trends': [t.to_dict() for t in self.trends.values()],
            'categories': {k: v.to_dict() for k, v in self.categories.items()},
            'last_analysis': self._last_analysis,
            'timestamp': datetime.now().isoformat()
        }
    
    def to_json(self, indent: int = 2) -> str:
        """Serialize to JSON string."""
        return json.dumps(self.to_dict(), indent=indent, default=str)
    
    def save(self, path: str = None) -> bool:
        """Save trends to file."""
        save_path = Path(path) if path else self.trends_file
        if not save_path:
            return False
        
        try:
            save_path.parent.mkdir(parents=True, exist_ok=True)
            save_path.write_text(self.to_json())
            self.trends_file = save_path
            return True
        except Exception as e:
            print(f"[TrendEngine] Save failed: {e}")
            return False
    
    @classmethod
    def load(cls, path: str) -> Optional['TrendAnalysisEngine']:
        """Load trends from file."""
        try:
            data = json.loads(Path(path).read_text())
            engine = cls(path)
            
            for trend_data in data.get('trends', []):
                trend = TrendEntry.from_dict(trend_data)
                engine.trends[trend.id] = trend
            
            for cat_name, cat_data in data.get('categories', {}).items():
                cat = TrendCategory.from_dict(cat_data)
                engine.categories[cat_name] = cat
            
            return engine
        except Exception as e:
            print(f"[TrendEngine] Load failed: {e}")
            return None
    
    def clear(self):
        """Clear all trends and categories."""
        self.trends.clear()
        self.categories.clear()
        self.recommendations_cache.clear()
        self._trend_id_counter = 0


# ===========================================================================
# Global Instance
# ===========================================================================

_trend_engine: Optional[TrendAnalysisEngine] = None

def get_trend_engine(trends_file: str = None) -> TrendAnalysisEngine:
    """Get or create the trend analysis engine."""
    global _trend_engine
    if _trend_engine is None:
        _trend_engine = TrendAnalysisEngine(trends_file)
        _trend_engine.seed_initial_trends()
    return _trend_engine

def reset_trend_engine():
    """Reset the trend engine (for testing)."""
    global _trend_engine
    _trend_engine = TrendAnalysisEngine()


# ===========================================================================
# Tests
# ===========================================================================

def run_tests():
    """Run trend analysis tests."""
    print("=== System 23: Trend Analysis Tests ===\n")
    
    # Test 1: Create engine and seed trends
    print("[1] Create engine and seed initial trends...")
    engine = TrendAnalysisEngine()
    engine.seed_initial_trends()
    assert len(engine.trends) > 0
    print(f"    Seeded {len(engine.trends)} trends across {len(engine.categories)} categories")
    print("    ✓ Initial trends seeded")
    
    # Test 2: Get top trends
    print("\n[2] Get top trends...")
    top = engine.get_top_trends(limit=5)
    assert len(top) == 5
    print(f"    Top trend: {top[0].name} (score: {top[0].trend_score:.2f})")
    print(f"    Categories: {list(engine.categories.keys())}")
    print("    ✓ Top trends retrieved")
    
    # Test 3: Get trends by type
    print("\n[3] Get trends by type...")
    transitions = engine.get_trends_by_type('transition')
    assert len(transitions) > 0
    print(f"    Transitions: {[t.name for t in transitions]}")
    print("    ✓ Trends by type work")
    
    # Test 4: Get trends by category
    print("\n[4] Get trends by category...")
    color_trends = engine.get_trends_by_category('color_grading')
    assert len(color_trends) > 0
    print(f"    Color grading trends: {[t.name for t in color_trends]}")
    print("    ✓ Trends by category work")
    
    # Test 5: Search trends
    print("\n[5] Search trends...")
    results = engine.search_trends('zoom')
    assert len(results) > 0
    print(f"    'zoom' search: {[r.name for r in results]}")
    print("    ✓ Trend search works")
    
    # Test 6: Add custom trend
    print("\n[6] Add custom trend...")
    custom = engine.add_trend(
        'effect', 'Custom Effect',
        'A custom effect added by the user',
        popularity=0.9,
        category='effects',
        tags=['custom', 'user'],
        source='user'
    )
    assert custom.id in engine.trends
    print(f"    Added: {custom.name} (popularity: {custom.popularity})")
    print("    ✓ Custom trend added")
    
    # Test 7: Generate recommendations
    print("\n[7] Generate recommendations...")
    recs = engine.generate_recommendations({
        'video_type': 'tutorial',
        'target_platform': 'youtube'
    })
    assert len(recs) > 0
    print(f"    Generated {len(recs)} recommendations:")
    for rec in recs:
        print(f"      - [{rec.recommendation_type}] {rec.suggested_item} "
              f"(confidence: {rec.confidence:.2f})")
    print("    ✓ Recommendations generated")
    
    # Test 8: Get cached recommendations
    print("\n[8] Get cached recommendations...")
    cached = engine.get_recommendations('tutorial', 'youtube')
    assert len(cached) > 0
    print(f"    Cached: {len(cached)} recommendations")
    print("    ✓ Cached recommendations work")
    
    # Test 9: Analyze trend health
    print("\n[9] Analyze trend health...")
    health = engine.analyze_trend_health()
    print(f"    Total trends: {health['total_trends']}")
    print(f"    Average popularity: {health['average_popularity']}")
    print(f"    Trending: {health['trending_count']}, Stable: {health['stable_count']}, "
          f"Declining: {health['declining_count']}")
    print("    ✓ Trend health analysis works")
    
    # Test 10: Serialization
    print("\n[10] Test serialization...")
    import tempfile
    import os
    
    with tempfile.TemporaryDirectory() as tmpdir:
        save_path = os.path.join(tmpdir, 'trends.json')
        assert engine.save(save_path)
        assert os.path.exists(save_path)
        
        loaded = TrendAnalysisEngine.load(save_path)
        assert loaded is not None
        assert len(loaded.trends) == len(engine.trends)
        assert len(loaded.categories) == len(engine.categories)
        print(f"    ✓ Saved and loaded: {len(loaded.trends)} trends")
    
    print("\n=== ALL SYSTEM 23 TESTS PASSED ===")


if __name__ == '__main__':
    run_tests()
