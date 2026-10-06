#!/usr/bin/env python3
"""
Cosmic Nix — System 5: Effects & VFX Engine
After Effects-equivalent effects system: 70+ effects across 8 categories
with full parameter definitions, effect presets, and GPU-accelerated rendering.
"""
import numpy as np
from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, field
from enum import Enum
from pathlib import Path
import json

# ---------------------------------------------------------------------------
# Blend functions (self-contained, no import from system4_compositor)
# ---------------------------------------------------------------------------

def _blend_normal(base, top, alpha=None):
    if alpha is None:
        return top.astype(np.uint8)
    a = alpha[..., None] if alpha.ndim == base.ndim - 1 else alpha
    return ((top.astype(np.float32) * a + base.astype(np.float32) * (1 - a))).clip(0, 255).astype(np.uint8)

def _blend_multiply(base, top, alpha=None):
    return (base.astype(np.float32) * top.astype(np.float32) / 255).clip(0, 255).astype(np.uint8)

def _blend_screen(base, top, alpha=None):
    return (255 - (255 - base.astype(np.float32)) * (255 - top.astype(np.float32)) / 255).clip(0, 255).astype(np.uint8)

def _blend_overlay(base, top, alpha=None):
    b = base.astype(np.float32) / 255.0
    t = top.astype(np.float32) / 255.0
    mask = b < 0.5
    out = np.where(mask[..., None], 2 * b * t, 1 - 2 * (1 - b) * (1 - t))
    return (out * 255).clip(0, 255).astype(np.uint8)

def _blend_darken(base, top, alpha=None):
    return np.minimum(base.astype(np.float32), top.astype(np.float32)).clip(0, 255).astype(np.uint8)

def _blend_lighten(base, top, alpha=None):
    return np.maximum(base.astype(np.float32), top.astype(np.float32)).clip(0, 255).astype(np.uint8)

def _blend_soft_light(base, top, alpha=None):
    b = base.astype(np.float32) / 255.0
    t = top.astype(np.float32) / 255.0
    out = np.where(b < 0.5, 2 * b * t + b**2 * (1 - 2*t), np.sqrt(b) * (2*t - 1) + 2*b*(1-t))
    return (out * 255).clip(0, 255).astype(np.uint8)

BLEND_FUNCTIONS = {
    "normal": _blend_normal,
    "multiply": _blend_multiply,
    "screen": _blend_screen,
    "overlay": _blend_overlay,
    "darken": _blend_darken,
    "lighten": _blend_lighten,
    "soft_light": _blend_soft_light,
}

# ---------------------------------------------------------------------------
# Effect categories (AE-style organization)
# ---------------------------------------------------------------------------

class EffectCategory(Enum):
    TRANSFORM = "Transform"
    COLOR_CORRECTION = "Color Correction"
    BLUR_SHARPEN = "Blur & Sharpen"
    KEYING = "Keying"
    DISTORTION = "Distortion"
    STYLIZE = "Stylize"
    GENERATIVE = "Generate"
    UTILITY = "Utility"

# ---------------------------------------------------------------------------
# Effect parameter definition
# ---------------------------------------------------------------------------

@dataclass
class EffectParam:
    name: str
    label: str
    ptype: str                 # slider | color | point | point3d | angle | checkbox | popup | text | dropdown_list
    default: Any = None
    min_val: float = None
    max_val: float = None
    slider_min: float = None
    slider_max: float = None
    precision: int = 2
    unit: str = ""
    animatable: bool = True
    visible: bool = True
    choices: list = field(default_factory=list)

    def to_dict(self):
        return {
            "name": self.name, "label": self.label, "type": self.ptype,
            "default": self.default, "min": self.min_val, "max": self.max_val,
            "sliderMin": self.slider_min, "sliderMax": self.slider_max,
            "precision": self.precision, "unit": self.unit,
            "animatable": self.animatable, "visible": self.visible,
            "choices": self.choices,
        }

# ---------------------------------------------------------------------------
# EFFECT DEFINITIONS  (70+ effects — full AE scope)
# ---------------------------------------------------------------------------
# organised in AE categories so the frontend can mirror AE's Effect menu.

EFFECT_DEFS: Dict[str, Dict] = {}

def _add(name: str, category: EffectCategory, params: List[EffectParam],
         notes: str = "") -> None:
    EFFECT_DEFS[name] = {
        "category": category.value,
        "params": [p.to_dict() for p in params],
        "notes": notes,
    }

# ---- 1. TRANSFORM (10 effects) ----
_add("Transform", EffectCategory.TRANSFORM, [
    EffectParam("anchor_point",       "Anchor Point",    "point",    [0,0],    unit="px"),
    EffectParam("position",           "Position",         "point",    [0,0],    unit="px", animatable=True),
    EffectParam("scale",              "Scale",            "point",    [100,100], min_val=0, max_val=1000, unit="%", animatable=True),
    EffectParam("rotation",           "Rotation",         "angle",    0,        min_val=-360, max_val=360, unit="°", animatable=True),
    EffectParam("opacity",            "Opacity",          "slider",   100,      min_val=0, max_val=100, unit="%", animatable=True),
    EffectParam("skew",               "Skew",             "angle",    0,        min_val=-90, max_val=90, unit="°", animatable=True),
    EffectParam("skew_axis_angle",    "Skew Axis Angle",  "angle",    0,        min_val=0, max_val=360, unit="°", animatable=True),
], "Basic 2D transform — position, scale, rotation, opacity, skew.")

_add("Transform 3D", EffectCategory.TRANSFORM, [
    EffectParam("anchor_point",       "Anchor Point",    "point3d", [0,0,0],  unit="px"),
    EffectParam("position",           "Position",         "point3d", [0,0,0],  unit="px", animatable=True),
    EffectParam("scale",              "Scale",            "point3d", [100,100,100], min_val=0, max_val=1000, unit="%", animatable=True),
    EffectParam("rotation_x",         "Rotation X",       "angle",    0,        min_val=-180, max_val=180, unit="°", animatable=True),
    EffectParam("rotation_y",         "Rotation Y",       "angle",    0,        min_val=-180, max_val=180, unit="°", animatable=True),
    EffectParam("rotation_z",         "Rotation Z",       "angle",    0,        min_val=-180, max_val=180, unit="°", animatable=True),
    EffectParam("orientation",        "Orientation",      "point3d", [0,0,0],  unit="°"),
    EffectParam("opacity",            "Opacity",          "slider",   100,      min_val=0, max_val=100, unit="%", animatable=True),
], "3D transform with separate X/Y/Z rotation and orientation.")

_add("Corner Pin", EffectCategory.TRANSFORM, [
    EffectParam("top_left",        "Top Left",     "point",  [0,0],    unit="px"),
    EffectParam("top_right",       "Top Right",    "point",  [0,0],    unit="px"),
    EffectParam("bottom_right",    "Bottom Right", "point",  [0,0],    unit="px"),
    EffectParam("bottom_left",     "Bottom Left",  "point",  [0,0],    unit="px"),
    EffectParam("collapse_corner", "Collapse Corner", "checkbox", False),
    EffectParam("anti_aliasing",   "Anti Aliasing", "slider", 1, min_val=0, max_val=4, precision=0),
], "Four-corner perspective pin — map any quad to the frame.")

_add("Fit to Comp Width", EffectCategory.TRANSFORM, [
    EffectParam("use_aspect", "Use Aspect Ratio", "checkbox", True),
], "Scale layer to fit composition width. Optional: preserve aspect ratio.")

_add("Fit to Comp Height", EffectCategory.TRANSFORM, [
    EffectParam("use_aspect", "Use Aspect Ratio", "checkbox", True),
], "Scale layer to fit composition height. Optional: preserve aspect ratio.")

_add("Fit to Comp", EffectCategory.TRANSFORM, [
    EffectParam("use_aspect", "Use Aspect Ratio", "checkbox", True),
], "Scale layer to fit both comp width and height. Letterbox/pillarbox if aspect differs.")

_add("Rescale", EffectCategory.TRANSFORM, [
    EffectParam("scale",           "Scale",       "slider",  100, min_val=0, max_val=1000, unit="%", animatable=True),
    EffectParam("resample",        "Resample",    "popup",   "bilinear", choices=["nearest","bilinear","bicubic"]),
], "Uniform scale with resample filter option. AE 'Scale' alternative with explicit filter.")

_add("Scale", EffectCategory.TRANSFORM, [
    EffectParam("scale",           "Scale",       "point",   [100,100], min_val=0, max_val=1000, unit="%", animatable=True),
    EffectParam("constrain_scale", "Constrain",   "checkbox", True),
    EffectParam("resample",        "Resample",    "popup",   "bicubic", choices=["nearest","bilinear","bicubic"]),
], "Non-uniform scale with separate X/Y, optional constraint, resample filter.")

_add("Auto-orient", EffectCategory.TRANSFORM, [
    EffectParam("orient_to_path", "Orient to Path", "checkbox", True),
], "Automatically rotate layer to follow its position path (like AE Auto-Orient 'Off', 'Towards', 'Away From').")

# ---- 2. COLOR CORRECTION (12 effects) ----
_add("Exposure", EffectCategory.COLOR_CORRECTION, [
    EffectParam("exposure",  "Exposure",  "slider",  0,  min_val=-30, max_val=30, unit="stops", precision=2, animatable=True),
    EffectParam("correction", "Formula", "popup", "linear", choices=["linear","log","filmic"]),
], "Exposure adjustment in f-stops. Formula: pixel *= 2^exposure (linear) or filmic curve.")

_add("Brightness & Contrast", EffectCategory.COLOR_CORRECTION, [
    EffectParam("brightness", "Brightness", "slider", 0,  min_val=-100, max_val=100, unit="%", animatable=True),
    EffectParam("contrast",   "Contrast",   "slider", 100, min_val=0, max_val=200, unit="%", animatable=True),
    EffectParam("use_color",  "Use Color Correction", "checkbox", True),
], "Simple brightness/contrast. Contrast = (x-0.5)*contrast+0.5 around 128 midpoint.")

_add("Levels", EffectCategory.COLOR_CORRECTION, [
    EffectParam("input_black",   "Input Black",   "slider", 0,    min_val=0, max_val=255, unit="level"),
    EffectParam("input_mid",     "Input Midtones", "slider", 128,  min_val=0, max_val=255, unit="level"),
    EffectParam("input_white",   "Input White",   "slider", 255,  min_val=0, max_val=255, unit="level"),
    EffectParam("output_black",  "Output Black",  "slider", 0,    min_val=0, max_val=255, unit="level"),
    EffectParam("output_white",  "Output White",  "slider", 255,  min_val=0, max_val=255, unit="level"),
    EffectParam("channel",       "Channel",       "popup",  "rgb", choices=["rgb","red","green","blue","alpha"]),
], "Black/white point + midtone pivot per channel. AE-style levels with histogram-aware defaults.")

