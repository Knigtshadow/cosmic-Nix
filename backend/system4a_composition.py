#!/usr/bin/env python3
"""
Cosmic Nix — System 4A: Composition Model & Nested Compositions
Defines the composition container: dimensions, frame rate, duration, nesting, cycle detection.
"""
import json
import sqlite3
from pathlib import Path
from typing import Optional, List, Dict, Any, Set, Tuple
from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum


class CompositionStatus(Enum):
    ACTIVE = "active"
    PRECOMPOSED = "precomposed"
    ARCHIVED = "archived"


@dataclass
class Composition:
    """A composition is the container in which layers, time, preview and render are evaluated."""
    id: int = 0
    project_id: int = 0
    name: str = "Comp 1"
    width: int = 1920
    height: int = 1080
    fps: float = 30.0
    duration: float = 10.0  # seconds
    pixel_aspect: float = 1.0
    background: str = "#000000"
    display_offset: float = 0.0  # time offset for display
    work_area_start: float = 0.0
    work_area_end: float = 10.0
    parent_comp_id: Optional[int] = None  # for nested compositions
    status: str = CompositionStatus.ACTIVE.value
    created_at: str = ""
    modified_at: str = ""
    metadata: Dict = field(default_factory=dict)

    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'project_id': self.project_id,
            'name': self.name,
            'self.width': self.width,
            'height': self.height,
            'fps': self.fps,
            'duration': self.duration,
            'pixel_aspect': self.pixel_aspect,
            'background': self.background,
            'display_offset': self.display_offset,
            'work_area_start': self.work_area_start,
            'work_area_end': self.work_area_end,
            'parent_comp_id': self.parent_comp_id,
            'status': self.status,
            'created_at': self.created_at,
            'modified_at': self.modified_at,
            'metadata': self.metadata,
        }

    @classmethod
    def from_dict(cls, data: Dict) -> 'Composition':
        comp = cls()
        comp.id = data.get('id', 0)
        comp.project_id = data.get('project_id', 0)
        comp.name = data.get('name', 'Comp 1')
        comp.width = data.get('width', 1920)
        comp.height = data.get('height', 1080)
        comp.fps = data.get('fps', 30.0)
        comp.duration = data.get('duration', 10.0)
        comp.pixel_aspect = data.get('pixel_aspect', 1.0)
        comp.background = data.get('background', '#000000')
        comp.display_offset = data.get('display_offset', 0.0)
        comp.work_area_start = data.get('work_area_start', 0.0)
        comp.work_area_end = data.get('work_area_end', 10.0)
        comp.parent_comp_id = data.get('parent_comp_id')
        comp.status = data.get('status', CompositionStatus.ACTIVE.value)
        comp.created_at = data.get('created_at', '')
        comp.modified_at = data.get('modified_at', '')
        comp.metadata = data.get('metadata', {})
        return comp


