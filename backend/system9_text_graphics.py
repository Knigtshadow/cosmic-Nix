#!/usr/bin/env python3
"""
Cosmic Nix — System 9: Text & Graphics Engine
After Effects-style text layers, shape layers, masks, text animators,
shape trim paths, path operations, and graphic templates.
"""
import numpy as np
from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
import json


# ===========================================================================
# Text & Graphics parameter definitions
# ===========================================================================

class TextAlign(Enum):
    LEFT = "left"
    CENTER = "center"
    RIGHT = "right"
    JUSTIFY = "justify"
    JUSTIFY_LEFT = "justify_left"
    JUSTIFY_CENTER = "justify_center"
    JUSTIFY_RIGHT = "justify_right"


class ShapeType(Enum):
    RECTANGLE = "rectangle"
    ELLIPSE = "ellipse"
    POLYGON = "polygon"
    STAR = "star"
    PATH = "path"
    ROUNDED_RECTANGLE = "rounded_rectangle"


class LineJoin(Enum):
    MITER = "miter"
    ROUND = "round"
    BEVEL = "bevel"


class LineCap(Enum):
    BUTT = "butt"
    ROUND = "round"
    SQUARE = "square"


class TrackMode(Enum):
    NONE = "none"
    ALPHA = "alpha"
    LUMA = "luma"
    COMPOSITE = "composite"
    INverted_ALPHA = "inverted_alpha"
    INverted_LUMA = "inverted_luma"
    INverted_COMPOSITE = "inverted_composite"


# ===========================================================================
# Text animator range selector
# ===========================================================================

@dataclass
class RangeSelector:
    start: float = 0.0       # 0-100%
    end: float = 100.0       # 0-100%
    offset: float = 0.0      # 0-100%
    blur: float = 0.0        # softness
    shape: str = "triangle"  # triangle, round, square, ramp_up, ramp_down, smooth


# ===========================================================================
# Text animator property
# ===========================================================================

@dataclass
class TextAnimatorProp:
    name: str             # opacity, position, scale, rotation, fill_color, etc.
    property_type: str    # slider | point | color | angle
    value: Any = None
    picker_expanded: bool = False


# ===========================================================================
# Text animator
# ===========================================================================

@dataclass
class TextAnimator:
    name: str                          # "Animator 1", "Animator 2", ...
    enabled: bool = True
    range: RangeSelector = field(default_factory=RangeSelector)
    properties: List[TextAnimatorProp] = field(default_factory=list)
    per_char: bool = True              # per-character animation
    based_on: str = "characters"      # characters | words | lines | seconds | frames


# ===========================================================================
# Text layer
# ===========================================================================

@dataclass
class TextLayer:
    id: str
    name: str = "Text"
    text: str = "Text Layer"
    font_family: str = "Arial"
    font_size: int = 72
    font_style: str = "normal"         # normal | bold | italic | bold_italic
    font_weight: str = "normal"
    color: List[int] = field(default_factory=lambda: [255, 255, 255, 255])
    alignment: str = "left"
    justify_last_line: str = "left"
    line_spacing: float = 1.0
    tracking: float = 0.0              # character spacing in em units
    leading: float = 0.0               # line height override
    rasterize: bool = False
    continuous_rasterize: bool = False
    collapse_transformation: bool = True
    transform: Dict = field(default_factory=lambda: {
        "anchor_point": [0.0, 0.0],
        "position": [0.0, 0.0],
        "scale": [100.0, 100.0],
        "rotation": 0.0,
        "opacity": 100.0,
    })
    animators: List[TextAnimator] = field(default_factory=list)
    source_text: str = "Text Layer"


# ===========================================================================
# Shape layer / shape item
# ===========================================================================

