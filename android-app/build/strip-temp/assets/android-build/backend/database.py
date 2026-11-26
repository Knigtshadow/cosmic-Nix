#!/usr/bin/env python3
"""
Video Editor AI - SQLite Database Module
Complete database layer for project management, timeline, clips, effects, and metadata.
"""

import sqlite3
import json
import os
from pathlib import Path
from datetime import datetime
from typing import Optional, List, Dict, Any, Tuple

# Database path
DB_PATH = Path(__file__).parent / 'projects.db'


class Database:
    """SQLite database wrapper for Video Editor AI"""
    
    def __init__(self, db_path: Path = DB_PATH):
        self.db_path = db_path
        self.conn: Optional[sqlite3.Connection] = None
        self.cursor: Optional[sqlite3.Cursor] = None
        self.connect()
        self.create_tables()
    
    def connect(self):
        """Connect to SQLite database"""
        self.conn = sqlite3.connect(str(self.db_path), check_same_thread=False)
        self.conn.row_factory = sqlite3.Row  # Enable dict-like access
        self.cursor = self.conn.cursor()
    
    def create_tables(self):
        """Create all necessary tables"""
        tables = [
            # Projects table
            """
            CREATE TABLE IF NOT EXISTS projects (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                name TEXT NOT NULL,
                description TEXT DEFAULT '',
                created_at TEXT DEFAULT (datetime('now')),
                modified_at TEXT DEFAULT (datetime('now')),
                width INTEGER DEFAULT 1920,
                height INTEGER DEFAULT 1080,
                fps REAL DEFAULT 30.0,
                duration REAL DEFAULT 0,
                settings TEXT DEFAULT '{}',
                thumbnail_path TEXT DEFAULT '',
                cnix_path TEXT DEFAULT ''
            )
            """,
            
            # Tracks table (Video, Audio, FX tracks)
            """
            CREATE TABLE IF NOT EXISTS tracks (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                track_type TEXT NOT NULL CHECK(track_type IN ('video', 'audio', 'fx')),
                index_order INTEGER DEFAULT 0,
                mute INTEGER DEFAULT 0,
                solo INTEGER DEFAULT 0,
                volume REAL DEFAULT 1.0,
                pan REAL DEFAULT 0.0,
                locked INTEGER DEFAULT 0,
                settings TEXT DEFAULT '{}',
                FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
            )
            """,
            
            # Clips table (video clips, text clips, effect clips on timeline)
            """
            CREATE TABLE IF NOT EXISTS clips (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                track_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                clip_type TEXT NOT NULL CHECK(clip_type IN ('video', 'text', 'fx', 'audio', 'image')),
                source_path TEXT DEFAULT '',
                thumbnail_path TEXT DEFAULT '',
                start_time REAL DEFAULT 0,  -- Start time on timeline (seconds)
                duration REAL DEFAULT 0,    -- Duration in seconds
                in_point REAL DEFAULT 0,    -- Source in point
                out_point REAL DEFAULT 0,   -- Source out point
                offset_start REAL DEFAULT 0, -- Position offset
                offset_end REAL DEFAULT 0,
                opacity REAL DEFAULT 1.0,
                playback_rate REAL DEFAULT 1.0,
                reverse INTEGER DEFAULT 0,
                loop INTEGER DEFAULT 0,
                muted INTEGER DEFAULT 0,
                locked INTEGER DEFAULT 0,
                effects TEXT DEFAULT '[]',
                keyframes TEXT DEFAULT '[]',
                settings TEXT DEFAULT '{}',
                created_at TEXT DEFAULT (datetime('now')),
                FOREIGN KEY (track_id) REFERENCES tracks(id) ON DELETE CASCADE
            )
            """,
            
            # Transitions table (between clips)
            """
            CREATE TABLE IF NOT EXISTS transitions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER NOT NULL,
                from_clip_id INTEGER NOT NULL,
                to_clip_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                transition_type TEXT NOT NULL DEFAULT 'crossfade',
                duration REAL DEFAULT 1.0,
                parameters TEXT DEFAULT '{}',
                FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
                FOREIGN KEY (from_clip_id) REFERENCES clips(id) ON DELETE CASCADE,
                FOREIGN KEY (to_clip_id) REFERENCES clips(id) ON DELETE CASCADE
            )
            """,
            
            # Effects table (applied to clips)
            """
            CREATE TABLE IF NOT EXISTS effects (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                clip_id INTEGER NOT NULL,
                effect_name TEXT NOT NULL,
                category TEXT DEFAULT 'basic',
                transform_type TEXT DEFAULT '2d',
                enabled INTEGER DEFAULT 1,
                order_index INTEGER DEFAULT 0,
                parameters TEXT DEFAULT '{}',
                settings TEXT DEFAULT '{}',
                FOREIGN KEY (clip_id) REFERENCES clips(id) ON DELETE CASCADE
            )
            """,
            
            # Keyframes table
            """
            CREATE TABLE IF NOT EXISTS keyframes (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                clip_id INTEGER NOT NULL,
                effect_id INTEGER,
                property_name TEXT NOT NULL,
                time REAL NOT NULL,
                value TEXT NOT NULL,  -- JSON array for multi-dimensional values
                influence REAL DEFAULT 1.0,
                easing TEXT DEFAULT 'linear',
                FOREIGN KEY (clip_id) REFERENCES clips(id) ON DELETE CASCADE,
                FOREIGN KEY (effect_id) REFERENCES effects(id) ON DELETE CASCADE
            )
            """,
            
            # Markers table
            """
            CREATE TABLE IF NOT EXISTS markers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER NOT NULL,
                name TEXT DEFAULT 'Marker',
                time REAL NOT NULL,
                color TEXT DEFAULT '#FF453A',
                comment TEXT DEFAULT '',
                enabled INTEGER DEFAULT 1,
                FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
            )
            """,
            
            # Render jobs table
            """
            CREATE TABLE IF NOT EXISTS render_jobs (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER NOT NULL,
                comp_name TEXT NOT NULL,
                output_path TEXT NOT NULL,
                status TEXT DEFAULT 'pending' CHECK(status IN ('pending', 'queued', 'rendering', 'completed', 'failed')),
                progress REAL DEFAULT 0,
                start_frame INTEGER DEFAULT 1,
                end_frame INTEGER DEFAULT 0,
                fps REAL DEFAULT 30,
                output_format TEXT DEFAULT 'mp4',
                settings TEXT DEFAULT '{}',
                error_message TEXT DEFAULT '',
                started_at TEXT,
                completed_at TEXT,
                FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
            )
            """,
            
            # ML analysis results
            """
            CREATE TABLE IF NOT EXISTS ml_results (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                clip_id INTEGER NOT NULL,
                analysis_type TEXT NOT NULL,  -- 'transcription', 'face_detect', 'object_detect', etc.
                data TEXT NOT NULL,           -- JSON results
                confidence REAL DEFAULT 0,
                created_at TEXT DEFAULT (datetime('now')),
                FOREIGN KEY (clip_id) REFERENCES clips(id) ON DELETE CASCADE
            )
            """,
            
            # Projects thumbnails/cache
            """
            CREATE TABLE IF NOT EXISTS thumbnails (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                clip_id INTEGER NOT NULL,
                path TEXT NOT NULL,
                time REAL DEFAULT 0,  -- Time position for thumbnail
                FOREIGN KEY (clip_id) REFERENCES clips(id) ON DELETE CASCADE
            )
            """,
            
            # System settings (key-value store, one row per key)
            """
            CREATE TABLE IF NOT EXISTS system_settings (
                key TEXT PRIMARY KEY,
                value TEXT NOT NULL
            )
            """,
            # Project versions (for history/undo)
            """
            CREATE TABLE IF NOT EXISTS project_versions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER NOT NULL,
                version_number INTEGER NOT NULL,
                description TEXT DEFAULT '',
                state TEXT NOT NULL,
                created_at TEXT DEFAULT (datetime('now')),
                project_name TEXT NOT NULL,
                project_settings TEXT DEFAULT '{}',
                FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
            )
            """
        ]
        
        for table_sql in tables:
            try:
                self.cursor.execute(table_sql)
            except sqlite3.OperationalError as e:
                if 'already exists' not in str(e):
                    raise
         
        self.conn.commit()
        self._migrate_database()
    
    def _migrate_database(self):
        """Add missing columns to existing tables (backward compatibility)."""
        # Ensure projects table has cnix_path column for .cnix persistence.
        self.cursor.execute("PRAGMA table_info(projects)")
        columns = [row[1] for row in self.cursor.fetchall()]
        if 'cnix_path' not in columns:
            self.cursor.execute("ALTER TABLE projects ADD COLUMN cnix_path TEXT DEFAULT ''")
            self.conn.commit()
            print("[DB] Migration: added cnix_path to projects")
    
    def execute(self, sql: str, params: tuple = ()) -> sqlite3.Cursor:
        """Execute SQL query"""
        return self.cursor.execute(sql, params)
    
    def fetch_one(self, sql: str, params: tuple = ()) -> Optional[Dict]:
        """Fetch single row as dict"""
        self.cursor.execute(sql, params)
        row = self.cursor.fetchone()
        if row:
            return dict(row)
        return None
    
    def fetch_all(self, sql: str, params: tuple = ()) -> List[Dict]:
        """Fetch all rows as list of dicts"""
        self.cursor.execute(sql, params)
        return [dict(row) for row in self.cursor.fetchall()]
    
    def insert(self, table: str, data: Dict) -> int:
        """Insert record and return ID"""
        columns = ', '.join(data.keys())
        placeholders = ', '.join('?' * len(data))
        values = tuple(data.values())
        
        sql = f"INSERT INTO {table} ({columns}) VALUES ({placeholders})"
        self.cursor.execute(sql, values)
        self.conn.commit()
        return self.cursor.lastrowid
    
    def update(self, table: str, data: Dict, where: str, where_params: tuple) -> int:
        """Update records"""
        set_clause = ', '.join(f"{k} = ?" for k in data.keys())
        values = tuple(data.values()) + where_params
        
        sql = f"UPDATE {table} SET {set_clause} WHERE {where}"
        self.cursor.execute(sql, values)
        self.conn.commit()
        return self.cursor.rowcount
    
    def delete(self, table: str, where: str, params: tuple) -> int:
        """Delete records"""
        sql = f"DELETE FROM {table} WHERE {where}"
        self.cursor.execute(sql, params)
        self.conn.commit()
        return self.cursor.rowcount
    
    def close(self):
        """Close database connection"""
        if self.conn:
            self.conn.close()
    
    # ==================== PROJECT OPERATIONS ====================
    
    def create_project(self, name: str, width: int = 1920, height: int = 1080, 
                       fps: float = 30.0, description: str = '') -> int:
        """Create new project"""
        data = {
            'name': name,
            'description': description,
            'width': width,
            'height': height,
            'fps': fps,
            'settings': json.dumps({'version': '1.0', 'author': 'Video Editor AI'})
        }
        return self.insert('projects', data)
    
    def get_project(self, project_id: int) -> Optional[Dict]:
        """Get project by ID"""
        return self.fetch_one('SELECT * FROM projects WHERE id = ?', (project_id,))
    
    def get_all_projects(self) -> List[Dict]:
        """Get all projects"""
        return self.fetch_all('SELECT * FROM projects ORDER BY modified_at DESC')
    
    def update_project(self, project_id: int, **kwargs) -> int:
        """Update project"""
        kwargs['modified_at'] = datetime.now().isoformat()
        return self.update('projects', kwargs, 'id = ?', (project_id,))
    
    def delete_project(self, project_id: int) -> int:
        """Delete project (CASCADE deletes related records)"""
        return self.delete('projects', 'id = ?', (project_id,))
    
    # ==================== TRACK OPERATIONS ====================
    
    def create_track(self, project_id: int, name: str, track_type: str,
                     index_order: int = 0, volume: float = 1.0) -> int:
        """Create new track"""
        data = {
            'project_id': project_id,
            'name': name,
            'track_type': track_type,
            'index_order': index_order,
            'volume': volume,
            'settings': json.dumps({'expanded': True})
        }
        return self.insert('tracks', data)
    
    def get_tracks(self, project_id: int) -> List[Dict]:
        """Get all tracks for project"""
        return self.fetch_all(
            'SELECT * FROM tracks WHERE project_id = ? ORDER BY index_order',
            (project_id,)
        )
    
    def update_track(self, track_id: int, **kwargs) -> int:
        """Update track"""
        return self.update('tracks', kwargs, 'id = ?', (track_id,))
    
    def delete_track(self, track_id: int) -> int:
        """Delete track"""
        return self.delete('tracks', 'id = ?', (track_id,))
    
    def get_track(self, track_id: int) -> Optional[Dict]:
        """Get track by ID"""
        return self.fetch_one('SELECT * FROM tracks WHERE id = ?', (track_id,))
    
    # ==================== CLIP OPERATIONS ====================
    
    def create_clip(self, track_id: int, name: str, clip_type: str,
                    source_path: str = '', duration: float = 0,
                    start_time: float = 0) -> int:
        """Create new clip"""
        data = {
            'track_id': track_id,
            'name': name,
            'clip_type': clip_type,
            'source_path': source_path,
            'duration': duration,
            'start_time': start_time,
            'in_point': 0,
            'out_point': duration,
            'effects': '[]',
            'keyframes': '[]',
            'settings': json.dumps({})
        }
        return self.insert('clips', data)
    
    def get_clips(self, track_id: Optional[int] = None, project_id: Optional[int] = None) -> List[Dict]:
        """Get clips by track or project"""
        if track_id:
            return self.fetch_all('SELECT * FROM clips WHERE track_id = ? ORDER BY start_time', (track_id,))
        
        if project_id:
            # Get all clips for all tracks in project
            tracks = self.get_tracks(project_id)
            track_ids = [t['id'] for t in tracks]
            if not track_ids:
                return []
            placeholders = ','.join('?' * len(track_ids))
            return self.fetch_all(
                f'SELECT * FROM clips WHERE track_id IN ({placeholders}) ORDER BY track_id, start_time',
                track_ids
            )
        return []
    
    def get_clip(self, clip_id: int) -> Optional[Dict]:
        """Get clip by ID"""
        return self.fetch_one('SELECT * FROM clips WHERE id = ?', (clip_id,))
    
    def get_clip_by_source(self, source_path: str) -> Optional[Dict]:
        """Get clip by source path"""
        return self.fetch_one('SELECT * FROM clips WHERE source_path = ?', (source_path,))
    
    def update_clip(self, clip_id: int, **kwargs) -> int:
        """Update clip"""
        # Serialize JSON fields
        if 'effects' in kwargs and isinstance(kwargs['effects'], list):
            kwargs['effects'] = json.dumps(kwargs['effects'])
        if 'keyframes' in kwargs and isinstance(kwargs['keyframes'], list):
            kwargs['keyframes'] = json.dumps(kwargs['keyframes'])
        if 'settings' in kwargs and isinstance(kwargs['settings'], dict):
            kwargs['settings'] = json.dumps(kwargs['settings'])
        
        return self.update('clips', kwargs, 'id = ?', (clip_id,))
    
    def delete_clip(self, clip_id: int) -> int:
        """Delete clip"""
        return self.delete('clips', 'id = ?', (clip_id,))
    
    # ==================== TRANSITION OPERATIONS ====================
    
    def create_transition(self, project_id: int, from_clip_id: int, to_clip_id: int,
                          name: str, transition_type: str = 'crossfade', duration: float = 1.0) -> int:
        """Create transition between clips"""
        data = {
            'project_id': project_id,
            'from_clip_id': from_clip_id,
            'to_clip_id': to_clip_id,
            'name': name,
            'transition_type': transition_type,
            'duration': duration,
            'parameters': json.dumps({
                'easing': 'ease-in-out',
                'opacity_from': 0,
                'opacity_to': 1
            })
        }
        return self.insert('transitions', data)
    
    def get_transitions(self, project_id: int) -> List[Dict]:
        """Get all transitions for project"""
        return self.fetch_all(
            'SELECT * FROM transitions WHERE project_id = ?',
            (project_id,)
        )
    
    # ==================== EFFECT OPERATIONS ====================
    
    def create_effect(self, clip_id: int, effect_name: str, category: str = 'basic',
                      transform_type: str = '2d', parameters: Dict = None) -> int:
        """Create effect on clip"""
        data = {
            'clip_id': clip_id,
            'effect_name': effect_name,
            'category': category,
            'transform_type': transform_type,
            'enabled': 1,
            'order_index': 0,
            'parameters': json.dumps(parameters or {}),
            'settings': json.dumps({})
        }
        return self.insert('effects', data)
    
    def get_effects(self, clip_id: int) -> List[Dict]:
        """Get all effects for clip"""
        return self.fetch_all(
            'SELECT * FROM effects WHERE clip_id = ? ORDER BY order_index',
            (clip_id,)
        )
    
    def get_effect(self, effect_id: int) -> Optional[Dict]:
        """Get effect by ID"""
        return self.fetch_one('SELECT * FROM effects WHERE id = ?', (effect_id,))
    
    def update_effect(self, effect_id: int, **kwargs) -> int:
        """Update effect"""
        if 'parameters' in kwargs and isinstance(kwargs['parameters'], dict):
            kwargs['parameters'] = json.dumps(kwargs['parameters'])
        
        return self.update('effects', kwargs, 'id = ?', (effect_id,))
    
    def delete_effect(self, effect_id: int) -> int:
        """Delete effect"""
        return self.delete('effects', 'id = ?', (effect_id,))
    
    # ==================== KEYFRAME OPERATIONS ====================
    
    def create_keyframe(self, clip_id: int, property_name: str, time: float,
                        value: Any, effect_id: int = None, easing: str = 'linear') -> int:
        """Create keyframe"""
        data = {
            'clip_id': clip_id,
            'effect_id': effect_id,
            'property_name': property_name,
            'time': time,
            'value': json.dumps(value) if isinstance(value, (list, dict)) else str(value),
            'influence': 1.0,
            'easing': easing
        }
        return self.insert('keyframes', data)
    
    def get_keyframes(self, clip_id: int, property_name: Optional[str] = None) -> List[Dict]:
        """Get keyframes for clip"""
        if property_name:
            return self.fetch_all(
                'SELECT * FROM keyframes WHERE clip_id = ? AND property_name = ? ORDER BY time',
                (clip_id, property_name)
            )
        return self.fetch_all(
            'SELECT * FROM keyframes WHERE clip_id = ? ORDER BY time',
            (clip_id,)
        )
    
    def update_keyframe(self, keyframe_id: int, **kwargs) -> int:
        """Update keyframe"""
        if 'value' in kwargs and isinstance(kwargs['value'], (list, dict)):
            kwargs['value'] = json.dumps(kwargs['value'])
        
        return self.update('keyframes', kwargs, 'id = ?', (keyframe_id,))
    
    def delete_keyframe(self, keyframe_id: int) -> int:
        """Delete keyframe"""
        return self.delete('keyframes', 'id = ?', (keyframe_id,))
    
    def get_keyframe(self, keyframe_id: int) -> Optional[Dict]:
        """Get keyframe by ID"""
        return self.fetch_one('SELECT * FROM keyframes WHERE id = ?', (keyframe_id,))
    
    # ==================== MARKER OPERATIONS ====================
    
    def create_marker(self, project_id: int, name: str, time: float,
                      color: str = '#FF453A', comment: str = '') -> int:
        """Create marker"""
        data = {
            'project_id': project_id,
            'name': name,
            'time': time,
            'color': color,
            'comment': comment,
            'enabled': 1
        }
        return self.insert('markers', data)
    
    def get_markers(self, project_id: int) -> List[Dict]:
        """Get all markers for project"""
        return self.fetch_all(
            'SELECT * FROM markers WHERE project_id = ? ORDER BY time',
            (project_id,)
        )
    
    def get_marker(self, marker_id: int) -> Optional[Dict]:
        """Get marker by ID"""
        return self.fetch_one('SELECT * FROM markers WHERE id = ?', (marker_id,))
    
    # ==================== RENDER JOBS ====================
    
    def create_render_job(self, project_id: int, comp_name: str, output_path: str,
                          start_frame: int = 1, end_frame: int = 0,
                          fps: float = 30, output_format: str = 'mp4',
                          settings: Dict = None) -> int:
        """Create render job"""
        data = {
            'project_id': project_id,
            'comp_name': comp_name,
            'output_path': output_path,
            'start_frame': start_frame,
            'end_frame': end_frame,
            'fps': fps,
            'output_format': output_format,
            'settings': json.dumps(settings or {}),
            'status': 'pending'
        }
        return self.insert('render_jobs', data)
    
    def get_render_job(self, job_id: int) -> Optional[Dict]:
        """Get render job by ID"""
        return self.fetch_one('SELECT * FROM render_jobs WHERE id = ?', (job_id,))
    
    def update_render_job(self, job_id: int, **kwargs) -> int:
        """Update render job"""
        if 'settings' in kwargs and isinstance(kwargs['settings'], dict):
            kwargs['settings'] = json.dumps(kwargs['settings'])
        
        return self.update('render_jobs', kwargs, 'id = ?', (job_id,))
    
    def get_pending_render_jobs(self) -> List[Dict]:
        """Get all pending render jobs"""
        return self.fetch_all(
            "SELECT * FROM render_jobs WHERE status IN ('pending', 'queued') ORDER BY id"
        )
    
    # ==================== ML RESULTS ====================
    
    def save_ml_result(self, clip_id: int, analysis_type: str, data: Dict,
                       confidence: float = 0) -> int:
        """Save ML analysis result"""
        data = {
            'clip_id': clip_id,
            'analysis_type': analysis_type,
            'data': json.dumps(data),
            'confidence': confidence
        }
        return self.insert('ml_results', data)
    
    def get_ml_results(self, clip_id: int, analysis_type: Optional[str] = None) -> List[Dict]:
        """Get ML results for clip"""
        if analysis_type:
            return self.fetch_all(
                'SELECT * FROM ml_results WHERE clip_id = ? AND analysis_type = ? ORDER BY created_at DESC',
                (clip_id, analysis_type)
            )
        return self.fetch_all(
            'SELECT * FROM ml_results WHERE clip_id = ? ORDER BY created_at DESC',
            (clip_id,)
        )
    
    # ==================== SYSTEM SETTINGS ====================
    
    def set_setting(self, key: str, value: str):
        """Set system setting"""
        self.cursor.execute(
            'INSERT OR REPLACE INTO system_settings (key, value) VALUES (?, ?)',
            (key, value)
        )
        self.conn.commit()
    
    def get_setting(self, key: str) -> Optional[str]:
        """Get system setting"""
        row = self.fetch_one('SELECT value FROM system_settings WHERE key = ?', (key,))
        return row['value'] if row else None


# Global database instance
db: Optional[Database] = None


def get_db() -> Database:
    """Get or create database instance"""
    global db
    if db is None:
        db = Database()
    return db