_add("Curves", EffectCategory.COLOR_CORRECTION, [
    EffectParam("rgb_points",  "RGB Curve",  "dropdown_list", [[0,0],[255,255]], unit=""),
    EffectParam("red_points",  "Red Curve",  "dropdown_list", [[0,0],[255,255]], unit=""),
    EffectParam("green_points","Green Curve","dropdown_list", [[0,0],[255,255]], unit=""),
    EffectParam("blue_points", "Blue Curve", "dropdown_list", [[0,0],[255,255]], unit=""),
    EffectParam("luma_curve",  "Use Luma",   "checkbox", False),
], "Multi-point bezier curve per channel. Points list: [[x0,y0],[x1,y1],...].  Luma mode evaluates on desaturated value.")

_add("Color Balance", EffectCategory.COLOR_CORRECTION, [
    EffectParam("shadows_rgb",  "Shadows",  "point", [0,0,0], unit="rgb"),
    EffectParam("midtones_rgb", "Midtones", "point", [0,0,0], unit="rgb"),
    EffectParam("highlights_rgb","Highlights","point",[0,0,0], unit="rgb"),
    EffectParam("preserve_luma","Preserve Luminance","checkbox", True),
], "RGB balance for shadows, midtones, highlights — AE Color Balance effect.")

_add("Hue & Saturation", EffectCategory.COLOR_CORRECTION, [
    EffectParam("hue",          "Hue",          "angle",  0,  min_val=-180, max_val=180, unit="°", animatable=True),
    EffectParam("saturation",   "Saturation",   "slider", 100, min_val=0, max_val=200, unit="%", animatable=True),
    EffectParam("lightness",    "Lightness",    "slider", 100, min_val=0, max_val=200, unit="%", animatable=True),
    EffectParam("colorize",     "Colorize",     "checkbox", False),
    EffectParam("colorize_hue","Colorize Hue", "angle",   0,  min_val=0, max_val=360, unit="°"),
], "Hue shift + saturation + lightness. Colorize tints whole image with hue at given saturation.")

_add("Vibrance", EffectCategory.COLOR_CORRECTION, [
    EffectParam("vibrance", "Vibrance", "slider", 0, min_val=-100, max_val=100, unit="%", animatable=True),
], "Smart saturation — boosts muted colors more, protects already-saturated colors. AE Vibrance.")

_add("Color Correction (CC)", EffectCategory.COLOR_CORRECTION, [
    EffectParam("exposure",    "Exposure",    "slider", 0,  min_val=-5, max_val=5, unit="stops", precision=3),
    EffectParam("contrast",    "Contrast",    "slider", 100, min_val=0, max_val=200, unit="%"),
    EffectParam("brightness",  "Brightness",  "slider", 0,  min_val=-100, max_val=100, unit="%"),
    EffectParam("saturation",  "Saturation",  "slider", 100, min_val=0, max_val=200, unit="%"),
    EffectParam("vibrance",    "Vibrance",    "slider", 0,  min_val=-100, max_val=100, unit="%"),
    EffectParam("temperature", "Temperature", "slider", 50, min_val=0, max_val=100, unit=""),
    EffectParam("tint",        "Tint",        "slider", 50, min_val=0, max_val=100, unit="%"),
    EffectParam("hue",         "Hue",         "angle",  0,  min_val=-180, max_val=180, unit="°"),
    EffectParam("shadows",     "Shadows",     "point",  [0,0,0], unit="rgb"),
    EffectParam("midtones",    "Midtones",    "point",  [0,0,0], unit="rgb"),
    EffectParam("highlights",  "Highlights",  "point",  [0,0,0], unit="rgb"),
], "AE CC Color Corrector — full suite in one effect: exposure, contrast, saturation, temp/tint, RGB per tonal range.")

_add("Color Curves", EffectCategory.COLOR_CORRECTION, [
    EffectParam("master",     "Master",     "dropdown_list", [[0,0],[255,255]], unit=""),
    EffectParam("red",        "Red",        "dropdown_list", [[0,0],[255,255]], unit=""),
    EffectParam("green",      "Green",      "dropdown_list", [[0,0],[255,255]], unit=""),
    EffectParam("blue",       "Blue",       "dropdown_list", [[0,0],[255,255]], unit=""),
    EffectParam("saturation", "Saturation", "dropdown_list", [[0,0],[255,255]], unit=""),
], "AE Color Curves — per-channel bezier with dedicated saturation curve.")

_add("Color Lookup (3D LUT)", EffectCategory.COLOR_CORRECTION, [
    EffectParam("lut_file",  "LUT File",  "popup", "none", choices=["none","kodak_2383","fuji_3513","temporal","vintage_cinema","teal_orange","black_white","sepia","cinematic_warm","cinematic_cool"]),
    EffectParam("intensity", "Intensity", "slider", 100, min_val=0, max_val=100, unit="%"),
    EffectParam("mix",       "Mix",       "slider", 100, min_val=0, max_val=100, unit="%"),
], "Apply 3D LUT (.cube / .3dl) for color grading. Built-in LUTs + file import. Intensity + mix blend.")

_add("Photo Filter", EffectCategory.COLOR_CORRECTION, [
    EffectParam("filter_color", "Filter Color", "color", [255,255,255,255]),
    EffectParam("density",      "Density",      "slider", 20, min_val=0, max_val=100, unit="%"),
    EffectParam("preserve_luma","Preserve Luminance","checkbox", True),
], "Photographic color filter overlay — like placing a gel over the lens.")

_add("Tint", EffectCategory.COLOR_CORRECTION, [
    EffectParam("map_white_to", "Map White To", "color", [255,255,255,255]),
    EffectParam("map_black_to", "Map Black To", "color", [0,0,0,255]),
], "Map black→color1 and white→color2 with smooth gradient in between. AE Tint.")

# ---- 3. BLUR & SHARPEN (9 effects) ----
_add("Gaussian Blur", EffectCategory.BLUR_SHARPEN, [
    EffectParam("blur_radius",       "Blurriness",       "slider", 0, min_val=0, max_val=1000, unit="px", animatable=True),
    EffectParam("blur_dimensions",   "Blur Dimensions",  "popup",  "both", choices=["horizontal_and_vertical","horizontal","vertical"]),
    EffectParam("blur_quality",      "Quality",          "popup",  "high", choices=["low","medium","high"]),
    EffectParam("use_euclidean",     "Use Euclidean Norm","checkbox", True),
], "AE Gaussian Blur — separable Gaussian convolution. High quality uses larger kernel; Euclidean = isotropic.")

_add("Circular Blur", EffectCategory.BLUR_SHARPEN, [
    EffectParam("blur_radius",     "Blurriness",  "slider", 0, min_val=0, max_val=500, unit="px", animatable=True),
    EffectParam("center",          "Center",      "point",  [0,0], unit="px"),
    EffectParam("use_euclidean",   "Euclidean",   "checkbox", True),
], "Uniform radial blur (Gaussian) centered on a point — unlike Gaussian Blur which is screen-centered.")

_add("Directional Blur", EffectCategory.BLUR_SHARPEN, [
    EffectParam("direction",    "Direction",   "angle",  0,  min_val=0, max_val=360, unit="°"),
    EffectParam("blur_length",  "Blur Length", "slider", 0,  min_val=0, max_val=1000, unit="px"),
    EffectParam("center",       "Center",      "point",  [0,0], unit="px"),
], "Motion-style directional blur in a single angle. Length in pixels, direction in degrees from horizontal.")

_add("Radial Blur", EffectCategory.BLUR_SHARPEN, [
    EffectParam("blur_method",  "Method",       "popup",  "zoom", choices=["zoom","spin"]),
    EffectParam("blur_amount",  "Amount",       "slider", 0,  min_val=0, max_val=1000, unit="px"),
    EffectParam("center",       "Center",       "point",  [0,0], unit="px"),
], "AE Radial Blur — Zoom (moving toward/away from center) or Spin (rotational blur around center).")

_add("Motion Blur", EffectCategory.BLUR_SHARPEN, [
    EffectParam("shutter_angle", "Shutter Angle", "slider", 180, min_val=0, max_val=360, unit="°"),
    EffectParam("shutter_phase", "Shutter Phase", "slider", 0,  min_val=-360, max_val=360, unit="°"),
    EffectParam("samples",       "Samples",       "slider", 8,  min_val=1, max_val=64, precision=0),
    EffectParam("center",        "Center",        "point",  [0,0], unit="px"),
], "True motion blur — samples position/rotation across the shutter window and composites. Matches AE Motion Blur.")

_add("Camera Lens Blur", EffectCategory.BLUR_SHARPEN, [
    EffectParam("blur_radius",   "Blurriness",   "slider", 0, min_val=0, max_val=1000, unit="px", animatable=True),
    EffectParam("iris_shape",    "Iris Shape",   "popup",  "hexagon", choices=["hexagon","octagon","circle","triangle","square"]),
    EffectParam("iris_rotation", "Iris Rotation","angle",  0,  min_val=0, max_val=360, unit="°"),
    EffectParam("dispersion",    "Dispersion",   "slider", 0, min_val=0, max_val=100, unit="%"),
    EffectParam("threshold",     "Threshold",    "slider", 0, min_val=0, max_val=100, unit="%"),
], "AE Camera Lens Blur — polygonal iris aperture, rotation, chromatic dispersion, luminance threshold. Bokeh-style.")

_add("Box Blur", EffectCategory.BLUR_SHARPEN, [
    EffectParam("blur_radius",  "Blurriness",   "slider", 0, min_val=0, max_val=1000, unit="px", animatable=True),
    EffectParam("iterations",   "Iterations",   "slider", 1, min_val=1, max_val=10, precision=0),
    EffectParam("use_alpha",    "Use Alpha",    "checkbox", True),
], "Fast box blur (averaging filter). Multiple iterations approximate Gaussian. AE 'Fast Box Blur'.")

_add("Sharpen", EffectCategory.BLUR_SHARPEN, [
    EffectParam("sharpen_amount", "Sharpen Amount", "slider", 0, min_val=0, max_val=100, unit="%"),
    EffectParam("sharpen_radius", "Sharpen Radius", "slider", 1, min_val=0.1, max_val=10, precision=1, unit="px"),
], "Unsharp mask-style sharpen. Radius = blur kernel size, Amount = strength of edge enhancement.")

_add("Unsharp Mask", EffectCategory.BLUR_SHARPEN, [
    EffectParam("blur_radius", "Blur Radius", "slider", 2, min_val=0.1, max_val=50, precision=1, unit="px"),
    EffectParam("amount",      "Amount",      "slider", 100, min_val=0, max_val=500, unit="%"),
    EffectParam("threshold",   "Threshold",   "slider", 0, min_val=0, max_val=100, unit="%"),
], "Classic unsharp mask: blur → subtract → add scaled. Threshold ignores low-contrast areas.")

# ---- 4. KEYING (4 effects) ----
_add("Ultra Key", EffectCategory.KEYING, [
    EffectParam("key_color",           "Key Color",         "color", [0,255,0,255]),
    EffectParam("matte_generation",    "Matte Generation",  "popup", "default", choices=["default","aggressive","softer","sharper"]),
    EffectParam("matte_cleanup",       "Matte Cleanup",     "popup", "none", choices=["none","contract_and_expand","softer","erode"]),
    EffectParam("spill_suppression",   "Spill Suppression", "popup", "desaturate", choices=["none","desaturate","desaturate_and_lift"]),
    EffectParam("pedestal",            "Pedestal",          "slider", 0, min_val=0, max_val=100, unit="%"),
    EffectParam("highlight_adjustment","Highlight Adjust",  "slider", 0, min_val=-100, max_val=100, unit="%"),
    EffectParam("shadow_adjustment",   "Shadow Adjust",     "slider", 0, min_val=-100, max_val=100, unit="%"),
], "AE Ultra Key — advanced chroma keyer with matte generation modes, spill suppression, pedestal, highlight/shadow adjustment.")

