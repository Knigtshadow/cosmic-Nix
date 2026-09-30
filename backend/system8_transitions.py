#!/usr/bin/env python3
"""
Cosmic Nix — System 8: Transitions & Effects Browser
Cross-dissolve, dip to black, dip to white, wipe transitions,
plus a comprehensive effects browser with search/filter/categories.
"""
import numpy as np
from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path


# ===========================================================================
# Transition types
# ===========================================================================

class TransitionType(Enum):
    CROSS_DISSOLVE = "cross_dissolve"
    DIP_TO_BLACK = "dip_to_black"
    DIP_TO_WHITE = "dip_to_white"
    WIPE_LEFT = "wipe_left"
    WIPE_RIGHT = "wipe_right"
    WIPE_UP = "wipe_up"
    WIPE_DOWN = "wipe_down"
    CLOCK_WIPE = "clock_wipe"
    RADIAL_WIPE = "radial_wipe"
    SQUARE_WIPE = "square_wipe"
    SLIDE_IN = "slide_in"
    SLIDE_OUT = "slide_out"
    STRIP_WIPE = "strip_wipe"
    BAR_WIPE = "bar_wipe"
    FADE_FROM_GRAY = "fade_from_gray"
    FADE_TO_GRAY = "fade_to_gray"
    IRISS_IN = "iriss_in"
    IRISS_OUT = "iriss_out"
    NO_TRANSITION = "no_transition"


TRANSITION_DEFS: Dict[str, Dict] = {
    "No Transition": {
        "type": "no_transition",
        "duration": 0,
        "description": "No transition — hard cut.",
        "icon": "none",
    },
    "Cross Dissolve": {
        "type": "cross_dissolve",
        "duration": 1.0,
        "description": "Smoothly fades from clip A to clip B over the transition duration.",
        "icon": "crossfade",
    },
    "Dip to Black": {
        "type": "dip_to_black",
        "duration": 0.5,
        "description": "Both clips fade to black in the middle, then back up.",
        "icon": "dip_black",
    },
    "Dip to White": {
        "type": "dip_to_white",
        "duration": 0.5,
        "description": "Both clips fade to white in the middle, then back down.",
        "icon": "dip_white",
    },
    "Wipe Left": {
        "type": "wipe_left",
        "duration": 0.5,
        "description": "Clip B wipes in from right to left, covering clip A.",
        "icon": "wipe_left",
    },
    "Wipe Right": {
        "type": "wipe_right",
        "duration": 0.5,
        "description": "Clip B wipes in from left to right.",
        "icon": "wipe_right",
    },
    "Wipe Up": {
        "type": "wipe_up",
        "duration": 0.5,
        "description": "Clip B wipes in from bottom to top.",
        "icon": "wipe_up",
    },
    "Wipe Down": {
        "type": "wipe_down",
        "duration": 0.5,
        "description": "Clip B wipes in from top to bottom.",
        "icon": "wipe_down",
    },
    "Clock Wipe": {
        "type": "clock_wipe",
        "duration": 0.5,
        "description": "Circular wipe rotating like a clock hand.",
        "icon": "clock_wipe",
    },
    "Radial Wipe": {
        "type": "radial_wipe",
        "duration": 0.5,
        "description": "Circular wipe expanding from center.",
        "icon": "radial_wipe",
    },
    "Square Wipe": {
        "type": "square_wipe",
        "duration": 0.5,
        "description": "Square wipe growing from center.",
        "icon": "square_wipe",
    },
    "Slide In": {
        "type": "slide_in",
        "duration": 0.75,
        "description": "Clip B slides in from off-screen (default: left).",
        "icon": "slide_in",
    },
    "Slide Out": {
        "type": "slide_out",
        "duration": 0.75,
        "description": "Clip A slides out to off-screen (default: right).",
        "icon": "slide_out",
    },
    "Strip Wipe": {
        "type": "strip_wipe",
        "duration": 0.5,
        "description": "Vertical/horizontal strip wipe — zigzag edge.",
        "icon": "strip_wipe",
    },
    "Bar Wipe": {
        "type": "bar_wipe",
        "duration": 0.5,
        "description": "Horizontal/vertical bar sweep wipe.",
        "icon": "bar_wipe",
    },
    "Fade from Gray": {
        "type": "fade_from_gray",
        "duration": 0.5,
        "description": "Clip A fades from mid-gray up to full brightness.",
        "icon": "gray_in",
    },
    "Fade to Gray": {
        "type": "fade_to_gray",
        "duration": 0.5,
        "description": "Clip A fades to mid-gray.",
        "icon": "gray_out",
    },
    "Iris In": {
        "type": "iriss_in",
        "duration": 0.5,
        "description": "Aperture iris closes in from full frame to small circle.",
        "icon": "iris_in",
    },
    "Iris Out": {
        "type": "iriss_out",
        "duration": 0.5,
        "description": "Aperture iris opens from small circle to full frame.",
        "icon": "iris_out",
    },
}


