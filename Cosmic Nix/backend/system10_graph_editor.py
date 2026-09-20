#!/usr/bin/env python3
"""
Cosmic Nix — Graph Editor Engine
After Effects-style Graph Editor: value graph + speed graph, keyframe
visualization, interpolation curves, keyframe selection/move/delete,
snap, zoom, pan, and graph interaction data.
"""
import numpy as np
from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path


# ===========================================================================
# Graph editor types
# ===========================================================================

class GraphView(Enum):
    VALUE = "value"       # Value graph (property value vs time)
    SPEED = "speed"        # Speed graph (rate of change vs time)


class GraphObjectType(Enum):
    KEYFRAME = "keyframe"
    ENVELOPE = "envelope"  # In/out handles
    CURRENT_TIME = "current_time"
    IN_POINT = "in_point"
    OUT_POINT = "out_point"


class InterpolationType(Enum):
    LINEAR = "linear"
    BEZIER = "bezier"
    HOLD = "hold"
    AUTO_BEZIER = "auto_bezier"
    EASE_OUT = "ease_out"
    EASE_IN = "ease_in"


# ===========================================================================
# Keyframe point (for graph editor display)
# ===========================================================================

@dataclass
class GraphKeyframe:
    id: int
    time: float           # seconds
    value: float          # property value at this keyframe
    interpolation: str = "linear"
    influence_in: float = 100.0   # 0-100% influence of previous handle
    influence_out: float = 100.0  # 0-100% influence of next handle
    selected: bool = False
    locked: bool = False


@dataclass
class GraphEnvelope:
    """In/out handles for bezier interpolation."""
    keyframe_id: int
    handle_in_time: float = 0.0
    handle_in_value: float = 0.0
    handle_out_time: float = 0.0
    handle_out_value: float = 0.0
    auto: bool = True


# ===========================================================================
# Graph editor data model
# ===========================================================================

@dataclass
class GraphEditorState:
    """State of the graph editor view."""
    view: str = "value"              # value | speed
    zoom_x: float = 1.0             # time zoom
    zoom_y: float = 1.0             # value zoom
    pan_x: float = 0.0              # time pan offset (seconds)
    pan_y: float = 0.0              # value pan offset
    min_time: float = 0.0           # visible time range start
    max_time: float = 10.0          # visible time range end
    min_value: float = -100.0       # visible value range start
    max_value: float = 100.0        # visible value range end
    snap_to_keyframes: bool = True
    snap_to_graph: bool = True
    snap_to_frame: bool = True
    show_expressions: bool = True
    show_graph_items: bool = True
    current_time: float = 0.0
    grid_major: float = 1.0         # major grid spacing (seconds)
    grid_minor: float = 0.1         # minor grid spacing


# ===========================================================================
# Graph editor engine
# ===========================================================================