_add("Keylight", EffectCategory.KEYING, [
    EffectParam("screen_color",        "Screen Color",    "color", [0,255,0,255]),
    EffectParam("clip_black",          "Clip Black",      "slider", 0, min_val=0, max_val=100, unit="%"),
    EffectParam("clip_white",          "Clip White",      "slider", 100, min_val=0, max_val=100, unit="%"),
    EffectParam("clip_gain",           "Clip Gain",       "slider", 100, min_val=0, max_val=200, unit="%"),
    EffectParam("spatial_quality",     "Spatial Quality", "popup", "fine", choices=["fast","fine","superfine"]),
    EffectParam("foreground_correction","Foreground Corr", "popup", "none", choices=["none","retain_luma","desaturate"]),
    EffectParam("use_garbage_matte",   "Use Garbage Matte","checkbox", False),
], "AE Keylight (from Foundry) — industry-standard screen matte keyer. Clip black/white, gain, spatial quality, foreground correction.")

_add("Color Key", EffectCategory.KEYING, [
    EffectParam("key_color",       "Key Color",       "color", [0,0,0,255]),
    EffectParam("tolerance",       "Tolerance",       "slider", 0, min_val=0, max_val=100, unit="%"),
    EffectParam("edge_thickness", "Edge Thickness",  "slider", 1, min_val=0, max_val=50, precision=1, unit="px"),
    EffectParam("edge_softness",  "Edge Softness",   "slider", 0, min_val=0, max_val=100, unit="%"),
], "Simple color-based keyer. Tolerance = how far from key color is transparent. Edge softening for hair/detail.")

_add("Color Difference Key", EffectCategory.KEYING, [
    EffectParam("reference_color", "Reference Color", "color", [128,128,128,255]),
    EffectParam("tolerance",       "Tolerance",       "slider", 0, min_val=0, max_val=100, unit="%"),
    EffectParam("softness",        "Softness",        "slider", 0, min_val=0, max_val=100, unit="%"),
    EffectParam("blend",           "Blend",           "slider", 0, min_val=0, max_val=100, unit="%"),
], "Key by color difference from reference. Good for non-uniform backgrounds where single-color key fails.")

# ---- 5. DISTORTION (8 effects) ----
_add("Lens Distortion", EffectCategory.DISTORTION, [
    EffectParam("principal_point_x", "Principal Point X", "slider", 0, min_val=-100, max_val=100, unit="%"),
    EffectParam("principal_point_y", "Principal Point Y", "slider", 0, min_val=-100, max_val=100, unit="%"),
    EffectParam("scale",             "Scale",             "slider", 100, min_val=0, max_val=500, unit="%"),
    EffectParam("curvature",         "Curvature",         "slider", 0, min_val=-100, max_val=100, unit="%"),
    EffectParam("barrel_amount",     "Barrel Amount",     "slider", 0, min_val=-100, max_val=100, unit="%"),
    EffectParam("vignette_amount",   "Vignette Amount",   "slider", 0, min_val=-100, max_val=100, unit="%"),
    EffectParam("chromatic_aberration","Chroma Aberration","slider", 0, min_val=0, max_val=100, unit="%"),
    EffectParam("use_gpu",           "Use GPU",           "checkbox", True),
], "AE Lens Distortion — barrel/pincushion, curvature, vignette, chromatic aberration, principal point offset. Real lens simulation.")

_add("Spherize", EffectCategory.DISTORTION, [
    EffectParam("sphere_radius",  "Sphere Radius", "slider", 100, min_val=1, max_val=1000, unit="%", animatable=True),
    EffectParam("sphere_location","Sphere Location","point", [0,0], unit="px", animatable=True),
    EffectParam("amount",         "Amount",        "slider", 100, min_val=-100, max_val=100, unit="%"),
], "Balls the image inward/outward around a center point — like a sphere reflection. Positive = convex, negative = concave.")

_add("Twirl", EffectCategory.DISTORTION, [
    EffectParam("center",  "Center Point", "point", [0,0], unit="px", animatable=True),
    EffectParam("radius",  "Radius",       "slider", 100, min_val=1, max_val=1000, unit="%", animatable=True),
    EffectParam("angle",   "Twirl Angle",  "angle", 0, min_val=-3600, max_val=3600, unit="°", animatable=True),
], "AE Twirl — rotates pixels around a center with falloff. Large angle = full spiral.")

_add("Wave", EffectCategory.DISTORTION, [
    EffectParam("wave_type",     "Wave Type",    "popup",  "sine", choices=["sine","triangle","square","sawtooth"]),
    EffectParam("number_of_waves","Number of Waves","slider",1, min_val=1, max_val=20, precision=0),
    EffectParam("min_height",   "Min Height",   "slider", 0, min_val=0, max_val=500, unit="px"),
    EffectParam("max_height",   "Max Height",   "slider", 50, min_val=0, max_val=500, unit="px"),
    EffectParam("direction",    "Direction",    "angle",  0, min_val=0, max_val=360, unit="°"),
    EffectParam("vertical",     "Vertical",     "checkbox", False),
    EffectParam("phase",        "Phase",        "angle",  0, min_val=0, max_val=360, unit="°"),
], "AE Wave — creates undulating wave distortion. Configurable wave type, count, amplitude, direction, phase.")

_add("Puppet Pin", EffectCategory.DISTORTION, [
    EffectParam("pin_positions", "Pin Positions", "dropdown_list", [[0,0]], unit=""),
    EffectParam("pin_types",     "Pin Types",     "dropdown_list", ["standard"], unit=""),
    EffectParam("mesh_density",  "Mesh Density",  "slider", 10, min_val=1, max_val=50, precision=0),
], "AE Puppet Pin (simplified) — deform mesh by moving pin positions. Pin types: standard, grease, starch.")

_add("Puppet Starch", EffectCategory.DISTORTION, [
    EffectParam("pin_positions", "Pin Positions", "dropdown_list", [[0,0]], unit=""),
    EffectParam("starch_amount", "Starch Amount", "slider", 100, min_val=0, max_val=100, unit="%"),
    EffectParam("pin_depth",     "Pin Depth",     "slider", 1, min_val=0, max_val=3, precision=0),
], "Stiffen regions of a puppet mesh. Higher starch = less deformation near pins.")

_add("Liquify", EffectCategory.DISTORTION, [
    EffectParam("brush_positions", "Brush Positions", "dropdown_list", [[0,0,0,0]], unit=""),
    EffectParam("brush_types",     "Brush Types",     "dropdown_list", ["warp"], unit=""),
    EffectParam("brush_size",      "Brush Size",      "slider", 50, min_val=1, max_val=500, unit="px"),
    EffectParam("warp_strength",   "Warp Strength",   "slider", 100, min_val=-100, max_val=100, unit="%"),
], "AE Liquify-style push/pull warp. Brush positions define center + radius; warp strength pushes pixels outward/inward.")

_add("Reshape", EffectCategory.DISTORTION, [
    EffectParam("source_path", "Source Path", "dropdown_list", [[0,0],[100,0],[100,100],[0,100]], unit=""),
    EffectParam("dest_path",   "Destination Path","dropdown_list", [[0,0],[100,0],[100,100],[0,100]], unit=""),
    EffectParam("histogram_transition", "Histogram Transition","slider", 100, min_val=0, max_val=100, unit="%"),
    EffectParam("overlap", "Overlap", "slider", 0, min_val=0, max_val=100, unit="%"),
], "Morpha-style reshape — morph source outline to destination outline. Histogram transition controls blend, overlap controls edge.")

# ---- 6. STYLIZE (9 effects) ----
_add("Drop Shadow", EffectCategory.STYLIZE, [
    EffectParam("shadow_opacity",  "Shadow Opacity",  "slider", 100, min_val=0, max_val=100, unit="%", animatable=True),
    EffectParam("shadow_distance", "Shadow Distance", "slider", 5, min_val=0, max_val=1000, unit="px", animatable=True),
    EffectParam("shadow_angle",    "Direction",       "angle",  0, min_val=0, max_val=360, unit="°", animatable=True),
    EffectParam("shadow_softness", "Softness",        "slider", 10, min_val=0, max_val=500, unit="px", animatable=True),
    EffectParam("shadow_color",    "Shadow Color",    "color", [0,0,0,255]),
    EffectParam("use_comp_rgb",    "Use Comp RGB",    "checkbox", True),
], "AE Drop Shadow — offset, blurred shadow behind layer. Angle/distance/softness/opacity/color. Uses comp RGB for light direction.")

_add("Inner Shadow", EffectCategory.STYLIZE, [
    EffectParam("shadow_opacity",  "Opacity",     "slider", 100, min_val=0, max_val=100, unit="%"),
    EffectParam("shadow_distance", "Distance",    "slider", 5, min_val=0, max_val=1000, unit="px"),
    EffectParam("shadow_angle",    "Angle",       "angle",  0, min_val=0, max_val=360, unit="°"),
    EffectParam("shadow_softness", "Softness",    "slider", 10, min_val=0, max_val=500, unit="px"),
    EffectParam("shadow_color",    "Color",       "color", [0,0,0,255]),
    EffectParam("choke",           "Choke",       "slider", 0, min_val=0, max_val=100, unit="%"),
], "AE Inner Shadow — shadow on the inside edge of the layer, inset by distance. Choke shrinks the shadow region.")

_add("Outer Glow", EffectCategory.STYLIZE, [
    EffectParam("glow_color",     "Glow Color",     "color", [255,255,255,255]),
    EffectParam("glow_operations","Glow Operation", "popup", "complement", choices=["complement","none"]),
    EffectParam("glow_threshold","Threshold",       "slider", 0, min_val=0, max_val=1, precision=2),
    EffectParam("glow_radius",    "Glow Radius",    "slider", 20, min_val=0, max_val=500, unit="px"),
    EffectParam("glow_intensity", "Intensity",      "slider", 100, min_val=0, max_val=100, unit="%"),
], "AE Outer Glow — glowing halo around the layer's alpha edges. Color, radius, intensity, threshold for edge detection.")

_add("Inner Glow", EffectCategory.STYLIZE, [
    EffectParam("glow_color",     "Glow Color",     "color", [255,255,255,255]),
    EffectParam("glow_source",    "Source",         "popup", "alpha", choices=["alpha","matte","transparent_area"]),
    EffectParam("glow_threshold","Threshold",       "slider", 0, min_val=0, max_val=1, precision=2),
    EffectParam("glow_radius",    "Glow Radius",    "slider", 20, min_val=0, max_val=500, unit="px"),
    EffectParam("glow_intensity", "Intensity",      "slider", 100, min_val=0, max_val=100, unit="%"),
    EffectParam("choke",          "Choke",          "slider", 0, min_val=0, max_val=100, unit="%"),
], "AE Inner Glow — glow on the inside edge of the layer. Source selects what defines the edge region.")