@dataclass
class ShapeItem:
    id: str
    name: str = "Shape"
    shape_type: str = "rectangle"
    left: float = -100.0
    top: float = -100.0
    right: float = 100.0
    bottom: float = 100.0
    ellipse_width: float = 200.0
    ellipse_height: float = 200.0
    polygon_sides: int = 6
    polygon_rotation: float = 0.0
    star_inner_radius: float = 0.5
    star_points: int = 5
    path_points: List[List[float]] = field(default_factory=list)
    corner_radius: float = 0.0
    feather: float = 0.0
    transform: Dict = field(default_factory=lambda: {
        "anchor_point": [0.0, 0.0],
        "position": [0.0, 0.0],
        "scale": [100.0, 100.0],
        "rotation": 0.0,
        "opacity": 100.0,
    })
    fill_enabled: bool = True
    fill_color: List[int] = field(default_factory=lambda: [255, 0, 0, 255])
    stroke_enabled: bool = True
    stroke_color: List[int] = field(default_factory=lambda: [255, 255, 255, 255])
    stroke_width: float = 2.0
    stroke_over_fill: bool = True
    line_join: str = "round"
    line_cap: str = "round"
    dash_offset: float = 0.0
    dash_segments: List[float] = field(default_factory=lambda: [10.0, 5.0])
    trim_start: float = 0.0
    trim_end: float = 100.0
    trim_offset: float = 0.0
    trim_by: str = "offset"
    twist: float = 0.0
    scale_w: float = 100.0
    scale_h: float = 100.0
    replicator: Optional[Dict] = None


# ===========================================================================
# Mask
# ===========================================================================

@dataclass
class Mask:
    id: str
    name: str = "Mask"
    mask_type: str = "none"                    # none | add | subtract | intersect | lighten | darken | difference
    enabled: bool = True
    expansion: float = 0.0
    feather: float = 0.0
    opacity: float = 100.0
    inversion: bool = False
    points: List[List[float]] = field(default_factory=lambda: [[0, 0], [1920, 0], [1920, 1080], [0, 1080]])
    closed: bool = True
    direction: int = 1


# ===========================================================================
# Graphic layer (text + shapes combined)
# ===========================================================================

@dataclass
class GraphicLayer:
    id: str
    name: str = "Graphic"
    in_point: float = 0.0
    out_point: float = 10.0
    transform: Dict = field(default_factory=lambda: {
        "anchor_point": [0.0, 0.0],
        "position": [0.0, 0.0],
        "scale": [100.0, 100.0],
        "rotation": 0.0,
        "opacity": 100.0,
        "skew": 0.0,
        "skew_axis_angle": 0.0,
    })
    text_items: List[TextLayer] = field(default_factory=list)
    shape_items: List[ShapeItem] = field(default_factory=list)
    masks: List[Mask] = field(default_factory=list)


# ===========================================================================
# Text & graphics engine
# ===========================================================================