class GraphEditorEngine:
    """
    Graph Editor engine — manages keyframes, envelopes, and graph view state.
    Provides data for the frontend graph editor canvas.
    """

    def __init__(self):
        self.keyframes: Dict[int, GraphKeyframe] = {}
        self.envelopes: Dict[int, GraphEnvelope] = {}
        self.clip_keyframes: Dict[int, List[int]] = {}  # clip_id → [kf_ids]
        self.clip_keyframe_counter: Dict[int, int] = {}
        self.state = GraphEditorState()
        self._next_id = 1

    # -- keyframe CRUD -----------------------------------------------------

    def add_keyframe(self, clip_id: int, time: float, value: float,
                     interpolation: str = "linear") -> int:
        """Add a keyframe to a clip at given time and value."""
        kf_id = self._next_id
        self._next_id += 1

        kf = GraphKeyframe(
            id=kf_id, time=time, value=value,
            interpolation=interpolation,
        )
        self.keyframes[kf_id] = kf

        if clip_id not in self.clip_keyframes:
            self.clip_keyframes[clip_id] = []
            self.clip_keyframe_counter[clip_id] = 0
        self.clip_keyframes[clip_id].append(kf_id)

        # Sort keyframes by time
        self.clip_keyframes[clip_id].sort(key=lambda k: self.keyframes[k].time)

        return kf_id

    def get_keyframe(self, kf_id: int) -> Optional[GraphKeyframe]:
        return self.keyframes.get(kf_id)

    def get_clip_keyframes(self, clip_id: int) -> List[GraphKeyframe]:
        """Get all keyframes for a clip, sorted by time."""
        kf_ids = self.clip_keyframes.get(clip_id, [])
        return [self.keyframes[kid] for kid in kf_ids
                if kid in self.keyframes]

    def update_keyframe(self, kf_id: int,
                        time: Optional[float] = None,
                        value: Optional[float] = None,
                        interpolation: Optional[str] = None,
                        influence_in: Optional[float] = None,
                        influence_out: Optional[float] = None,
                        selected: Optional[bool] = None,
                        locked: Optional[bool] = None) -> bool:
        """Update keyframe properties."""
        kf = self.keyframes.get(kf_id)
        if not kf:
            return False
        if time is not None:
            kf.time = time
        if value is not None:
            kf.value = value
        if interpolation is not None:
            kf.interpolation = interpolation
        if influence_in is not None:
            kf.influence_in = influence_in
        if influence_out is not None:
            kf.influence_out = influence_out
        if selected is not None:
            kf.selected = selected
        if locked is not None:
            kf.locked = locked
        return True

    def remove_keyframe(self, kf_id: int) -> bool:
        """Remove a keyframe."""
        if kf_id not in self.keyframes:
            return False
        # Remove from clip
        for clip_id, kf_list in self.clip_keyframes.items():
            if kf_id in kf_list:
                kf_list.remove(kf_id)
                break
        del self.keyframes[kf_id]
        return True

    def remove_keyframes(self, kf_ids: List[int]) -> int:
        """Remove multiple keyframes. Returns count removed."""
        count = 0
        for kf_id in kf_ids:
            if self.remove_keyframe(kf_id):
                count += 1
        return count

    def select_keyframe(self, kf_id: int, selected: bool = True) -> bool:
        """Select or deselect a keyframe."""
        kf = self.keyframes.get(kf_id)
        if not kf:
            return False
        kf.selected = selected
        return True

    def select_keyframes_in_range(self, clip_id: int,
                                  time_start: float, time_end: float,
                                  value_min: float = None, value_max: float = None,
                                  select: bool = True) -> List[int]:
        """Select all keyframes in a rectangular range. Returns selected IDs."""
        kfs = self.get_clip_keyframes(clip_id)
        selected = []
        for kf in kfs:
            if time_start <= kf.time <= time_end:
                if value_min is None or value_max is None or \
                   value_min <= kf.value <= value_max:
                    kf.selected = select
                    selected.append(kf.id)
        return selected

    def clear_selection(self, clip_id: int) -> None:
        for kf in self.get_clip_keyframes(clip_id):
            kf.selected = False

    def delete_selected(self, clip_id: int) -> int:
        """Delete all selected keyframes for a clip. Returns count."""
        kfs = self.get_clip_keyframes(clip_id)
        to_delete = [kf.id for kf in kfs if kf.selected]
        return self.remove_keyframes(to_delete)

    # -- keyframe movement -------------------------------------------------

    def move_keyframes(self, kf_ids: List[int],
                       delta_time: float = 0.0,
                       delta_value: float = 0.0) -> None:
        """Move keyframes by delta time and/or value."""
        for kf_id in kf_ids:
            kf = self.keyframes.get(kf_id)
            if not kf:
                continue
            if not kf.locked:
                kf.time += delta_time
                kf.value += delta_value

    def move_keyframe_points(self, kf_ids: List[int],
                             time: float = None, value: float = None,
                             move_all: bool = True) -> None:
        """Move keyframes to exact time/value (or proportionally)."""
        for kf_id in kf_ids:
            kf = self.keyframes.get(kf_id)
            if not kf or kf.locked:
                continue
            if time is not None:
                kf.time = time if move_all else kf.time + (time - kf.time)
            if value is not None:
                kf.value = value if move_all else kf.value + (value - kf.value)

    # -- interpolation -----------------------------------------------------

    def set_interpolation(self, kf_id: int, interp: str) -> bool:
        """Set interpolation type for a keyframe."""
        kf = self.keyframes.get(kf_id)
        if not kf:
            return False
        valid = {"linear", "bezier", "hold", "auto_bezier", "ease_out", "ease_in"}
        if interp in valid:
            kf.interpolation = interp
            return True
        return False

    def toggle_interpolation(self, kf_id: int) -> bool:
        """Toggle between linear and bezier."""
        kf = self.keyframes.get(kf_id)
        if not kf:
            return False
        kf.interpolation = "bezier" if kf.interpolation == "linear" else "linear"
        return True

    def set_all_interpolation(self, clip_id: int, interp: str) -> int:
        """Set interpolation for all keyframes in a clip. Returns count."""
        kfs = self.get_clip_keyframes(clip_id)
        count = 0
        for kf in kfs:
            if self.set_interpolation(kf.id, interp):
                count += 1
        return count

    # -- envelope (bezier handles) ----------------------------------------

    def get_or_create_envelope(self, kf_id: int) -> GraphEnvelope:
        if kf_id not in self.envelopes:
            self.envelopes[kf_id] = GraphEnvelope(keyframe_id=kf_id)
        return self.envelopes[kf_id]

    def update_envelope(self, kf_id: int,
                        handle_in_time: Optional[float] = None,
                        handle_in_value: Optional[float] = None,
                        handle_out_time: Optional[float] = None,
                        handle_out_value: Optional[float] = None,
                        auto: Optional[bool] = None) -> bool:
        env = self.envelopes.get(kf_id)
        if not env:
            return False
        if handle_in_time is not None:
            env.handle_in_time = handle_in_time
        if handle_in_value is not None:
            env.handle_in_value = handle_in_value
        if handle_out_time is not None:
            env.handle_out_time = handle_out_time
        if handle_out_value is not None:
            env.handle_out_value = handle_out_value
        if auto is not None:
            env.auto = auto
        return True

    def set_auto_bezier(self, kf_id: int, auto: bool = True) -> bool:
        env = self.envelopes.get(kf_id)
        if not env:
            return False
        env.auto = auto
        return True

    # -- keyframe snapping -------------------------------------------------

    def snap_time_to_keyframe(self, time: float, clip_id: int,
                               threshold: float = 0.5) -> Optional[float]:
        """Snap a time value to the nearest keyframe time."""
        kfs = self.get_clip_keyframes(clip_id)
        if not kfs:
            return None
        nearest = min(kfs, key=lambda kf: abs(kf.time - time))
        if abs(nearest.time - time) <= threshold:
            return nearest.time
        return None

    def snap_value_to_keyframe(self, value: float, clip_id: int,
                                threshold: float = 1.0) -> Optional[float]:
        """Snap a value to the nearest keyframe value."""
        kfs = self.get_clip_keyframes(clip_id)
        if not kfs:
            return None
        nearest = min(kfs, key=lambda kf: abs(kf.value - value))
        if abs(nearest.value - value) <= threshold:
            return nearest.value
        return None

    # -- graph view state --------------------------------------------------

    def set_view(self, view: str) -> None:
        self.state.view = view

    def set_zoom(self, zoom_x: float = None, zoom_y: float = None) -> None:
        if zoom_x is not None:
            self.state.zoom_x = max(0.01, zoom_x)
        if zoom_y is not None:
            self.state.zoom_y = max(0.01, zoom_y)

    def set_pan(self, pan_x: float = None, pan_y: float = None) -> None:
        if pan_x is not None:
            self.state.pan_x = pan_x
        if pan_y is not None:
            self.state.pan_y = pan_y

    def zoom_to_fit(self, clip_id: int) -> None:
        """Zoom view to fit all keyframes for a clip."""
        kfs = self.get_clip_keyframes(clip_id)
        if not kfs:
            return
        times = [kf.time for kf in kfs]
        values = [kf.value for kf in kfs]
        self.state.min_time = min(times)
        self.state.max_time = max(times)
        self.state.min_value = min(values)
        self.state.max_value = max(values)
        self.state.zoom_x = 1.0
        self.state.zoom_y = 1.0
        self.state.pan_x = 0.0
        self.state.pan_y = 0.0

    def zoom_to_range(self, time_start: float, time_end: float,
                      value_min: float, value_max: float) -> None:
        self.state.min_time = time_start
        self.state.max_time = time_end
        self.state.min_value = value_min
        self.state.max_value = value_max
        self.state.zoom_x = 1.0
        self.state.zoom_y = 1.0

    # -- graph data for rendering -----------------------------------------

    def get_graph_data(self, clip_id: int) -> Dict:
        """
        Get all data needed to render the graph editor for a clip.
        Returns dict with:
        - keyframes: list of GraphKeyframe (serialized)
        - envelopes: list of GraphEnvelope (serialized)
        - interpolation_curves: list of curve segments (for drawing)
        - grid_lines: major/minor grid positions
        - state: view state
        """
        kfs = self.get_clip_keyframes(clip_id)

        # Build interpolation curves (linear segments between keyframes)
        curves = []
        for i in range(len(kfs) - 1):
            kf_a = kfs[i]
            kf_b = kfs[i + 1]
            curves.append({
                "from_kf": kf_a.id,
                "to_kf": kf_b.id,
                "from_time": kf_a.time,
                "from_value": kf_a.value,
                "to_time": kf_b.time,
                "to_value": kf_b.value,
                "interpolation": kf_a.interpolation,
                "points": self._compute_curve_points(kf_a, kf_b),
            })

        # Envelopes
        envelopes = []
        for kf_id in self.envelopes:
            env = self.envelopes[kf_id]
            envelopes.append({
                "keyframe_id": env.keyframe_id,
                "handle_in_time": env.handle_in_time,
                "handle_in_value": env.handle_in_value,
                "handle_out_time": env.handle_out_time,
                "handle_out_value": env.handle_out_value,
                "auto": env.auto,
            })

        # Grid
        grid_major = self.state.grid_major
        grid_minor = self.state.grid_minor

        return {
            "keyframes": [
                {
                    "id": kf.id,
                    "time": kf.time,
                    "value": kf.value,
                    "interpolation": kf.interpolation,
                    "influence_in": kf.influence_in,
                    "influence_out": kf.influence_out,
                    "selected": kf.selected,
                    "locked": kf.locked,
                }
                for kf in kfs
            ],
            "envelopes": envelopes,
            "curves": curves,
            "grid": {
                "major_x": list(np.arange(
                    self.state.min_time, self.state.max_time + grid_major,
                    grid_major)),
                "minor_x": list(np.arange(
                    self.state.min_time, self.state.max_time + grid_minor,
                    grid_minor)),
                "major_y": list(np.arange(
                    self.state.min_value, self.state.max_value + grid_major,
                    grid_major)),
                "minor_y": list(np.arange(
                    self.state.min_value, self.state.max_value + grid_minor,
                    grid_minor)),
            },
            "state": {
                "view": self.state.view,
                "zoom_x": self.state.zoom_x,
                "zoom_y": self.state.zoom_y,
                "pan_x": self.state.pan_x,
                "pan_y": self.state.pan_y,
                "min_time": self.state.min_time,
                "max_time": self.state.max_time,
                "min_value": self.state.min_value,
                "max_value": self.state.max_value,
                "current_time": self.state.current_time,
                "snap_to_keyframes": self.state.snap_to_keyframes,
                "snap_to_graph": self.state.snap_to_graph,
                "snap_to_frame": self.state.snap_to_frame,
                "show_expressions": self.state.show_expressions,
                "show_graph_items": self.state.show_graph_items,
            },
        }

    def _compute_curve_points(self, kf_a: GraphKeyframe,
                              kf_b: GraphKeyframe) -> List[List[float]]:
        """Compute interpolation curve points between two keyframes."""
        points = []
        t0, v0 = kf_a.time, kf_a.value
        t1, v1 = kf_b.time, kf_b.value

        if t1 <= t0:
            return [[t0, v0], [t1, v1]]

        interp = kf_a.interpolation
        n_steps = max(2, int((t1 - t0) * 10))  # 10 points per second

        if interp == "linear":
            for i in range(n_steps + 1):
                t = t0 + (t1 - t0) * i / n_steps
                v = v0 + (v1 - v0) * i / n_steps
                points.append([t, v])

        elif interp == "hold":
            points.append([t0, v0])
            points.append([t1, v0])
            points.append([t1, v1])

        elif interp in ("bezier", "auto_bezier", "ease_in", "ease_out"):
            # Simple bezier with default handles
            # In practice, the actual handles come from envelopes
            p0 = [t0, v0]
            p3 = [t1, v1]
            p1 = [t0 + (t1 - t0) * 0.33, v0]  # default out handle
            p2 = [t1 - (t1 - t0) * 0.33, v1]  # default in handle

            if interp == "ease_in":
                # Steep at start, flat at end
                p1 = [t0 + (t1 - t0) * 0.6, v0]
                p2 = [t1 - (t1 - t0) * 0.1, v1]
            elif interp == "ease_out":
                # Flat at start, steep at end
                p1 = [t0 + (t1 - t0) * 0.1, v0]
                p2 = [t1 - (t1 - t0) * 0.6, v1]
            elif interp == "auto_bezier":
                # Symmetrical auto handles
                mid_t = (t0 + t1) / 2
                mid_v = (v0 + v1) / 2
                p1 = [t0 + (t1 - t0) * 0.33, v0]
                p2 = [t1 - (t1 - t0) * 0.33, v1]

            # De Casteljau's algorithm
            for i in range(n_steps + 1):
                t = i / n_steps
                # Cubic bezier
                u = 1 - t
                x = u**3 * p0[0] + 3 * u**2 * t * p1[0] + 3 * u * t**2 * p2[0] + t**3 * p3[0]
                y = u**3 * p0[1] + 3 * u**2 * t * p1[1] + 3 * u * t**2 * p2[1] + t**3 * p3[1]
                points.append([x, y])

        else:
            # Default linear
            for i in range(n_steps + 1):
                t = t0 + (t1 - t0) * i / n_steps
                v = v0 + (v1 - v0) * i / n_steps
                points.append([t, v])

        return points

    # -- speed graph (derivative of value graph) --------------------------

    def get_speed_graph_data(self, clip_id: int) -> Dict:
        """
        Compute speed graph data from keyframe values.
        Speed = rate of change of value over time (dy/dt).
        """
        kfs = self.get_clip_keyframes(clip_id)
        if len(kfs) < 2:
            return {"points": [], "state": self.state.state().__class__() if hasattr(self.state, 'state') else {}}

        # Compute speed between each pair of keyframes
        speed_points = []
        for i in range(len(kfs) - 1):
            kf_a = kfs[i]
            kf_b = kfs[i + 1]
            dt = kf_b.time - kf_a.time
            dv = kf_b.value - kf_a.value
            if dt != 0:
                speed = dv / dt
                # Sample speed along the segment
                curve_pts = self._compute_curve_points(kf_a, kf_b)
                for j in range(len(curve_pts) - 1):
                    t0, v0 = curve_pts[j]
                    t1, v1 = curve_pts[j + 1]
                    dt_s = t1 - t0
                    dv_s = v1 - v0
                    if dt_s != 0:
                        speed_s = dv_s / dt_s
                        mid_t = (t0 + t1) / 2
                        speed_points.append([mid_t, speed_s])

        return {
            "points": speed_points,
            "state": {
                "view": "speed",
                "zoom_x": self.state.zoom_x,
                "zoom_y": self.state.zoom_y,
                "pan_x": self.state.pan_x,
                "pan_y": self.state.pan_y,
                "min_time": self.state.min_time,
                "max_time": self.state.max_time,
                "min_value": self.state.min_value,
                "max_value": self.state.max_value,
            },
        }

    # -- copy/paste --------------------------------------------------------

    def copy_keyframes(self, clip_id: int) -> Optional[Dict]:
        """Copy selected keyframes to clipboard."""
        kfs = self.get_clip_keyframes(clip_id)
        selected = [kf for kf in kfs if kf.selected]
        if not selected:
            return None
        return {
            "keyframes": [
                {
                    "time": kf.time,
                    "value": kf.value,
                    "interpolation": kf.interpolation,
                    "influence_in": kf.influence_in,
                    "influence_out": kf.influence_out,
                }
                for kf in selected
            ],
            "source_clip_id": clip_id,
        }

    def paste_keyframes(self, clip_id: int, clipboard: Dict,
                        delta_time: float = 0.0,
                        delta_value: float = 0.0) -> List[int]:
        """Paste keyframes from clipboard to a clip."""
        if not clipboard or "keyframes" not in clipboard:
            return []
        new_ids = []
        for kf_data in clipboard["keyframes"]:
            new_id = self.add_keyframe(
                clip_id,
                time=kf_data["time"] + delta_time,
                value=kf_data["value"] + delta_value,
                interpolation=kf_data.get("interpolation", "linear"),
            )
            new_ids.append(new_id)
        return new_ids

    # -- scaling / stretching ---------------------------------------------

    def scale_keyframes_time(self, kf_ids: List[int],
                             scale_factor: float,
                             origin_time: float = 0.0) -> None:
        """Scale keyframes in time around an origin point."""
        for kf_id in kf_ids:
            kf = self.keyframes.get(kf_id)
            if not kf or kf.locked:
                continue
            kf.time = origin_time + (kf.time - origin_time) * scale_factor

    def scale_keyframes_value(self, kf_ids: List[int],
                              scale_factor: float,
                              origin_value: float = 0.0) -> None:
        """Scale keyframes in value around an origin point."""
        for kf_id in kf_ids:
            kf = self.keyframes.get(kf_id)
            if not kf or kf.locked:
                continue
            kf.value = origin_value + (kf.value - origin_value) * scale_factor

    # -- reversing ---------------------------------------------------------

    def reverse_keyframes(self, clip_id: int,
                          time_start: float, time_end: float) -> None:
        """Reverse keyframe order within a time range."""
        kfs = self.get_clip_keyframes(clip_id)
        in_range = [kf for kf in kfs if time_start <= kf.time <= time_end]
        if len(in_range) < 2:
            return
        # Reverse values (keep times in place)
        values = [kf.value for kf in in_range]
        values.reverse()
        for i, kf in enumerate(in_range):
            kf.value = values[i]

    # -- utility -----------------------------------------------------------

    def get_clip_id_for_keyframe(self, kf_id: int) -> Optional[int]:
        """Find which clip a keyframe belongs to."""
        for clip_id, kf_list in self.clip_keyframes.items():
            if kf_id in kf_list:
                return clip_id
        return None

    def list_clips(self) -> List[Dict]:
        """List all clips with their keyframe counts."""
        result = []
        for clip_id in sorted(self.clip_keyframes.keys()):
            kfs = self.get_clip_keyframes(clip_id)
            result.append({
                "clip_id": clip_id,
                "keyframe_count": len(kfs),
                "keyframes": [
                    {"id": kf.id, "time": kf.time, "value": kf.value,
                     "interpolation": kf.interpolation, "selected": kf.selected}
                    for kf in kfs
                ],
            })
        return result

    def clear_clip(self, clip_id: int) -> None:
        """Remove all keyframes for a clip."""
        if clip_id in self.clip_keyframes:
            for kf_id in self.clip_keyframes[clip_id]:
                self.keyframes.pop(kf_id, None)
                self.envelopes.pop(kf_id, None)
            del self.clip_keyframes[clip_id]
            self.clip_keyframe_counter.pop(clip_id, None)

    def clear_all(self) -> None:
        self.keyframes.clear()
        self.envelopes.clear()
        self.clip_keyframes.clear()
        self.clip_keyframe_counter.clear()
        self._next_id = 1