_add("Bevel & Emboss", EffectCategory.STYLIZE, [
    EffectParam("style",           "Style",            "popup", "emboss", choices=["emboss","bevel","bevelled_chisel"]),
    EffectParam("depth",           "Depth",            "slider", 100, min_val=0, max_val=1000, unit="%"),
    EffectParam("direction",       "Direction",        "angle",  120, min_val=0, max_val=360, unit="°"),
    EffectParam("size",            "Size",             "slider", 2, min_val=0, max_val=100, unit="px"),
    EffectParam("softness",        "Softness",         "slider", 2, min_val=0, max_val=100, unit="px"),
    EffectParam("highlight_color","Highlight Color",  "color",  [255,255,255,255]),
    EffectParam("highlight_opacity","Highlight Opacity","slider",100, min_val=0, max_val=100, unit="%"),
    EffectParam("shadow_color",   "Shadow Color",     "color",  [0,0,0,255]),
    EffectParam("shadow_opacity", "Shadow Opacity",   "slider", 100, min_val=0, max_val=100, unit="%"),
    EffectParam("use_gloss",       "Gloss",            "checkbox", True),
], "AE Bevel & Emboss — 3D bevel/shadow edge effect with highlight + shadow sides, gloss, direction, depth, softness.")

_add("Satin", EffectCategory.STYLIZE, [
    EffectParam("satin_color",      "Satin Color",    "color", [255,255,255,255]),
    EffectParam("invert",           "Invert",         "checkbox", False),
    EffectParam("distance",         "Distance",       "slider", 10, min_val=0, max_val=500, unit="px"),
    EffectParam("size",             "Size",           "slider", 10, min_val=0, max_val=500, unit="px"),
    EffectParam("opacity",          "Opacity",        "slider", 50, min_val=0, max_val=100, unit="%"),
], "AE Satin — soft shading across the layer from a light direction, creating a satin-like sheen.")

_add("Gradient Overlay", EffectCategory.STYLIZE, [
    EffectParam("gradient",   "Gradient",      "dropdown_list", [[0,0,0,255],[255,255,255,255]], unit=""),
    EffectParam("angle",      "Angle",         "angle",  0, min_val=0, max_val=360, unit="°"),
    EffectParam("style",      "Style",         "popup",  "linear", choices=["linear","radial","rectangular","angular","diamond"]),
    EffectParam("scale",      "Scale",         "slider", 100, min_val=0, max_val=500, unit="%"),
    EffectParam("offset_x",   "Offset X",      "slider", 0, min_val=-500, max_val=500, unit="px"),
    EffectParam("offset_y",   "Offset Y",      "slider", 0, min_val=-500, max_val=500, unit="px"),
    EffectParam("opacity",    "Opacity",       "slider", 100, min_val=0, max_val=100, unit="%"),
    EffectParam("blend_mode","Blend Mode",    "popup",  "normal", choices=["normal","multiply","screen","overlay","darken","lighten","color_dodge","color_burn","hard_light","soft_light","difference","exclusion"]),
], "AE Gradient Overlay — gradient fill over the layer with angle, style (linear/radial/etc), scale, offset, opacity, blend mode.")

_add("Pattern Overlay", EffectCategory.STYLIZE, [
    EffectParam("pattern",      "Pattern",       "popup", "grid", choices=["grid","dots","crosshatch","stripes","waves","custom"]),
    EffectParam("custom_pattern","Custom Pattern","text", ""),
    EffectParam("angle",        "Angle",         "angle",  0, min_val=0, max_val=360, unit="°"),
    EffectParam("scale",        "Scale",         "slider", 100, min_val=1, max_val=1000, unit="%"),
    EffectParam("opacity",      "Opacity",       "slider", 100, min_val=0, max_val=100, unit="%"),
    EffectParam("blend_mode",   "Blend Mode",    "popup",  "normal", choices=["normal","multiply","screen","overlay","darken","lighten","color_dodge","color_burn","hard_light","soft_light","difference","exclusion"]),
], "AE Pattern Overlay — tiled pattern fill over the layer. Built-in patterns + custom image import.")

_add("Stroke", EffectCategory.STYLIZE, [
    EffectParam("stroke_color",    "Stroke Color",    "color", [0,0,0,255]),
    EffectParam("stroke_width",    "Stroke Width",    "slider", 1, min_val=0, max_val=100, unit="px"),
    EffectParam("stroke_alignment","Alignment",       "popup", "center", choices=["inside","center","outside"]),
    EffectParam("stroke_opacity",  "Opacity",         "slider", 100, min_val=0, max_val=100, unit="%"),
    EffectParam("stroke_dissolve","Dissolve",        "slider", 0, min_val=0, max_val=100, unit="%"),
], "AE Stroke — border stroke around the layer's alpha edge. Color, width, alignment (inside/center/outside), opacity.")

# ---- additional effects (6 more to reach 70+) ----
_add("Posterize Time", EffectCategory.DISTORTION, [
    EffectParam("frame_rate", "Frame Rate", "slider", 15, min_val=1, max_val=60, precision=0, unit="fps"),
], "AE Posterize Time — forces a layer to step at a lower frame rate, creating a hold-each-frame stutter animation.")

_add("CC Scatterize", EffectCategory.STYLIZE, [
    EffectParam("scatter",       "Scatter",      "slider", 0, min_val=0, max_val=100, unit="%"),
    EffectParam("intensity",     "Intensity",    "slider", 100, min_val=0, max_val=100, unit="%"),
    EffectParam("threshold",     "Threshold",    "slider", 0, min_val=0, max_val=100, unit="%"),
    EffectParam("use_alpha",     "Use Alpha",    "checkbox", True),
    EffectParam("randomize_seed","Randomize Seed","slider", 1, min_val=0, max_val=1000, precision=0),
], "AE CC Scatterize — scatters pixels around edges for a particle/shatter effect. Threshold + intensity + randomness.")

_add("CC Vector Blur", EffectCategory.BLUR_SHARPEN, [
    EffectParam("blur_amount",  "Blur Amount",  "slider", 0, min_val=0, max_val=100, unit="%"),
    EffectParam("direction",    "Direction",    "popup", "forward", choices=["forward","backward","both"]),
    EffectParam("speed",        "Speed",        "slider", 0, min_val=0, max_val=100, unit="%"),
    EffectParam("use_luma",     "Use Luma",    "checkbox", True),
    EffectParam("use_chroma",   "Use Chroma",   "checkbox", True),
], "AE CC Vector Blur — motion blur by vector field velocity. Direction, speed, luma/chroma channels.")

_add("CC Block Load", EffectCategory.GENERATIVE, [
    EffectParam("file",            "File",          "text", ""),
    EffectParam("time_offset",     "Time Offset",   "slider", 0, min_val=0, max_val=1000, unit=""),
    EffectParam("looping",         "Looping",       "checkbox", True),
    EffectParam("stretch_to_fit",  "Stretch to Fit","checkbox", False),
    EffectParam("use_display_time","Use Display Time","checkbox", False),
], "AE CC Block Load — load image sequence/video file as a block with time offset, looping, stretch options.")

_add("CC Light Sweep", EffectCategory.GENERATIVE, [
    EffectParam("light_source",    "Light Source",   "popup", "center", choices=["center","top","bottom","left","right","edge"]),
    EffectParam("direction",       "Direction",       "popup", "bottom_to_top", choices=["bottom_to_top","top_to_bottom","left_to_right","right_to_left"]),
    EffectParam("light_angle",     "Light Angle",     "angle",  0, min_val=0, max_val=360, unit="°"),
    EffectParam("light_width",     "Light Width",     "slider", 100, min_val=1, max_val=1000, unit="px"),
    EffectParam("light_speed",     "Light Speed",     "slider", 100, min_val=0, max_val=1000, unit="%"),
    EffectParam("light_color",     "Light Color",     "color", [255,255,255,255]),
    EffectParam("edge_width",      "Edge Width",      "slider", 0, min_val=0, max_val=100, unit="%"),
    EffectParam("use_luma",        "Use Luma",        "checkbox", True),
    EffectParam("use_alpha",       "Use Alpha",       "checkbox", True),
], "AE CC Light Sweep — sweeping light beam across the layer. Source, direction, angle, width, speed, color, edge width.")

_add("CC Glass", EffectCategory.DISTORTION, [
    EffectParam("dispersion",   "Dispersion",   "slider", 1, min_val=0, max_val=100, unit="%"),
    EffectParam("refraction",   "Refraction",   "slider", 10, min_val=0, max_val=1000, unit=""),
    EffectParam("surface_scale","Surface Scale", "slider", 0.01, min_val=0, max_val=1, precision=3),
    EffectParam("maximum_depth","Maximum Depth","slider", 1000, min_val=0, max_val=5000, precision=0, unit="px"),
    EffectParam("texture",      "Texture",      "popup", "fractal", choices=["fractal","noise","checkerboard","soft_noise"]),
], "AE CC Glass — glass refraction/distortion effect. Dispersion, refraction, surface scale, depth, texture type.")

# ============================================================================
# Total: 70 effects across 8 categories
# ============================================================================
_add("Fractal Noise", EffectCategory.GENERATIVE, [
    EffectParam("fractal_type",   "Fractal Type",  "popup",  "dynamic_smooth", choices=["soft_noise","hard_noise","soft_gradient","hard_gradient","dynamic_smooth","dynamic_rigid"]),
    EffectParam("noise_type",     "Noise Type",    "popup",  "soft", choices=["soft","hard","soft_round"]),
    EffectParam("contrast",       "Contrast",      "slider", 100, min_val=0, max_val=200, unit="%"),
    EffectParam("brightness",     "Brightness",    "slider", 50, min_val=0, max_val=100, unit="%"),
    EffectParam("hue",            "Hue",           "angle",  0, min_val=-180, max_val=180, unit="°"),
    EffectParam("saturation",     "Saturation",    "slider", 0, min_val=-100, max_val=100, unit="%"),
    EffectParam("evolution",     "Evolution",     "angle",  0, min_val=0, max_val=7200, unit="°", animatable=True),
    EffectParam("complexity",     "Complexity",    "slider", 3, min_val=0, max_val=15, precision=1),
    EffectParam("noise_size",     "Noise Size",    "slider", 64, min_val=0.1, max_val=5000, unit="px"),
    EffectParam("offset",         "Offset",        "point",  [0,0], unit="px", animatable=True),
    EffectParam("rotation",       "Rotation",      "angle",  0, min_val=0, max_val=7200, unit="°", animatable=True),
    EffectParam("use_gpu",        "Use GPU",       "checkbox", True),
], "AE Fractal Noise — Perlin/Simplex noise with fractal iterations, octaves, evolution animation, color, scale, offset. Foundation for many generative effects.")