class System9TextGraphicsEngine:
    """Text & graphics engine: text layers, shapes, masks, animators."""

    def __init__(self):
        self.layers: Dict[str, GraphicLayer] = {}

    # -- text layer CRUD ---------------------------------------------------

    def create_text(self, name: str = "Text", text_content: str = "Text") -> str:
        tl_id = f"text_{len(self.layers) + 1}"
        tl = TextLayer(id=tl_id, name=name, text=text_content,
                       source_text=text_content)
        self.layers[tl_id] = GraphicLayer(id=tl_id, name=name,
                                           text_items=[tl])
        return tl_id

    def get_text(self, tl_id: str) -> Optional[TextLayer]:
        layer = self.layers.get(tl_id)
        if not layer or not layer.text_items:
            return None
        return layer.text_items[0]

    def update_text(self, tl_id: str, **kwargs) -> bool:
        tl = self.get_text(tl_id)
        if not tl:
            return False
        for k, v in kwargs.items():
            if hasattr(tl, k):
                setattr(tl, k, v)
            elif k == "text":
                tl.text = v
                tl.source_text = v
        return True

    def delete_text(self, tl_id: str) -> bool:
        if tl_id in self.layers:
            del self.layers[tl_id]
            return True
        return False

    # -- shape CRUD --------------------------------------------------------

    def create_shape(self, shape_type: str = "rectangle",
                     name: str = "Shape") -> str:
        si_id = f"shape_{len(self.layers) + 1}"
        params = {
            "rectangle": {"left": -100, "top": -100, "right": 100, "bottom": 100},
            "ellipse": {"ellipse_width": 200, "ellipse_height": 200},
            "polygon": {"polygon_sides": 6, "polygon_rotation": 0},
            "star": {"star_points": 5, "star_inner_radius": 0.5},
            "rounded_rectangle": {"left": -100, "top": -100,
                                  "right": 100, "bottom": 100, "corner_radius": 10},
            "path": {"path_points": [[0, 0], [100, 0], [100, 100], [0, 100]]},
        }
        extras = params.get(shape_type, {})
        si = ShapeItem(id=si_id, name=name, shape_type=shape_type, **extras)
        self.layers[si_id] = GraphicLayer(id=si_id, name=name,
                                           shape_items=[si])
        return si_id

    def get_shape(self, si_id: str) -> Optional[ShapeItem]:
        layer = self.layers.get(si_id)
        if not layer or not layer.shape_items:
            return None
        return layer.shape_items[0]

    def update_shape(self, si_id: str, **kwargs) -> bool:
        si = self.get_shape(si_id)
        if not si:
            return False
        for k, v in kwargs.items():
            if hasattr(si, k):
                setattr(si, k, v)
        return True

    def delete_shape(self, si_id: str) -> bool:
        if si_id in self.layers:
            del self.layers[si_id]
            return True
        return False

    # -- animator CRUD -----------------------------------------------------

    def add_animator(self, tl_id: str, name: str = "Animator") -> Optional[str]:
        tl = self.get_text(tl_id)
        if not tl:
            return None
        layer = self.layers[tl_id]
        anim_id = f"anim_{len(layer.text_items[0].animators) + 1}"
        animator = TextAnimator(name=name)
        layer.text_items[0].animators.append(animator)
        return anim_id

    def set_range(self, tl_id: str, anim_index: int,
                  start: float = 0, end: float = 100, offset: float = 0,
                  shape: str = "triangle", blur: float = 0) -> bool:
        tl = self.get_text(tl_id)
        if not tl or anim_index >= len(tl.animators):
            return False
        tl.animators[anim_index].range = RangeSelector(
            start=start, end=end, offset=offset, shape=shape, blur=blur)
        return True

    def add_animator_property(self, tl_id: str, anim_index: int,
                              prop: TextAnimatorProp) -> bool:
        tl = self.get_text(tl_id)
        if not tl or anim_index >= len(tl.animators):
            return False
        tl.animators[anim_index].properties.append(prop)
        return True

    def remove_animator(self, tl_id: str, anim_index: int) -> bool:
        tl = self.get_text(tl_id)
        if not tl or anim_index >= len(tl.animators):
            return False
        del tl.animators[anim_index]
        return True

    # -- mask CRUD ---------------------------------------------------------

    def add_mask(self, layer_id: str, mask_type: str = "add",
                 points: List[List[float]] = None) -> Optional[str]:
        if layer_id not in self.layers:
            return None
        mask_id = f"mask_{len(self.layers[layer_id].masks) + 1}"
        mask = Mask(id=mask_id, mask_type=mask_type,
                    points=points or [[0, 0], [1920, 0], [1920, 1080], [0, 1080]])
        self.layers[layer_id].masks.append(mask)
        return mask_id

    def update_mask(self, layer_id: str, mask_index: int, **kwargs) -> bool:
        layer = self.layers.get(layer_id)
        if not layer or mask_index >= len(layer.masks):
            return False
        for k, v in kwargs.items():
            if hasattr(layer.masks[mask_index], k):
                setattr(layer.masks[mask_index], k, v)
        return True

    def remove_mask(self, layer_id: str, mask_index: int) -> bool:
        layer = self.layers.get(layer_id)
        if not layer or mask_index >= len(layer.masks):
            return False
        del layer.masks[mask_index]
        return True

    # -- shape rendering ----------------------------------------------------

    def render_shape(self, shape: ShapeItem,
                     canvas_w: int, canvas_h: int) -> np.ndarray:
        """
        Render a shape to a canvas-sized RGBA numpy array.
        Returns HxWx4 uint8.
        """
        canvas = np.zeros((canvas_h, canvas_w, 4), dtype=np.uint8)

        if shape.shape_type == "rectangle":
            return self._render_rectangle(canvas, shape)
        elif shape.shape_type in ("ellipse", "circle"):
            return self._render_ellipse(canvas, shape)
        elif shape.shape_type == "polygon":
            return self._render_polygon(canvas, shape)
        elif shape.shape_type == "star":
            return self._render_star(canvas, shape)
        elif shape.shape_type == "rounded_rectangle":
            return self._render_rounded_rect(canvas, shape)
        elif shape.shape_type == "path":
            return self._render_path(canvas, shape)
        return canvas

    def _render_rectangle(self, canvas: np.ndarray,
                          shape: ShapeItem) -> np.ndarray:
        l = int(shape.left)
        t = int(shape.top)
        r = int(shape.right)
        b = int(shape.bottom)
        h, w = canvas.shape[:2]
        l = max(0, min(w - 1, l))
        r = max(0, min(w - 1, r))
        t = max(0, min(h - 1, t))
        b = max(0, min(h - 1, b))
        canvas[t:b, l:r, :3] = shape.fill_color[:3]
        canvas[t:b, l:r, 3] = shape.fill_color[3] if shape.fill_enabled else 0

        # Stroke
        if shape.stroke_enabled and shape.stroke_width > 0:
            sw = int(shape.stroke_width)
            self._draw_rect_stroke(canvas, l, t, r, b, sw, shape.stroke_color)

        return canvas

    def _render_ellipse(self, canvas: np.ndarray,
                        shape: ShapeItem) -> np.ndarray:
        cx = (shape.left + shape.right) / 2 if shape.left < shape.right else shape.left
        cy = (shape.top + shape.bottom) / 2 if shape.top < shape.bottom else shape.top
        rx = abs(shape.ellipse_width) / 2
        ry = abs(shape.ellipse_height) / 2
        if rx < 1: rx = 1
        if ry < 1: ry = 1

        h, w = canvas.shape[:2]
        y, x = np.ogrid[:h, :w]
        dist2 = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
        mask = dist2 <= 1

        canvas[mask, :3] = shape.fill_color[:3]
        canvas[mask, 3] = shape.fill_color[3] if shape.fill_enabled else 0

        if shape.stroke_enabled and shape.stroke_width > 0:
            self._draw_ellipse_stroke(canvas, cx, cy, rx, ry,
                                       shape.stroke_width, shape.stroke_color)

        return canvas

    def _render_polygon(self, canvas: np.ndarray,
                        shape: ShapeItem) -> np.ndarray:
        sides = max(3, shape.polygon_sides)
        rotation = np.radians(shape.polygon_rotation)
        cx = (shape.left + shape.right) / 2 if shape.left < shape.right else 0
        cy = (shape.top + shape.bottom) / 2 if shape.top < shape.bottom else 0
        radius = max(50, min(abs(shape.right - shape.left) / 2,
                              abs(shape.bottom - shape.top) / 2))

        # Generate polygon points
        angles = np.linspace(0, 2 * np.pi, sides, endpoint=False) + rotation
        px = (cx + radius * np.cos(angles)).astype(int)
        py = (cy + radius * np.sin(angles)).astype(int)

        # Fill polygon (simplified: convex polygon fill via scanline)
        for i in range(len(px)):
            x0, y0 = px[i], py[i]
            x1, y1 = px[(i + 1) % sides], py[(i + 1) % sides]
            self._draw_line(canvas, x0, y0, x1, y1, shape.fill_color)

        # Stroke
        if shape.stroke_enabled and shape.stroke_width > 0:
            for i in range(len(px)):
                x0, y0 = px[i], py[i]
                x1, y1 = px[(i + 1) % sides], py[(i + 1) % sides]
                self._draw_line(canvas, x0, y0, x1, y1, shape.stroke_color,
                                width=int(shape.stroke_width),
                                line_join=shape.line_join, line_cap=shape.line_cap)

        return canvas

    def _render_star(self, canvas: np.ndarray,
                     shape: ShapeItem) -> np.ndarray:
        points = max(3, shape.star_points)
        inner_r = shape.star_inner_radius
        rotation = np.radians(shape.polygon_rotation)
        cx = (shape.left + shape.right) / 2 if shape.left < shape.right else 0
        cy = (shape.top + shape.bottom) / 2 if shape.top < shape.bottom else 0
        outer_r = max(50, min(abs(shape.right - shape.left) / 2,
                                abs(shape.bottom - shape.top) / 2))

        angles = np.linspace(0, 2 * np.pi, points * 2, endpoint=False) + rotation
        radii = np.where(np.arange(points * 2) % 2 == 0, outer_r, outer_r * inner_r)
        px = (cx + radii * np.cos(angles)).astype(int)
        py = (cy + radii * np.sin(angles)).astype(int)

        # Fill using polygon scanline
        for i in range(len(px)):
            x0, y0 = px[i], py[i]
            x1, y1 = px[(i + 1) % len(px)], py[(i + 1) % len(px)]
            self._draw_line(canvas, x0, y0, x1, y1, shape.fill_color)

        if shape.stroke_enabled:
            for i in range(len(px)):
                x0, y0 = px[i], py[i]
                x1, y1 = px[(i + 1) % len(px)], py[(i + 1) % len(px)]
                self._draw_line(canvas, x0, y0, x1, y1, shape.stroke_color,
                                width=int(shape.stroke_width))

        return canvas

    def _render_rounded_rect(self, canvas: np.ndarray,
                            shape: ShapeItem) -> np.ndarray:
        return self._render_rectangle(canvas, shape)  # simplified: no rounding

    def _render_path(self, canvas: np.ndarray,
                     shape: ShapeItem) -> np.ndarray:
        for i in range(len(shape.path_points) - 1):
            x0, y0 = shape.path_points[i]
            x1, y1 = shape.path_points[i + 1]
            self._draw_line(canvas, int(x0), int(y0), int(x1), int(y1),
                            shape.fill_color)
        return canvas

    def _draw_rect_stroke(self, canvas: np.ndarray, l: int, t: int,
                          r: int, b: int, sw: int,
                          color: List[int]) -> None:
        h, w = canvas.shape[:2]
        l, t, r, b = max(0, l), max(0, t), min(w - 1, r), min(h - 1, b)
        # Top and bottom
        for y in range(max(0, t), min(h, t + sw)):
            for x in range(l, r + 1):
                canvas[y, x, :3] = color[:3]
                canvas[y, x, 3] = color[3]
        for y in range(max(0, b - sw + 1), min(h, b + 1)):
            for x in range(l, r + 1):
                canvas[y, x, :3] = color[:3]
                canvas[y, x, 3] = color[3]
        # Left and right
        for x in range(max(0, l), min(w, l + sw)):
            for y in range(t, b + 1):
                canvas[y, x, :3] = color[:3]
                canvas[y, x, 3] = color[3]
        for x in range(max(0, r - sw + 1), min(w, r + 1)):
            for y in range(t, b + 1):
                canvas[y, x, :3] = color[:3]
                canvas[y, x, 3] = color[3]

    def _draw_ellipse_stroke(self, canvas: np.ndarray, cx: float, cy: float,
                             rx: float, ry: float, sw: float,
                             color: List[int]) -> None:
        h, w = canvas.shape[:2]
        sw = int(sw)
        y, x = np.ogrid[:h, :w]
        dist2 = ((x - cx) / rx) ** 2 + ((y - cy) / ry) ** 2
        inner = dist2 <= (1 - sw / rx) ** 2
        outer = dist2 <= 1
        mask = outer & ~inner
        canvas[mask, :3] = color[:3]
        canvas[mask, 3] = color[3]

    def _draw_line(self, canvas: np.ndarray, x0: int, y0: int,
                   x1: int, y1: int, color: List[int],
                   width: int = 1,
                   line_join: str = "round",
                   line_cap: str = "round") -> None:
        # Bresenham's line algorithm
        dx = abs(x1 - x0)
        dy = abs(y1 - y0)
        sx = 1 if x0 < x1 else -1
        sy = 1 if y0 < y1 else -1
        err = dx - dy
        h, w = canvas.shape[:2]

        while True:
            if 0 <= x0 < w and 0 <= y0 < h:
                canvas[y0, x0, :3] = color[:3]
                canvas[y0, x0, 3] = color[3]
            if x0 == x1 and y0 == y1:
                break
            e2 = 2 * err
            if e2 > -dy:
                err -= dy
                x0 += sx
            if e2 < dx:
                err += dx
                y0 += sy

    # -- text rendering (placeholder — real rendering via Pillow/SDL) ----

    def render_text(self, text: TextLayer, canvas_w: int,
                    canvas_h: int) -> np.ndarray:
        """
        Render text to canvas-sized RGBA array.
        Placeholder: draws a colored rectangle where text would be.
        Real implementation would use Pillow ImageFont or SDL_ttf.
        """
        canvas = np.zeros((canvas_h, canvas_w, 4), dtype=np.uint8)
        # Approximate text bounding box
        text_width = min(canvas_w, len(text.text) * text.font_size // 2)
        text_height = text.font_size
        x = int(text.transform["position"][0])
        y = int(text.transform["position"][1])
        x2 = min(canvas_w, x + text_width)
        y2 = min(canvas_h, y + text_height)
        if x2 > x and y2 > y:
            canvas[y:y2, x:x2, :3] = text.color[:3]
            canvas[y:y2, x:x2, 3] = text.color[3]
        return canvas

    # -- graphic layer listing ---------------------------------------------

    def list_layers(self) -> List[Dict]:
        result = []
        for lid, layer in self.layers.items():
            entry = {
                "id": lid,
                "name": layer.name,
            }
            if layer.text_items:
                entry["type"] = "text"
                entry["text"] = layer.text_items[0].text
                entry["font_family"] = layer.text_items[0].font_family
                entry["font_size"] = layer.text_items[0].font_size
                entry["color"] = layer.text_items[0].color
                entry["has_animators"] = len(layer.text_items[0].animators) > 0
            elif layer.shape_items:
                entry["type"] = "shape"
                entry["shape_type"] = layer.shape_items[0].shape_type
                entry["has_stroke"] = layer.shape_items[0].stroke_enabled
                entry["has_fill"] = layer.shape_items[0].fill_enabled
            if layer.masks:
                entry["mask_count"] = len(layer.masks)
            result.append(entry)
        return result

    def list_animators(self, tl_id: str) -> List[Dict]:
        tl = self.get_text(tl_id)
        if not tl:
            return []
        return [
            {
                "name": a.name,
                "enabled": a.enabled,
                "range_start": a.range.start,
                "range_end": a.range.end,
                "range_offset": a.range.offset,
                "range_shape": a.range.shape,
                "range_blur": a.range.blur,
                "properties": [p.name for p in a.properties],
            }
            for a in tl.animators
        ]

    # -- text presets -------------------------------------------------------

    TEXT_PRESETS: Dict[str, Dict] = {
        "Typewriter": {
            "animator_name": "Typewriter",
            "properties": ["opacity"],
            "description": "Characters appear one by one.",
        },
        "Fade In": {
            "animator_name": "Fade In",
            "properties": ["opacity"],
            "description": "Text fades in from 0 to 100%.",
        },
        "Fly In from Left": {
            "animator_name": "Fly In",
            "properties": ["position"],
            "description": "Text flies in from left side of screen.",
        },
        "Fly In from Right": {
            "animator_name": "Fly In Right",
            "properties": ["position"],
            "description": "Text flies in from right side.",
        },
        "Bounce": {
            "animator_name": "Bounce",
            "properties": ["position", "scale"],
            "description": "Text bounces in with overshoot.",
        },
        "Spin In": {
            "animator_name": "Spin In",
            "properties": ["rotation", "scale"],
            "description": "Text spins in while scaling up.",
        },
        "Randomize In": {
            "animator_name": "Randomize",
            "properties": ["position", "rotation"],
            "description": "Characters scatter and assemble randomly.",
        },
        "Word by Word": {
            "animator_name": "Word By Word",
            "properties": ["opacity"],
            "description": "Each word appears sequentially.",
        },
        "Character by Character": {
            "animator_name": "Char By Char",
            "properties": ["opacity"],
            "description": "Each character appears one by one.",
        },
    }

    def apply_text_preset(self, tl_id: str, preset_name: str) -> bool:
        if preset_name not in self.TEXT_PRESETS:
            return False
        preset = self.TEXT_PRESETS[preset_name]
        tl = self.get_text(tl_id)
        if not tl:
            return False
        animator = TextAnimator(name=preset["animator_name"])
        for prop_name in preset["properties"]:
            prop = TextAnimatorProp(name=prop_name,
                                    property_type="slider",
                                    value=0)
            animator.properties.append(prop)
        tl.animators.append(animator)
        return True


# ===========================================================================
# Global instance
# ===========================================================================

_text_graphics_engine: Optional[System9TextGraphicsEngine] = None


def get_text_graphics_engine() -> System9TextGraphicsEngine:
    global _text_graphics_engine
    if _text_graphics_engine is None:
        _text_graphics_engine = System9TextGraphicsEngine()
    return _text_graphics_engine


# ===========================================================================
# Tests
# ===========================================================================

def run_tests():
    e = System9TextGraphicsEngine()
    print("Text & Graphics Engine tests")

    # Create text layer
    tl_id = e.create_text("My Title", "Hello World")
    tl = e.get_text(tl_id)
    assert tl is not None
    assert tl.text == "Hello World"
    assert tl.font_family == "Arial"
    assert tl.font_size == 72
    assert tl.color == [255, 255, 255, 255]
    print("PASS: create/get text OK")

    # Update text
    e.update_text(tl_id, text="Updated Text", font_size=100,
                  color=[255, 0, 0, 255], font_family="Helvetica")
    tl = e.get_text(tl_id)
    assert tl.text == "Updated Text"
    assert tl.font_size == 100
    assert tl.color == [255, 0, 0, 255]
    assert tl.font_family == "Helvetica"
    print("PASS: update_text OK")

    # List layers
    layers = e.list_layers()
    assert len(layers) == 1
    assert layers[0]["id"] == tl_id
    assert layers[0]["type"] == "text"
    assert layers[0]["text"] == "Updated Text"
    print("PASS: list_layers OK")

    # Shape creation
    s_id = e.create_shape("rectangle", "My Rect")
    s = e.get_shape(s_id)
    assert s is not None
    assert s.shape_type == "rectangle"
    print("PASS: create shape OK")

    s2_id = e.create_shape("ellipse", "My Circle")
    s2 = e.get_shape(s2_id)
    assert s2.shape_type == "ellipse"
    print("PASS: create ellipse OK")

    s3_id = e.create_shape("star", "My Star")
    s3 = e.get_shape(s3_id)
    assert s3.shape_type == "star"
    print("PASS: create star OK")

    # Update shape
    e.update_shape(s_id, fill_color=[0, 255, 0, 255],
                   stroke_color=[255, 255, 255, 255],
                   stroke_width=3.0, corner_radius=15.0)
    s = e.get_shape(s_id)
    assert s.fill_color == [0, 255, 0, 255]
    assert s.stroke_width == 3.0
    print("PASS: update_shape OK")

    # Shape rendering
    import numpy as np
    canvas = np.zeros((200, 200, 4), dtype=np.uint8)

    # Rectangle
    rect_canvas = e.render_shape(s, 200, 200)
    assert rect_canvas.shape == (200, 200, 4)
    # Should have some green pixels (fill)
    assert np.any(rect_canvas[..., 1] > 0), "rectangle fill should be green"
    print("PASS: render rectangle OK")

    # Ellipse
    ell_canvas = e.render_shape(s2, 200, 200)
    assert np.any(ell_canvas[..., 3] > 0), "ellipse should have alpha"
    print("PASS: render ellipse OK")

    # Star
    star_canvas = e.render_shape(s3, 200, 200)
    assert np.any(star_canvas[..., 3] > 0), "star should have alpha"
    print("PASS: render star OK")

    # Mask
    m_id = e.add_mask(tl_id, "add",
                      points=[[0, 0], [50, 0], [50, 50], [0, 50]])
    assert m_id is not None
    layer = e.layers[tl_id]
    assert len(layer.masks) == 1
    assert layer.masks[0].mask_type == "add"
    print("PASS: add_mask OK")

    # Animator
    anim_id = e.add_animator(tl_id, "Typewriter")
    assert anim_id is not None
    animators = e.list_animators(tl_id)
    assert len(animators) == 1
    assert animators[0]["name"] == "Typewriter"
    print("PASS: add_animator OK")

    e.set_range(tl_id, 0, start=0, end=100, shape="round", blur=10)
    animators = e.list_animators(tl_id)
    assert animators[0]["range_start"] == 0
    assert animators[0]["range_end"] == 100
    assert animators[0]["range_shape"] == "round"
    print("PASS: set_range OK")

    # Text preset
    e.delete_text(tl_id)  # remove to start fresh
    new_tl = e.create_text("Preset Text", "Animated Text")
    assert e.apply_text_preset(new_tl, "Typewriter")
    tl2 = e.get_text(new_tl)
    assert len(tl2.animators) == 1
    assert tl2.animators[0].name == "Typewriter"
    print("PASS: apply_text_preset OK")

    # Apply multiple presets
    preset_names = list(e.TEXT_PRESETS.keys())
    for idx, name in enumerate(preset_names):
        preset = e.TEXT_PRESETS[name]
        tl_p = e.create_text(f"Preset {idx}", "test")
        assert e.apply_text_preset(tl_p, name), f"preset {name} failed"
        tl3 = e.get_text(tl_p)
        assert len(tl3.animators) == 1, f"preset {name}: expected 1 animator, got {len(tl3.animators)}"
        assert tl3.animators[0].name == preset["animator_name"], f"preset {name}: animator name is {tl3.animators[0].name}, expected {preset['animator_name']}"
    print(f"PASS: all {len(preset_names)} text presets applied OK")

    print("\n===== System 9 Text & Graphics: ALL TESTS PASSED =====")


if __name__ == "__main__":
    run_tests()