# ===========================================================================
# Global instance
# ===========================================================================

_graph_editor: Optional[GraphEditorEngine] = None


def get_graph_editor() -> GraphEditorEngine:
    global _graph_editor
    if _graph_editor is None:
        _graph_editor = GraphEditorEngine()
    return _graph_editor


# ===========================================================================
# Tests
# ===========================================================================

def run_tests():
    ge = GraphEditorEngine()
    print("Graph Editor Engine tests")

    cid = 1

    # Add keyframes
    kf1 = ge.add_keyframe(cid, time=0, value=0, interpolation="linear")
    kf2 = ge.add_keyframe(cid, time=5, value=100, interpolation="bezier")
    kf3 = ge.add_keyframe(cid, time=10, value=0, interpolation="hold")
    assert kf1 == 1 and kf2 == 2 and kf3 == 3
    print("PASS: add keyframes OK")

    # Get keyframes
    kfs = ge.get_clip_keyframes(cid)
    assert len(kfs) == 3
    assert kfs[0].time == 0 and kfs[0].value == 0
    assert kfs[1].time == 5 and kfs[1].value == 100
    assert kfs[2].time == 10 and kfs[2].value == 0
    print("PASS: get keyframes OK")

    # Update keyframe
    ge.update_keyframe(kf2, value=200, interpolation="linear")
    kf2_updated = ge.get_keyframe(kf2)
    assert kf2_updated.value == 200
    assert kf2_updated.interpolation == "linear"
    print("PASS: update keyframe OK")

    # Move keyframes
    ge.move_keyframes([kf1, kf2], delta_time=1.0, delta_value=50)
    kfs = ge.get_clip_keyframes(cid)
    assert kfs[0].time == 1.0 and kfs[0].value == 50
    assert kfs[1].time == 6.0 and kfs[1].value == 250
    print("PASS: move keyframes OK")

    # Select / deselect
    ge.select_keyframe(kf1, True)
    ge.select_keyframe(kf2, True)
    assert ge.get_keyframe(kf1).selected is True
    assert ge.get_keyframe(kf2).selected is True
    ge.select_keyframe(kf1, False)
    assert ge.get_keyframe(kf1).selected is False
    print("PASS: select keyframes OK")

    # Select in range
    ge.clear_selection(cid)
    selected = ge.select_keyframes_in_range(cid, time_start=0, time_end=10)
    assert len(selected) == 3
    print("PASS: select in range OK")

    # Delete selected
    ge.delete_selected(cid)
    kfs = ge.get_clip_keyframes(cid)
    assert len(kfs) == 0
    print("PASS: delete selected OK")

    # Interpolation
    kf_a = ge.add_keyframe(cid, time=0, value=0)
    kf_b = ge.add_keyframe(cid, time=5, value=100)
    ge.set_interpolation(kf_a, "bezier")
    ge.set_interpolation(kf_b, "hold")
    assert ge.get_keyframe(kf_a).interpolation == "bezier"
    assert ge.get_keyframe(kf_b).interpolation == "hold"
    ge.toggle_interpolation(kf_a)
    assert ge.get_keyframe(kf_a).interpolation == "linear"
    print("PASS: interpolation OK")

    # Envelope
    env = ge.get_or_create_envelope(kf_a)
    ge.update_envelope(kf_a, handle_in_time=-1, handle_in_value=50,
                       handle_out_time=1, handle_out_value=50, auto=False)
    env = ge.envelopes[kf_a]
    assert env.handle_in_time == -1
    assert env.handle_out_value == 50
    assert env.auto is False
    ge.set_auto_bezier(kf_a, True)
    assert env.auto is True
    print("PASS: envelope OK")

    # Snapping
    ge.add_keyframe(cid, time=3, value=50)
    snapped = ge.snap_time_to_keyframe(3.1, cid, threshold=0.5)
    assert snapped == 3.0
    snapped = ge.snap_time_to_keyframe(5.0, cid, threshold=0.5)
    assert snapped == 5.0  # exact match (kf at time=5, threshold 0.5)
    print("PASS: snapping OK")

    # Graph data
    data = ge.get_graph_data(cid)
    assert "keyframes" in data
    assert "curves" in data
    assert "grid" in data
    assert "state" in data
    assert len(data["keyframes"]) == 3  # kf1 (not deleted) + kf_a + kf_b
    assert len(data["curves"]) == 2  # two curves between 3 keyframes
    print("PASS: graph data OK")

    # Curve points
    curve = data["curves"][0]
    assert len(curve["points"]) >= 2
    assert curve["points"][0][0] == 0.0  # time
    assert curve["points"][0][1] == 0.0  # value
    assert curve["points"][-1][0] == 3.0
    assert curve["points"][-1][1] == 50.0
    print("PASS: curve points OK")

    # Speed graph
    speed = ge.get_speed_graph_data(cid)
    assert "points" in speed
    assert len(speed["points"]) > 0
    print(f"PASS: speed graph OK ({len(speed['points'])} points)")

    # Copy/paste
    ge.clear_selection(cid)
    ge.select_keyframe(kf_a, True)
    clipboard = ge.copy_keyframes(cid)
    assert clipboard is not None
    assert len(clipboard["keyframes"]) == 1
    new_ids = ge.paste_keyframes(cid, clipboard, delta_time=2, delta_value=10)
    assert len(new_ids) == 1
    pasted = ge.get_keyframe(new_ids[0])
    assert pasted.time == 0 + 2  # 2
    assert pasted.value == 0 + 10  # 10
    print("PASS: copy/paste OK")

    # Zoom to fit
    ge.clear_clip(cid)
    kf_x = ge.add_keyframe(cid, time=10, value=-50)
    kf_y = ge.add_keyframe(cid, time=20, value=150)
    ge.zoom_to_fit(cid)
    assert ge.state.min_time == 10
    assert ge.state.max_time == 20
    assert ge.state.min_value == -50
    assert ge.state.max_value == 150
    print("PASS: zoom to fit OK")

    # Scale keyframes
    ge.scale_keyframes_time([kf_x.id, kf_y.id], scale_factor=0.5, origin_time=0)
    kfs = ge.get_clip_keyframes(cid)
    assert kfs[0].time == 5  # 10 * 0.5
    assert kfs[1].time == 10  # 20 * 0.5
    ge.scale_keyframes_value([kf_x.id, kf_y.id], scale_factor=2, origin_value=0)
    kfs = ge.get_clip_keyframes(cid)
    assert kfs[0].value == -100  # -50 * 2
    assert kfs[1].value == 300  # 150 * 2
    print("PASS: scale keyframes OK")

    # Reverse
    ge.reverse_keyframes(cid, time_start=0, time_end=20)
    kfs = ge.get_clip_keyframes(cid)
    # Values should be swapped: -100 ↔ 300
    assert kfs[0].value == 300
    assert kfs[1].value == -100
    print("PASS: reverse keyframes OK")

    # List clips
    clips = ge.list_clips()
    assert len(clips) == 1
    assert clips[0]["clip_id"] == cid
    assert clips[0]["keyframe_count"] == 2
    print("PASS: list clips OK")

    # Clear
    ge.clear_clip(cid)
    assert len(ge.get_clip_keyframes(cid)) == 0
    ge.clear_all()
    assert len(ge.keyframes) == 0
    print("PASS: clear OK")

    print("\n===== Graph Editor Engine: ALL TESTS PASSED =====")


if __name__ == "__main__":
    run_tests()