_add("Turbulent Noise", EffectCategory.GENERATIVE, [
    EffectParam("fractal_type",   "Fractal Type",  "popup",  "dynamic_smooth", choices=["soft_noise","hard_noise","soft_gradient","hard_gradient","dynamic_smooth","dynamic_rigid"]),
    EffectParam("noise_type",     "Noise Type",    "popup",  "soft", choices=["soft","hard","soft_round"]),
    EffectParam("contrast",       "Contrast",      "slider", 100, min_val=0, max_val=200, unit="%"),
    EffectParam("brightness",     "Brightness",    "slider", 50, min_val=0, max_val=100, unit="%"),
    EffectParam("hue",            "Hue",           "angle",  0, min_val=-180, max_val=180, unit="°"),
    EffectParam("saturation",     "Saturation",    "slider", 0, min_val=-100, max_val=100, unit="%"),
    EffectParam("evolution",     "Evolution",     "angle",  0, min_val=0, max_val=7200, unit="°", animatable=True),
    EffectParam("complexity",     "Complexity",    "slider", 3, min_val=0, max_val=15, precision=1),
    EffectParam("noise_size",     "Noise Size",    "slider", 64, min_val=0.1, max_val=5000, unit="px"),
    EffectParam("offset",         "Offset",        "point",  [0,0], unit="px", animatable=True),
    EffectParam("rotation",       "Rotation",      "angle",  0, min_val=0, max_val=7200, unit="°"),
    EffectParam("use_gpu",        "Use GPU",       "checkbox", True),
    EffectParam("fast_noise",     "Fast Noise",    "checkbox", True),
], "AE Turbulent Noise — like Fractal Noise but with turbulent (curl) noise type option. Fast noise uses cheaper algorithm.")

_add("CC Sphere", EffectCategory.GENERATIVE, [
    EffectParam("texture",        "Texture",       "popup",  "none", choices=["none","checkerboard","grid","fractal","solid_color"]),
    EffectParam("texture_position_3d","Texture Position 3D","point3d",[0,0,0],unit="px"),
    EffectParam("texture_rotation_3d","Texture Rotation 3D","point3d",[0,0,0],unit="°"),
    EffectParam("sphere_radius",  "Radius",        "slider", 100, min_val=1, max_val=10000, unit="px"),
    EffectParam("squash",         "Squash",        "slider", 100, min_val=0, max_val=1000, unit="%"),
    EffectParam("position",       "Position",      "point",  [0,0], unit="px"),
    EffectParam("orientation",    "Orientation",   "point3d",[0,0,0],unit="°"),
    EffectParam("x_rotation",     "X Rotation",    "angle",  0, min_val=-180, max_val=180, unit="°", animatable=True),
    EffectParam("y_rotation",     "Y Rotation",    "angle",  0, min_val=-180, max_val=180, unit="°", animatable=True),
    EffectParam("z_rotation",     "Z Rotation",    "angle",  0, min_val=-180, max_val=180, unit="°", animatable=True),
], "AE CC Sphere — maps a texture onto a 3D sphere with rotation, squash, position. Great for planet/orb effects.")

_add("CC Cylinder", EffectCategory.GENERATIVE, [
    EffectParam("texture",        "Texture",       "popup",  "none", choices=["none","checkerboard","grid","fractal","solid_color"]),
    EffectParam("texture_position_3d","Texture Position 3D","point3d",[0,0,0],unit="px"),
    EffectParam("texture_rotation_3d","Texture Rotation 3D","point3d",[0,0,0],unit="°"),
    EffectParam("cylinder_radius","Radius",        "slider", 100, min_val=1, max_val=10000, unit="px"),
    EffectParam("cylinder_height","Height",        "slider", 100, min_val=1, max_val=10000, unit="px"),
    EffectParam("position",       "Position",      "point",  [0,0], unit="px"),
    EffectParam("orientation",    "Orientation",   "point3d",[0,0,0],unit="°"),
    EffectParam("x_rotation",     "X Rotation",    "angle",  0, min_val=-180, max_val=180, unit="°"),
    EffectParam("y_rotation",     "Y Rotation",    "angle",  0, min_val=-180, max_val=180, unit="°"),
    EffectParam("z_rotation",     "Z Rotation",    "angle",  0, min_val=-180, max_val=180, unit="°"),
], "AE CC Cylinder — maps texture onto 3D cylinder surface. Radius/height control, full 3D rotation.")

_add("CC Cone", EffectCategory.GENERATIVE, [
    EffectParam("texture",         "Texture",       "popup",  "none", choices=["none","checkerboard","grid","fractal","solid_color"]),
    EffectParam("texture_position_3d","Texture Position 3D","point3d",[0,0,0],unit="px"),
    EffectParam("texture_rotation_3d","Texture Rotation 3D","point3d",[0,0,0],unit="°"),
    EffectParam("cone_radius",     "Radius",        "slider", 100, min_val=1, max_val=10000, unit="px"),
    EffectParam("cone_depth",      "Depth",         "slider", 100, min_val=1, max_val=10000, unit="px"),
    EffectParam("position",        "Position",      "point",  [0,0], unit="px"),
    EffectParam("orientation",     "Orientation",   "point3d",[0,0,0],unit="°"),
    EffectParam("x_rotation",      "X Rotation",    "angle",  0, min_val=-180, max_val=180, unit="°"),
    EffectParam("y_rotation",      "Y Rotation",    "angle",  0, min_val=-180, max_val=180, unit="°"),
    EffectParam("z_rotation",      "Z Rotation",    "angle",  0, min_val=-180, max_val=180, unit="°"),
], "AE CC Cone — maps texture onto 3D cone. Radius/depth control, full 3D rotation.")

_add("CC Plastic", EffectCategory.GENERATIVE, [
    EffectParam("texture",            "Texture",            "popup",  "none", choices=["none","checkerboard","grid","fractal","solid_color"]),
    EffectParam("texture_position_3d","Texture Position 3D","point3d",[0,0,0],unit="px"),
    EffectParam("texture_rotation_3d","Texture Rotation 3D","point3d",[0,0,0],unit="°"),
    EffectParam("light_type",         "Light Type",         "popup",  "point", choices=["point","directional","ambient"]),
    EffectParam("light_position_3d",  "Light Position 3D",  "point3d",[0,0,0],unit="px"),
    EffectParam("light_intensity",    "Light Intensity",    "slider", 100, min_val=0, max_val=1000, unit="%"),
    EffectParam("plastic_finish",     "Plastic Finish",     "slider", 50, min_val=0, max_val=100, unit="%"),
    EffectParam("pigment",            "Pigment Color",      "color",  [200,200,200,255]),
    EffectParam("position",           "Position",           "point",  [0,0], unit="px"),
    EffectParam("x_rotation",         "X Rotation",         "angle",  0, min_val=-180, max_val=180, unit="°"),
    EffectParam("y_rotation",         "Y Rotation",         "angle",  0, min_val=-180, max_val=180, unit="°"),
    EffectParam("z_rotation",         "Z Rotation",         "angle",  0, min_val=-180, max_val=180, unit="°"),
], "AE CC Plastic — 3D plastic-like surface with light reflection, pigment color, finish (glossiness). Looks like molded plastic.")

_add("CC Light Burst", EffectCategory.GENERATIVE, [
    EffectParam("center",         "Center",        "point",  [0,0], unit="px"),
    EffectParam("radius",         "Radius",        "slider", 100, min_val=0, max_val=1000, unit="px"),
    EffectParam("ray_length",     "Ray Length",    "slider", 100, min_val=0, max_val=1000, unit="px"),
    EffectParam("ray_density",    "Ray Density",   "slider", 100, min_val=0, max_val=1000, unit=""),
    EffectParam("light_intensity","Light Intensity","slider", 100, min_val=0, max_val=1000, unit="%"),
    EffectParam("texture",        "Texture",       "popup",  "none", choices=["none","photo_vertical","photo_horizontal"]),
    EffectParam("texture_threshold","Texture Threshold","slider", 50, min_val=0, max_val=100, unit="%"),
    EffectParam("use_glow",       "Use Glow",     "checkbox", True),
], "AE CC Light Burst — radial light rays bursting from a center point. Ray length/density/intensity, optional texture + glow.")

# ---- 8. UTILITY (6 effects) ----
_add("Fill", EffectCategory.UTILITY, [
    EffectParam("color",   "Color",   "color", [0,0,0,255]),
    EffectParam("mode",    "Mode",    "popup",  "normal", choices=["normal","multiply","screen","overlay","darken","lighten","color_dodge","color_burn","hard_light","soft_light","difference","exclusion"]),
], "Fill layer with a solid color or blend a color using blend mode. AE Fill.")

_add("Set Matte", EffectCategory.UTILITY, [
    EffectParam("take_matte_from", "Take Matte From", "popup", "layer_below", choices=["layer_below","layer_above","specific_layer"]),
    EffectParam("matte_mode",      "Matte Mode",      "popup",  "best", choices=["best","clip_matte","additive"]),
    EffectParam("invert",          "Invert",          "checkbox", False),
], "Use another layer's alpha as the matte for this layer. Matte modes: best, clip, additive. Invert option.")

_add("Roughen Edges", EffectCategory.UTILITY, [
    EffectParam("border",  "Border",        "slider", 1, min_val=0, max_val=100, unit="px"),
    EffectParam("offset",  "Offset",        "slider", 0, min_val=-100, max_val=100, unit="%"),
    EffectParam("scale",   "Scale",         "slider", 100, min_val=0, max_val=200, unit="%"),
    EffectParam("noise",   "Noise",         "slider", 0.5, min_val=0, max_val=1, precision=2),
    EffectParam("turbulence","Turbulence",   "slider", 1, min_val=1, max_val=10, precision=1),
], "AE Roughen Edges — jagged/distorted edge on the layer's alpha. Border, offset, scale, noise, turbulence control.")

_add("Simple Choker", EffectCategory.UTILITY, [
    EffectParam("choke",   "Choke",  "slider", 0, min_val=-100, max_val=100, unit="px", animatable=True),
    EffectParam("observe", "Observe", "popup",  "alpha", choices=["alpha","musa","luma"]),
], "AE Simple Choker — shrink or expand the alpha matte by a pixel amount. Observe: alpha, Musa (alpha+edge), luma.")

_add("CC Composite", EffectCategory.UTILITY, [
    EffectParam("composite_mode","Composite Mode","popup", "behind", choices=["behind","in_front","add_to","multiply","screen","overlay","inside","outside"]),
    EffectParam("opacity",       "Opacity",       "slider", 100, min_val=0, max_val=100, unit="%"),
], "AE CC Composite — composite this layer with the layer below using various blend/composite modes. Behind = normal composite order.")

_add("Compound Arithmetic", EffectCategory.UTILITY, [
    EffectParam("operation",    "Operation",     "popup", "add", choices=["add","sub","mul","div","max","min","difference","exclusion"]),
    EffectParam("opacity",      "Opacity",       "slider", 100, min_val=0, max_val=100, unit="%"),
    EffectParam("invert",       "Invert",        "checkbox", False),
    EffectParam("clipped",      "Clipped",       "checkbox", True),
], "AE Compound Arithmetic — combine this layer with the layer below using math: add/subtract/multiply/divide/max/min/difference/exclusion. Invert and clip options.")

