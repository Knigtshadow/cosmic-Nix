#!/usr/bin/env python3
"""
Cosmic Nix — System 6A: Layer Model, Hierarchy, Switches & Modes
Defines the layer domain: types, parent-child, switches, modes, and CRUD.
"""
import json
import os
import sqlite3
from pathlib import Path
from typing import Optional, List, Dict, Any
from dataclasses import dataclass, field
from datetime import datetime
from enum import Enum


class LayerType(Enum):
    FOOTAGE = "footage"
    IMAGE = "image"
    SOLID = "solid"
    NULL = "null"
    TEXT = "text"
    SHAPE = "shape"
    CAMERA = "camera"
    LIGHT = "light"
    ADJUSTMENT = "adjustment"
    AUDIO = "audio"
    COMPOSITION = "composition"


class LayerSwitch(Enum):
    """Layer switches/modes that affect rendering and editing."""
    VISIBLE = "visible"           # Eye icon — layer is rendered
    LOCKED = "locked"             # Lock icon — layer cannot be edited
    SOLO = "solo"                 # Solo icon — only this layer is rendered
    AUDIO = "audio"               # Speaker icon — audio is audible
    SHY = "shy"                   # Shy icon — layer is hidden when "Hide Shy Layers" is active
    QUALITY = "quality"           # Quality switch — full/draft rendering
    GUIDE = "guide"               # Guide icon — layer is a guide (not rendered in output)
    ADJUSTMENT = "adjustment"     # Adjustment layer icon
    IS_3D = "is_3d"               # 3D layer switch
    MOTION_BLUR = "motion_blur"   # Motion blur switch
    CONTINUOUS_RASTERIZE = "continuous_rasterize"  # Continuously rasterize (vector layers)
    COLLAPSE_TRANSFORMATION = "collapse_transformation"  # Collapse transformation (precomps)


# Mapping from switch enum value to actual Layer attribute/column name
SWITCH_TO_COLUMN = {
    "visible": "visible",
    "locked": "locked",
    "solo": "solo",
    "audio": "audio_enabled",
    "shy": "shy",
    "quality": "quality",
    "guide": "guide",
    "adjustment": "is_adjustment",
    "is_3d": "is_3d",
    "motion_blur": "motion_blur",
    "continuous_rasterize": "continuous_rasterize",
    "collapse_transformation": "collapse_transformation",
}


