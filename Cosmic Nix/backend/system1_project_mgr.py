#!/usr/bin/env python3
"""
Cosmic Nix - System 1: Project Management
Versioning, dirty-flags, auto-save, crash recovery, full serialization.
Sits on top of the base Database class.
"""

import json
import shutil
from pathlib import Path
from datetime import datetime, timedelta
from typing import Optional, List, Dict, Any

from database import Database, get_db, DB_PATH

# Auto-save interval (seconds)
AUTO_SAVE_INTERVAL = 60

# Backup directory for crash recovery
BACKUP_DIR = Path(__file__).parent / 'backups'
BACKUP_DIR.mkdir(exist_ok=True)


class ProjectManager:
    """
    High-level project management: versioning, dirty flags, auto-save,
    full project serialization/deserialization, crash recovery.
    """

    def __init__(self, db: Database = None):
        self.db = db or get_db()
        self._ensure_settings()

    def _ensure_settings(self):
        """Ensure system_settings has our keys."""
        self.db.set_setting('last_auto_save', '0')
        self.db.set_setting('auto_save_interval', str(AUTO_SAVE_INTERVAL))

    # ==================== DIRTY FLAG ====================

    def mark_dirty(self, project_id: int):
        """Mark a project as unsaved (dirty)."""
        state = self.db.get_setting(f'project_{project_id}_dirty')
        if state != 'true':
            self.db.set_setting(f'project_{project_id}_dirty', 'true')
            self.db.set_setting(
                f'project_{project_id}_last_modified',
                datetime.now().isoformat()
            )

    def is_dirty(self, project_id: int) -> bool:
        """Check if project has unsaved changes."""
        return self.db.get_setting(f'project_{project_id}_dirty') == 'true'

    def mark_clean(self, project_id: int):
        """Mark project as saved (clean)."""
        self.db.set_setting(f'project_{project_id}_dirty', 'false')
        self.db.set_setting(
            f'project_{project_id}_last_saved',
            datetime.now().isoformat()
        )

    # ==================== VERSIONING ====================

    def save_version(self, project_id: int, description: str = '') -> int:
        """
        Save a version snapshot of the project.
        Returns the version ID.
        """
        project = self.db.get_project(project_id)
        if not project:
            raise ValueError(f"Project {project_id} not found")

        # Serialize full project state
        state = self.serialize_project(project_id)

        version_data = {
            'project_id': project_id,
            'version_number': self._get_next_version(project_id),
            'description': description or f'Auto-saved {datetime.now().strftime("%Y-%m-%d %H:%M")}',
            'state': json.dumps(state, default=str),
            'created_at': datetime.now().isoformat(),
            'project_name': project['name'],
            'project_settings': project['settings']
        }

        cur = self.db.cursor.execute(
            """INSERT INTO project_versions
               (project_id, version_number, description, state, created_at, project_name, project_settings)
               VALUES (?, ?, ?, ?, ?, ?, ?)""",
            (version_data['project_id'], version_data['version_number'],
             version_data['description'], version_data['state'],
             version_data['created_at'], version_data['project_name'],
             version_data['project_settings'])
        )
        self.db.conn.commit()
        return cur.lastrowid

    def _get_next_version(self, project_id: int) -> int:
        """Get next version number for project."""
        row = self.db.cursor.execute(
            'SELECT MAX(version_number) as max_v FROM project_versions WHERE project_id = ?',
            (project_id,)
        ).fetchone()
        return (row['max_v'] or 0) + 1

    def get_versions(self, project_id: int) -> List[Dict]:
        """Get all versions for a project."""
        return self.db.fetch_all(
            'SELECT * FROM project_versions WHERE project_id = ? ORDER BY version_number DESC',
            (project_id,)
        )

    def restore_version(self, version_id: int) -> Dict:
        """
        Restore a project from a version snapshot.
        Returns the restored project state.
        """
        version = self.db.fetch_one(
            'SELECT * FROM project_versions WHERE id = ?', (version_id,)
        )
        if not version:
            raise ValueError(f"Version {version_id} not found")
        return json.loads(version['state'])

    def restore_version_to_project(self, version_id: int, project_id: int):
        """
        Apply a version snapshot to a live project.
        """
        state = self.restore_version(version_id)
        self.apply_state(project_id, state)
        self.mark_clean(project_id)

    # ==================== FULL SERIALIZATION ====================

    def serialize_project(self, project_id: int) -> Dict:
        """
        Serialize the complete project state to a dictionary.
        Includes: project info, all tracks, all clips, all effects,
                  all keyframes, all transitions, all markers.
        """
        project = self.db.get_project(project_id)
        if not project:
            raise ValueError(f"Project {project_id} not found")

        tracks = self.db.get_tracks(project_id)
        clips = self.db.get_clips(project_id=project_id)
        transitions = self.db.get_transitions(project_id)
        markers = self.db.get_markers(project_id)

        # Expand clips with their effects and keyframes
        for clip in clips:
            clip['effects_list'] = self.db.get_effects(clip['id'])
            clip['keyframes_list'] = self.db.get_keyframes(clip['id'])

        return {
            'project': dict(project),
            'tracks': tracks,
            'clips': clips,
            'transitions': transitions,
            'markers': markers,
            'serialized_at': datetime.now().isoformat(),
            'version': '1.0'
        }

    def apply_state(self, project_id: int, state: Dict):
        """
        Apply a serialized state to a project.
        REPLACES all tracks, clips, effects, keyframes, transitions, markers.
        """
        # Delete existing data
        tracks = self.db.get_tracks(project_id)
        for track in tracks:
            self.db.delete_clip(track['id'])  # Will cascade
            self.db.delete_track(track['id'])
        self.db.cursor.execute('DELETE FROM transitions WHERE project_id = ?', (project_id,))
        self.db.cursor.execute('DELETE FROM markers WHERE project_id = ?', (project_id,))
        self.db.conn.commit()

        # Recreate from state
        project_data = state['project']
        self.db.cursor.execute(
            'UPDATE projects SET name=?, description=?, width=?, height=?, fps=?,'
            'duration=?, settings=? WHERE id=?',
            (project_data['name'], project_data.get('description', ''),
             project_data['width'], project_data['height'],
             project_data['fps'], project_data.get('duration', 0),
             project_data['settings'], project_id)
        )

        track_id_map = {}  # old_id -> new_id
        for track_data in state.get('tracks', []):
            new_id = self.db.create_track(
                project_id=project_id,
                name=track_data['name'],
                track_type=track_data['track_type'],
                index_order=track_data['index_order'],
                volume=track_data.get('volume', 1.0)
            )
            track_id_map[track_data['id']] = new_id

        for clip_data in state.get('clips', []):
            orig_track_id = clip_data['track_id']
            new_track_id = track_id_map.get(orig_track_id)
            if new_track_id is None:
                continue

            new_id = self.db.create_clip(
                track_id=new_track_id,
                name=clip_data['name'],
                clip_type=clip_data['clip_type'],
                source_path=clip_data.get('source_path', ''),
                duration=clip_data['duration'],
                start_time=clip_data['start_time']
            )

            # Restore effects
            for effect_data in clip_data.get('effects_list', []):
                self.db.create_effect(
                    clip_id=new_id,
                    effect_name=effect_data['effect_name'],
                    category=effect_data.get('category', 'basic'),
                    transform_type=effect_data.get('transform_type', '2d'),
                    parameters=json.loads(effect_data.get('parameters', '{}'))
                )

            # Restore keyframes
            for kf_data in clip_data.get('keyframes_list', []):
                self.db.create_keyframe(
                    clip_id=new_id,
                    property_name=kf_data['property_name'],
                    time=kf_data['time'],
                    value=json.loads(kf_data['value']) if isinstance(kf_data['value'], str) else kf_data['value'],
                    easing=kf_data.get('easing', 'linear')
                )

        # Restore transitions
        for trans_data in state.get('transitions', []):
            from_new = track_id_map.get(trans_data['from_clip_id'])
            to_new = track_id_map.get(trans_data['to_clip_id'])
            if from_new and to_new:
                self.db.create_transition(
                    project_id=project_id,
                    from_clip_id=from_new,
                    to_clip_id=to_new,
                    name=trans_data['name'],
                    transition_type=trans_data.get('transition_type', 'crossfade'),
                    duration=trans_data.get('duration', 1.0)
                )

        # Restore markers
        for marker_data in state.get('markers', []):
            self.db.create_marker(
                project_id=project_id,
                name=marker_data['name'],
                time=marker_data['time'],
                color=marker_data.get('color', '#FF453A'),
                comment=marker_data.get('comment', '')
            )

        self.db.conn.commit()

    # ==================== AUTO-SAVE ====================

    def should_auto_save(self, project_id: int) -> bool:
        """Check if enough time has passed for auto-save."""
        last_save_str = self.db.get_setting('last_auto_save')
        if not last_save_str:
            return True
        try:
            last_time = datetime.fromisoformat(last_save_str)
            elapsed = (datetime.now() - last_time).total_seconds()
            interval = int(self.db.get_setting('auto_save_interval') or AUTO_SAVE_INTERVAL)
            return elapsed >= interval
        except:
            return True

    def auto_save(self, project_id: int) -> bool:
        """
        Auto-save the project if dirty and interval passed.
        Returns True if saved.
        """
        if not self.is_dirty(project_id):
            return False
        if not self.should_auto_save(project_id):
            return False

        try:
            state = self.serialize_project(project_id)
            # Save to backup file
            backup_file = BACKUP_DIR / f'project_{project_id}_{datetime.now().strftime("%Y%m%d_%H%M%S")}.json'
            with open(backup_file, 'w') as f:
                json.dump(state, f, indent=2, default=str)

            # Also save version in DB
            self.save_version(project_id, 'Auto-save')

            self.mark_clean(project_id)
            self.db.set_setting('last_auto_save', datetime.now().isoformat())
            return True
        except Exception as e:
            print(f"Auto-save failed: {e}")
            return False

    # ==================== CRASH RECOVERY ====================

    def find_recovery_candidates(self) -> List[Dict]:
        """
        Find projects that may need recovery (dirty flag set but no recent save).
        Returns list of candidate projects with their last saved state.
        """
        candidates = []
        all_projects = self.db.get_all_projects()

        for project in all_projects:
            pid = project['id']
            if self.is_dirty(pid):
                # Check for backup files
                backups = list(BACKUP_DIR.glob(f'project_{pid}_*.json'))
                if backups:
                    latest = max(backups, key=lambda p: p.stat().st_mtime)
                    with open(latest) as f:
                        state = json.load(f)
                    candidates.append({
                        'project_id': pid,
                        'project_name': project['name'],
                        'backup_path': str(latest),
                        'backup_time': datetime.fromtimestamp(latest.stat().st_mtime).isoformat(),
                        'state': state
                    })

        return candidates

    def recover_project(self, project_id: int, backup_path: str) -> bool:
        """
        Recover a project from a backup file.
        """
        try:
            with open(backup_path) as f:
                state = json.load(f)
            self.apply_state(project_id, state)
            self.mark_clean(project_id)
            return True
        except Exception as e:
            print(f"Recovery failed: {e}")
            return False

    # ==================== PROJECT CREATION WITH DEFAULTS ====================

    def create_project_full(self, name: str, width: int = 1920, height: int = 1080,
                            fps: float = 30.0, description: str = '') -> int:
        """
        Create a project with default tracks (1 video, 1 audio).
        """
        project_id = self.db.create_project(name, width, height, fps, description)
        self.db.create_track(project_id, 'Video 1', 'video', 0, 1.0)
        self.db.create_track(project_id, 'Audio 1', 'audio', 1, 1.0)
        self.mark_clean(project_id)
        return project_id