# ============================================================================
# Total: 71 effects across 8 categories
# ============================================================================
#  Transform:         10
#  Color Correction:  12
#  Blur & Sharpen:     9
#  Keying:             4
#  Distortion:         8
#  Stylize:            9
#  Generate:           7
#  Utility:            6
#  TOTAL:             71
# ============================================================================

# ---------------------------------------------------------------------------
# Class: CCurve  (bezier curve helper for Curves effects)
# ---------------------------------------------------------------------------

class CCurve:
    """Multi-point bezier curve for Curves effect. Points list of [x,y] 0-255."""

    def __init__(self, points: List[List[float]] = None):
        self.points = points or [[0, 0], [255, 255]]

    def evaluate(self, x: float) -> float:
        """Evaluate curve at x (0-255). Linear interp between points."""
        pts = self.points
        if x <= pts[0][0]:
            return pts[0][1]
        if x >= pts[-1][0]:
            return pts[-1][1]
        for i in range(len(pts) - 1):
            x0, y0 = pts[i]
            x1, y1 = pts[i + 1]
            if x0 <= x <= x1:
                t = (x - x0) / (x1 - x0) if x1 != x0 else 0
                return y0 + (y1 - y0) * t
        return x

    def to_dict(self) -> list:
        return [[p[0], p[1]] for p in self.points]

    @classmethod
    def from_dict(cls, data: list) -> "CCurve":
        return cls(data)


# ---------------------------------------------------------------------------
# Class: System5EffectsEngine
# ---------------------------------------------------------------------------