@dataclass
class Layer:
    """A layer in a composition."""
    id: int = 0
    comp_id: int = 0
    name: str = "Layer 1"
    layer_type: str = LayerType.FOOTAGE.value
    layer_order: int = 0
    parent_id: Optional[int] = None
    source_asset_id: Optional[str] = None
    source_comp_id: Optional[int] = None
    # Timing
    in_point: float = 0.0
    out_point: float = 10.0
    start_time: float = 0.0
    stretch: float = 100.0  # percentage
    # Transform properties (2D/3D)
    position: List[float] = field(default_factory=lambda: [0.0, 0.0])  # [x, y] in pixels
    scale: List[float] = field(default_factory=lambda: [100.0, 100.0])  # [x%, y%]
    rotation: float = 0.0  # degrees
    opacity: float = 100.0  # percentage
    anchor_point: List[float] = field(default_factory=lambda: [0.0, 0.0])  # [x, y] in pixels
    skew: float = 0.0  # degrees
    # 3D transform (only if is_3d is True)
    position_3d: List[float] = field(default_factory=lambda: [0.0, 0.0, 0.0])  # [x, y, z]
    rotation_3d: List[float] = field(default_factory=lambda: [0.0, 0.0, 0.0])  # [x, y, z] in degrees
    scale_3d: List[float] = field(default_factory=lambda: [100.0, 100.0, 100.0])  # [x, y, z]%
    pivot_point: List[float] = field(default_factory=lambda: [0.0, 0.0])  # 2D pivot
    # Switches
    visible: bool = True
    locked: bool = False
    solo: bool = False
    audio_enabled: bool = True
    shy: bool = False
    quality: bool = True  # True = full, False = draft
    guide: bool = False
    is_adjustment: bool = False
    is_3d: bool = False
    motion_blur: bool = False
    continuous_rasterize: bool = False
    collapse_transformation: bool = False
    # Metadata
    label: str = ""
    comment: str = ""
    blend_mode: str = "normal"
    created_at: str = ""
    modified_at: str = ""
    metadata: Dict = field(default_factory=dict)

    def to_dict(self) -> Dict:
        return {
            'id': self.id,
            'comp_id': self.comp_id,
            'name': self.name,
            'layer_type': self.layer_type,
            'layer_order': self.layer_order,
            'parent_id': self.parent_id,
            'source_asset_id': self.source_asset_id,
            'source_comp_id': self.source_comp_id,
            # Timing
            'in_point': self.in_point,
            'out_point': self.out_point,
            'start_time': self.start_time,
            'stretch': self.stretch,
            # Transform properties (2D/3D)
            'position': self.position,
            'scale': self.scale,
            'rotation': self.rotation,
            'opacity': self.opacity,
            'anchor_point': self.anchor_point,
            'skew': self.skew,
            'position_3d': self.position_3d,
            'rotation_3d': self.rotation_3d,
            'scale_3d': self.scale_3d,
            'pivot_point': self.pivot_point,
            # Switches
            'visible': self.visible,
            'locked': self.locked,
            'solo': self.solo,
            'audio_enabled': self.audio_enabled,
            'shy': self.shy,
            'quality': self.quality,
            'guide': self.guide,
            'is_adjustment': self.is_adjustment,
            'is_3d': self.is_3d,
            'motion_blur': self.motion_blur,
            'continuous_rasterize': self.continuous_rasterize,
            'collapse_transformation': self.collapse_transformation,
            'label': self.label,
            'comment': self.comment,
            'blend_mode': self.blend_mode,
            'created_at': self.created_at,
            'modified_at': self.modified_at,
            'metadata': self.metadata,
        }

    @classmethod
    def from_dict(cls, data: Dict) -> 'Layer':
        layer = cls()
        for key, value in data.items():
            if hasattr(layer, key):
                setattr(layer, key, value)
        return layer

    def get_switch(self, switch_name: str) -> bool:
        """Get a switch value by name."""
        column = SWITCH_TO_COLUMN.get(switch_name, switch_name)
        return getattr(self, column, False)

    def set_switch(self, switch_name: str, value: bool) -> None:
        """Set a switch value by name."""
        column = SWITCH_TO_COLUMN.get(switch_name, switch_name)
        if hasattr(self, column):
            setattr(self, column, value)