# ===========================================================================
# Transition application
# ===========================================================================

def apply_transition(frame_a: np.ndarray, frame_b: np.ndarray,
                     transition_name: str, progress: float = 0.5,
                     duration: float = 1.0) -> np.ndarray:
    """
    Apply a transition between two frames at given progress (0..1).
    Args:
        frame_a: first clip frame (HxWx4 RGBA or HxWx3 RGB uint8)
        frame_b: second clip frame (same shape)
        transition_name: name of transition (from TRANSITION_DEFS)
        progress: 0 = all A, 1 = all B
        duration: transition duration (used for some effects)
    Returns: blended frame (uint8).
    """
    if transition_name == "No Transition":
        return frame_a.copy()
    if progress <= 0.001:
        return frame_a.copy()
    if progress >= 0.999:
        return frame_b.copy()

    defn = TRANSITION_DEFS.get(transition_name)
    if not defn:
        return frame_b

    ttype = defn["type"]
    p = np.clip(progress, 0, 1)

    # Ensure RGBA
    if frame_a.shape[-1] == 3:
        frame_a = np.dstack([frame_a, np.full(frame_a.shape[:2], 255, dtype=np.uint8)])
    if frame_b.shape[-1] == 3:
        frame_b = np.dstack([frame_b, np.full(frame_b.shape[:2], 255, dtype=np.uint8)])

    fa = frame_a.astype(np.float32)
    fb = frame_b.astype(np.float32)

    if ttype == "cross_dissolve":
        alpha = p
        return blend_alpha(fa, fb, alpha).clip(0, 255).astype(np.uint8)

    elif ttype == "dip_to_black":
        # Both fade to black at p=0.5
        black = np.zeros_like(fa)
        if p <= 0.5:
            fade = p * 2  # 0 → 1 as p goes 0 → 0.5
            return blend_alpha(fa, black, fade).clip(0, 255).astype(np.uint8)
        else:
            fade = (1 - p) * 2  # 1 → 0 as p goes 0.5 → 1
            return blend_alpha(black, fb, 1 - fade).clip(0, 255).astype(np.uint8)

    elif ttype == "dip_to_white":
        white = np.full_like(fa, 255)
        if p <= 0.5:
            fade = p * 2
            blended = blend_alpha(fa, white, 1 - fade)
            return blended.astype(np.uint8)
        else:
            fade = (1 - p) * 2
            blended = blend_alpha(white, fb, 1 - fade)
            return blended.astype(np.uint8)

    elif ttype == "wipe_left":
        # B wipes from right
        mask = np.zeros(fa.shape[:2], dtype=np.float32)
        x_start = int(fa.shape[1] * (1 - p))
        mask[:, x_start:] = 1.0
        alpha = np.dstack([mask] * 4)
        return blend_alpha(fa, fb, alpha).clip(0, 255).astype(np.uint8)

    elif ttype == "wipe_right":
        mask = np.zeros(fa.shape[:2], dtype=np.float32)
        x_end = int(fa.shape[1] * p)
        mask[:, :x_end] = 1.0
        alpha = np.dstack([mask] * 4)
        return blend_alpha(fa, fb, alpha).clip(0, 255).astype(np.uint8)

    elif ttype == "wipe_up":
        mask = np.zeros(fa.shape[:2], dtype=np.float32)
        y_start = int(fa.shape[0] * (1 - p))
        mask[y_start:, :] = 1.0
        alpha = np.dstack([mask] * 4)
        return blend_alpha(fa, fb, alpha).clip(0, 255).astype(np.uint8)

    elif ttype == "wipe_down":
        mask = np.zeros(fa.shape[:2], dtype=np.float32)
        y_end = int(fa.shape[0] * p)
        mask[:y_end, :] = 1.0
        alpha = np.dstack([mask] * 4)
        return blend_alpha(fa, fb, alpha).clip(0, 255).astype(np.uint8)

    elif ttype == "slide_in":
        mask = np.zeros(fa.shape[:2], dtype=np.float32)
        x_start = int(fa.shape[1] * (1 - p))
        mask[:, x_start:] = 1.0
        alpha = np.dstack([mask] * 4)
        return blend_alpha(fa, fb, alpha).clip(0, 255).astype(np.uint8)

    elif ttype == "slide_out":
        mask = np.zeros(fa.shape[:2], dtype=np.float32)
        x_end = int(fa.shape[1] * p)
        mask[:, :x_end] = 1.0
        alpha = np.dstack([mask] * 4)
        return blend_alpha(fa, fb, alpha).clip(0, 255).astype(np.uint8)

    elif ttype == "radial_wipe":
        h, w = fa.shape[:2]
        cx, cy = w // 2, h // 2
        y, x = np.ogrid[:h, :w]
        dist = np.sqrt((x - cx) ** 2 + (y - cy) ** 2)
        max_dist = np.sqrt(cx ** 2 + cy ** 2)
        mask = np.clip((dist / max_dist - (1 - p)) / p, 0, 1)
        alpha = np.dstack([mask] * 4)
        return blend_alpha(fa, fb, alpha).clip(0, 255).astype(np.uint8)

    elif ttype == "clock_wipe":
        h, w = fa.shape[:2]
        cx, cy = w // 2, h // 2
        y, x = np.ogrid[:h, :w]
        angle = np.arctan2(y - cy, x - cx)
        # angle range maps to progress
        mask = np.zeros(fa.shape[:2], dtype=np.float32)
        mask_angle = -np.pi / 2 + p * 2 * np.pi
        mask = (angle < mask_angle).astype(np.float32)
        alpha = np.dstack([mask] * 4)
        return blend_alpha(fa, fb, alpha).clip(0, 255).astype(np.uint8)

    elif ttype == "square_wipe":
        h, w = fa.shape[:2]
        s = min(h, w) / 2 * p
        cx, cy = w // 2, h // 2
        y, x = np.ogrid[:h, :w]
        mask = np.zeros(fa.shape[:2], dtype=np.float32)
        mask[(x >= cx - s) & (x <= cx + s) & (y >= cy - s) & (y <= cy + s)] = 1
        alpha = np.dstack([mask] * 4)
        return blend_alpha(fa, fb, alpha).clip(0, 255).astype(np.uint8)

    elif ttype == "strip_wipe":
        h, w = fa.shape[:2]
        mask = np.zeros(fa.shape[:2], dtype=np.float32)
        x_start = int(w * (1 - p))
        mask[:, x_start:] = 1
        # Zigzag edges
        for row in range(0, h, 4):
            if row + 2 < h:
                mask[row:row + 2, x_start - 2:x_start + 2] = 0.5
        alpha = np.dstack([mask] * 4)
        return blend_alpha(fa, fb, alpha).clip(0, 255).astype(np.uint8)

    elif ttype == "bar_wipe":
        h, w = fa.shape[:2]
        mask = np.zeros(fa.shape[:2], dtype=np.float32)
        x_start = int(w * (1 - p))
        bar_width = max(1, w // 10)
        mask[:, x_start:x_start + bar_width] = 1
        alpha = np.dstack([mask] * 4)
        return blend_alpha(fa, fb, alpha).clip(0, 255).astype(np.uint8)

    elif ttype == "iris_in":
        h, w = fa.shape[:2]
        cx, cy = w // 2, h // 2
        y, x = np.ogrid[:h, :w]
        dist = np.sqrt((x - cx) ** 2 + (y - cy) ** 2)
        iris_size = max(h, w) / 2 * p
        mask = np.zeros(fa.shape[:2], dtype=np.float32)
        mask[dist <= (max(h, w) / 2 * (1 - p))] = 0
        mask[dist > (max(h, w) / 2 * (1 - p))] = 1
        alpha = np.dstack([mask] * 4)
        return blend_alpha(fa, fb, alpha).clip(0, 255).astype(np.uint8)

    elif ttype == "iris_out":
        h, w = fa.shape[:2]
        cx, cy = w // 2, h // 2
        y, x = np.ogrid[:h, :w]
        dist = np.sqrt((x - cx) ** 2 + (y - cy) ** 2)
        iris_size = max(h, w) / 2 * (1 - p)
        mask = np.zeros(fa.shape[:2], dtype=np.float32)
        mask[dist <= iris_size] = 0
        mask[dist > iris_size] = 1
        alpha = np.dstack([mask] * 4)
        return blend_alpha(fa, fb, alpha).clip(0, 255).astype(np.uint8)

    elif ttype in ("fade_from_gray", "fade_to_gray"):
        gray = np.full_like(fa, 128)
        if p <= 0.5:
            fade = p * 2
            blended = blend_alpha(fa, gray, 1 - fade)
        else:
            fade = (1 - p) * 2
            blended = blend_alpha(gray, fb, 1 - fade)
        return blended.clip(0, 255).astype(np.uint8)

    return fb.clip(0, 255).astype(np.uint8)


def blend_alpha(base: np.ndarray, top: np.ndarray,
                alpha) -> np.ndarray:
    """Blend two RGBA frames with an alpha mask (scalar or array)."""
    if isinstance(alpha, (int, float)):
        alpha = float(alpha)
        return base * (1 - alpha) + top * alpha
    if base.shape != top.shape or base.shape != alpha.shape:
        return top
    return (base * (1 - alpha) + top * alpha).astype(np.uint8)


# ===========================================================================
# Effects browser (comprehensive)
# ===========================================================================

EFFECTS_BROWSER: Dict[str, List[str]] = {
    "Transform": [
        "Transform", "Transform 3D", "Corner Pin", "Fit to Comp Width",
        "Fit to Comp Height", "Fit to Comp", "Rescale", "Scale",
        "Auto-orient", "Motion Sketch", "Streamline", "Smooth",
    ],
    "Color Correction": [
        "Exposure", "Brightness & Contrast", "Levels", "Curves",
        "Color Balance", "Hue & Saturation", "Vibrance",
        "CC Color Corrector", "Color Curves", "Color Lookup (3D LUT)",
        "Photo Filter", "Tint", "Color Temperature", "Color Warper",
        "HSL Secondary", "Color Boost", "Color Space Transform",
        "RGB Curves", "Whites", "Blacks", "Midtones",
    ],
    "Blur & Sharpen": [
        "Gaussian Blur", "Circular Blur", "Directional Blur", "Radial Blur",
        "Motion Blur", "Camera Lens Blur", "Box Blur", "Sharpen",
        "Unsharp Mask", "CC Vector Blur", "Camera Blur",
        "Bilateral Blur", "Depth Blur", "Fast Blur", "Compound Blur",
        "Var Blur", "Blur Map", "Using Depth Map",
    ],
    "Keying": [
        "Ultra Key", "Keylight", "Color Key", "Color Difference Key",
        "Extract", "Linear Key", "Non Red Key", "Pro Key",
        "Luma Key", "Remume Matte", "Simple Choker",
        "Shift Channels", "Multiply Matte", "Add Matte",
    ],
    "Distortion": [
        "Lens Distortion", "Spherize", "Twirl", "Wave", "Puppet Pin",
        "Puppet Starch", "Liquify", "Reshape", "Posterize Time", "CC Glass",
        "Puppet Warp", "Warp Stabilizer", "Reshade", "Offset",
        "CC Cylinder", "CC Sphere", "CC Tube", "Mirror",
        "CC Grid", "CC Page Turn", "Bas Relief",
    ],
    "Stylize": [
        "Drop Shadow", "Inner Shadow", "Outer Glow", "Inner Glow",
        "Bevel & Emboss", "Satin", "Gradient Overlay", "Pattern Overlay",
        "Stroke", "CC Scatterize", "Chromatic Aberration",
        "Emboss", "Find Edges", "Glow", "Halo",
        "Sharpen More", "Sunburst", "Texturize", "Cell Pattern",
        "Circle Star", "Color Halftone", "Mezzotint", "Particle",
        "Circle Ramp", "Gradient", "Ramp",
    ],
    "Generate": [
        "Fractal Noise", "Turbulent Noise", "CC Sphere", "CC Cylinder",
        "CC Cone", "CC Plastic", "CC Light Burst", "CC Block Load",
        "CC Light Sweep", "CC Grid", "CC Page Turn", "Checkerboard",
        "Circle", "Ellipse", "Line", "Noise",
        "Radial Gradient", "Solid Color", "Test Pattern",
        "Rainfall", "Speed", "Audio Waveform",
    ],
    "Utility": [
        "Fill", "Set Matte", "Roughen Edges", "Simple Choker",
        "CC Composite", "Compound Arithmetic", "Set Channels",
        "Add", "Subtract", "Multiply", "Divide", "Maximum",
        "Minimum", "Difference", "Exclusion", "Overlays",
        "Levels (Mono)", "Match Color", "Photo Filter",
        "Posterize", "Channel Mixer", "Extract Channel",
        "Merge", "Compound Arithmetic", "Blend",
    ],
    "Stabilization": [
        "Warp Stabilizer", "Adaptive Motion Tracker", "3D Camera Tracker",
        "Mocha AE", "Point Tracker", "Motion Tracking",
        "Planar Tracker", "Stabilize Motion",
    ],
    "Distortion (Lens)": [
        "Lens Distortion", "Lens Correction", "Lens Blur",
        "Chromatic Aberration", "Vignette", "Photo Filter",
        "CC Lens", "CC Radial Fast Blur", "CC Radial Blur",
    ],
    "Noise & Grain": [
        "Noise", "Fractal Noise", "Turbulent Noise", "CC Scatterize",
        "Noise & Grain", "Add Grain", "Film Grain",
        "Noise RGB", "Noise Alpha", "Noise HLS",
    ],
    "Time": [
        "Time Remapping", "Timewarp", "Posterize Time", "Echo",
        "Frame Blending", "Pixel Motion Blur", "CC Wide Time",
        "Time Difference", "Time Hide Away", "Write-on",
        "CC Wide Time", "CC Time Blend",
    ],
}


# ===========================================================================
# Transition manager
# ===========================================================================

class System8TransitionEngine:
    """Manages transitions on timeline clips."""

    def __init__(self):
        self.transitions: Dict[int, Dict] = {}  # transition_id → data

    def get_all_transitions(self) -> List[Dict]:
        return [{"name": name, **defn} for name, defn in TRANSITION_DEFS.items()]

    def get_transition(self, name: str) -> Optional[Dict]:
        return TRANSITION_DEFS.get(name)

    def apply_transition_to_frames(self, frame_a: np.ndarray,
                                    frame_b: np.ndarray,
                                    transition_name: str, progress: float):
        """Apply transition and return blended frame."""
        return apply_transition(frame_a, frame_b, transition_name,
                                progress)

    def create_transition(self, clip_a_id: int, clip_b_id: int,
                          transition_name: str, duration: float = 1.0,
                          position: float = 0.5) -> Dict:
        """Create a transition between two clips."""
        tid = len(self.transitions) + 1
        self.transitions[tid] = {
            "id": tid,
            "clip_a_id": clip_a_id,
            "clip_b_id": clip_b_id,
            "name": transition_name,
            "duration": duration,
            "position": position,  # 0 = start of clip A, 1 = end
            "enabled": True,
        }
        return self.transitions[tid]

    def remove_transition(self, tid: int) -> bool:
        if tid in self.transitions:
            del self.transitions[tid]
            return True
        return False

    def update_transition(self, tid: int, params: Dict) -> bool:
        if tid not in self.transitions:
            return False
        self.transitions[tid].update(params)
        return True

    def get_clip_transitions(self, clip_id: int) -> List[Dict]:
        return [
            t for t in self.transitions.values()
            if t["clip_a_id"] == clip_id or t["clip_b_id"] == clip_id
        ]

    def toggle_transition(self, tid: int, enabled: bool) -> bool:
        if tid not in self.transitions:
            return False
        self.transitions[tid]["enabled"] = enabled
        return True

    def clear(self) -> None:
        self.transitions.clear()


# ===========================================================================
# Global instances
# ===========================================================================

_transition_engine: Optional[System8TransitionEngine] = None


def get_transition_engine() -> System8TransitionEngine:
    global _transition_engine
    if _transition_engine is None:
        _transition_engine = System8TransitionEngine()
    return _transition_engine


# ===========================================================================
# Tests
# ===========================================================================

def run_tests():
    t = System8TransitionEngine()
    print(f"Transitions defined: {len(TRANSITION_DEFS)}")
    for name in TRANSITION_DEFS:
        print(f"  - {name}")

    # Apply cross-dissolve
    import numpy as np
    fa = np.full((100, 100, 4), [255, 0, 0, 255], dtype=np.uint8)
    fb = np.full((100, 100, 4), [0, 0, 255, 255], dtype=np.uint8)

    out_0 = apply_transition(fa, fb, "Cross Dissolve", 0.0)
    assert np.all(out_0[..., :3] == [255, 0, 0]), "progress 0 should be all A"
    print("PASS: cross dissolve progress 0 = A")

    out_05 = apply_transition(fa, fb, "Cross Dissolve", 0.5)
    r, g, b = out_05[50, 50, :3].astype(np.int64)
    assert abs(r - 128) < 10 and abs(g - 0) < 10 and abs(b - 128) < 10
    print("PASS: cross dissolve progress 0.5 = ~halfway")

    out_1 = apply_transition(fa, fb, "Cross Dissolve", 1.0)
    assert np.all(out_1[..., :3] == [0, 0, 255]), "progress 1 should be all B"
    print("PASS: cross dissolve progress 1 = B")

    # Dip to black
    out_dip = apply_transition(fa, fb, "Dip to Black", 0.5)
    assert np.all(out_dip[..., :3] == [0, 0, 0]), "dip to black at midpoint = black"
    print("PASS: dip to black at midpoint = black")

    # Wipe left
    out_wipe = apply_transition(fa, fb, "Wipe Left", 0.5)
    # Left half should be A (red), right half B (blue)
    left_half = out_wipe[:, :50, :3]
    right_half = out_wipe[:, 50:, :3]
    assert np.all(left_half == [255, 0, 0]), "left half = red"
    assert np.all(right_half == [0, 0, 255]), "right half = blue"
    print("PASS: wipe left at 0.5 = left half A, right half B")

    # Wipe right
    out_wr = apply_transition(fa, fb, "Wipe Right", 0.5)
    left_half = out_wr[:, :50, :3]
    right_half = out_wr[:, 50:, :3]
    assert np.all(left_half == [0, 0, 255]), "wipe right: left half = blue"
    assert np.all(right_half == [255, 0, 0]), "wipe right: right half = red"
    print("PASS: wipe right at 0.5 = left half B, right half A")

    # Radial wipe
    out_rw = apply_transition(fa, fb, "Radial Wipe", 0.5)
    corner = out_rw[10, 10, :3]
    center = out_rw[50, 50, :3]
    # Center should be A (red) at p=0.5 for radial wipe from center
    assert abs(center[0] - 255) < 20
    print("PASS: radial wipe at 0.5 = center shows A")

    # Iris in
    out_iris = apply_transition(fa, fb, "Iris In", 0.5)
    corner = out_iris[10, 10, :3]
    center = out_iris[50, 50, :3]
    assert np.all(corner == [0, 0, 255]), "iris in: corner = B"
    print("PASS: iris in at 0.5 = corner shows B")

    # Transition CRUD
    t1 = t.create_transition(1, 2, "Cross Dissolve", duration=1.0)
    assert t1["name"] == "Cross Dissolve"
    assert t1["duration"] == 1.0
    assert len(t.get_clip_transitions(1)) == 1
    assert len(t.get_clip_transitions(2)) == 1

    t.update_transition(t1["id"], {"duration": 2.0})
    assert t.transitions[t1["id"]]["duration"] == 2.0

    t.toggle_transition(t1["id"], False)
    assert t.transitions[t1["id"]]["enabled"] is False

    t.toggle_transition(t1["id"], True)
    t.remove_transition(t1["id"])
    assert len(t.get_clip_transitions(1)) == 0
    print("PASS: transition CRUD OK")

    # Effects browser
    all_effects = []
    for cat, effects in EFFECTS_BROWSER.items():
        print(f"  {cat}: {len(effects)} effects")
        all_effects.extend(effects)
    print(f"Total effects in browser: {len(all_effects)}")

    assert len(all_effects) > 100, f"Expected >100 effects, got {len(all_effects)}"
    print(f"PASS: effects browser has {len(all_effects)} effects")

    print("\n===== System 8 Transitions: ALL TESTS PASSED =====")


if __name__ == "__main__":
    run_tests()