class CompositionManager:
    """Manages compositions: CRUD, nesting, cycle detection, time mapping."""

    def __init__(self, db_path: str = None):
        self.db_path = db_path or str(Path(__file__).parent / 'projects.db')
        self.conn = sqlite3.connect(self.db_path, check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self._ensure_tables()

    def _ensure_tables(self):
        """Create composition tables if they don't exist."""
        self.conn.executescript("""
            CREATE TABLE IF NOT EXISTS compositions (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                project_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                width INTEGER DEFAULT 1920,
                height INTEGER DEFAULT 1080,
                fps REAL DEFAULT 30.0,
                duration REAL DEFAULT 10.0,
                pixel_aspect REAL DEFAULT 1.0,
                background TEXT DEFAULT '#000000',
                display_offset REAL DEFAULT 0.0,
                work_area_start REAL DEFAULT 0.0,
                work_area_end REAL DEFAULT 10.0,
                parent_comp_id INTEGER,
                status TEXT DEFAULT 'active',
                created_at TEXT DEFAULT (datetime('now')),
                modified_at TEXT DEFAULT (datetime('now')),
                metadata TEXT DEFAULT '{}',
                FOREIGN KEY (project_id) REFERENCES projects(id) ON DELETE CASCADE,
                FOREIGN KEY (parent_comp_id) REFERENCES compositions(id) ON DELETE SET NULL
            );

            CREATE TABLE IF NOT EXISTS composition_layers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                comp_id INTEGER NOT NULL,
                layer_order INTEGER NOT NULL,
                layer_type TEXT NOT NULL,
                name TEXT NOT NULL,
                source_comp_id INTEGER,
                source_node_id INTEGER,
                FOREIGN KEY (comp_id) REFERENCES compositions(id) ON DELETE CASCADE,
                FOREIGN KEY (source_comp_id) REFERENCES compositions(id) ON DELETE SET NULL
            );

            CREATE INDEX IF NOT EXISTS idx_comp_project ON compositions(project_id);
            CREATE INDEX IF NOT EXISTS idx_comp_parent ON compositions(parent_comp_id);
            CREATE INDEX IF NOT EXISTS idx_layers_comp ON composition_layers(comp_id);
        """)
        self.conn.commit()

    # ==================== CRUD ====================

    def create_composition(self, project_id: int, name: str = "Comp 1",
                          width: int = 1920, height: int = 1080,
                          fps: float = 30.0, duration: float = 10.0,
                          parent_comp_id: int = None) -> int:
        """Create a new composition."""
        now = datetime.now().isoformat()
        cur = self.conn.execute(
            """INSERT INTO compositions
               (project_id, name, width, height, fps, duration, parent_comp_id,
                work_area_start, work_area_end, created_at, modified_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, 0, ?, ?, ?)""",
            (project_id, name, width, height, fps, duration, parent_comp_id,
             duration, now, now)
        )
        self.conn.commit()
        return cur.lastrowid

    def get_composition(self, comp_id: int) -> Optional[Composition]:
        """Get a composition by ID."""
        row = self.conn.execute(
            'SELECT * FROM compositions WHERE id = ?', (comp_id,)
        ).fetchone()
        if not row:
            return None
        return self._row_to_comp(row)

    def get_compositions(self, project_id: int) -> List[Composition]:
        """Get all compositions for a project."""
        rows = self.conn.execute(
            'SELECT * FROM compositions WHERE project_id = ? ORDER BY name',
            (project_id,)
        ).fetchall()
        return [self._row_to_comp(r) for r in rows]

    def update_composition(self, comp_id: int, **kwargs) -> bool:
        """Update composition properties."""
        if not kwargs:
            return False
        kwargs['modified_at'] = datetime.now().isoformat()
        set_clause = ', '.join(f"{k} = ?" for k in kwargs.keys())
        values = list(kwargs.values()) + [comp_id]
        self.conn.execute(
            f"UPDATE compositions SET {set_clause} WHERE id = ?", values
        )
        self.conn.commit()
        return True

    def delete_composition(self, comp_id: int) -> bool:
        """Delete a composition and its layers."""
        # Check for child compositions
        children = self.conn.execute(
            'SELECT id FROM compositions WHERE parent_comp_id = ?', (comp_id,)
        ).fetchall()
        for child in children:
            self.update_composition(child['id'], parent_comp_id=None)
        self.conn.execute('DELETE FROM compositions WHERE id = ?', (comp_id,))
        self.conn.commit()
        return True

    def duplicate_composition(self, comp_id: int, new_name: str = None) -> int:
        """Duplicate a composition with all its layers."""
        comp = self.get_composition(comp_id)
        if not comp:
            raise ValueError(f"Composition {comp_id} not found")
        name = new_name or f"{comp.name} (Copy)"
        new_id = self.create_composition(
            project_id=comp.project_id,
            name=name,
            width=comp.width,
            height=comp.height,
            fps=comp.fps,
            duration=comp.duration,
            parent_comp_id=comp.parent_comp_id,
        )
        self.update_composition(
            new_id,
            pixel_aspect=comp.pixel_aspect,
            background=comp.background,
            display_offset=comp.display_offset,
            work_area_start=comp.work_area_start,
            work_area_end=comp.work_area_end,
            metadata=json.dumps(comp.metadata),
        )
        # Copy layers
        layers = self.get_layers(comp_id)
        for layer in layers:
            self.add_layer(
                comp_id=new_id,
                layer_type=layer['layer_type'],
                name=layer['name'],
                source_comp_id=layer.get('source_comp_id'),
                source_node_id=layer.get('source_node_id'),
            )
        return new_id

    # ==================== NESTING ====================

    def set_parent(self, comp_id: int, parent_comp_id: Optional[int]) -> bool:
        """Set or change the parent composition (nesting)."""
        if parent_comp_id is not None:
            if comp_id == parent_comp_id:
                raise ValueError("A composition cannot be its own parent")
            if self._would_create_cycle(comp_id, parent_comp_id):
                raise ValueError("Cannot nest: would create a cycle")
        return self.update_composition(comp_id, parent_comp_id=parent_comp_id)

    def _would_create_cycle(self, comp_id: int, new_parent_id: int) -> bool:
        """Check if setting new_parent_id as parent would create a cycle."""
        visited = set()
        current = new_parent_id
        while current is not None:
            if current == comp_id:
                return True
            if current in visited:
                return True
            visited.add(current)
            row = self.conn.execute(
                'SELECT parent_comp_id FROM compositions WHERE id = ?', (current,)
            ).fetchone()
            current = row['parent_comp_id'] if row else None
        return False

    def get_ancestors(self, comp_id: int) -> List[Composition]:
        """Get all ancestor compositions (parent, grandparent, etc.)."""
        ancestors = []
        visited = set()
        current = comp_id
        while True:
            row = self.conn.execute(
                'SELECT parent_comp_id FROM compositions WHERE id = ?', (current,)
            ).fetchone()
            if not row or not row['parent_comp_id']:
                break
            parent_id = row['parent_comp_id']
            if parent_id in visited:
                break
            visited.add(parent_id)
            parent = self.get_composition(parent_id)
            if parent:
                ancestors.append(parent)
            current = parent_id
        return ancestors

    def get_descendants(self, comp_id: int) -> List[Composition]:
        """Get all descendant compositions (children, grandchildren, etc.)."""
        descendants = []
        queue = [comp_id]
        visited = set()
        while queue:
            current = queue.pop(0)
            if current in visited:
                continue
            visited.add(current)
            children = self.conn.execute(
                'SELECT id FROM compositions WHERE parent_comp_id = ?', (current,)
            ).fetchall()
            for child in children:
                child_comp = self.get_composition(child['id'])
                if child_comp:
                    descendants.append(child_comp)
                queue.append(child['id'])
        return descendants

    def detect_cycles(self) -> List[List[int]]:
        """Detect all cycles in the composition nesting graph."""
        cycles = []
        all_comps = self.conn.execute('SELECT id, parent_comp_id FROM compositions').fetchall()
        graph = {r['id']: r['parent_comp_id'] for r in all_comps if r['parent_comp_id']}

        for start_id in graph:
            visited = set()
            path = []
            current = start_id
            while current is not None and current in graph:
                if current in visited:
                    cycle_start = path.index(current)
                    cycles.append(path[cycle_start:] + [current])
                    break
                visited.add(current)
                path.append(current)
                current = graph.get(current)
        return cycles

    # ==================== LAYERS ====================

    def add_layer(self, comp_id: int, layer_type: str, name: str,
                  source_comp_id: int = None, source_node_id: int = None) -> int:
        """Add a layer to a composition."""
        max_order = self.conn.execute(
            'SELECT MAX(layer_order) as max_order FROM composition_layers WHERE comp_id = ?',
            (comp_id,)
        ).fetchone()['max_order'] or 0
        cur = self.conn.execute(
            """INSERT INTO composition_layers
               (comp_id, layer_order, layer_type, name, source_comp_id, source_node_id)
               VALUES (?, ?, ?, ?, ?, ?)""",
            (comp_id, max_order + 1, layer_type, name, source_comp_id, source_node_id)
        )
        self.conn.commit()
        return cur.lastrowid

    def get_layers(self, comp_id: int) -> List[Dict]:
        """Get all layers in a composition, ordered by layer_order."""
        rows = self.conn.execute(
            'SELECT * FROM composition_layers WHERE comp_id = ? ORDER BY layer_order',
            (comp_id,)
        ).fetchall()
        return [dict(r) for r in rows]

    def remove_layer(self, layer_id: int) -> bool:
        """Remove a layer from a composition."""
        self.conn.execute('DELETE FROM composition_layers WHERE id = ?', (layer_id,))
        self.conn.commit()
        return True

    def reorder_layers(self, comp_id: int, layer_ids: List[int]) -> bool:
        """Reorder layers by specifying IDs in the desired order."""
        for order, layer_id in enumerate(layer_ids):
            self.conn.execute(
                'UPDATE composition_layers SET layer_order = ? WHERE id = ? AND comp_id = ?',
                (order, layer_id, comp_id)
            )
        self.conn.commit()
        return True

    # ==================== TIME MAPPING ====================

    def map_time_to_parent(self, comp_id: int, local_time: float) -> float:
        """Map a time in this composition to the equivalent time in the parent composition."""
        comp = self.get_composition(comp_id)
        if not comp:
            return local_time
        return local_time + comp.display_offset

    def map_time_from_parent(self, comp_id: int, parent_time: float) -> float:
        """Map a time in the parent composition to the equivalent time in this composition."""
        comp = self.get_composition(comp_id)
        if not comp:
            return parent_time
        return parent_time - comp.display_offset

    def get_effective_duration(self, comp_id: int) -> float:
        """Get the effective duration considering work area."""
        comp = self.get_composition(comp_id)
        if not comp:
            return 0.0
        return comp.work_area_end - comp.work_area_start

    # ==================== INTEGRITY ====================

    def check_integrity(self, project_id: int) -> Dict:
        """Check composition integrity for a project."""
        issues = []
        comps = self.get_compositions(project_id)
        comp_ids = {c.id for c in comps}

        # Check for cycles
        cycles = self.detect_cycles()
        if cycles:
            issues.append({
                'type': 'cycle',
                'severity': 'error',
                'message': f"Composition nesting cycle detected: {cycles}"
            })

        # Check for orphaned layers
        for comp in comps:
            layers = self.get_layers(comp.id)
            for layer in layers:
                if layer.get('source_comp_id') and layer['source_comp_id'] not in comp_ids:
                    issues.append({
                        'type': 'orphaned_layer',
                        'severity': 'warning',
                        'message': f"Layer '{layer['name']}' in comp '{comp.name}' references missing composition {layer['source_comp_id']}"
                    })

        return {
            'project_id': project_id,
            'composition_count': len(comps),
            'issues': issues,
            'issue_count': len(issues),
            'is_valid': len([i for i in issues if i['severity'] == 'error']) == 0
        }

    # ==================== HELPERS ====================

    def _row_to_comp(self, row: sqlite3.Row) -> Composition:
        """Convert a database row to a Composition object."""
        comp = Composition()
        comp.id = row['id']
        comp.project_id = row['project_id']
        comp.name = row['name']
        comp.width = row['width']
        comp.height = row['height']
        comp.fps = row['fps']
        comp.duration = row['duration']
        comp.pixel_aspect = row['pixel_aspect']
        comp.background = row['background']
        comp.display_offset = row['display_offset']
        comp.work_area_start = row['work_area_start']
        comp.work_area_end = row['work_area_end']
        comp.parent_comp_id = row['parent_comp_id']
        comp.status = row['status']
        comp.created_at = row['created_at']
        comp.modified_at = row['modified_at']
        comp.metadata = json.loads(row['metadata'] or '{}')
        return comp

    def close(self):
        self.conn.close()


# ==================== GLOBAL INSTANCE ====================

_comp_manager: Optional[CompositionManager] = None


def get_composition_manager(db_path: str = None) -> CompositionManager:
    global _comp_manager
    if _comp_manager is None:
        _comp_manager = CompositionManager(db_path)
    return _comp_manager


# ==================== TESTS ====================

def run_tests():
    import tempfile
    import os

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

    mgr = CompositionManager(test_db)

    print("Composition Model & Nesting Tests")

    # Test 1: Create composition
    comp_id = mgr.create_composition(1, "Main Comp", 1920, 1080, 30.0, 10.0)
    assert comp_id > 0
    print("PASS: create composition")

    # Test 2: Get composition
    comp = mgr.get_composition(comp_id)
    assert comp is not None
    assert comp.name == "Main Comp"
    assert comp.width == 1920
    assert comp.height == 1080
    assert comp.fps == 30.0
    assert comp.duration == 10.0
    print("PASS: get composition")

    # Test 3: Update composition
    mgr.update_composition(comp_id, name="Updated Comp", width=3840, height=2160)
    comp = mgr.get_composition(comp_id)
    assert comp.name == "Updated Comp"
    assert comp.width == 3840
    print("PASS: update composition")

    # Test 4: Create nested composition
    child_id = mgr.create_composition(1, "Child Comp", 1920, 1080, 30.0, 5.0, parent_comp_id=comp_id)
    assert child_id > 0
    child = mgr.get_composition(child_id)
    assert child.parent_comp_id == comp_id
    print("PASS: create nested composition")

    # Test 5: Get ancestors
    ancestors = mgr.get_ancestors(child_id)
    assert len(ancestors) == 1
    assert ancestors[0].id == comp_id
    print("PASS: get ancestors")

    # Test 6: Get descendants
    descendants = mgr.get_descendants(comp_id)
    assert len(descendants) == 1
    assert descendants[0].id == child_id
    print("PASS: get descendants")

    # Test 7: Cycle detection
    try:
        mgr.set_parent(comp_id, child_id)
        assert False, "Should have raised ValueError"
    except ValueError as e:
        assert "cycle" in str(e).lower()
    print("PASS: cycle detection")

    # Test 8: Duplicate composition
    dup_id = mgr.duplicate_composition(comp_id, "Main Comp (Copy)")
    assert dup_id > 0
    dup = mgr.get_composition(dup_id)
    assert dup.name == "Main Comp (Copy)"
    assert dup.width == 3840
    print("PASS: duplicate composition")

    # Test 9: Layers
    layer_id = mgr.add_layer(comp_id, "video", "Video Layer 1")
    assert layer_id > 0
    layers = mgr.get_layers(comp_id)
    assert len(layers) == 1
    assert layers[0]['name'] == "Video Layer 1"
    print("PASS: add layer")

    # Test 10: Reorder layers
    layer2_id = mgr.add_layer(comp_id, "audio", "Audio Layer 1")
    mgr.reorder_layers(comp_id, [layer2_id, layer_id])
    layers = mgr.get_layers(comp_id)
    assert layers[0]['name'] == "Audio Layer 1"
    assert layers[1]['name'] == "Video Layer 1"
    print("PASS: reorder layers")

    # Test 11: Time mapping
    mgr.update_composition(child_id, display_offset=2.0)
    parent_time = mgr.map_time_to_parent(child_id, 5.0)
    assert parent_time == 7.0
    local_time = mgr.map_time_from_parent(child_id, 7.0)
    assert local_time == 5.0
    print("PASS: time mapping")

    # Test 12: Integrity check
    result = mgr.check_integrity(1)
    assert result['is_valid']
    assert result['composition_count'] >= 2
    print("PASS: integrity check")

    # Test 13: Delete composition
    mgr.delete_composition(child_id)
    assert mgr.get_composition(child_id) is None
    print("PASS: delete composition")

    # Cleanup
    mgr.close()
    import shutil
    shutil.rmtree(test_dir)

    print("\n===== Composition Model: ALL TESTS PASSED =====")


if __name__ == "__main__":
    run_tests()