class LayerModel:
    """Manages layers: CRUD, hierarchy, switches, and ordering."""

    def __init__(self, db_path: str = None):
        self.db_path = db_path or str(Path(__file__).parent / 'projects.db')
        self.conn = sqlite3.connect(self.db_path, check_same_thread=False)
        self.conn.row_factory = sqlite3.Row
        self._ensure_tables()

    def _ensure_tables(self):
        """Create layer tables."""
        self.conn.executescript("""
            CREATE TABLE IF NOT EXISTS layers (
                id INTEGER PRIMARY KEY AUTOINCREMENT,
                comp_id INTEGER NOT NULL,
                name TEXT NOT NULL,
                layer_type TEXT DEFAULT 'footage',
                layer_order INTEGER DEFAULT 0,
                parent_id INTEGER,
                source_asset_id TEXT,
                source_comp_id INTEGER,
                in_point REAL DEFAULT 0,
                out_point REAL DEFAULT 10,
                start_time REAL DEFAULT 0,
                stretch REAL DEFAULT 100,
                position_x REAL DEFAULT 0,
                position_y REAL DEFAULT 0,
                scale_x REAL DEFAULT 100,
                scale_y REAL DEFAULT 100,
                rotation REAL DEFAULT 0,
                opacity REAL DEFAULT 100,
                anchor_x REAL DEFAULT 0,
                anchor_y REAL DEFAULT 0,
                skew REAL DEFAULT 0,
                position_3d_x REAL DEFAULT 0,
                position_3d_y REAL DEFAULT 0,
                position_3d_z REAL DEFAULT 0,
                rotation_3d_x REAL DEFAULT 0,
                rotation_3d_y REAL DEFAULT 0,
                rotation_3d_z REAL DEFAULT 0,
                scale_3d_x REAL DEFAULT 100,
                scale_3d_y REAL DEFAULT 100,
                scale_3d_z REAL DEFAULT 100,
                pivot_x REAL DEFAULT 0,
                pivot_y REAL DEFAULT 0,
                visible INTEGER DEFAULT 1,
                locked INTEGER DEFAULT 0,
                solo INTEGER DEFAULT 0,
                audio_enabled INTEGER DEFAULT 1,
                shy INTEGER DEFAULT 0,
                quality INTEGER DEFAULT 1,
                guide INTEGER DEFAULT 0,
                is_adjustment INTEGER DEFAULT 0,
                is_3d INTEGER DEFAULT 0,
                motion_blur INTEGER DEFAULT 0,
                continuous_rasterize INTEGER DEFAULT 0,
                collapse_transformation INTEGER DEFAULT 0,
                label TEXT DEFAULT '',
                comment TEXT DEFAULT '',
                blend_mode TEXT DEFAULT 'normal',
                created_at TEXT DEFAULT (datetime('now')),
                modified_at TEXT DEFAULT (datetime('now')),
                metadata TEXT DEFAULT '{}',
                FOREIGN KEY (comp_id) REFERENCES compositions(id) ON DELETE CASCADE,
                FOREIGN KEY (parent_id) REFERENCES layers(id) ON DELETE SET NULL
            );

            CREATE INDEX IF NOT EXISTS idx_layers_comp ON layers(comp_id);
            CREATE INDEX IF NOT EXISTS idx_layers_parent ON layers(parent_id);
            CREATE INDEX IF NOT EXISTS idx_layers_order ON layers(layer_order);
        """)
        self.conn.commit()

    # ==================== CRUD ====================

    def create_layer(self, comp_id: int, name: str = "Layer 1",
                     layer_type: str = LayerType.FOOTAGE.value,
                     parent_id: int = None, source_asset_id: str = None,
                     source_comp_id: int = None) -> int:
        """Create a new layer in a composition."""
        now = datetime.now().isoformat()
        max_order = self.conn.execute(
            'SELECT MAX(layer_order) as max_order FROM layers WHERE comp_id = ?',
            (comp_id,)
        ).fetchone()['max_order'] or 0
        cur = self.conn.execute(
            """INSERT INTO layers
               (comp_id, name, layer_type, layer_order, parent_id, source_asset_id, source_comp_id,
                out_point, created_at, modified_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, 10, ?, ?)""",
            (comp_id, name, layer_type, max_order + 1, parent_id, source_asset_id,
             source_comp_id, now, now)
        )
        self.conn.commit()
        return cur.lastrowid

    def get_layer(self, layer_id: int) -> Optional[Layer]:
        """Get a layer by ID."""
        row = self.conn.execute('SELECT * FROM layers WHERE id = ?', (layer_id,)).fetchone()
        if not row:
            return None
        return self._row_to_layer(row)

    def get_layers(self, comp_id: int, include_hidden: bool = True) -> List[Layer]:
        """Get all layers in a composition, ordered by layer_order."""
        query = 'SELECT * FROM layers WHERE comp_id = ?'
        if not include_hidden:
            query += ' AND shy = 0'
        query += ' ORDER BY layer_order'
        rows = self.conn.execute(query, (comp_id,)).fetchall()
        return [self._row_to_layer(r) for r in rows]

    def update_layer(self, layer_id: int, **kwargs) -> bool:
        """Update layer properties."""
        if not kwargs:
            return False
        kwargs['modified_at'] = datetime.now().isoformat()
        set_clause = ', '.join(f"{k} = ?" for k in kwargs.keys())
        values = list(kwargs.values()) + [layer_id]
        self.conn.execute(f"UPDATE layers SET {set_clause} WHERE id = ?", values)
        self.conn.commit()
        return True

    def delete_layer(self, layer_id: int) -> bool:
        """Delete a layer and reparent its children."""
        # Reparent children to this layer's parent
        layer = self.get_layer(layer_id)
        if layer:
            self.conn.execute(
                'UPDATE layers SET parent_id = ? WHERE parent_id = ?',
                (layer.parent_id, layer_id)
            )
        self.conn.execute('DELETE FROM layers WHERE id = ?', (layer_id,))
        self.conn.commit()
        return True

    def duplicate_layer(self, layer_id: int, new_name: str = None) -> int:
        """Duplicate a layer."""
        layer = self.get_layer(layer_id)
        if not layer:
            raise ValueError(f"Layer {layer_id} not found")
        name = new_name or f"{layer.name} (Copy)"
        new_id = self.create_layer(
            comp_id=layer.comp_id,
            name=name,
            layer_type=layer.layer_type,
            parent_id=layer.parent_id,
            source_asset_id=layer.source_asset_id,
            source_comp_id=layer.source_comp_id,
        )
        # Copy all properties
        self.update_layer(
            new_id,
            in_point=layer.in_point,
            out_point=layer.out_point,
            start_time=layer.start_time,
            stretch=layer.stretch,
            visible=layer.visible,
            locked=layer.locked,
            solo=layer.solo,
            audio_enabled=layer.audio_enabled,
            shy=layer.shy,
            quality=layer.quality,
            guide=layer.guide,
            is_adjustment=layer.is_adjustment,
            is_3d=layer.is_3d,
            motion_blur=layer.motion_blur,
            continuous_rasterize=layer.continuous_rasterize,
            collapse_transformation=layer.collapse_transformation,
            label=layer.label,
            comment=layer.comment,
            blend_mode=layer.blend_mode,
            metadata=json.dumps(layer.metadata),
        )
        return new_id

    # ==================== HIERARCHY ====================

    def set_parent(self, layer_id: int, parent_id: Optional[int]) -> bool:
        """Set or change the parent of a layer."""
        if parent_id is not None:
            if layer_id == parent_id:
                raise ValueError("A layer cannot be its own parent")
            if self._would_create_cycle(layer_id, parent_id):
                raise ValueError("Cannot parent: would create a cycle")
        return self.update_layer(layer_id, parent_id=parent_id)

    def _would_create_cycle(self, layer_id: int, new_parent_id: int) -> bool:
        """Check if setting new_parent_id as parent would create a cycle."""
        visited = set()
        current = new_parent_id
        while current is not None:
            if current == layer_id:
                return True
            if current in visited:
                return True
            visited.add(current)
            row = self.conn.execute(
                'SELECT parent_id FROM layers WHERE id = ?', (current,)
            ).fetchone()
            current = row['parent_id'] if row else None
        return False

    def get_ancestors(self, layer_id: int) -> List[Layer]:
        """Get all ancestor layers (parent, grandparent, etc.)."""
        ancestors = []
        visited = set()
        current = layer_id
        while True:
            row = self.conn.execute(
                'SELECT parent_id FROM layers WHERE id = ?', (current,)
            ).fetchone()
            if not row or not row['parent_id']:
                break
            parent_id = row['parent_id']
            if parent_id in visited:
                break
            visited.add(parent_id)
            parent = self.get_layer(parent_id)
            if parent:
                ancestors.append(parent)
            current = parent_id
        return ancestors

    def get_descendants(self, layer_id: int) -> List[Layer]:
        """Get all descendant layers (children, grandchildren, etc.)."""
        descendants = []
        queue = [layer_id]
        visited = set()
        while queue:
            current = queue.pop(0)
            if current in visited:
                continue
            visited.add(current)
            children = self.conn.execute(
                'SELECT id FROM layers WHERE parent_id = ?', (current,)
            ).fetchall()
            for child in children:
                child_layer = self.get_layer(child['id'])
                if child_layer:
                    descendants.append(child_layer)
                queue.append(child['id'])
        return descendants

    def get_children(self, layer_id: int) -> List[Layer]:
        """Get direct children of a layer."""
        rows = self.conn.execute(
            'SELECT * FROM layers WHERE parent_id = ? ORDER BY layer_order',
            (layer_id,)
        ).fetchall()
        return [self._row_to_layer(r) for r in rows]

    def detect_cycles(self) -> List[List[int]]:
        """Detect all cycles in the layer hierarchy."""
        cycles = []
        all_layers = self.conn.execute('SELECT id, parent_id FROM layers').fetchall()
        graph = {r['id']: r['parent_id'] for r in all_layers if r['parent_id']}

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

    # ==================== SWITCHES ====================

    def toggle_switch(self, layer_id: int, switch_name: str) -> bool:
        """Toggle a boolean switch on a layer."""
        layer = self.get_layer(layer_id)
        if not layer:
            return False
        current = layer.get_switch(switch_name)
        column = SWITCH_TO_COLUMN.get(switch_name, switch_name)
        return self.update_layer(layer_id, **{column: not current})

    def set_switch(self, layer_id: int, switch_name: str, value: bool) -> bool:
        """Set a boolean switch on a layer."""
        column = SWITCH_TO_COLUMN.get(switch_name, switch_name)
        return self.update_layer(layer_id, **{column: value})

    def get_solo_layers(self, comp_id: int) -> List[Layer]:
        """Get all layers with solo enabled."""
        rows = self.conn.execute(
            'SELECT * FROM layers WHERE comp_id = ? AND solo = 1',
            (comp_id,)
        ).fetchall()
        return [self._row_to_layer(r) for r in rows]

    def get_visible_layers(self, comp_id: int, include_shy: bool = False) -> List[Layer]:
        """Get all visible layers (respecting solo and shy)."""
        solo_layers = self.get_solo_layers(comp_id)
        if solo_layers:
            return solo_layers
        query = 'SELECT * FROM layers WHERE comp_id = ? AND visible = 1'
        if not include_shy:
            query += ' AND shy = 0'
        query += ' ORDER BY layer_order'
        rows = self.conn.execute(query, (comp_id,)).fetchall()
        return [self._row_to_layer(r) for r in rows]

    # ==================== ORDERING ====================

    def reorder_layers(self, comp_id: int, layer_ids: List[int]) -> bool:
        """Reorder layers by specifying IDs in the desired order."""
        for order, layer_id in enumerate(layer_ids):
            self.conn.execute(
                'UPDATE layers SET layer_order = ? WHERE id = ? AND comp_id = ?',
                (order, layer_id, comp_id)
            )
        self.conn.commit()
        return True

    def move_layer(self, layer_id: int, direction: str) -> bool:
        """Move a layer up or down in the stack."""
        layer = self.get_layer(layer_id)
        if not layer:
            return False
        layers = self.get_layers(layer.comp_id)
        ids = [l.id for l in layers]
        idx = ids.index(layer_id)
        if direction == 'up' and idx > 0:
            ids[idx], ids[idx - 1] = ids[idx - 1], ids[idx]
        elif direction == 'down' and idx < len(ids) - 1:
            ids[idx], ids[idx + 1] = ids[idx + 1], ids[idx]
        else:
            return False
        return self.reorder_layers(layer.comp_id, ids)

    # ==================== TIMING ====================

    def set_timing(self, layer_id: int, in_point: float = None,
                   out_point: float = None, start_time: float = None,
                   stretch: float = None) -> bool:
        """Set timing properties of a layer."""
        updates = {}
        if in_point is not None:
            updates['in_point'] = in_point
        if out_point is not None:
            updates['out_point'] = out_point
        if start_time is not None:
            updates['start_time'] = start_time
        if stretch is not None:
            updates['stretch'] = stretch
        if not updates:
            return False
        return self.update_layer(layer_id, **updates)

    # ==================== TRANSFORMS ====================

    def set_transform(self, layer_id: int, **kwargs) -> bool:
        """Set transform properties (position, scale, rotation, etc.)."""
        if not kwargs:
            return False
        # Map 2D/3D list properties to separate columns
        transform_columns = [
            'position_x', 'position_y',
            'scale_x', 'scale_y',
            'rotation',
            'opacity',
            'anchor_x', 'anchor_y',
            'skew',
            'position_3d_x', 'position_3d_y', 'position_3d_z',
            'rotation_3d_x', 'rotation_3d_y', 'rotation_3d_z',
            'scale_3d_x', 'scale_3d_y', 'scale_3d_z',
            'pivot_x', 'pivot_y',
        ]
        updates = {}
        for col in transform_columns:
            if col in kwargs:
                updates[col] = kwargs[col]
        if not updates:
            return False
        return self.update_layer(layer_id, **updates)

    def get_transform(self, layer_id: int) -> Dict:
        """Get current transform properties of a layer."""
        layer = self.get_layer(layer_id)
        if not layer:
            return {}
        # Build list properties from separate columns for API compatibility
        position = [layer.position_x or 0.0, layer.position_y or 0.0]
        scale = [layer.scale_x or 100.0, layer.scale_y or 100.0]
        anchor_point = [layer.anchor_x or 0.0, layer.anchor_y or 0.0]
        position_3d = [layer.position_3d_x or 0.0, layer.position_3d_y or 0.0, layer.position_3d_z or 0.0]
        rotation_3d = [layer.rotation_3d_x or 0.0, layer.rotation_3d_y or 0.0, layer.rotation_3d_z or 0.0]
        scale_3d = [layer.scale_3d_x or 100.0, layer.scale_3d_y or 100.0, layer.scale_3d_z or 100.0]
        pivot_point = [layer.pivot_x or 0.0, layer.pivot_y or 0.0]
        return {
            'position': position,
            'scale': scale,
            'rotation': layer.rotation or 0.0,
            'opacity': layer.opacity or 100.0,
            'anchor_point': anchor_point,
            'skew': layer.skew or 0.0,
            'position_3d': position_3d,
            'rotation_3d': rotation_3d,
            'scale_3d': scale_3d,
            'pivot_point': pivot_point,
        }

    def get_effective_duration(self, layer_id: int) -> float:
        """Get the effective duration of a layer (out - in) * stretch / 100."""
        layer = self.get_layer(layer_id)
        if not layer:
            return 0.0
        return (layer.out_point - layer.in_point) * (layer.stretch / 100.0)

    # ==================== INTEGRITY ====================

    def check_integrity(self, comp_id: int) -> Dict:
        """Check layer integrity for a composition."""
        issues = []
        layers = self.get_layers(comp_id)
        layer_ids = {l.id for l in layers}

        # Check for cycles
        cycles = self.detect_cycles()
        if cycles:
            issues.append({
                'type': 'cycle',
                'severity': 'error',
                'message': f"Layer hierarchy cycle detected: {cycles}"
            })

        # Check for orphaned parent references
        for layer in layers:
            if layer.parent_id and layer.parent_id not in layer_ids:
                issues.append({
                    'type': 'orphaned_parent',
                    'severity': 'error',
                    'message': f"Layer '{layer.name}' (ID: {layer.id}) references missing parent {layer.parent_id}"
                })

        # Check for orphaned source references
        for layer in layers:
            if layer.source_comp_id:
                # Check if source composition exists
                row = self.conn.execute(
                    'SELECT id FROM compositions WHERE id = ?', (layer.source_comp_id,)
                ).fetchone()
                if not row:
                    issues.append({
                        'type': 'missing_source_comp',
                        'severity': 'warning',
                        'message': f"Layer '{layer.name}' references missing composition {layer.source_comp_id}"
                    })

        return {
            'comp_id': comp_id,
            'layer_count': len(layers),
            'issues': issues,
            'issue_count': len(issues),
            'is_valid': len([i for i in issues if i['severity'] == 'error']) == 0
        }

    # ==================== HELPERS ====================

    def _row_to_layer(self, row: sqlite3.Row) -> Layer:
        """Convert a database row to a Layer object."""
        layer = Layer()
        layer.id = row['id']
        layer.comp_id = row['comp_id']
        layer.name = row['name']
        layer.layer_type = row['layer_type']
        layer.layer_order = row['layer_order']
        layer.parent_id = row['parent_id']
        layer.source_asset_id = row['source_asset_id']
        layer.source_comp_id = row['source_comp_id']
        layer.in_point = row['in_point']
        layer.out_point = row['out_point']
        layer.start_time = row['start_time']
        layer.stretch = row['stretch']
        layer.position_x = row['position_x']
        layer.position_y = row['position_y']
        layer.scale_x = row['scale_x']
        layer.scale_y = row['scale_y']
        layer.rotation = row['rotation']
        layer.opacity = row['opacity']
        layer.anchor_x = row['anchor_x']
        layer.anchor_y = row['anchor_y']
        layer.skew = row['skew']
        layer.position_3d_x = row['position_3d_x']
        layer.position_3d_y = row['position_3d_y']
        layer.position_3d_z = row['position_3d_z']
        layer.rotation_3d_x = row['rotation_3d_x']
        layer.rotation_3d_y = row['rotation_3d_y']
        layer.rotation_3d_z = row['rotation_3d_z']
        layer.scale_3d_x = row['scale_3d_x']
        layer.scale_3d_y = row['scale_3d_y']
        layer.scale_3d_z = row['scale_3d_z']
        layer.pivot_x = row['pivot_x']
        layer.pivot_y = row['pivot_y']
        layer.visible = bool(row['visible'])
        layer.locked = bool(row['locked'])
        layer.solo = bool(row['solo'])
        layer.audio_enabled = bool(row['audio_enabled'])
        layer.shy = bool(row['shy'])
        layer.quality = bool(row['quality'])
        layer.guide = bool(row['guide'])
        layer.is_adjustment = bool(row['is_adjustment'])
        layer.is_3d = bool(row['is_3d'])
        layer.motion_blur = bool(row['motion_blur'])
        layer.continuous_rasterize = bool(row['continuous_rasterize'])
        layer.collapse_transformation = bool(row['collapse_transformation'])
        layer.label = row['label'] or ''
        layer.comment = row['comment'] or ''
        layer.blend_mode = row['blend_mode']
        layer.created_at = row['created_at']
        layer.modified_at = row['modified_at']
        layer.metadata = json.loads(row['metadata'] or '{}')
        return layer

    def close(self):
        self.conn.close()