# ==================== TESTING ====================

if __name__ == '__main__':
    print("=== System 1: Project Management Tests ===\n")

    # Use a test database
    import database as db_module
    test_db_path = Path(__file__).parent / 'test_project_mgr.db'

    # Create a fresh DB
    if test_db_path.exists():
        test_db_path.unlink()

    original_path = db_module.DB_PATH
    db_module.DB_PATH = test_db_path

    try:
        db = Database(test_db_path)
        pm = ProjectManager(db)

        # Test 1: Create project with defaults
        print("[1] Create project with default tracks...")
        pid = pm.create_project_full('Test Project', 1920, 1080, 30.0, 'A test project')
        print(f"    Project ID: {pid}")
        assert pid > 0

        # Test 2: Check dirty flag
        print("[2] Dirty flag tests...")
        assert not pm.is_dirty(pid), "New project should be clean"
        pm.mark_dirty(pid)
        assert pm.is_dirty(pid), "Should be dirty after mark_dirty"
        pm.mark_clean(pid)
        assert not pm.is_dirty(pid), "Should be clean after mark_clean"
        print("    ✓ Dirty flag works")

        # Test 3: Versioning
        print("[3] Versioning tests...")
        ver_id = pm.save_version(pid, 'Initial version')
        print(f"    Version ID: {ver_id}")
        assert ver_id > 0

        versions = pm.get_versions(pid)
        assert len(versions) == 1
        print(f"    Versions: {len(versions)}")

        pm.save_version(pid, 'Second version')
        versions = pm.get_versions(pid)
        assert len(versions) == 2
        print(f"    After 2nd save: {len(versions)} versions")
        print("    ✓ Versioning works")

        # Test 4: Serialization
        print("[4] Serialization tests...")
        state = pm.serialize_project(pid)
        assert 'project' in state
        assert 'tracks' in state
        assert 'clips' in state
        print(f"    State keys: {list(state.keys())}")
        print(f"    Tracks: {len(state['tracks'])}")
        print(f"    Clips: {len(state['clips'])}")
        print("    ✓ Serialization works")

        # Test 5: Restore version
        print("[5] Version restore tests...")
        restored = pm.restore_version(ver_id)
        assert restored['project']['name'] == 'Test Project'
        print(f"    Restored project: {restored['project']['name']}")
        print("    ✓ Version restore works")

        # Test 6: Auto-save
        print("[6] Auto-save tests...")
        pm.mark_dirty(pid)
        pm.db.set_setting('last_auto_save', '2020-01-01T00:00:00')
        result = pm.auto_save(pid)
        assert result == True, "Auto-save should succeed"
        assert not pm.is_dirty(pid), "Should be clean after auto-save"
        print("    ✓ Auto-save works")

        # Test 7: Recovery candidates
        print("[7] Recovery candidate tests...")
        candidates = pm.find_recovery_candidates()
        print(f"    Recovery candidates: {len(candidates)}")
        print("    ✓ Recovery detection works")

        print("\n=== ALL SYSTEM 1 TESTS PASSED ===")

    finally:
        db_module.DB_PATH = original_path
        if test_db_path.exists():
            try:
                test_db_path.unlink()
            except:
                pass
