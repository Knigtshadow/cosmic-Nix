#!/usr/bin/env python3
"""
Cosmic Nix — System 2A: Asset Registry & Import Queue
Stable asset records, hashes, tags, missing-media detection, relink workflow.
"""
import json
import hashlib
import sqlite3
import os
import shutil
import tempfile
from pathlib import Path
from typing import Optional, List, Dict, Any
from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum
from threading import Lock
import uuid


class AssetStatus(Enum):
    IMPORTING = "importing"
    READY = "ready"
    MISSING = "missing"
    CORRUPT = "corrupt"
    PROXY_GENERATING = "proxy_generating"
    PROXY_READY = "proxy_ready"


@dataclass
class AssetRecord:
    """A managed asset with stable ID, metadata, and lifecycle state."""
    id: str = ""
    project_id: int = 0
    name: str = ""
    source_path: str = ""
    file_hash: str = ""
    file_size: int = 0
    media_type: str = "video"  # video, audio, image, sequence
    duration: float = 0.0
    width: int = 0
    height: int = 0
    fps: float = 0.0
    pixel_aspect: float = 1.0
    codec: str = ""
    bitrate: int = 0
    audio_channels: int = 0
    audio_sample_rate: int = 0
    has_alpha: bool = False
    status: str = AssetStatus.IMPORTING.value
    proxy_path: str = ""
    proxy_status: str = "none"
    thumbnail_path: str = ""
    tags: List[str] = field(default_factory=list)
    folder: str = ""
    label: str = ""
    comment: str = ""
    created_at: str = ""
    modified_at: str = ""
    imported_at: str = ""
    last_verified_at: str = ""
    metadata: Dict = field(default_factory=dict)

    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'project_id': self.project_id,
            'name': self.name,
            'source_path': self.source_path,
            'file_hash': self.file_hash,
            'file_size': self.file_size,
            'media_type': self.media_type,
            'duration': self.duration,
            'width': self.width,
            'height': self.height,
            'fps': self.fps,
            'pixel_aspect': self.pixel_aspect,
            'codec': self.codec,
            'bitrate': self.bitrate,
            'audio_channels': self.audio_channels,
            'audio_sample_rate': self.audio_sample_rate,
            'has_alpha': self.has_alpha,
            'status': self.status,
            'proxy_path': self.proxy_path,
            'proxy_status': self.proxy_status,
            'thumbnail_path': self.thumbnail_path,
            'tags': self.tags,
            'folder': self.folder,
            'label': self.label,
            'comment': self.comment,
            'created_at': self.created_at,
            'modified_at': self.modified_at,
            'imported_at': self.imported_at,
            'last_verified_at': self.last_verified_at,
            'metadata': self.metadata,
        }

    @classmethod
    def from_dict(cls, data: Dict) -> 'AssetRecord':
        asset = cls()
        for key, value in data.items():
            if hasattr(asset, key):
                setattr(asset, key, value)
        return asset


class ImportJob:
    """Represents a single import job in the queue."""
    def __init__(self, source_path: str, project_id: int, job_id: str = None):
        self.id = job_id or str(uuid.uuid4())[:8]
        self.source_path = source_path
        self.project_id = project_id
        self.status = "pending"  # pending, importing, done, failed, cancelled
        self.progress = 0.0
        self.asset_id: Optional[str] = None
        self.error: Optional[str] = None
        self.created_at = datetime.now().isoformat()
        self.completed_at: Optional[str] = None

    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'source_path': self.source_path,
            'project_id': self.project_id,
            'status': self.status,
            'progress': self.progress,
            'asset_id': self.asset_id,
            'error': self.error,
            'created_at': self.created_at,
            'completed_at': self.completed_at,
        }


