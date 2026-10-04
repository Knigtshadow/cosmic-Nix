# P08 — Effects & VFX Engine Implementation Plan

## Research Evidence

### AE Effects Categories
- https://helpx.adobe.com/after-effects/using/effects-and-presets.html
- https://helpx.adobe.com/after-effects/using/adding-and-applying-effects.html
- https://helpx.adobe.com/after-effects/using/premade-effects.html

### FFmpeg Filter Reference
- https://ffmpeg.org/ffmpeg-filters.html
- https://github.com/FFmpeg/FFmpeg/blob/master/libavfilter/vf_scale.c

### WebGPU/Shader Effects
- https://developer.mozilla.org/en-US/docs/Web/API/WebGL_API
- https://www.khronos.org/registry/OpenGL/docs/ref pages/glslindex.html

## Data Model

### LayerEffects (SQLite table)
```sql
CREATE TABLE IF NOT EXISTS layer_effects (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    layer_id INTEGER NOT NULL,
    effect_type TEXT NOT NULL, -- 'blur', 'color', 'glitch', 'noise', 'transform', 'glow', 'displacement', 'particles', 'video', 'search', 'ai'
    effect_params TEXT DEFAULT '{}', -- JSON string of effect parameters
    order_idx INTEGER DEFAULT 0,
    enabled INTEGER DEFAULT 1,
    created_at TEXT DEFAULT (datetime('now')),
    modified_at TEXT DEFAULT (datetime('now')),
    FOREIGN KEY (layer_id) REFERENCES layers(id) ON DELETE CASCADE
);

CREATE INDEX IF NOT EXISTS idx_effects_layer ON layer_effects(layer_id);
CREATE INDEX IF NOT EXISTS idx_effects_type ON layer_effects(effect_type);
CREATE INDEX IF NOT EXISTS idx_effects_order ON layer_effects(order_idx);
```

### Effect Types & FFmpeg Mappings

| Effect | FFmpeg Filter | Parameters |
|--------|---------------|------------|
| blur | `boxblur`, `gaussian` | radius, strength, variance |
| color | `curves`, `lut`, `hue_saturation` | curves, lut_file, saturation |
| noise | `random` | density, seed |
| glitch | `displace`, `hue` | offset, intensity |
| glow | `curves`, `threshold` | threshold, color |
| displacement | `displace` | x_factor, y_factor |
| particles | `drawtext` overlay | position, count, speed |
| video | `hue`, `curves` | saturation, contrast |

## Backend Implementation

### system8_effects.py
```python
class EffectsModel:
    """Effects and VFX engine for layers."""

    def __init__(self, db_path: str):
        self.db_path = db_path
        self.conn = sqlite3.connect(db_path)

    def add_effect(self, layer_id: int, effect_type: str, params: Dict, order: int) -> int:
        """Add effect to layer."""
        ...

    def get_effects(self, layer_id: int) -> List[Dict]:
        """Get all effects for layer."""
        ...

    def remove_effect(self, layer_id: int, effect_id: int) -> bool:
        """Remove effect from layer."""
        ...

    def get_effect(self, layer_id: int, effect_id: int) -> Optional[Dict]:
        """Get specific effect."""
        ...

    def update_effect(self, effect_id: int, params: Dict, order: int) -> bool:
        """Update effect parameters."""
        ...
```

## API Endpoints (server.py)

### Effects API
- `GET /api/layer/<layer_id>/effects` — list effects
- `POST /api/layer/<layer_id>/effects` — add effect
- `GET /api/effect/<effect_id>` — get effect
- `PUT /api/effect/<effect_id>` — update effect
- `DELETE /api/effect/<effect_id>` — remove effect
- `POST /api/effect/<effect_id>/params` — set parameters
- `POST /api/effect/<effect_id>/toggle` — enable/disable

### Effect Library
- `GET /api/effects/library` — list available effects
- `GET /api/effects/library/<type>` — get effect info

## Frontend Implementation

### EffectPanel.tsx
```tsx
interface EffectPanelProps {
  layerId: number;
  selectedEffectId: number | null;
  onEffectSelect: (effectId: number | null) => void;
  onEffectAdd: (effectId: number) => void;
  onEffectRemove: (effectId: number) => void;
  onEffectToggle: (effectId: number, enabled: boolean) => void;
  onEffectUpdate: (effectId: number, params: Dict) => void;
}

const EffectPanel: React.FC<EffectPanelProps> = ({ ... }) => {
  // Effect list with icons
  // Effect properties panel
  // Effect presets library
};
```

### EffectPreview.tsx
```tsx
interface EffectPreviewProps {
  visible: boolean;
  layerId: number;
  frame: number;
}

const EffectPreview: React.FC<EffectPreviewProps> = ({ ... }) => {
  // Render effects on preview frame
  // Use FFmpeg filter graph
};
```

## FFmpeg Filter Graph Generation

### Effect Composition
```python
def build_filter_graph(layer, effects):
    """Build FFmpeg filter graph from layer and effects."""
    base_filter = "null,size=" + layer.composition.resolution
    filters = [base_filter]
    
    for effect in effects:
        filter_expr = get_filter_expr(effect)
        filters.append(filter_expr)
    
    filter_graph = ",".join(filters)
    return filter_graph
```

### Filter Expression Examples
```python
def get_filter_expr(effect):
    if effect.type == "blur":
        return f"boxblur=luma_radius={effect.params.get('radius', 5)}"
    elif effect.type == "color":
        return f"curves=in='r={effect.params.get('curve', '')}'"
    elif effect.type == "noise":
        return f"random=luma_mod={effect.params.get('density', 10)}"
    elif effect.type == "glitch":
        return f"displace=x={effect.params.get('offset', '10'):0.1f}:y={effect.params.get('offset', '10'):0.1f}"
    # ... more effects
```

## Preset System

### Presets Storage
```sql
CREATE TABLE IF NOT EXISTS effect_presets (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    preset_name TEXT NOT NULL,
    effect_type TEXT NOT NULL,
    params TEXT NOT NULL,
    created_at TEXT DEFAULT (datetime('now'))
);

CREATE INDEX IF NOT EXISTS idx_presets_type ON effect_presets(effect_type);
```

### Preset API
- `GET /api/effects/presets` — list presets
- `GET /api/effects/presets/<name>` — get preset
- `POST /api/effects/presets` — create preset
- `DELETE /api/effects/presets/<name>` — remove preset

## Testing

### Unit Tests (test_effects.py)
```python
def test_add_effect():
    model = EffectsModel(":memory:")
    model.create_tables()
    model.add_effect(1, "blur", {"radius": 5}, 0)
    effects = model.get_effects(1)
    assert len(effects) == 1

def test_get_effects():
    ...

def test_remove_effect():
    ...
```

### Integration Tests
- Add effect to composition layer
- Build FFmpeg filter graph
- Test filter graph with test video
- Verify output matches expected

## Acceptance Criteria

- [ ] EffectsModel with CRUD operations
- [ ] API endpoints for effects management
- [ ] Effect library with categories
- [ ] Effect presets system
- [ ] FFmpeg filter graph generation
- [ ] EffectPanel component
- [ ] Effect preview rendering
- [ ] Effect order management
- [ ] Effect parameter editing
- [ ] Test suite (unit + integration)

## Next Steps

1. Create `system8_effects.py`
2. Add effects table to database schema
3. Implement effects API endpoints
4. Create EffectPanel component
5. Implement effect preview
6. Build FFmpeg filter graph generator
7. Add presets system
8. Write tests
9. Document effect library

---