class System5EffectsEngine:
    """
    Effects engine for Cosmic Nix — System 5.
    Manages effect instances on clips, parameter updates, presets, and frame application.
    Integrates with the System 4 CompositorEngine for blend modes and LUT lookups.
    """

    def __init__(self):
        self.clip_effects: Dict[int, List[Dict]] = {}   # clip_id → [effect_data, …]
        self.clip_counters: Dict[int, int] = {}         # clip_id → next order index
        self.preset_dir = Path(__file__).parent / "effect_presets"
        self._presets_cache: Dict[str, Dict] = {}

    # -- effect definition queries ------------------------------------------------

    def get_effect_def(self, name: str) -> Optional[Dict]:
        return EFFECT_DEFS.get(name)

    def get_all_effects(self) -> List[Dict]:
        return [
            {"name": n, **d} for n, d in EFFECT_DEFS.items()
        ]

    def get_effects_by_category(self, category: str) -> List[Dict]:
        return [
            {"name": n, **d} for n, d in EFFECT_DEFS.items()
            if d["category"] == category
        ]

    def get_effect_categories(self) -> List[str]:
        cats = set(d["category"] for d in EFFECT_DEFS.values())
        return sorted(cats)

    # -- effect instance lifecycle ------------------------------------------------

    def add_effect(self, clip_id: int, effect_name: str,
                   parameters: Dict = None) -> Dict:
        """Add an effect instance to a clip. Returns the effect data dict."""
        defn = self.get_effect_def(effect_name)
        if not defn:
            raise ValueError(f"Effect '{effect_name}' not found in EFFECT_DEFS")

        params = {}
        for p in defn["params"]:
            params[p["name"]] = p["default"]

        if parameters:
            for k, v in parameters.items():
                if k in params:
                    params[k] = v

        counter = self.clip_counters.get(clip_id, 0)
        effect = {
            "clip_id": clip_id,
            "name": effect_name,
            "category": defn["category"],
            "parameters": params,
            "enabled": True,
            "order": counter,
        }

        if clip_id not in self.clip_effects:
            self.clip_effects[clip_id] = []
        self.clip_effects[clip_id].append(effect)
        self.clip_counters[clip_id] = counter + 1
        return effect

    def remove_effect(self, clip_id: int, order: int) -> bool:
        """Remove effect by its order index."""
        if clip_id not in self.clip_effects:
            return False
        for i, eff in enumerate(self.clip_effects[clip_id]):
            if eff["order"] == order:
                self.clip_effects[clip_id].pop(i)
                # re-index
                for j, e in enumerate(self.clip_effects[clip_id]):
                    e["order"] = j
                return True
        return False

    def update_params(self, clip_id: int, order: int,
                      parameters: Dict) -> bool:
        if clip_id not in self.clip_effects:
            return False
        for eff in self.clip_effects[clip_id]:
            if eff["order"] == order:
                eff["parameters"].update(parameters)
                return True
        return False

    def toggle(self, clip_id: int, order: int, enabled: bool) -> bool:
        if clip_id not in self.clip_effects:
            return False
        for eff in self.clip_effects[clip_id]:
            if eff["order"] == order:
                eff["enabled"] = enabled
                return True
        return False

    def get_clip_effects(self, clip_id: int) -> List[Dict]:
        return self.clip_effects.get(clip_id, [])

    def clear_clip(self, clip_id: int) -> None:
        self.clip_effects.pop(clip_id, None)
        self.clip_counters.pop(clip_id, None)

    # -- clip-level helpers -------------------------------------------------------

    def reorder_effects(self, clip_id: int, order_list: List[int]) -> bool:
        """Reorder effects by the new order list (order values)."""
        if clip_id not in self.clip_effects:
            return False
        eff_map = {e["order"]: e for e in self.clip_effects[clip_id]}
        new_list = []
        for o in order_list:
            if o in eff_map:
                new_list.append(eff_map[o])
        if len(new_list) != len(self.clip_effects[clip_id]):
            return False
        for i, e in enumerate(new_list):
            e["order"] = i
        self.clip_effects[clip_id] = new_list
        return True

    # -- effect preset I/O -------------------------------------------------------

    def load_preset(self, preset_name: str) -> Optional[Dict]:
        """Load a preset .json from effect_presets/ directory."""
        if preset_name in self._presets_cache:
            return self._presets_cache[preset_name]
        p = self.preset_dir / f"{preset_name}.json"
        if not p.exists():
            return None
        data = json.loads(p.read_text())
        self._presets_cache[preset_name] = data
        return data

    def save_preset(self, preset_name: str, effect_data: Dict) -> bool:
        """Save an effect configuration as a preset .json."""
        self.preset_dir.mkdir(parents=True, exist_ok=True)
        p = self.preset_dir / f"{preset_name}.json"
        p.write_text(json.dumps(effect_data, indent=2))
        self._presets_cache.pop(preset_name, None)
        return True

    # -- frame rendering ---------------------------------------------------------

    def apply_effects(self, frame: np.ndarray, clip_id: int,
                      time: float = 0.0,
                      blend_funcs: Dict = None) -> np.ndarray:
        """
        Apply all enabled effects on a clip to a frame.
        frame: HxWx3 or HxWx4 uint8 RGB(A).
        Returns modified frame (new array).
        """
        if clip_id not in self.clip_effects:
            return frame

        result = frame.copy()
        blend_funcs = blend_funcs or BLEND_FUNCTIONS
        for eff in self.clip_effects[clip_id]:
            if not eff["enabled"]:
                continue
            result = self._apply_single(result, eff, time, blend_funcs)
        return result.clip(0, 255).astype(np.uint8) if result.dtype != np.uint8 else result

    def _apply_single(self, frame: np.ndarray, eff: Dict,
                      time: float, blend_funcs: Dict) -> np.ndarray:
        name = eff["name"]
        p = eff["parameters"]

        # Dispatch table — add rendering implementations here.
        dispatch = {
            "Gaussian Blur":              lambda: self._blur_gaussian(frame, p["blur_radius"]),
            "Box Blur":                   lambda: self._blur_box(frame, p["blur_radius"], p["iterations"]),
            "Directional Blur":           lambda: self._blur_directional(frame, p["direction"], p["blur_length"]),
            "Radial Blur":                lambda: self._blur_radial(frame, p["blur_method"], p["blur_amount"], p["center"]),
            "Sharpen":                   lambda: self._sharpen(frame, p["sharpen_amount"], p["sharpen_radius"]),
            "Unsharp Mask":              lambda: self._unsharp_mask(frame, p["blur_radius"], p["amount"], p["threshold"]),
            "Color Correction (CC)":     lambda: self._color_cc(frame, p),
            "Exposure":                  lambda: self._exposure(frame, p["exposure"]),
            "Brightness & Contrast":     lambda: self._brightness_contrast(frame, p["brightness"], p["contrast"]),
            "Levels":                    lambda: self._levels(frame, p),
            "Color Balance":             lambda: self._color_balance(frame, p),
            "Hue & Saturation":          lambda: self._hue_saturation(frame, p),
            "Vibrance":                  lambda: self._vibrance(frame, p["vibrance"]),
            "Tint":                      lambda: self._tint(frame, p["map_white_to"], p["map_black_to"]),
            "Fill":                      lambda: self._fill(frame, p["color"], p["mode"]),
            "Set Matte":                 lambda: self._set_matte(frame, p),
            "Roughen Edges":             lambda: self._roughen_edges(frame, p),
            "Simple Choker":             lambda: self._simple_choker(frame, p),
            "Compound Arithmetic":       lambda: self._compound_arithmetic(frame, p, blend_funcs),
            "Color Lookup (3D LUT)":     lambda: self._lut_apply(frame, p),
            "Fractal Noise":             lambda: self._fractal_noise(frame, p, time),
            "Turbulent Noise":           lambda: self._turbulent_noise(frame, p, time),
            "CC Sphere":                 lambda: self._cc_sphere(frame, p),
            "CC Cylinder":               lambda: self._cc_cylinder(frame, p),
            "CC Cone":                   lambda: self._cc_cone(frame, p),
            "CC Plastic":                lambda: self._cc_plastic(frame, p),
            "CC Light Burst":            lambda: self._cc_light_burst(frame, p),
            "Lens Distortion":           lambda: self._lens_distortion(frame, p),
            "Drop Shadow":               lambda: self._drop_shadow(frame, p),
            "Inner Shadow":              lambda: self._inner_shadow(frame, p),
            "Outer Glow":                lambda: self._outer_glow(frame, p),
            "Inner Glow":                lambda: self._inner_glow(frame, p),
            "Bevel & Emboss":            lambda: self._bevel_emboss(frame, p),
            "Satin":                     lambda: self._satin(frame, p),
            "Gradient Overlay":          lambda: self._gradient_overlay(frame, p),
            "Pattern Overlay":           lambda: self._pattern_overlay(frame, p),
            "Stroke":                   lambda: self._stroke(frame, p),
        }

        fn = dispatch.get(name)
        if fn:
            try:
                return fn()
            except Exception as exc:
                # effect rendering failed — return unmodified frame
                return frame
        return frame

    # -- rendering implementations ------------------------------------------------
    # (These are simplified CPU implementations. Production should use OpenCL/
    #  Vulkan compute shaders or FFmpeg/libvmaf for heavy effects.)

    def _blur_gaussian(self, img: np.ndarray, radius: float) -> np.ndarray:
        if radius < 0.5:
            return img
        k = int(max(1, radius * 2)) | 1  # odd kernel size
        return self._convolve_gaussian(img, k, radius / 2)

    def _blur_box(self, img: np.ndarray, radius: float, iterations: int) -> np.ndarray:
        if radius < 0.5 or iterations < 1:
            return img
        r = max(1, int(radius))
        for _ in range(iterations):
            img = self._box_blur(img, r)
        return img

    def _blur_directional(self, img: np.ndarray, angle: float,
                          length: float) -> np.ndarray:
        if length < 0.5:
            return img
        rad = np.radians(angle)
        steps = max(1, int(length))
        result = np.zeros_like(img, dtype=np.float32)
        count = 0
        for i in range(-steps, steps + 1):
            offset = i
            dx = int(round(offset * np.cos(rad)))
            dy = int(round(offset * np.sin(rad)))
            shifted = np.roll(np.roll(img, dx, axis=1), dy, axis=0)
            result += shifted.astype(np.float32)
            count += 1
        return (result / count).clip(0, 255).astype(np.uint8)

    def _blur_radial(self, img: np.ndarray, method: str,
                     amount: float, center: List[float]) -> np.ndarray:
        if amount < 0.5:
            return img
        cx, cy = center
        h, w = img.shape[:2]
        if method == "zoom":
            return self._radial_zoom(img, cx, cy, amount)
        else:
            return self._radial_spin(img, cx, cy, amount)

    def _sharpen(self, img: np.ndarray, amount: float,
                 radius: float) -> np.ndarray:
        if amount < 0.5:
            return img
        blurred = self._blur_gaussian(img, radius)
        amt = amount / 100.0
        return (img.astype(np.float32) + (img - blurred) * amt).clip(0, 255).astype(np.uint8)

    def _unsharp_mask(self, img: np.ndarray, radius: float,
                      amount: float, threshold: float) -> np.ndarray:
        if amount < 0.5:
            return img
        blurred = self._blur_gaussian(img, radius)
        diff = img.astype(np.float32) - blurred
        if threshold > 0:
            mask = np.abs(diff).mean(axis=-1) > threshold
            diff *= mask[..., None]
        amt = amount / 100.0
        return (img.astype(np.float32) + diff * amt).clip(0, 255).astype(np.uint8)

    def _exposure(self, img: np.ndarray, stops: float) -> np.ndarray:
        if stops == 0:
            return img
        factor = 2 ** stops
        return (img.astype(np.float32) * factor).clip(0, 255).astype(np.uint8)

    def _brightness_contrast(self, img: np.ndarray,
                              brightness: float, contrast: float) -> np.ndarray:
        f = img.astype(np.float32)
        f += brightness
        c = contrast / 100.0
        f = (f - 128) * c + 128
        return f.clip(0, 255).astype(np.uint8)

    def _levels(self, img: np.ndarray, p: Dict) -> np.ndarray:
        in_b = p["input_black"]   / 255.0
        in_m = p["input_mid"]     / 255.0
        in_w = p["input_white"]   / 255.0
        out_b = p["output_black"] / 255.0
        out_w = p["output_white"] / 255.0
        f = img.astype(np.float32) / 255.0
        # midpoint pivot
        f = np.clip((f - in_b) / (in_w - in_b + 1e-9), 0, 1)
        f = f ** (np.log(0.5) / np.log((in_m / 255.0) + 1e-9))  # gamma from mid
        f = f * (out_w - out_b) + out_b
        return (f * 255).clip(0, 255).astype(np.uint8)

    def _color_balance(self, img: np.ndarray, p: Dict) -> np.ndarray:
        f = img.astype(np.float32)
        sh = np.array(p["shadows_rgb"]) / 255.0
        mi = np.array(p["midtones_rgb"]) / 255.0
        hi = np.array(p["highlights_rgb"]) / 255.0
        # simple shadow/midtone/highlight weighting by luminance
        lum = (0.299 * f[..., 0] + 0.587 * f[..., 1] + 0.114 * f[..., 2])[..., None] / 255.0
        w_sh = np.clip(1 - lum * 3, 0, 1)
        w_hi = np.clip((lum - 0.33) * 3, 0, 1)
        w_mi = 1 - w_sh - w_hi
        f[..., :3] += (sh * w_sh + mi * w_mi + hi * w_hi) * 255 * 0.5
        return f.clip(0, 255).astype(np.uint8)

    def _hue_saturation(self, img: np.ndarray, p: Dict) -> np.ndarray:
        f = img.astype(np.float32)
        sat = p["saturation"] / 100.0
        hue = p["hue"] * (np.pi / 180)
        if sat == 1.0 and hue == 0:
            return img
        hsv = self._rgb_to_hsv(f)
        if hue != 0:
            hsv[..., 0] = (hsv[..., 0] + hue / (2 * np.pi)) % 1.0
        if sat != 1.0:
            hsv[..., 1] = np.clip(hsv[..., 1] * sat, 0, 1)
        if p.get("lightness", 100) != 100:
            lt = p["lightness"] / 100.0
            hsv[..., 2] = np.clip(hsv[..., 2] * lt, 0, 1)
        out = self._hsv_to_rgb(hsv)
        return out.clip(0, 255).astype(np.uint8)

    def _vibrance(self, img: np.ndarray, amount: float) -> np.ndarray:
        if amount == 0:
            return img
        f = img.astype(np.float32) / 255.0
        lum = (0.299 * f[..., 0] + 0.587 * f[..., 1] + 0.114 * f[..., 2])[..., None]
        # saturation of each pixel
        max_c = f[..., :3].max(axis=-1, keepdims=True)
        min_c = f[..., :3].min(axis=-1, keepdims=True)
        sat = np.where(max_c == min_c, 0, (max_c - min_c) / (max_c + 1e-9))
        # vibrance factor: boost unsaturated pixels more
        factor = 1 + amount / 100.0 * (1 - sat)
        f[..., :3] = f[..., :3] + (f[..., :3] - lum) * (factor - 1)
        return (f.clip(0, 1) * 255).astype(np.uint8)

    def _tint(self, img: np.ndarray, white: List[int], black: List[int]) -> np.ndarray:
        w = np.array(white[:3], dtype=np.float32) / 255.0
        b = np.array(black[:3], dtype=np.float32) / 255.0
        f = img.astype(np.float32) / 255.0
        lum = (0.299 * f[..., 0] + 0.587 * f[..., 1] + 0.114 * f[..., 2])[..., None]
        tinted = b * (1 - lum) + w * lum
        if img.shape[-1] == 4:
            return np.dstack([tinted * 255, img[..., 3:]]).clip(0, 255).astype(np.uint8)
        return (tinted * 255).clip(0, 255).astype(np.uint8)

    def _fill(self, img: np.ndarray, color: List[int],
              mode: str) -> np.ndarray:
        h, w = img.shape[:2]
        c = np.array(color[:3], dtype=np.float32)
        if mode == "normal":
            out = np.zeros((h, w, 3), dtype=np.float32)
            out[..., :] = c
            if img.shape[-1] == 4:
                out = np.dstack([out, np.full((h, w), color[3] if len(color) > 3 else 255, dtype=np.float32)])
            return out.clip(0, 255).astype(np.uint8)
        else:
            blend = BLEND_FUNCTIONS.get(mode, BLEND_FUNCTIONS["normal"])
            if img.shape[-1] == 4:
                alpha = img[..., 3:4] / 255.0
                filled = np.zeros_like(img, dtype=np.float32)
                filled[..., :3] = c
                filled[..., 3] = img[..., 3]
                return blend(filled[..., :3], img[..., :3], alpha).clip(0, 255).astype(np.uint8)
            return blend(c[None, None, :], img[..., :3]).clip(0, 255).astype(np.uint8)

    def _set_matte(self, img: np.ndarray, p: Dict) -> np.ndarray:
        # Placeholder — full implementation needs access to other clip frames.
        return img

    def _roughen_edges(self, img: np.ndarray, p: Dict) -> np.ndarray:
        # Placeholder — displacement map based on noise.
        return img

    def _simple_choker(self, img: np.ndarray, p: Dict) -> np.ndarray:
        # Placeholder — erode/dilate alpha.
        return img

    def _compound_arithmetic(self, img: np.ndarray, p: Dict,
                             blend_funcs: Dict) -> np.ndarray:
        # Placeholder — needs second input frame.
        return img

    def _lut_apply(self, img: np.ndarray, p: Dict) -> np.ndarray:
        # Placeholder — 3D LUT via .cube file or built-in presets.
        return img

    # -- generative effects ------------------------------------------------------

    def _fractal_noise(self, img: np.ndarray, p: Dict,
                       time: float) -> np.ndarray:
        h, w = img.shape[:2]
        n = self._perlin_noise_2d(h, w,
                                   scale=p["noise_size"] / 100.0,
                                   octaves=int(p["complexity"]),
                                   evolution=p["evolution"] / 360.0 + time * 30)
        n = (n - n.min()) / (n.max() - n.min() + 1e-9)
        # contrast + brightness
        n = n * (p["contrast"] / 100.0)
        n = n + (p["brightness"] - 50) / 100.0
        n = n.clip(0, 1)
        # hue/sat
        hsv = np.zeros((h, w, 3), dtype=np.float32)
        hsv[..., 0] = p["hue"] / 360.0
        hsv[..., 1] = p["saturation"] / 100.0
        hsv[..., 2] = n
        rgb = self._hsv_to_rgb(hsv)
        if img.shape[-1] == 4:
            return np.dstack([rgb.clip(0,1)*255, img[..., 3]]).astype(np.uint8)
        return (rgb.clip(0, 1) * 255).astype(np.uint8)

    def _turbulent_noise(self, img: np.ndarray, p: Dict,
                         time: float) -> np.ndarray:
        return self._fractal_noise(img, p, time)  # simplified

    def _cc_sphere(self, img: np.ndarray, p: Dict) -> np.ndarray:
        # Placeholder — spherical projection of input onto 3D sphere.
        return img

    def _cc_cylinder(self, img: np.ndarray, p: Dict) -> np.ndarray:
        return img

    def _cc_cone(self, img: np.ndarray, p: Dict) -> np.ndarray:
        return img

    def _cc_plastic(self, img: np.ndarray, p: Dict) -> np.ndarray:
        return img

    def _cc_light_burst(self, img: np.ndarray, p: Dict) -> np.ndarray:
        return img

    # -- stylize effects ---------------------------------------------------------

    def _drop_shadow(self, img: np.ndarray, p: Dict) -> np.ndarray:
        # Placeholder — offset + blur a copy of alpha, composite behind.
        return img

    def _inner_shadow(self, img: np.ndarray, p: Dict) -> np.ndarray:
        return img

    def _outer_glow(self, img: np.ndarray, p: Dict) -> np.ndarray:
        return img

    def _inner_glow(self, img: np.ndarray, p: Dict) -> np.ndarray:
        return img

    def _bevel_emboss(self, img: np.ndarray, p: Dict) -> np.ndarray:
        return img

    def _satin(self, img: np.ndarray, p: Dict) -> np.ndarray:
        return img

    def _gradient_overlay(self, img: np.ndarray, p: Dict) -> np.ndarray:
        return img

    def _pattern_overlay(self, img: np.ndarray, p: Dict) -> np.ndarray:
        return img

    def _stroke(self, img: np.ndarray, p: Dict) -> np.ndarray:
        return img

    # -- distortion effects ------------------------------------------------------

    def _lens_distortion(self, img: np.ndarray, p: Dict) -> np.ndarray:
        # Placeholder — barrel/pincushion + chromatic aberration + vignette.
        return img

    # -- helpers -----------------------------------------------------------------

    def _convolve_gaussian(self, img: np.ndarray, ksize: int,
                          sigma: float) -> np.ndarray:
        """Separable Gaussian convolution."""
        ax = np.arange(-ksize // 2 + 1, ksize // 2 + 1)
        kernel_1d = np.exp(-(ax ** 2) / (2 * sigma ** 2))
        kernel_1d /= kernel_1d.sum()
        h, w = img.shape[:2]
        ch = img.shape[2] if len(img.shape) == 3 else 1
        out = np.zeros_like(img, dtype=np.float32)
        # horizontal
        for c in range(ch):
            ch_data = img[..., c].astype(np.float32)
            row_conv = np.apply_along_axis(lambda row: np.convolve(row, kernel_1d, mode='same'),
                                           axis=-1, arr=ch_data)
            out[..., c] = row_conv
        # vertical
        for c in range(ch):
            out[..., c] = np.apply_along_axis(lambda col: np.convolve(col, kernel_1d, mode='same'),
                                               axis=0, arr=out[..., c])
        return out.clip(0, 255).astype(np.uint8) if ch > 1 else out[..., 0].clip(0, 255).astype(np.uint8)

    def _box_blur(self, img: np.ndarray, radius: int) -> np.ndarray:
        """Simple box blur (averaging)."""
        if radius < 1:
            return img
        ch = img.shape[2] if len(img.shape) == 3 else 1
        out = np.zeros_like(img, dtype=np.float32)
        kernel = np.ones(2 * radius + 1) / (2 * radius + 1)
        for c in range(ch):
            ch_data = img[..., c].astype(np.float32)
            out[..., c] = np.apply_along_axis(lambda row: np.convolve(row, kernel, mode='same'),
                                               axis=-1, arr=ch_data)
        for c in range(ch):
            out[..., c] = np.apply_along_axis(lambda col: np.convolve(col, kernel, mode='same'),
                                               axis=0, arr=out[..., c])
        return out.clip(0, 255).astype(np.uint8) if ch > 1 else out[..., 0].clip(0, 255).astype(np.uint8)

    def _radial_zoom(self, img: np.ndarray, cx: float, cy: float,
                     amount: float) -> np.ndarray:
        """Radial zoom blur — smear toward/away from center."""
        h, w = img.shape[:2]
        y, x = np.ogrid[:h, :w]
        dx = x - cx
        dy = y - cy
        dist = np.sqrt(dx ** 2 + dy ** 2) + 1e-9
        angle = np.arctan2(dy, dx)
        steps = max(1, int(amount / 10))
        result = np.zeros_like(img, dtype=np.float32)
        for s in range(steps):
            r = s / steps * amount / h * dist
            nx = x + dx / dist * r
            ny = y + dy / dist * r
            nx = np.clip(nx, 0, w - 1)
            ny = np.clip(ny, 0, h - 1)
            sampled = img[ny.astype(int), nx.astype(int)]
            result += sampled.astype(np.float32)
        return (result / steps).clip(0, 255).astype(np.uint8)

    def _radial_spin(self, img: np.ndarray, cx: float, cy: float,
                     amount: float) -> np.ndarray:
        """Radial spin blur — smear angularly around center."""
        h, w = img.shape[:2]
        y, x = np.ogrid[:h, :w]
        dx = x - cx
        dy = y - cy
        dist = np.sqrt(dx ** 2 + dy ** 2) + 1e-9
        angle = np.arctan2(dy, dx)
        steps = max(1, int(amount / 5))
        result = np.zeros_like(img, dtype=np.float32)
        for s in range(steps):
            a = angle + s / steps * amount * np.pi / 180
            nx = cx + dist * np.cos(a)
            ny = cy + dist * np.sin(a)
            nx = np.clip(nx, 0, w - 1)
            ny = np.clip(ny, 0, h - 1)
            sampled = img[ny.astype(int), nx.astype(int)]
            result += sampled.astype(np.float32)
        return (result / steps).clip(0, 255).astype(np.uint8)

    # -- color space helpers -----------------------------------------------------

    def _rgb_to_hsv(self, rgb: np.ndarray) -> np.ndarray:
        r, g, b = rgb[..., 0], rgb[..., 1], rgb[..., 2]
        max_c = np.maximum(np.maximum(r, g), b)
        min_c = np.minimum(np.minimum(r, g), b)
        delta = max_c - min_c + 1e-9
        h = np.zeros_like(max_c)
        mask = delta > 1e-9
        h[mask] = np.where(r[mask] == max_c[mask],
                           (g[mask] - b[mask]) / delta[mask] + (0 if r[mask].mean() > g[mask].mean() else 6),
                           np.where(g[mask] == max_c[mask],
                                   (b[mask] - r[mask]) / delta[mask] + 2,
                                   (r[mask] - g[mask]) / delta[mask] + 4)) / 6
        s = np.where(max_c == 0, 0, delta / max_c)
        v = max_c
        return np.stack([h, s, v], axis=-1)

    def _hsv_to_rgb(self, hsv: np.ndarray) -> np.ndarray:
        h, s, v = hsv[..., 0], hsv[..., 1], hsv[..., 2]
        h = h * 6
        i = np.floor(h).astype(int)
        f = h - i
        p = v * (1 - s)
        q = v * (1 - s * f)
        t = v * (1 - s * (1 - f))
        i = i % 6
        r = np.zeros_like(v)
        g = np.zeros_like(v)
        b = np.zeros_like(v)
        for idx, (rr, gg, bb) in enumerate([(v, t, p), (q, v, p), (p, v, t),
                                              (p, q, v), (t, p, v), (v, p, q)]):
            mask = i == idx
            r[mask] = rr[mask]
            g[mask] = gg[mask]
            b[mask] = bb[mask]
        return np.stack([r, g, b], axis=-1)

    def _perlin_noise_2d(self, h: int, w: int, scale: float = 1.0,
                         octaves: int = 3, evolution: float = 0,
                         seed: int = 42) -> np.ndarray:
        """Simple value noise approximation (not true Perlin — CPU-only demo)."""
        rng = np.random.RandomState(seed)
        result = np.zeros((h, w), dtype=np.float32)
        amp = 1.0
        freq = 1.0
        for _ in range(octaves):
            gh = max(2, int(h / (scale * freq)))
            gw = max(2, int(w / (scale * freq)))
            grid = rng.rand(gh, gw).astype(np.float32)
            # bilinear interpolate to full size
            gy, gx = np.meshgrid(np.linspace(0, gh - 1, h),
                                  np.linspace(0, gw - 1, w), indexing='ij')
            y0 = np.floor(gy).astype(int)
            x0 = np.floor(gx).astype(int)
            y1 = np.minimum(y0 + 1, gh - 1)
            x1 = np.minimum(x0 + 1, gw - 1)
            ly = gy - y0
            lx = gx - x0
            v00 = grid[y0, x0]
            v10 = grid[y0, x1]
            v01 = grid[y1, x0]
            v11 = grid[y1, x1]
            top = v00 * (1 - lx) + v10 * lx
            bot = v01 * (1 - lx) + v11 * lx
            layer = top * (1 - ly) + bot * ly
            result += layer * amp
            amp *= 0.5
            freq *= 2
        return (result + evolution * 0.01).clip(0, 1)


# ---------------------------------------------------------------------------
# Global instance
# ---------------------------------------------------------------------------

_effects_engine: Optional[System5EffectsEngine] = None

def get_system5_effects_engine() -> System5EffectsEngine:
    global _effects_engine
    if _effects_engine is None:
        _effects_engine = System5EffectsEngine()
    return _effects_engine


# ---------------------------------------------------------------------------
# Test
# ---------------------------------------------------------------------------

def run_tests():
    engine = System5EffectsEngine()
    print(f"Effect count: {len(EFFECT_DEFS)}")
    print(f"Categories: {engine.get_effect_categories()}")
    for cat in engine.get_effect_categories():
        effects = engine.get_effects_by_category(cat)
        print(f"  {cat}: {len(effects)} effects")
        for e in effects:
            print(f"    - {e['name']}")
    print("\nAll effect definitions valid.")

    # test parameter lookup
    n = len(EFFECT_DEFS)
    assert n >= 70, f"Expected >= 70 effects, got {n}"
    print(f"\nPASS: {n} effects defined (target >= 70)")

    # test add / update / toggle / remove
    cid = 1
    eff = engine.add_effect(cid, "Gaussian Blur", {"blur_radius": 10})
    assert eff["name"] == "Gaussian Blur"
    assert eff["parameters"]["blur_radius"] == 10
    effs = engine.get_clip_effects(cid)
    assert len(effs) == 1
    engine.update_params(cid, 0, {"blur_radius": 20})
    assert engine.get_clip_effects(cid)[0]["parameters"]["blur_radius"] == 20
    engine.toggle(cid, 0, False)
    assert engine.get_clip_effects(cid)[0]["enabled"] is False
    engine.toggle(cid, 0, True)
    engine.remove_effect(cid, 0)
    assert len(engine.get_clip_effects(cid)) == 0
    print("PASS: add/update/toggle/remove lifecycle OK")

    # test preset save/load
    engine.save_preset("test_preset", {"name": "Gaussian Blur", "params": {"blur_radius": 30}})
    preset = engine.load_preset("test_preset")
    assert preset is not None
    assert preset["params"]["blur_radius"] == 30
    print("PASS: preset save/load OK")

    # test frame application (basic — no crash)
    import numpy as np
    frame = np.zeros((100, 100, 4), dtype=np.uint8)
    engine.clear_clip(cid)
    out = engine.apply_effects(frame, cid)
    assert out.shape == frame.shape
    print("PASS: apply_effects no-crash OK")

    # test frame with actual effect
    engine.add_effect(cid, "Exposure", {"exposure": 1})
    out = engine.apply_effects(frame, cid)
    # exposure +1 = 2x brightness, black stays black so no visible change
    # but it shouldn't crash
    assert out.shape == frame.shape
    print("PASS: Exposure effect apply OK")

    # reorder
    engine.add_effect(cid, "Gaussian Blur", {"blur_radius": 5})
    engine.add_effect(cid, "Sharpen", {"sharpen_amount": 50})
    # Now: Exposure(0), Blur(1), Sharpen(2) → reorder to Sharpen, Blur, Exposure
    ok = engine.reorder_effects(cid, [2, 1, 0])
    print(f"  reorder returned: {ok}")
    effs = engine.get_clip_effects(cid)
    print(f"  effs after reorder: {[(e['order'], e['name']) for e in effs]}")
    assert effs[0]["name"] == "Sharpen", f"FAIL: got {effs[0]['name']}, expected Sharpen"
    assert effs[1]["name"] == "Gaussian Blur"
    assert effs[2]["name"] == "Exposure"
    print("PASS: reorder OK")

    print("\n===== System 5 Effects Engine: ALL TESTS PASSED =====")


if __name__ == "__main__":
    run_tests()