class AssetRegistry:
    """Manages asset records, import queue, and missing-media detection."""

    def __init__(self, db_path: str = None):
        self.db_path = db_path or str(Path(__file__).parent / 'projects.db')
        self.conn = sqlite3.connect(self.db_path, check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self._ensure_tables()
        self._import_queue: Dict[str, ImportJob] = {}
        self._queue_lock = Lock()

    def _ensure_tables(self):
        """Create asset registry tables."""
        self.conn.executescript("""
            CREATE TABLE IF NOT EXISTS assets (
                id TEXT PRIMARY KEY,
                project_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                source_path TEXT NOT NULL,
                file_hash TEXT DEFAULT '',
                file_size INTEGER DEFAULT 0,
                media_type TEXT DEFAULT 'video',
                duration REAL DEFAULT 0,
                width INTEGER DEFAULT 0,
                height INTEGER DEFAULT 0,
                fps REAL DEFAULT 0,
                pixel_aspect REAL DEFAULT 1.0,
                codec TEXT DEFAULT '',
                bitrate INTEGER DEFAULT 0,
                audio_channels INTEGER DEFAULT 0,
                audio_sample_rate INTEGER DEFAULT 0,
                has_alpha INTEGER DEFAULT 0,
                status TEXT DEFAULT 'importing',
                proxy_path TEXT DEFAULT '',
                proxy_status TEXT DEFAULT 'none',
                thumbnail_path TEXT DEFAULT '',
                tags TEXT DEFAULT '[]',
                folder TEXT DEFAULT '',
                label TEXT DEFAULT '',
                comment TEXT DEFAULT '',
                created_at TEXT DEFAULT (datetime('now')),
                modified_at TEXT DEFAULT (datetime('now')),
                imported_at TEXT DEFAULT '',
                last_verified_at TEXT DEFAULT '',
                metadata TEXT DEFAULT '{}',
                FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE
            );

            CREATE TABLE IF NOT EXISTS import_jobs (
                id TEXT PRIMARY KEY,
                source_path TEXT NOT NULL,
                project_id INTEGER NOT NULL,
                status TEXT DEFAULT 'pending',
                progress REAL DEFAULT 0,
                asset_id TEXT,
                error TEXT,
                created_at TEXT DEFAULT (datetime('now')),
                completed_at TEXT
            );

            CREATE INDEX IF NOT EXISTS idx_assets_project ON assets(project_id);
            CREATE INDEX IF NOT EXISTS idx_assets_status ON assets(status);
            CREATE INDEX IF NOT EXISTS idx_assets_hash ON assets(file_hash);
            CREATE INDEX IF NOT EXISTS idx_assets_folder ON assets(folder);
        """)
        self.conn.commit()

    # ==================== ASSET CRUD ====================

    def create_asset(self, project_id: int, source_path: str, name: str = None,
                     media_type: str = "video") -> str:
        """Create a new asset record and return its ID."""
        asset_id = str(uuid.uuid4())[:12]
        now = datetime.now().isoformat()
        file_size = 0
        if os.path.exists(source_path):
            file_size = os.path.getsize(source_path)
        self.conn.execute(
            """INSERT INTO assets
               (id, project_id, name, source_path, file_size, media_type, status, created_at, modified_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (asset_id, project_id, name or Path(source_path).name, source_path,
             file_size, media_type, AssetStatus.IMPORTING.value, now, now)
        )
        self.conn.commit()
        return asset_id

    def get_asset(self, asset_id: str) -> Optional[AssetRecord]:
        """Get an asset by ID."""
        row = self.conn.execute('SELECT * FROM assets WHERE id = ?', (asset_id,)).fetchone()
        if not row:
            return None
        return self._row_to_asset(row)

    def get_assets(self, project_id: int, status: str = None,
                   folder: str = None, tag: str = None,
                   search: str = None) -> List[AssetRecord]:
        """Get assets for a project with optional filters."""
        query = 'SELECT * FROM assets WHERE project_id = ?'
        params = [project_id]
        if status:
            query += ' AND status = ?'
            params.append(status)
        if folder:
            query += ' AND folder = ?'
            params.append(folder)
        if tag:
            query += ' AND tags LIKE ?'
            params.append(f'%"{tag}"%')
        if search:
            query += ' AND (name LIKE ? OR source_path LIKE ?)'
            params.extend([f'%{search}%', f'%{search}%'])
        query += ' ORDER BY created_at DESC'
        rows = self.conn.execute(query, params).fetchall()
        return [self._row_to_asset(r) for r in rows]

    def update_asset(self, asset_id: str, **kwargs) -> bool:
        """Update asset properties."""
        if not kwargs:
            return False
        kwargs['modified_at'] = datetime.now().isoformat()
        set_clause = ', '.join(f"{k} = ?" for k in kwargs.keys())
        values = list(kwargs.values()) + [asset_id]
        self.conn.execute(f"UPDATE assets SET {set_clause} WHERE id = ?", values)
        self.conn.commit()
        return True

    def delete_asset(self, asset_id: str) -> bool:
        """Delete an asset record."""
        self.conn.execute('DELETE FROM assets WHERE id = ?', (asset_id,))
        self.conn.commit()
        return True

    # ==================== HASH & VERIFICATION ====================

    def compute_hash(self, filepath: str, chunk_size: int = 8192) -> str:
        """Compute SHA-256 hash of a file."""
        h = hashlib.sha256()
        with open(filepath, 'rb') as f:
            while True:
                chunk = f.read(chunk_size)
                if not chunk:
                    break
                h.update(chunk)
        return h.hexdigest()

    def verify_asset(self, asset_id: str) -> Dict:
        """Verify an asset's source file exists and hash matches."""
        asset = self.get_asset(asset_id)
        if not asset:
            return {'valid': False, 'error': 'Asset not found'}

        source_path = asset.source_path
        if not os.path.exists(source_path):
            self.update_asset(asset_id, status=AssetStatus.MISSING.value,
                              last_verified_at=datetime.now().isoformat())
            return {
                'valid': False,
                'status': AssetStatus.MISSING.value,
                'error': f'Source file not found: {source_path}'
            }

        # Verify hash if we have one
        if asset.file_hash:
            current_hash = self.compute_hash(source_path)
            if current_hash != asset.file_hash:
                self.update_asset(asset_id, status=AssetStatus.CORRUPT.value,
                                  last_verified_at=datetime.now().isoformat())
                return {
                    'valid': False,
                    'status': AssetStatus.CORRUPT.value,
                    'error': 'File hash mismatch — file has been modified'
                }

        self.update_asset(asset_id, status=AssetStatus.READY.value,
                          last_verified_at=datetime.now().isoformat())
        return {
            'valid': True,
            'status': AssetStatus.READY.value,
            'file_size': os.path.getsize(source_path)
        }

    def relink_asset(self, asset_id: str, new_path: str) -> Dict:
        """Relink a missing asset to a new file path."""
        asset = self.get_asset(asset_id)
        if not asset:
            return {'success': False, 'error': 'Asset not found'}
        if not os.path.exists(new_path):
            return {'success': False, 'error': f'New path does not exist: {new_path}'}

        new_hash = self.compute_hash(new_path)
        new_size = os.path.getsize(new_path)
        self.update_asset(
            asset_id,
            source_path=new_path,
            file_hash=new_hash,
            file_size=new_size,
            status=AssetStatus.READY.value,
            last_verified_at=datetime.now().isoformat()
        )
        return {
            'success': True,
            'message': f'Asset relinked to {new_path}',
            'new_hash': new_hash
        }

    def find_missing_assets(self, project_id: int) -> List[AssetRecord]:
        """Find all assets with missing source files."""
        assets = self.get_assets(project_id)
        missing = []
        for asset in assets:
            if not os.path.exists(asset.source_path):
                missing.append(asset)
                self.update_asset(asset.id, status=AssetStatus.MISSING.value)
        return missing

    def find_duplicate_assets(self, project_id: int) -> List[List[AssetRecord]]:
        """Find assets with duplicate file hashes."""
        assets = self.get_assets(project_id)
        hash_groups: Dict[str, List[AssetRecord]] = {}
        for asset in assets:
            if asset.file_hash:
                hash_groups.setdefault(asset.file_hash, []).append(asset)
        return [group for group in hash_groups.values() if len(group) > 1]

    # ==================== IMPORT QUEUE ====================

    def enqueue_import(self, source_path: str, project_id: int) -> str:
        """Add a file to the import queue."""
        job = ImportJob(source_path, project_id)
        with self._queue_lock:
            self._import_queue[job.id] = job
        self.conn.execute(
            """INSERT INTO import_jobs (id, source_path, project_id, status, created_at)
               VALUES (?, ?, ?, ?, ?)""",
            (job.id, source_path, project_id, job.status, job.created_at)
        )
        self.conn.commit()
        return job.id

    def get_import_job(self, job_id: str) -> Optional[ImportJob]:
        """Get an import job by ID."""
        with self._queue_lock:
            return self._import_queue.get(job_id)

    def get_import_queue(self, project_id: int = None) -> List[ImportJob]:
        """Get all import jobs, optionally filtered by project."""
        with self._queue_lock:
            jobs = list(self._import_queue.values())
        if project_id is not None:
            jobs = [j for j in jobs if j.project_id == project_id]
        return jobs

    def update_import_job(self, job_id: str, **kwargs) -> bool:
        """Update an import job's status/progress."""
        with self._queue_lock:
            job = self._import_queue.get(job_id)
            if not job:
                return False
            for key, value in kwargs.items():
                setattr(job, key, value)
            if 'status' in kwargs and kwargs['status'] in ('done', 'failed', 'cancelled'):
                job.completed_at = datetime.now().isoformat()
        # Persist to DB
        self.conn.execute(
            """UPDATE import_jobs SET status=?, progress=?, asset_id=?, error=?, completed_at=?
               WHERE id = ?""",
            (job.status, job.progress, job.asset_id, job.error,
             job.completed_at, job_id)
        )
        self.conn.commit()
        return True

    def cancel_import(self, job_id: str) -> bool:
        """Cancel a pending import job."""
        return self.update_import_job(job_id, status="cancelled")

    def clear_completed_jobs(self) -> int:
        """Remove completed/failed/cancelled jobs from the queue."""
        with self._queue_lock:
            to_remove = [
                jid for jid, job in self._import_queue.items()
                if job.status in ('done', 'failed', 'cancelled')
            ]
            for jid in to_remove:
                del self._import_queue[jid]
        return len(to_remove)

    # ==================== TAGS & FOLDERS ====================

    def add_tag(self, asset_id: str, tag: str) -> bool:
        """Add a tag to an asset."""
        asset = self.get_asset(asset_id)
        if not asset:
            return False
        if tag not in asset.tags:
            asset.tags.append(tag)
            self.update_asset(asset_id, tags=json.dumps(asset.tags))
        return True

    def remove_tag(self, asset_id: str, tag: str) -> bool:
        """Remove a tag from an asset."""
        asset = self.get_asset(asset_id)
        if not asset:
            return False
        if tag in asset.tags:
            asset.tags.remove(tag)
            self.update_asset(asset_id, tags=json.dumps(asset.tags))
        return True

    def set_folder(self, asset_id: str, folder: str) -> bool:
        """Set the folder for an asset."""
        return self.update_asset(asset_id, folder=folder)

    def get_folders(self, project_id: int) -> List[str]:
        """Get all unique folder names for a project."""
        rows = self.conn.execute(
            'SELECT DISTINCT folder FROM assets WHERE project_id = ? AND folder != ""',
            (project_id,)
        ).fetchall()
        return [r['folder'] for r in rows]

    def get_all_tags(self, project_id: int) -> List[str]:
        """Get all unique tags for a project."""
        rows = self.conn.execute(
            'SELECT tags FROM assets WHERE project_id = ?', (project_id,)
        ).fetchall()
        all_tags = set()
        for row in rows:
            tags = json.loads(row['tags'] or '[]')
            all_tags.update(tags)
        return sorted(all_tags)

    # ==================== INTEGRITY ====================

    def check_integrity(self, project_id: int) -> Dict:
        """Check asset integrity for a project."""
        assets = self.get_assets(project_id)
        issues = []
        for asset in assets:
            if not os.path.exists(asset.source_path):
                issues.append({
                    'type': 'missing_file',
                    'severity': 'error',
                    'asset_id': asset.id,
                    'asset_name': asset.name,
                    'message': f"Source file not found: {asset.source_path}"
                })
            elif asset.file_hash:
                current_hash = self.compute_hash(asset.source_path)
                if current_hash != asset.file_hash:
                    issues.append({
                        'type': 'hash_mismatch',
                        'severity': 'warning',
                        'asset_id': asset.id,
                        'asset_name': asset.name,
                        'message': 'File has been modified since import'
                    })
        return {
            'project_id': project_id,
            'asset_count': len(assets),
            'issues': issues,
            'issue_count': len(issues),
            'is_valid': len([i for i in issues if i['severity'] == 'error']) == 0
        }

    # ==================== HELPERS ====================

    def _row_to_asset(self, row: sqlite3.Row) -> AssetRecord:
        """Convert a database row to an AssetRecord."""
        asset = AssetRecord()
        asset.id = row['id']
        asset.project_id = row['project_id']
        asset.name = row['name']
        asset.source_path = row['source_path']
        asset.file_hash = row['file_hash'] or ''
        asset.file_size = row['file_size']
        asset.media_type = row['media_type']
        asset.duration = row['duration']
        asset.width = row['width']
        asset.height = row['height']
        asset.fps = row['fps']
        asset.pixel_aspect = row['pixel_aspect']
        asset.codec = row['codec'] or ''
        asset.bitrate = row['bitrate']
        asset.audio_channels = row['audio_channels']
        asset.audio_sample_rate = row['audio_sample_rate']
        asset.has_alpha = bool(row['has_alpha'])
        asset.status = row['status']
        asset.proxy_path = row['proxy_path'] or ''
        asset.proxy_status = row['proxy_status']
        asset.thumbnail_path = row['thumbnail_path'] or ''
        asset.tags = json.loads(row['tags'] or '[]')
        asset.folder = row['folder'] or ''
        asset.label = row['label'] or ''
        asset.comment = row['comment'] or ''
        asset.created_at = row['created_at']
        asset.modified_at = row['modified_at']
        asset.imported_at = row['imported_at']
        asset.last_verified_at = row['last_verified_at']
        asset.metadata = json.loads(row['metadata'] or '{}')
        return asset

    def close(self):
        self.conn.close()


# ==================== GLOBAL INSTANCE ====================

_asset_registry: Optional[AssetRegistry] = None


def get_asset_registry(db_path: str = None) -> AssetRegistry:
    global _asset_registry
    if _asset_registry is None:
        _asset_registry = AssetRegistry(db_path)
    return _asset_registry


# ==================== TESTS ====================

def run_tests():
    import tempfile
    import shutil

    test_dir = tempfile.mkdtemp()
    test_db = os.path.join(test_dir, 'test.db')

    # Create test database with projects table
    conn = sqlite3.connect(test_db)
    conn.execute("""CREATE TABLE IF NOT EXISTS projects (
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
        thumbnail_path TEXT DEFAULT ''
    )""")
    conn.execute("INSERT INTO projects (name) VALUES ('Test Project')")
    conn.commit()
    conn.close()

    # Create a test file
    test_file = os.path.join(test_dir, 'test_video.mp4')
    with open(test_file, 'wb') as f:
        f.write(b'fake video data for testing' * 100)

    registry = AssetRegistry(test_db)

    print("Asset Registry & Import Queue Tests")

    # Test 1: Create asset
    asset_id = registry.create_asset(1, test_file, "Test Video", "video")
    assert asset_id
    print("PASS: create asset")

    # Test 2: Get asset
    asset = registry.get_asset(asset_id)
    assert asset is not None
    assert asset.name == "Test Video"
    assert asset.media_type == "video"
    assert asset.status == AssetStatus.IMPORTING.value
    print("PASS: get asset")

    # Test 3: Update asset
    registry.update_asset(asset_id, duration=10.5, width=1920, height=1080, fps=30.0)
    asset = registry.get_asset(asset_id)
    assert asset.duration == 10.5
    assert asset.width == 1920
    print("PASS: update asset")

    # Test 4: Compute hash
    hash1 = registry.compute_hash(test_file)
    assert len(hash1) == 64  # SHA-256
    registry.update_asset(asset_id, file_hash=hash1)
    print("PASS: compute hash")

    # Test 5: Verify asset
    result = registry.verify_asset(asset_id)
    assert result['valid']
    assert result['status'] == AssetStatus.READY.value
    print("PASS: verify asset")

    # Test 6: Missing asset detection
    os.rename(test_file, test_file + '.moved')
    result = registry.verify_asset(asset_id)
    assert not result['valid']
    assert result['status'] == AssetStatus.MISSING.value
    print("PASS: missing asset detection")

    # Test 7: Relink
    os.rename(test_file + '.moved', test_file)
    result = registry.relink_asset(asset_id, test_file)
    assert result['success']
    print("PASS: relink asset")

    # Test 8: Import queue
    job_id = registry.enqueue_import(test_file, 1)
    assert job_id
    job = registry.get_import_job(job_id)
    assert job is not None
    assert job.status == "pending"
    print("PASS: enqueue import")

    # Test 9: Update import job
    registry.update_import_job(job_id, status="importing", progress=50.0)
    job = registry.get_import_job(job_id)
    assert job.status == "importing"
    assert job.progress == 50.0
    print("PASS: update import job")

    # Test 10: Cancel import
    registry.cancel_import(job_id)
    job = registry.get_import_job(job_id)
    assert job.status == "cancelled"
    print("PASS: cancel import")

    # Test 11: Tags
    registry.add_tag(asset_id, "favorite")
    registry.add_tag(asset_id, "b-roll")
    asset = registry.get_asset(asset_id)
    assert "favorite" in asset.tags
    assert "b-roll" in asset.tags
    registry.remove_tag(asset_id, "favorite")
    asset = registry.get_asset(asset_id)
    assert "favorite" not in asset.tags
    print("PASS: tags")

    # Test 12: Folders
    registry.set_folder(asset_id, "Footage/Interview")
    folders = registry.get_folders(1)
    assert "Footage/Interview" in folders
    print("PASS: folders")

    # Test 13: Search
    results = registry.get_assets(1, search="Test")
    assert len(results) >= 1
    print("PASS: search")

    # Test 14: Integrity check
    result = registry.check_integrity(1)
    assert result['is_valid']
    print("PASS: integrity check")

    # Test 15: Delete asset
    registry.delete_asset(asset_id)
    assert registry.get_asset(asset_id) is None
    print("PASS: delete asset")

    # Cleanup
    registry.close()
    shutil.rmtree(test_dir)

    print("\n===== Asset Registry: ALL TESTS PASSED =====")


if __name__ == "__main__":
    run_tests()