# ==================== GLOBAL INSTANCE ====================

_layer_model: Optional[LayerModel] = None


def get_layer_model(db_path: str = None) -> LayerModel:
    global _layer_model
    if _layer_model is None:
        _layer_model = LayerModel(db_path)
    return _layer_model


# ==================== TESTS ====================

def run_tests():
    import tempfile
    import shutil

    test_dir = tempfile.mkdtemp()
    test_db = os.path.join(test_dir, 'test.db')

    # Create test database with projects and compositions tables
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
    conn.execute("""CREATE TABLE IF NOT EXISTS compositions (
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
    )""")
    conn.execute("INSERT INTO projects (name) VALUES ('Test Project')")
    conn.execute("INSERT INTO compositions (project_id, name) VALUES (1, 'Comp 1')")
    conn.commit()
    conn.close()

    model = LayerModel(test_db)

    print("Layer Model, Hierarchy, Switches & Modes Tests")

    # Test 1: Create layer
    layer_id = model.create_layer(1, "Video Layer 1", "footage")
    assert layer_id > 0
    print("PASS: create layer")

    # Test 2: Get layer
    layer = model.get_layer(layer_id)
    assert layer is not None
    assert layer.name == "Video Layer 1"
    assert layer.layer_type == "footage"
    assert layer.visible is True
    assert layer.locked is False
    print("PASS: get layer")

    # Test 3: Update layer
    model.update_layer(layer_id, name="Updated Layer", is_3d=True)
    layer = model.get_layer(layer_id)
    assert layer.name == "Updated Layer"
    assert layer.is_3d is True
    print("PASS: update layer")

    # Test 4: Create child layer
    child_id = model.create_layer(1, "Child Layer", "shape", parent_id=layer_id)
    child = model.get_layer(child_id)
    assert child.parent_id == layer_id
    print("PASS: create child layer")

    # Test 5: Get ancestors
    ancestors = model.get_ancestors(child_id)
    assert len(ancestors) == 1
    assert ancestors[0].id == layer_id
    print("PASS: get ancestors")

    # Test 6: Get descendants
    descendants = model.get_descendants(layer_id)
    assert len(descendants) == 1
    assert descendants[0].id == child_id
    print("PASS: get descendants")

    # Test 7: Cycle detection
    try:
        model.set_parent(layer_id, child_id)
        assert False, "Should have raised ValueError"
    except ValueError as e:
        assert "cycle" in str(e).lower()
    print("PASS: cycle detection")

    # Test 8: Toggle switch
    model.toggle_switch(layer_id, "visible")
    layer = model.get_layer(layer_id)
    assert layer.visible is False
    model.toggle_switch(layer_id, "visible")
    layer = model.get_layer(layer_id)
    assert layer.visible is True
    print("PASS: toggle switch")

    # Test 9: Solo layers
    model.set_switch(child_id, "solo", True)
    solo_layers = model.get_solo_layers(1)
    assert len(solo_layers) == 1
    assert solo_layers[0].id == child_id
    print("PASS: solo layers")

    # Test 10: Visible layers (with solo)
    visible = model.get_visible_layers(1)
    assert len(visible) == 1  # Only solo layer
    assert visible[0].id == child_id
    print("PASS: visible layers with solo")

    # Test 11: Visible layers (without solo)
    model.set_switch(child_id, "solo", False)
    visible = model.get_visible_layers(1)
    assert len(visible) == 2  # Both layers
    print("PASS: visible layers without solo")

    # Test 12: Duplicate layer
    dup_id = model.duplicate_layer(layer_id, "Video Layer 1 (Copy)")
    assert dup_id > 0
    dup = model.get_layer(dup_id)
    assert dup.name == "Video Layer 1 (Copy)"
    assert dup.is_3d is True
    print("PASS: duplicate layer")

    # Test 13: Reorder layers
    layers = model.get_layers(1)
    ids = [l.id for l in layers]
    model.reorder_layers(1, list(reversed(ids)))
    layers = model.get_layers(1)
    assert layers[0].id == ids[-1]
    print("PASS: reorder layers")

    # Test 14: Move layer
    model.move_layer(child_id, "up")
    layers = model.get_layers(1)
    child_idx = next(i for i, l in enumerate(layers) if l.id == child_id)
    assert child_idx < len(layers) - 1
    print("PASS: move layer")

    # Test 15: Timing
    model.set_timing(child_id, in_point=2.0, out_point=8.0, start_time=1.0, stretch=50.0)
    layer = model.get_layer(child_id)
    assert layer.in_point == 2.0
    assert layer.out_point == 8.0
    assert layer.start_time == 1.0
    assert layer.stretch == 50.0
    duration = model.get_effective_duration(child_id)
    assert duration == 3.0  # (8-2) * 50/100
    print("PASS: timing")

    # Test 16: Integrity check
    result = model.check_integrity(1)
    assert result['is_valid']
    assert result['layer_count'] >= 3
    print("PASS: integrity check")

    # Test 17: Delete layer (reparents children)
    model.delete_layer(layer_id)
    assert model.get_layer(layer_id) is None
    # Child should be reparented to None (since layer's parent was None)
    child = model.get_layer(child_id)
    assert child.parent_id is None
    print("PASS: delete layer with reparenting")

    # Test 18: Layer types
    for lt in LayerType:
        lid = model.create_layer(1, f"Layer {lt.value}", lt.value)
        assert lid > 0
    print("PASS: all layer types")

    # Test 19: All switches
    test_layer = model.create_layer(1, "Switch Test", "footage")
    for switch in LayerSwitch:
        model.set_switch(test_layer, switch.value, True)
        layer = model.get_layer(test_layer)
        assert layer.get_switch(switch.value) is True
    print("PASS: all switches")

    # Cleanup
    model.close()
    shutil.rmtree(test_dir)

    print("\n===== Layer Model: ALL TESTS PASSED =====")


if __name__ == "__main__":
    run_tests()
