#!/usr/bin/env python3
"""
Cosmic Nix — System 21: AI Learning — Knowledge Graph Construction
Phase 10.1: Build entity relationships from transcripts, scenes, and video content.
Stores knowledge in a JSON-based graph structure (lightweight, file-based).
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
# Knowledge Graph Data Structures
# ===========================================================================

@dataclass
class KnowledgeEntity:
    """Represents an entity in the knowledge graph."""
    id: str
    name: str
    entity_type: str  # 'person', 'object', 'location', 'concept', 'event', 'action'
    confidence: float = 0.0
    properties: Dict = field(default_factory=dict)
    first_seen: str = ""
    last_seen: str = ""
    occurrences: int = 1
    linked_entities: List[str] = field(default_factory=list)
    
    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'name': self.name,
            'entity_type': self.entity_type,
            'confidence': self.confidence,
            'properties': self.properties,
            'first_seen': self.first_seen,
            'last_seen': self.last_seen,
            'occurrences': self.occurrences,
            'linked_entities': self.linked_entities
        }
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'KnowledgeEntity':
        return cls(
            id=data.get('id', ''),
            name=data.get('name', ''),
            entity_type=data.get('entity_type', 'concept'),
            confidence=data.get('confidence', 0.0),
            properties=data.get('properties', {}),
            first_seen=data.get('first_seen', ''),
            last_seen=data.get('last_seen', ''),
            occurrences=data.get('occurrences', 1),
            linked_entities=data.get('linked_entities', [])
        )


@dataclass
class KnowledgeRelationship:
    """Represents a relationship between entities."""
    source_id: str
    target_id: str
    relationship_type: str  # 'mentions', 'shows', 'at', 'with', 'does', 'is_part_of'
    confidence: float = 0.0
    context: str = ""
    timestamp: str = ""
    
    def to_dict(self) -> Dict:
        return {
            'source_id': self.source_id,
            'target_id': self.target_id,
            'relationship_type': self.relationship_type,
            'confidence': self.confidence,
            'context': self.context,
            'timestamp': self.timestamp
        }
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'KnowledgeRelationship':
        return cls(
            source_id=data.get('source_id', ''),
            target_id=data.get('target_id', ''),
            relationship_type=data.get('relationship_type', 'mentions'),
            confidence=data.get('confidence', 0.0),
            context=data.get('context', ''),
            timestamp=data.get('timestamp', '')
        )


@dataclass
class SceneSegment:
    """Represents a scene segment with metadata."""
    id: str
    start_time: float  # seconds
    end_time: float
    description: str = ""
    entities: List[str] = field(default_factory=list)  # entity IDs
    keywords: List[str] = field(default_factory=list)
    visual_tags: List[str] = field(default_factory=list)
    audio_tags: List[str] = field(default_factory=list)
    scene_type: str = "unknown"  # 'dialogue', 'action', 'broll', 'transition', 'intro', 'outro'
    emotional_tone: str = "neutral"  # 'neutral', 'positive', 'negative', 'exciting', 'calm'
    
    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'start_time': self.start_time,
            'end_time': self.end_time,
            'description': self.description,
            'entities': self.entities,
            'keywords': self.keywords,
            'visual_tags': self.visual_tags,
            'audio_tags': self.audio_tags,
            'scene_type': self.scene_type,
            'emotional_tone': self.emotional_tone
        }
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'SceneSegment':
        return cls(
            id=data.get('id', ''),
            start_time=data.get('start_time', 0),
            end_time=data.get('end_time', 0),
            description=data.get('description', ''),
            entities=data.get('entities', []),
            keywords=data.get('keywords', []),
            visual_tags=data.get('visual_tags', []),
            audio_tags=data.get('audio_tags', []),
            scene_type=data.get('scene_type', 'unknown'),
            emotional_tone=data.get('emotional_tone', 'neutral')
        )


@dataclass
class TemporalEvent:
    """Represents a temporal event in the video."""
    id: str
    name: str
    start_time: float
    end_time: float
    event_type: str = "general"  # 'introduction', 'conflict', 'resolution', 'climax', 'conclusion'
    importance: float = 0.5  # 0-1 scale
    entities_involved: List[str] = field(default_factory=list)
    description: str = ""
    
    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'name': self.name,
            'start_time': self.start_time,
            'end_time': self.end_time,
            'event_type': self.event_type,
            'importance': self.importance,
            'entities_involved': self.entities_involved,
            'description': self.description
        }
    
    @classmethod
    def from_dict(cls, data: Dict) -> 'TemporalEvent':
        return cls(
            id=data.get('id', ''),
            name=data.get('name', ''),
            start_time=data.get('start_time', 0),
            end_time=data.get('end_time', 0),
            event_type=data.get('event_type', 'general'),
            importance=data.get('importance', 0.5),
            entities_involved=data.get('entities_involved', []),
            description=data.get('description', '')
        )


# ===========================================================================
# Knowledge Graph
# ===========================================================================

class KnowledgeGraph:
    """
    JSON-based knowledge graph for video content analysis.
    Stores entities, relationships, scenes, and temporal events.
    """
    
    def __init__(self, graph_path: str = None):
        self.graph_path = Path(graph_path) if graph_path else None
        self.entities: Dict[str, KnowledgeEntity] = {}
        self.relationships: List[KnowledgeRelationship] = []
        self.scenes: List[SceneSegment] = []
        self.events: List[TemporalEvent] = []
        self.metadata: Dict = {
            'created_at': datetime.now().isoformat(),
            'updated_at': datetime.now().isoformat(),
            'source_video': '',
            'transcript_source': '',
            'analysis_version': '1.0'
        }
        self._entity_id_counter = 0
        self._scene_id_counter = 0
        self._event_id_counter = 0
    
    def _generate_entity_id(self, name: str) -> str:
        """Generate unique entity ID."""
        self._entity_id_counter += 1
        # Create ID from name (slugified) with counter
        slug = re.sub(r'[^a-zA-Z0-9]', '_', name.lower())[:30]
        return f"ent_{slug}_{self._entity_id_counter}"
    
    def _generate_scene_id(self) -> str:
        """Generate unique scene ID."""
        self._scene_id_counter += 1
        return f"scene_{self._scene_id_counter:04d}"
    
    def _generate_event_id(self) -> str:
        """Generate unique event ID."""
        self._event_id_counter += 1
        return f"event_{self._event_id_counter:04d}"
    
    # ==================== ENTITY MANAGEMENT ====================
    
    def add_entity(self, name: str, entity_type: str, 
                   confidence: float = 0.0,
                   properties: Dict = None) -> KnowledgeEntity:
        """Add or update an entity in the graph."""
        # Check if entity exists (by name similarity)
        existing = self._find_entity_by_name(name)
        if existing:
            entity = existing
            entity.occurrences += 1
            entity.last_seen = datetime.now().isoformat()
            if confidence > entity.confidence:
                entity.confidence = confidence
            if properties:
                entity.properties.update(properties)
            return entity
        
        # Create new entity
        entity_id = self._generate_entity_id(name)
        entity = KnowledgeEntity(
            id=entity_id,
            name=name,
            entity_type=entity_type,
            confidence=confidence,
            properties=properties or {},
            first_seen=datetime.now().isoformat(),
            last_seen=datetime.now().isoformat(),
            occurrences=1
        )
        self.entities[entity_id] = entity
        return entity
    
    def _find_entity_by_name(self, name: str) -> Optional[KnowledgeEntity]:
        """Find entity by name (case-insensitive, partial match)."""
        name_lower = name.lower().strip()
        for entity in self.entities.values():
            if entity.name.lower() == name_lower:
                return entity
            # Partial match for multi-word names
            if len(name_lower) > 3 and name_lower in entity.name.lower():
                return entity
        return None
    
    def get_entity(self, entity_id: str) -> Optional[KnowledgeEntity]:
        """Get entity by ID."""
        return self.entities.get(entity_id)
    
    def get_entities_by_type(self, entity_type: str) -> List[KnowledgeEntity]:
        """Get all entities of a specific type."""
        return [e for e in self.entities.values() if e.entity_type == entity_type]
    
    def get_top_entities(self, limit: int = 10, entity_type: str = None) -> List[KnowledgeEntity]:
        """Get most frequently occurring entities."""
        entities = list(self.entities.values())
        if entity_type:
            entities = [e for e in entities if e.entity_type == entity_type]
        entities.sort(key=lambda e: e.occurrences, reverse=True)
        return entities[:limit]
    
    # ==================== RELATIONSHIP MANAGEMENT ====================
    
    def add_relationship(self, source_name: str, target_name: str,
                        relationship_type: str, confidence: float = 0.0,
                        context: str = "") -> KnowledgeRelationship:
        """Add a relationship between two entities."""
        source = self.add_entity(source_name, 'concept', confidence=confidence)
        target = self.add_entity(target_name, 'concept', confidence=confidence)
        
        relationship = KnowledgeRelationship(
            source_id=source.id,
            target_id=target.id,
            relationship_type=relationship_type,
            confidence=confidence,
            context=context,
            timestamp=datetime.now().isoformat()
        )
        
        # Link entities to each other
        if source.id not in source.linked_entities:
            source.linked_entities.append(target.id)
        if target.id not in target.linked_entities:
            target.linked_entities.append(source.id)
        
        self.relationships.append(relationship)
        return relationship
    
    def get_relationships_for_entity(self, entity_id: str) -> List[KnowledgeRelationship]:
        """Get all relationships involving an entity."""
        return [
            r for r in self.relationships
            if r.source_id == entity_id or r.target_id == entity_id
        ]
    
    def get_entity_relations(self, entity_id: str) -> Dict[str, List[KnowledgeRelationship]]:
        """Get relationships grouped by type for an entity."""
        relations = defaultdict(list)
        for r in self.relationships:
            if r.source_id == entity_id:
                relations[r.relationship_type].append(r)
            elif r.target_id == entity_id:
                relations[r.relationship_type].append(r)
        return dict(relations)
    
    # ==================== SCENE MANAGEMENT ====================
    
    def add_scene(self, start_time: float, end_time: float,
                 description: str = "", entities: List[str] = None,
                 keywords: List[str] = None, scene_type: str = "unknown",
                 visual_tags: List[str] = None, audio_tags: List[str] = None,
                 emotional_tone: str = "neutral") -> SceneSegment:
        """Add a scene segment."""
        scene = SceneSegment(
            id=self._generate_scene_id(),
            start_time=start_time,
            end_time=end_time,
            description=description,
            entities=entities or [],
            keywords=keywords or [],
            visual_tags=visual_tags or [],
            audio_tags=audio_tags or [],
            scene_type=scene_type,
            emotional_tone=emotional_tone
        )
        self.scenes.append(scene)
        return scene
    
    def get_scenes_by_type(self, scene_type: str) -> List[SceneSegment]:
        """Get scenes of a specific type."""
        return [s for s in self.scenes if s.scene_type == scene_type]
    
    def get_scenes_by_time_range(self, start: float, end: float) -> List[SceneSegment]:
        """Get scenes within a time range."""
        return [
            s for s in self.scenes
            if s.start_time >= start and s.end_time <= end
        ]
    
    def get_scenes_overlapping(self, start: float, end: float) -> List[SceneSegment]:
        """Get scenes that overlap with a time range."""
        return [
            s for s in self.scenes
            if s.start_time < end and s.end_time > start
        ]
    
    def get_scene_at_time(self, timestamp: float) -> Optional[SceneSegment]:
        """Get the scene containing a specific timestamp."""
        for scene in self.scenes:
            if scene.start_time <= timestamp <= scene.end_time:
                return scene
        # Find closest scene
        if self.scenes:
            closest = min(self.scenes, 
                         key=lambda s: min(abs(s.start_time - timestamp), 
                                         abs(s.end_time - timestamp)))
            return closest
        return None
    
    # ==================== EVENT MANAGEMENT ====================
    
    def add_event(self, name: str, start_time: float, end_time: float,
                 event_type: str = "general", importance: float = 0.5,
                 entities_involved: List[str] = None,
                 description: str = "") -> TemporalEvent:
        """Add a temporal event."""
        event = TemporalEvent(
            id=self._generate_event_id(),
            name=name,
            start_time=start_time,
            end_time=end_time,
            event_type=event_type,
            importance=importance,
            entities_involved=entities_involved or [],
            description=description
        )
        self.events.append(event)
        return event
    
    def get_events_by_type(self, event_type: str) -> List[TemporalEvent]:
        """Get events of a specific type."""
        return [e for e in self.events if e.event_type == event_type]
    
    def get_important_events(self, min_importance: float = 0.7) -> List[TemporalEvent]:
        """Get events above importance threshold."""
        return [e for e in self.events if e.importance >= min_importance]
    
    def get_events_overlapping(self, start: float, end: float) -> List[TemporalEvent]:
        """Get events overlapping with a time range."""
        return [
            e for e in self.events
            if e.start_time < end and e.end_time > start
        ]
    
    # ==================== TRANSCRIPT PARSING ====================
    
    def parse_transcript(self, transcript: str, timestamps: List[Tuple[float, float, str]] = None) -> Dict:
        """
        Parse transcript text and extract entities, scenes, and relationships.
        
        Args:
            transcript: Full transcript text
            timestamps: Optional list of (start, end, text) tuples
        
        Returns:
            Dict with parsing results
        """
        results = {
            'entities_added': 0,
            'relationships_added': 0,
            'scenes_added': 0,
            'events_added': 0
        }
        
        # Common entity types and their indicators
        person_patterns = [
            r'\b(i|me|my|mine)\b',  # First person
            r'\b(you|your|yours)\b',  # Second person
            r'\b(he|him|his|she|her|hers|they|them|their)\b',  # Third person
            r'\b(man|woman|person|guy|girl|boy|child|kid)\b',
            r'\b(doctor|teacher|student|president|ceo|engineer|artist)\b',
        ]
        
        location_patterns = [
            r'\b(home|house|room|office|building|street|city|town)\b',
            r'\b(cafe|restaurant|shop|store|market|park|beach|forest)\b',
            r'\b(country|state|region|world|earth|universe)\b',
            r'\b(kitchen|bathroom|bedroom|living room|garage)\b',
        ]
        
        object_patterns = [
            r'\b(car|vehicle|plane|train|boat|bicycle)\b',
            r'\b(phone|laptop|computer|tablet|device)\b',
            r'\b(book|paper|pen|pencil|notebook)\b',
            r'\b(camera|photo|video|film|movie)\b',
            r'\b(table|chair|desk|sofa|couch|bed)\b',
            r'\b(door|window|wall|floor|ceiling|roof)\b',
        ]
        
        action_patterns = [
            r'\b(go|walk|run|jump|fly|drive|travel)\b',
            r'\b(say|speak|talk|whisper|shout|yell)\b',
            r'\b(make|build|create|construct|produce)\b',
            r'\b(take|get|receive|obtain|acquire)\b',
            r'\b(give|send|deliver|provide|offer)\b',
            r'\b(see|look|watch|observe|view|notice)\b',
            r'\b(hear|listen|sound|listen to)\b',
            r'\b(think|believe|know|understand|remember)\b',
            r'\b(do|act|perform|execute|carry out)\b',
            r'\b(eat|drink|consume|have|enjoy)\b',
        ]
        
        # Extract sentences (rough)
        sentences = re.split(r'(?<=[.!?])\s+', transcript)
        
        # Process each sentence
        for i, sentence in enumerate(sentences):
            sentence = sentence.strip()
            if not sentence or len(sentence) < 3:
                continue
            
            words = sentence.split()
            
            # Check for person mentions
            for pattern in person_patterns:
                if re.search(pattern, sentence, re.IGNORECASE):
                    # Extract potential person names (capitalized words)
                    names = re.findall(r'\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\b', sentence)
                    for name in names:
                        if len(name) > 1 and name.lower() not in ['The', 'A', 'An', 'This', 'That', 'It', 'They', 'He', 'She', 'We', 'You', 'I']:
                            self.add_entity(name, 'person', confidence=0.5)
                            results['entities_added'] += 1
            
            # Check for location mentions
            for pattern in location_patterns:
                if re.search(pattern, sentence, re.IGNORECASE):
                    locations = re.findall(r'\b[A-Z][a-z]+(?:\s+[A-Z][a-z]+)*\b', sentence)
                    for loc in locations:
                        if loc.lower() not in ['The', 'A', 'An', 'This', 'That'] and len(loc) > 1:
                            self.add_entity(loc, 'location', confidence=0.4)
                            results['entities_added'] += 1
            
            # Check for object mentions
            for pattern in object_patterns:
                if re.search(pattern, sentence, re.IGNORECASE):
                    self.add_entity(sentence, 'object', confidence=0.3)
                    results['entities_added'] += 1
                    break
            
            # Check for action mentions
            for pattern in action_patterns:
                if re.search(pattern, sentence, re.IGNORECASE):
                    action_word = re.search(pattern, sentence, re.IGNORECASE)
                    if action_word:
                        self.add_entity(action_word.group(), 'action', confidence=0.3)
                        results['entities_added'] += 1
                    break
            
            # Add scene segment for each sentence/timestamp
            if timestamps and i < len(timestamps):
                start, end, text = timestamps[i]
                keywords = self._extract_keywords(sentence)
                self.add_scene(
                    start_time=start,
                    end_time=end,
                    description=text[:200],
                    keywords=keywords,
                    scene_type=self._classify_scene_type(sentence)
                )
                results['scenes_added'] += 1
            elif timestamps is None and i % 5 == 0 and len(sentences) > 5:
                # Create scene every 5 sentences if no timestamps
                pass
        
        # Build relationships from co-occurring entities
        entity_cooccurrences = defaultdict(list)
        for scene in self.scenes:
            for entity_id in scene.entities:
                entity_cooccurrences[entity_id].extend(
                    [e for e in scene.entities if e != entity_id]
                )
        
        # Create relationships for co-occurring entities
        for entity_id, co_entities in entity_cooccurrences.items():
            if entity_id in self.entities:
                entity = self.entities[entity_id]
                for co_id in set(co_entities):
                    if co_id in self.entities and co_id != entity_id:
                        rel = self.add_relationship(
                            entity.name,
                            self.entities[co_id].name,
                            'co_occurs_in_scene',
                            confidence=0.3,
                            context=f"Scene: {entity.co_occurrences_count(co_id)}"
                        )
                        results['relationships_added'] += 1
        
        self.metadata['updated_at'] = datetime.now().isoformat()
        return results
    
    def _extract_keywords(self, text: str, max_keywords: int = 5) -> List[str]:
        """Extract keywords from text."""
        # Simple keyword extraction - most significant words
        stop_words = {'the', 'a', 'an', 'is', 'are', 'was', 'were', 'be', 'been',
                     'being', 'have', 'has', 'had', 'do', 'does', 'did', 'will',
                     'would', 'could', 'should', 'may', 'might', 'must', 'shall',
                     'can', 'need', 'dare', 'ought', 'used', 'to', 'of', 'in',
                     'for', 'on', 'with', 'at', 'by', 'from', 'as', 'into',
                     'through', 'during', 'before', 'after', 'above', 'below',
                     'between', 'under', 'again', 'further', 'then', 'once',
                     'here', 'there', 'when', 'where', 'why', 'how', 'all',
                     'each', 'every', 'both', 'few', 'more', 'most', 'other',
                     'some', 'such', 'no', 'nor', 'not', 'only', 'own', 'same',
                     'so', 'than', 'too', 'very', 'just', 'and', 'but', 'or',
                     'if', 'while', 'because', 'until', 'unless', 'although'}
        
        words = re.findall(r'\b[a-zA-Z]{3,}\b', text.lower())
        word_counts = defaultdict(int)
        for word in words:
            if word not in stop_words:
                word_counts[word] += 1
        
        # Return top keywords
        sorted_words = sorted(word_counts.items(), key=lambda x: x[1], reverse=True)
        return [word for word, count in sorted_words[:max_keywords]]
    
    def _classify_scene_type(self, text: str) -> str:
        """Classify scene type based on text content."""
        text_lower = text.lower()
        
        if re.search(r'(hello|hi|welcome|introduce|meet|let.{0,10}introduce)', text_lower):
            return 'intro'
        if re.search(r'(goodbye|bye|see.{0,10}you|thank.{0,10}you|ending|conclude)', text_lower):
            return 'outro'
        if re.search(r'(cut|transition|change|switch|fade)', text_lower):
            return 'transition'
        if re.search(r'(action|fight|run|chase|explosive|intense|exciting)', text_lower):
            return 'action'
        if re.search(r'(talk|conversation|discuss|question|answer|interview|dialogue)', text_lower):
            return 'dialogue'
        if re.search(r'(show|display|present|demonstrate|example|screen|display)', text_lower):
            return 'broll'
        
        return 'unknown'
    
    # ==================== GRAPH STATISTICS ====================
    
    def get_stats(self) -> Dict:
        """Get graph statistics."""
        return {
            'total_entities': len(self.entities),
            'total_relationships': len(self.relationships),
            'total_scenes': len(self.scenes),
            'total_events': len(self.events),
            'entity_types': defaultdict(int),
            'scene_types': defaultdict(int),
            'event_types': defaultdict(int)
        }
    
    def get_entity_type_counts(self) -> Dict[str, int]:
        """Get count of entities by type."""
        counts = defaultdict(int)
        for entity in self.entities.values():
            counts[entity.entity_type] += 1
        return dict(counts)
    
    def get_scene_type_counts(self) -> Dict[str, int]:
        """Get count of scenes by type."""
        counts = defaultdict(int)
        for scene in self.scenes:
            counts[scene.scene_type] += 1
        return dict(counts)
    
    # ==================== SERIALIZATION ====================
    
    def to_dict(self) -> Dict:
        """Serialize graph to dictionary."""
        return {
            'metadata': self.metadata,
            'entities': [e.to_dict() for e in self.entities.values()],
            'relationships': [r.to_dict() for r in self.relationships],
            'scenes': [s.to_dict() for s in self.scenes],
            'events': [e.to_dict() for e in self.events]
        }
    
    def to_json(self, indent: int = 2) -> str:
        """Serialize graph to JSON string."""
        return json.dumps(self.to_dict(), indent=indent, default=str)
    
    def save(self, path: str = None) -> bool:
        """Save graph to file."""
        save_path = Path(path) if path else self.graph_path
        if not save_path:
            return False
        
        save_path.parent.mkdir(parents=True, exist_ok=True)
        try:
            save_path.write_text(self.to_json())
            self.graph_path = save_path
            return True
        except Exception as e:
            print(f"[KnowledgeGraph] Save failed: {e}")
            return False
    
    @classmethod
    def load(cls, path: str) -> Optional['KnowledgeGraph']:
        """Load graph from file."""
        try:
            data = json.loads(Path(path).read_text())
            graph = cls(path)
            graph.metadata = data.get('metadata', graph.metadata)
            
            # Load entities
            for entity_data in data.get('entities', []):
                entity = KnowledgeEntity.from_dict(entity_data)
                graph.entities[entity.id] = entity
            
            # Load relationships
            for rel_data in data.get('relationships', []):
                rel = KnowledgeRelationship.from_dict(rel_data)
                graph.relationships.append(rel)
            
            # Load scenes
            for scene_data in data.get('scenes', []):
                scene = SceneSegment.from_dict(scene_data)
                graph.scenes.append(scene)
            
            # Load events
            for event_data in data.get('events', []):
                event = TemporalEvent.from_dict(event_data)
                graph.events.append(event)
            
            # Restore counters from max IDs
            if graph.entities:
                max_ent = max(int(e.id.split('_')[-1]) for e in graph.entities.values() 
                            if e.id.startswith('ent_'))
                graph._entity_id_counter = max_ent
            if graph.scenes:
                max_scene = max(int(s.id.split('_')[-1]) for s in graph.scenes 
                              if s.id.startswith('scene_'))
                graph._scene_id_counter = max_scene
            if graph.events:
                max_event = max(int(e.id.split('_')[-1]) for e in graph.events 
                               if e.id.startswith('event_'))
                graph._event_id_counter = max_event
            
            return graph
        except Exception as e:
            print(f"[KnowledgeGraph] Load failed: {e}")
            return None
    
    def clear(self):
        """Clear all graph data."""
        self.entities.clear()
        self.relationships.clear()
        self.scenes.clear()
        self.events.clear()
        self._entity_id_counter = 0
        self._scene_id_counter = 0
        self._event_id_counter = 0
        self.metadata['updated_at'] = datetime.now().isoformat()


# ===========================================================================
# Transcript Parser (Standalone)
# ===========================================================================

class TranscriptParser:
    """
    Parse transcript text with timestamps into structured data.
    Works with common transcript formats.
    """
    
    @staticmethod
    def parse_srt(content: str) -> List[Tuple[float, float, str]]:
        """
        Parse SRT format transcript.
        Returns list of (start_seconds, end_seconds, text) tuples.
        """
        entries = []
        blocks = content.strip().split('\n\n')
        
        for block in blocks:
            lines = block.strip().split('\n')
            if len(lines) < 3:
                continue
            
            # Parse timestamp line (format: 00:00:01,000 --> 00:00:04,000)
            time_match = re.match(
                r'(\d{2}):(\d{2}):(\d{2}),(\d{3})\s*-->\s*'
                r'(\d{2}):(\d{2}):(\d{2}),(\d{3})',
                lines[1]
            )
            if not time_match:
                continue
            
            start = (int(time_match.group(1)) * 3600 +
                    int(time_match.group(2)) * 60 +
                    int(time_match.group(3)) +
                    int(time_match.group(4)) / 1000)
            
            end = (int(time_match.group(5)) * 3600 +
                  int(time_match.group(6)) * 60 +
                  int(time_match.group(7)) +
                  int(time_match.group(8)) / 1000)
            
            # Text is everything after the timestamp line
            text = ' '.join(lines[2:])
            entries.append((start, end, text))
        
        return entries
    
    @staticmethod
    def parse_webvtt(content: str) -> List[Tuple[float, float, str]]:
        """Parse WebVTT format transcript."""
        entries = []
        blocks = content.strip().split('\n\n')
        
        for block in blocks:
            lines = block.strip().split('\n')
            if len(lines) < 2:
                continue
            
            # Skip WEBVTT header
            if lines[0].upper() == 'WEBVTT':
                lines = lines[1:]
            
            # Parse timestamp line
            time_match = re.match(
                r'(\d{2}):(\d{2}):(\d{2})\.(\d{3})\s*-->\s*'
                r'(\d{2}):(\d{2}):(\d{2})\.(\d{3})',
                lines[0]
            )
            if not time_match:
                # Try with --> arrow variant
                time_match = re.match(
                    r'(\d{2}):(\d{2}):(\d{2})\.(\d{3})\s*-->\s*'
                    r'(\d{2}):(\d{2}):(\d{2})\.(\d{3})',
                    lines[0]
                )
            if not time_match:
                continue
            
            start = (int(time_match.group(1)) * 3600 +
                    int(time_match.group(2)) * 60 +
                    int(time_match.group(3)) +
                    int(time_match.group(4)) / 1000)
            
            end = (int(time_match.group(5)) * 3600 +
                  int(time_match.group(6)) * 60 +
                  int(time_match.group(7)) +
                  int(time_match.group(8)) / 1000)
            
            text = ' '.join(lines[1:])
            entries.append((start, end, text))
        
        return entries
    
    @staticmethod
    def parse_json(content: str) -> List[Tuple[float, float, str]]:
        """Parse JSON format transcript."""
        try:
            data = json.loads(content)
            entries = []
            
            # Handle various JSON structures
            if isinstance(data, list):
                for item in data:
                    if isinstance(item, dict):
                        start = item.get('start', item.get('startTime', 0))
                        end = item.get('end', item.get('endTime', 0))
                        text = item.get('text', item.get('content', ''))
                        if isinstance(text, str):
                            entries.append((float(start), float(end), text))
            elif isinstance(data, dict):
                # Try common keys
                for key in ['transcript', 'segments', 'results', 'items']:
                    if key in data:
                        items = data[key]
                        if isinstance(items, list):
                            for item in items:
                                if isinstance(item, dict):
                                    start = item.get('start', item.get('startTime', 0))
                                    end = item.get('end', item.get('endTime', 0))
                                    text = item.get('text', item.get('content', ''))
                                    if isinstance(text, str):
                                        entries.append((float(start), float(end), text))
                        break
            
            return entries
        except json.JSONDecodeError:
            return []
    
    @staticmethod
    def detect_format(content: str) -> str:
        """Detect transcript format."""
        content_stripped = content.strip()
        
        if content_stripped.startswith('WEBVTT'):
            return 'webvtt'
        if re.match(r'\d+\n\d{2}:\d{2}:\d{2},\d{3}', content_stripped):
            return 'srt'
        if content_stripped.startswith('{') or content_stripped.startswith('['):
            return 'json'
        
        return 'unknown'


# ===========================================================================
# Global Instance & Convenience Functions
# ===========================================================================

_knowledge_graphs: Dict[str, KnowledgeGraph] = {}

def get_knowledge_graph(project_id: str, create_if_missing: bool = True) -> KnowledgeGraph:
    """Get or create a knowledge graph for a project."""
    if project_id not in _knowledge_graphs:
        if create_if_missing:
            graph_path = Path(f'knowledge_graphs/{project_id}.json')
            graph_path.parent.mkdir(parents=True, exist_ok=True)
            _knowledge_graphs[project_id] = KnowledgeGraph(str(graph_path))
        else:
            return None
    return _knowledge_graphs[project_id]

def save_all_graphs(base_dir: str = 'knowledge_graphs'):
    """Save all loaded knowledge graphs."""
    Path(base_dir).mkdir(parents=True, exist_ok=True)
    for project_id, graph in _knowledge_graphs.items():
        graph_path = Path(base_dir) / f'{project_id}.json'
        graph.save(str(graph_path))

def clear_all_graphs():
    """Clear all knowledge graphs from memory."""
    _knowledge_graphs.clear()


# ===========================================================================
# Tests
# ===========================================================================

def run_tests():
    """Run knowledge graph tests."""
    print("=== System 21: Knowledge Graph Tests ===\n")
    
    # Test 1: Create graph
    print("[1] Create knowledge graph...")
    graph = KnowledgeGraph()
    assert graph is not None
    print("    ✓ Graph created")
    
    # Test 2: Add entities
    print("[2] Add entities...")
    person = graph.add_entity("John Smith", 'person', confidence=0.9)
    assert person.id in graph.entities
    assert person.entity_type == 'person'
    print(f"    ✓ Added person: {person.name} (ID: {person.id})")
    
    location = graph.add_entity("New York", 'location', confidence=0.8)
    assert location.id in graph.entities
    print(f"    ✓ Added location: {location.name}")
    
    action = graph.add_entity("Running", 'action', confidence=0.7)
    assert action.id in graph.entities
    print(f"    ✓ Added action: {action.name}")
    
    # Test 3: Entity deduplication
    print("[3] Test entity deduplication...")
    person2 = graph.add_entity("John Smith", 'person', confidence=0.85)
    assert person2.id == person.id  # Should be same entity
    assert person2.occurrences == 2
    print(f"    ✓ Entity deduplicated, occurrences: {person2.occurrences}")
    
    # Test 4: Add relationship
    print("[4] Add relationships...")
    rel = graph.add_relationship("John Smith", "New York", "lives_in")
    assert rel.source_id in graph.entities
    assert rel.target_id in graph.entities
    print(f"    ✓ Added relationship: {rel.source_id} -> {rel.target_id}")
    
    # Test 5: Add scenes
    print("[5] Add scenes...")
    scene1 = graph.add_scene(0, 5, "Opening scene", 
                            entities=[person.id],
                            keywords=["introduction", "welcome"])
    assert scene1.id.startswith("scene_")
    assert scene1.start_time == 0
    assert scene1.end_time == 5
    print(f"    ✓ Added scene: {scene1.id} (0-5s)")
    
    scene2 = graph.add_scene(5, 10, "Action scene",
                            scene_type="action",
                            emotional_tone="exciting")
    assert scene2.scene_type == "action"
    print(f"    ✓ Added action scene: {scene2.id}")
    
    # Test 6: Get scenes by time
    print("[6] Query scenes by time...")
    scenes_at_3 = graph.get_scenes_overlapping(2, 4)
    assert len(scenes_at_3) == 1
    assert scenes_at_3[0].id == scene1.id
    print(f"    ✓ Found scene at time 3s: {scenes_at_3[0].id}")
    
    # Test 7: Add events
    print("[7] Add temporal events...")
    event = graph.add_event("Main Event", 0, 10, 
                           event_type="climax",
                           importance=0.9,
                           description="The main event of the video")
    assert event.importance == 0.9
    assert event.event_type == "climax"
    print(f"    ✓ Added event: {event.id} (importance: {event.importance})")
    
    # Test 8: Parse transcript
    print("[8] Parse transcript...")
    transcript = """
    Hello, I'm John Smith. Welcome to New York City!
    Today we're going to explore the city.
    I love running in Central Park.
    The weather is amazing today.
    """
    results = graph.parse_transcript(transcript)
    print(f"    Entities added: {results['entities_added']}")
    print(f"    Relationships added: {results['relationships_added']}")
    print(f"    Scenes added: {results['scenes_added']}")
    print(f"    Events added: {results['events_added']}")
    assert results['entities_added'] > 0
    print("    ✓ Transcript parsed successfully")
    
    # Test 9: Serialization
    print("[9] Test serialization...")
    graph_dict = graph.to_dict()
    assert 'entities' in graph_dict
    assert 'relationships' in graph_dict
    assert 'scenes' in graph_dict
    assert 'events' in graph_dict
    print(f"    JSON size: {len(graph.to_json())} bytes")
    print("    ✓ Serialization works")
    
    # Test 10: Save and load
    print("[10] Test save and load...")
    import tempfile
    import os
    
    with tempfile.TemporaryDirectory() as tmpdir:
        save_path = os.path.join(tmpdir, 'test_graph.json')
        assert graph.save(save_path)
        assert os.path.exists(save_path)
        
        loaded = KnowledgeGraph.load(save_path)
        assert loaded is not None
        assert len(loaded.entities) == len(graph.entities)
        assert len(loaded.relationships) == len(graph.relationships)
        assert len(loaded.scenes) == len(graph.scenes)
        print(f"    ✓ Saved and loaded: {len(loaded.entities)} entities")
    
    # Test 11: Stats
    print("[11] Get graph statistics...")
    stats = graph.get_stats()
    print(f"    Entities: {stats['total_entities']}")
    print(f"    Relationships: {stats['total_relationships']}")
    print(f"    Scenes: {stats['total_scenes']}")
    print(f"    Events: {stats['total_events']}")
    print("    ✓ Statistics work")
    
    # Test 12: Transcript parser
    print("[12] Test transcript parser...")
    srt_content = """1
00:00:01,000 --> 00:00:04,000
Hello world

2
00:00:05,000 --> 00:00:08,000
This is a test
"""
    entries = TranscriptParser.parse_srt(srt_content)
    assert len(entries) == 2
    assert entries[0][0] == 1.0  # start time
    assert entries[0][1] == 4.0  # end time
    assert entries[0][2] == "Hello world"
    print(f"    ✓ SRT parser: {len(entries)} entries")
    
    # Test format detection
    fmt = TranscriptParser.detect_format(srt_content)
    assert fmt == 'srt'
    print(f"    ✓ Format detection: {fmt}")
    
    print("\n=== ALL SYSTEM 21 TESTS PASSED ===")


if __name__ == '__main__':
    run_tests()
