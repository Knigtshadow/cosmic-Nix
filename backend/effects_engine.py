#!/usr/bin/env python3
"""
Video Editor AI - Effects Engine
Professional effects system inspired by After Effects 2026
Supports: Transform, Color Correction, Blur, Keying, Distortion, etc.
"""

import numpy as np
from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass
from enum import Enum


class EffectCategory(Enum):
    """Effect categories matching AE's organization"""
    TRANSFORM = "transform"
    COLOR_CORRECTION = "color_correction"
    BLUR_SHARPEN = "blur_sharpen"
    KEYING = "keying"
    DISTORTION = "distortion"
    GENERATIVE = "generative"
    STYLIZE = "stylize"
    UTILITY = "utility"


@dataclass
class EffectParameter:
    """Effect parameter definition (inspired by PresetEffects.xml)"""
    name: str
    label: str
    param_type: str
    default: Any
    min_value: float = None
    max_value: float = None
    slider_min: float = None
    slider_max: float = None
    precision: int = 2
    display_unit: str = None
    animatable: bool = True
    visible: bool = True
    choices: list = None  # For popup/select parameters
    
    def to_dict(self) -> dict:
        return {
            'name': self.name,
            'label': self.label,
            'type': self.param_type,
            'default': self.default,
            'min': self.min_value,
            'max': self.max_value,
            'slider_min': self.slider_min,
            'slider_max': self.slider_max,
            'precision': self.precision,
            'unit': self.display_unit,
            'animatable': self.animatable,
            'visible': self.visible
        }


EFFECT_DEFINITIONS = {
    "Transform": {
        "category": EffectCategory.TRANSFORM,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("anchor_point", "Anchor Point", "point", [0.0, 0.0],
                          display_unit="pixel"),
            EffectParameter("position", "Position", "point", [0.0, 0.0],
                          display_unit="pixel", animatable=True),
            EffectParameter("scale", "Scale", "point", [100.0, 100.0],
                          min_value=0, max_value=1000, display_unit="percent", animatable=True),
            EffectParameter("rotation", "Rotation", "angle", 0.0,
                          min_value=-360, max_value=360, display_unit="degree", animatable=True),
            EffectParameter("opacity", "Opacity", "slider", 100.0,
                          min_value=0, max_value=100, display_unit="percent", animatable=True),
            EffectParameter("skew", "Skew", "angle", 0.0,
                          min_value=-90, max_value=90, display_unit="degree", animatable=True),
            EffectParameter("skew_axis_angle", "Skew Axis Angle", "angle", 0.0,
                          min_value=0, max_value=360, display_unit="degree", animatable=True),
        ]
    },
    
    "Transform 3D": {
        "category": EffectCategory.TRANSFORM,
        "transform_type": "3d",
        "parameters": [
            EffectParameter("anchor_point", "Anchor Point", "point3d", [0.0, 0.0, 0.0],
                          display_unit="pixel"),
            EffectParameter("position", "Position", "point3d", [0.0, 0.0, 0.0],
                          display_unit="pixel", animatable=True),
            EffectParameter("scale", "Scale", "point3d", [100.0, 100.0, 100.0],
                          min_value=0, max_value=1000, display_unit="percent", animatable=True),
            EffectParameter("rotation_x", "Rotation X", "angle", 0.0,
                          min_value=-180, max_value=180, display_unit="degree", animatable=True),
            EffectParameter("rotation_y", "Rotation Y", "angle", 0.0,
                          min_value=-180, max_value=180, display_unit="degree", animatable=True),
            EffectParameter("rotation_z", "Rotation Z", "angle", 0.0,
                          min_value=-180, max_value=180, display_unit="degree", animatable=True),
            EffectParameter("opacity", "Opacity", "slider", 100.0,
                          min_value=0, max_value=100, display_unit="percent", animatable=True),
            EffectParameter("orientation", "Orientation", "point3d", [0.0, 0.0, 0.0],
                          display_unit="degree"),
        ]
    },
    
    "Corner Pin": {
        "category": EffectCategory.TRANSFORM,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("top_left", "Top Left", "point", [0.0, 0.0], display_unit="pixel"),
            EffectParameter("top_right", "Top Right", "point", [0.0, 0.0], display_unit="pixel"),
            EffectParameter("bottom_right", "Bottom Right", "point", [0.0, 0.0], display_unit="pixel"),
            EffectParameter("bottom_left", "Bottom Left", "point", [0.0, 0.0], display_unit="pixel"),
            EffectParameter("collapse_corner", "Collapse Corner", "checkbox", False),
            EffectParameter("anti_aliasing", "Anti Aliasing", "slider", 1,
                          min_value=0, max_value=4, precision=0),
        ]
    },
    
    "Color Corrector": {
        "category": EffectCategory.COLOR_CORRECTION,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("exposure", "Exposure", "slider", 0.0,
                          min_value=-5, max_value=5, precision=3, display_unit="stops"),
            EffectParameter("contrast", "Contrast", "slider", 100.0,
                          min_value=0, max_value=200, display_unit="percent"),
            EffectParameter("brightness", "Brightness", "slider", 0.0,
                          min_value=-100, max_value=100, display_unit="percent"),
            EffectParameter("saturation", "Saturation", "slider", 100.0,
                          min_value=0, max_value=200, display_unit="percent"),
            EffectParameter("vibrance", "Vibrance", "slider", 0.0,
                          min_value=-100, max_value=100, display_unit="percent"),
            EffectParameter("temperature", "Temperature", "slider", 50.0,
                          min_value=0, max_value=100, display_unit="kelvin"),
            EffectParameter("tint", "Tint", "slider", 50.0,
                          min_value=0, max_value=100, display_unit="percent"),
            EffectParameter("hue", "Hue", "angle", 0.0,
                          min_value=-180, max_value=180, display_unit="degree"),
            EffectParameter("shadows", "Shadows", "point", [0.0, 0.0], display_unit="rgb"),
            EffectParameter("midtones", "Midtones", "point", [0.0, 0.0], display_unit="rgb"),
            EffectParameter("highlights", "Highlights", "point", [0.0, 0.0], display_unit="rgb"),
        ]
    },
    
    "Curves": {
        "category": EffectCategory.COLOR_CORRECTION,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("rgb_curve", "RGB Curve", "popup", "linear",
                          choices=["linear", "s-curve", "strong-s", "custom"]),
            EffectParameter("red_curve", "Red Channel", "popup", "linear",
                          choices=["linear", "s-curve", "custom"]),
            EffectParameter("green_curve", "Green Channel", "popup", "linear",
                          choices=["linear", "s-curve", "custom"]),
            EffectParameter("blue_curve", "Blue Channel", "popup", "linear",
                          choices=["linear", "s-curve", "custom"]),
            EffectParameter("luma_curve", "Luma Curve", "popup", "linear",
                          choices=["linear", "s-curve", "custom"]),
        ]
    },
    
    "Levels": {
        "category": EffectCategory.COLOR_CORRECTION,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("input_black", "Input Black", "slider", 0.0,
                          min_value=0, max_value=255, display_unit="level"),
            EffectParameter("input_mid", "Input Midtones", "slider", 128.0,
                          min_value=0, max_value=255, display_unit="level"),
            EffectParameter("input_white", "Input White", "slider", 255.0,
                          min_value=0, max_value=255, display_unit="level"),
            EffectParameter("output_black", "Output Black", "slider", 0.0,
                          min_value=0, max_value=255, display_unit="level"),
            EffectParameter("output_mid", "Output Midtones", "slider", 128.0,
                          min_value=0, max_value=255, display_unit="level"),
            EffectParameter("output_white", "Output White", "slider", 255.0,
                          min_value=0, max_value=255, display_unit="level"),
        ]
    },
    
    "Hue Saturation": {
        "category": EffectCategory.COLOR_CORRECTION,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("hue", "Hue", "angle", 0.0,
                          min_value=-180, max_value=180, display_unit="degree"),
            EffectParameter("saturation", "Saturation", "slider", 100.0,
                          min_value=0, max_value=200, display_unit="percent"),
            EffectParameter("lightness", "Lightness", "slider", 100.0,
                          min_value=0, max_value=200, display_unit="percent"),
            EffectParameter("colorize", "Colorize", "checkbox", False),
        ]
    },
    
    "Color Lookup": {
        "category": EffectCategory.COLOR_CORRECTION,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("lut_file", "LUT File", "popup", "none",
                          choices=["none", "film_stock_1", "film_stock_2", "vintage", 
                                   "teal_orange", "black_and_white", "sepia", "cinematic"]),
            EffectParameter("intensity", "Intensity", "slider", 100.0,
                          min_value=0, max_value=100, display_unit="percent"),
            EffectParameter("mix", "Mix", "slider", 100.0,
                          min_value=0, max_value=100, display_unit="percent"),
        ]
    },
    
    "Gaussian Blur": {
        "category": EffectCategory.BLUR_SHARPEN,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("blur_radius", "Blurriness", "slider", 0.0,
                          min_value=0, max_value=1000, display_unit="pixel"),
            EffectParameter("blur_dimensions", "Blur Dimensions", "popup", "both",
                          choices=["horizontal_and_vertical", "horizontal", "vertical"]),
            EffectParameter("blur_quality", "Quality", "popup", "high",
                          choices=["low", "medium", "high"]),
            EffectParameter("use_euclidean", "Use Euclidean Norm", "checkbox", True),
        ]
    },
    
    "Fast Box Blur": {
        "category": EffectCategory.BLUR_SHARPEN,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("blur_radius", "Blurriness", "slider", 0.0,
                          min_value=0, max_value=1000, display_unit="pixel"),
            EffectParameter("iterations", "Iterations", "slider", 1,
                          min_value=1, max_value=10, precision=0),
            EffectParameter("expand_to_alpha", "Expand to Alpha", "checkbox", False),
        ]
    },
    
    "Camera Lens Blur": {
        "category": EffectCategory.BLUR_SHARPEN,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("blur_radius", "Blurriness", "slider", 0.0,
                          min_value=0, max_value=1000, display_unit="pixel"),
            EffectParameter("iris_shape", "Iris Shape", "popup", "hexagon",
                          choices=["hexagon", "octagon", "circle", "triangle", "square"]),
            EffectParameter("rotation", "Rotation", "angle", 0.0,
                          min_value=0, max_value=360, display_unit="degree"),
            EffectParameter("dispersion", "Dispersion", "slider", 0.0,
                          min_value=0, max_value=100, display_unit="percent"),
            EffectParameter("threshold", "Threshold", "slider", 0.0,
                          min_value=0, max_value=100, display_unit="percent"),
        ]
    },
    
    "Directional Blur": {
        "category": EffectCategory.BLUR_SHARPEN,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("direction", "Direction", "angle", 0.0,
                          min_value=0, max_value=360, display_unit="degree"),
            EffectParameter("blur_length", "Blur Length", "slider", 0.0,
                          min_value=0, max_value=1000, display_unit="pixel"),
            EffectParameter("center", "Center", "point", [0.0, 0.0], display_unit="pixel"),
        ]
    },
    
    "Sharpen": {
        "category": EffectCategory.BLUR_SHARPEN,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("sharpen_amount", "Sharpen Amount", "slider", 0.0,
                          min_value=0, max_value=100, display_unit="percent"),
            EffectParameter("sharpen_radius", "Sharpen Radius", "slider", 1.0,
                          min_value=0.1, max_value=10, precision=1, display_unit="pixel"),
        ]
    },
    
    "Unsharp Mask": {
        "category": EffectCategory.BLUR_SHARPEN,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("blur_radius", "Blur Radius", "slider", 2.0,
                          min_value=0.1, max_value=50, precision=1, display_unit="pixel"),
            EffectParameter("amount", "Amount", "slider", 100.0,
                          min_value=0, max_value=500, display_unit="percent"),
            EffectParameter("threshold", "Threshold", "slider", 0.0,
                          min_value=0, max_value=100, display_unit="percent"),
        ]
    },
    
    "Ultra Key": {
        "category": EffectCategory.KEYING,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("key_color", "Key Color", "color", [0.0, 255.0, 0.0, 255.0]),
            EffectParameter("matte_generation", "Matte Generation", "popup", "default",
                          choices=["default", "aggressive", "softer", "sharper"]),
            EffectParameter("matte_cleanup", "Matte Cleanup", "popup", "none",
                          choices=["none", "contract_expand", "softer", "erode"]),
            EffectParameter("spill_suppression", "Spill Suppression", "popup", "desaturate",
                          choices=["none", "desaturate", "desaturate_and_lift"]),
            EffectParameter("pedestal", "Pedestal", "slider", 0.0,
                          min_value=0, max_value=100, display_unit="percent"),
            EffectParameter("highlight_adj", "Highlight Adjustments", "slider", 0.0,
                          min_value=-100, max_value=100, display_unit="percent"),
            EffectParameter("shadow_adj", "Shadow Adjustments", "slider", 0.0,
                          min_value=-100, max_value=100, display_unit="percent"),
        ]
    },
    
    "Keylight": {
        "category": EffectCategory.KEYING,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("screen_color", "Screen Color", "color", [0.0, 255.0, 0.0, 255.0]),
            EffectParameter("clip_black", "Clip Black", "slider", 0.0,
                          min_value=0, max_value=100, display_unit="percent"),
            EffectParameter("clip_white", "Clip White", "slider", 100.0,
                          min_value=0, max_value=100, display_unit="percent"),
            EffectParameter("clip_gain", "Clip Gain", "slider", 100.0,
                          min_value=0, max_value=200, display_unit="percent"),
            EffectParameter("spatial_quality", "Spatial Quality", "popup", "fine",
                          choices=["fast", "fine", "superfine"]),
            EffectParameter("foreground_correct", "Foreground Correction", "popup", "none",
                          choices=["none", "retain_luma", "desaturate"]),
        ]
    },
    
    "Color Key": {
        "category": EffectCategory.KEYING,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("key_color", "Key Color", "color", [0.0, 0.0, 0.0, 255.0]),
            EffectParameter("tolerance", "Tolerance", "slider", 0.0,
                          min_value=0, max_value=100, display_unit="percent"),
            EffectParameter("edge_thickness", "Edge Thickness", "slider", 1.0,
                          min_value=0, max_value=50, precision=1, display_unit="pixel"),
            EffectParameter("edge_softness", "Edge Softness", "slider", 0.0,
                          min_value=0, max_value=100, display_unit="percent"),
        ]
    },
    
    "Lens Distortion": {
        "category": EffectCategory.DISTORTION,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("principal_point_x", "Principal Point X", "slider", 0.0,
                          min_value=-100, max_value=100, display_unit="percent"),
            EffectParameter("principal_point_y", "Principal Point Y", "slider", 0.0,
                          min_value=-100, max_value=100, display_unit="percent"),
            EffectParameter("scale", "Scale", "slider", 100.0,
                          min_value=0, max_value=500, display_unit="percent"),
            EffectParameter("curvature", "Curvature", "slider", 0.0,
                          min_value=-100, max_value=100, display_unit="percent"),
            EffectParameter("barrel_amount", "Barrel Amount", "slider", 0.0,
                          min_value=-100, max_value=100, display_unit="percent"),
            EffectParameter("vignette_amount", "Vignette Amount", "slider", 0.0,
                          min_value=-100, max_value=100, display_unit="percent"),
            EffectParameter("chromatic_aberration", "Chromatic Aberration", "slider", 0.0,
                          min_value=0, max_value=100, display_unit="percent"),
        ]
    },
    
    "Spherize": {
        "category": EffectCategory.DISTORTION,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("sphere_radius", "Sphere Radius", "slider", 100.0,
                          min_value=1, max_value=1000, display_unit="percent", animatable=True),
            EffectParameter("sphere_location", "Sphere Location", "point", [0.0, 0.0],
                          display_unit="pixel", animatable=True),
            EffectParameter("amount", "Amount", "slider", 100.0,
                          min_value=-100, max_value=100, display_unit="percent"),
        ]
    },
    
    "Twirl": {
        "category": EffectCategory.DISTORTION,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("center", "Center Point", "point", [0.0, 0.0],
                          display_unit="pixel", animatable=True),
            EffectParameter("radius", "Radius", "slider", 100.0,
                          min_value=1, max_value=1000, display_unit="percent", animatable=True),
            EffectParameter("angle", "Twirl Angle", "angle", 0.0,
                          min_value=-3600, max_value=3600, display_unit="degree", animatable=True),
        ]
    },
    
    "Posterize": {
        "category": EffectCategory.DISTORTION,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("levels", "Levels", "slider", 8,
                          min_value=2, max_value=255, precision=0),
        ]
    },
    
    "Pixelate": {
        "category": EffectCategory.DISTORTION,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("cell_size", "Cell Size", "slider", 10.0,
                          min_value=1, max_value=1000, display_unit="pixel"),
            EffectParameter("use_alpha", "Use Alpha", "checkbox", True),
        ]
    },
    
    "Fractal Noise": {
        "category": EffectCategory.GENERATIVE,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("fractal_type", "Fractal Type", "popup", "dynamic_smooth",
                          choices=["soft_rock", "rigid_plastic", "linear", "soft_linear",
                                   "dynamic_smooth", "dynamic_rigid"]),
            EffectParameter("noise_type", "Noise Type", "popup", "soft",
                          choices=["soft", "hard", "soft_round"]),
            EffectParameter("contrast", "Contrast", "slider", 100.0,
                          min_value=0, max_value=200, display_unit="percent"),
            EffectParameter("brightness", "Brightness", "slider", 50.0,
                          min_value=0, max_value=100, display_unit="percent"),
            EffectParameter("hue", "Hue", "angle", 0.0),
            EffectParameter("saturation", "Saturation", "slider", 0.0,
                          min_value=-100, max_value=100, display_unit="percent"),
            EffectParameter("evolution", "Evolution", "angle", 0.0,
                          min_value=0, max_value=7200, display_unit="degree"),
            EffectParameter("complexity", "Complexity", "slider", 3.0,
                          min_value=0, max_value=15, precision=1),
            EffectParameter("noise_size", "Noise Size", "slider", 64.0,
                          min_value=0.1, max_value=5000, display_unit="pixel"),
            EffectParameter("offset", "Offset", "point", [0.0, 0.0], display_unit="pixel"),
            EffectParameter("rotation", "Rotation", "angle", 0.0,
                          min_value=0, max_value=7200, display_unit="degree"),
            EffectParameter("use_gpu", "Use GPU", "checkbox", True),
        ]
    },
    
    "Drop Shadow": {
        "category": EffectCategory.STYLIZE,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("shadow_darkness", "Shadow Darkness", "slider", 100.0,
                          min_value=0, max_value=100, display_unit="percent"),
            EffectParameter("shadow_distance", "Shadow Distance", "slider", 5.0,
                          min_value=0, max_value=1000, display_unit="pixel"),
            EffectParameter("shadow_direction", "Direction", "angle", 0.0,
                          min_value=0, max_value=360, display_unit="degree"),
            EffectParameter("softness", "Softness", "slider", 10.0,
                          min_value=0, max_value=500, display_unit="pixel"),
            EffectParameter("shadow_color", "Shadow Color", "color", [0.0, 0.0, 0.0, 255.0]),
            EffectParameter("use_comp_rgb", "Use Composition RGB", "checkbox", True),
        ]
    },
    
    "Set Matte": {
        "category": EffectCategory.UTILITY,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("take_matte_from", "Take Matte From", "popup", "layer_below",
                          choices=["layer_below", "layer_above", "specific_layer"]),
            EffectParameter("matte_mode", "Matte Mode", "popup", "best",
                          choices=["best", "clip_matte", "additive"]),
            EffectParameter("invert", "Invert", "checkbox", False),
        ]
    },
    
    "Roughen Edges": {
        "category": EffectCategory.UTILITY,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("border", "Border", "slider", 1.0,
                          min_value=0, max_value=100, display_unit="pixel"),
            EffectParameter("offset", "Offset", "slider", 0.0,
                          min_value=-100, max_value=100, display_unit="percent"),
            EffectParameter("scale", "Scale", "slider", 100.0,
                          min_value=0, max_value=200, display_unit="percent"),
            EffectParameter("noise", "Noise", "slider", 0.5,
                          min_value=0, max_value=1, precision=2),
        ]
    },
    
    "Fill": {
        "category": EffectCategory.UTILITY,
        "transform_type": "2d",
        "parameters": [
            EffectParameter("color", "Color", "color", [0.0, 0.0, 0.0, 255.0]),
            EffectParameter("mode", "Mode", "popup", "normal",
                          choices=["normal", "multiply", "screen", "overlay", "darken", "lighten",
                                   "color_dodge", "color_burn", "hard_light", "soft_light",
                                   "difference", "exclusion"]),
        ]
    },
}


class LegacyEffectsEngine:
    """Effects engine for applying and managing effects on clips"""
    
    def __init__(self):
        self.active_effects: Dict[int, Dict] = {}  # clip_id -> effects
        self.effect_counter: Dict[int, int] = {}   # clip_id -> counter
        
    def get_effect_definition(self, effect_name: str) -> Optional[Dict]:
        """Get effect definition by name"""
        return EFFECT_DEFINITIONS.get(effect_name)
    
    def get_all_effect_names(self) -> List[str]:
        """Get list of all available effect names"""
        return list(EFFECT_DEFINITIONS.keys())
    
    def get_effects_by_category(self, category: EffectCategory) -> List[str]:
        """Get effects filtered by category"""
        return [
            name for name, defn in EFFECT_DEFINITIONS.items()
            if defn['category'] == category
        ]
    
    def create_effect_instance(self, clip_id: int, effect_name: str, 
                               parameters: Dict = None) -> Dict:
        """Create a new effect instance on a clip"""
        definition = self.get_effect_definition(effect_name)
        if not definition:
            raise ValueError(f"Effect '{effect_name}' not found")
        
        # Build parameter defaults
        params = {}
        for param in definition['parameters']:
            params[param.name] = param.default
        
        # Override with provided parameters
        if parameters:
            for key, value in parameters.items():
                if key in params:
                    params[key] = value
        
        effect_data = {
            'clip_id': clip_id,
            'name': effect_name,
            'category': definition['category'].value,
            'transform_type': definition['transform_type'],
            'parameters': params,
            'enabled': True,
            'order_index': self.effect_counter.get(clip_id, 0),
        }
        
        if clip_id not in self.active_effects:
            self.active_effects[clip_id] = []
            self.effect_counter[clip_id] = 0
        
        self.active_effects[clip_id].append(effect_data)
        self.effect_counter[clip_id] += 1
        
        return effect_data
    
    def remove_effect(self, clip_id: int, effect_index: int) -> bool:
        """Remove effect from clip"""
        if clip_id in self.active_effects:
            if 0 <= effect_index < len(self.active_effects[clip_id]):
                self.active_effects[clip_id].pop(effect_index)
                # Re-index remaining effects
                for i, eff in enumerate(self.active_effects[clip_id]):
                    eff['order_index'] = i
                return True
        return False
    
    def update_effect_parameters(self, clip_id: int, effect_index: int,
                                 parameters: Dict) -> bool:
        """Update effect parameters"""
        if clip_id in self.active_effects:
            if 0 <= effect_index < len(self.active_effects[clip_id]):
                eff = self.active_effects[clip_id][effect_index]
                for key, value in parameters.items():
                    if key in eff['parameters']:
                        eff['parameters'][key] = value
                return True
        return False
    
    def toggle_effect(self, clip_id: int, effect_index: int, enabled: bool) -> bool:
        """Enable/disable effect"""
        if clip_id in self.active_effects:
            if 0 <= effect_index < len(self.active_effects[clip_id]):
                self.active_effects[clip_id][effect_index]['enabled'] = enabled
                return True
        return False
    
    def get_clip_effects(self, clip_id: int) -> List[Dict]:
        """Get all effects for a clip"""
        return self.active_effects.get(clip_id, [])
    
    def clear_clip_effects(self, clip_id: int):
        """Clear all effects from a clip"""
        if clip_id in self.active_effects:
            del self.active_effects[clip_id]
            if clip_id in self.effect_counter:
                del self.effect_counter[clip_id]
    
    def apply_effects_to_frame(self, frame: np.ndarray, clip_id: int,
                               time: float = 0) -> np.ndarray:
        """Apply all enabled effects to a frame (placeholder for GPU/shader implementation)"""
        if clip_id not in self.active_effects:
            return frame
        
        result = frame.copy()
        
        for effect in self.active_effects[clip_id]:
            if not effect['enabled']:
                continue
            
            # Apply based on effect type (placeholder - real implementation would use shaders)
            effect_name = effect['name']
            params = effect['parameters']
            
            # Simple CPU-based implementations for basic effects
            if effect_name == "Gaussian Blur":
                radius = params['blur_radius']
                if radius > 0:
                    # Placeholder: real implementation uses separable convolution shader
                    result = self._apply_gaussian_blur_cpu(result, int(radius))
                    
            elif effect_name == "Color Corrector":
                result = self._apply_color_correction(result, params)
                
            elif effect_name == "Levels":
                result = self._apply_levels(result, params)
                
            elif effect_name == "Hue Saturation":
                result = self._apply_hue_saturation(result, params)
                
            elif effect_name == "Fill":
                result = self._apply_fill(result, params)
        
        return result
    
    def _apply_gaussian_blur_cpu(self, image: np.ndarray, radius: int) -> np.ndarray:
        """Simple box blur approximation (placeholder for proper Gaussian)"""
        if radius < 1 or len(image.shape) < 3:
            return image
        
        # Simple box blur for demonstration
        h, w = image.shape[:2]
        temp = image.copy()
        
        # Horizontal blur
        for y in range(h):
            for x in range(w):
                start_x = max(0, x - radius)
                end_x = min(w, x + radius + 1)
                window = image[y, start_x:end_x]
                if len(window.shape) == 3:
                    temp[y, x] = np.mean(window, axis=0)
                else:
                    temp[y, x] = np.mean(window)
        
        # Vertical blur
        result = temp.copy()
        for y in range(h):
            for x in range(w):
                start_y = max(0, y - radius)
                end_y = min(h, y + radius + 1)
                window = temp[start_y:end_y, x]
                if len(window.shape) == 3:
                    result[y, x] = np.mean(window, axis=0)
                else:
                    result[y, x] = np.mean(window)
        
        return result
    
    def _apply_color_correction(self, image: np.ndarray, params: Dict) -> np.ndarray:
        """Apply color correction"""
        result = image.copy().astype(float)
        
        # Exposure (multiply by 2^exposure)
        exposure = params.get('exposure', 0)
        if exposure != 0:
            result *= (2 ** exposure)
        
        # Contrast (contrast formula: (value - 0.5) * contrast + 0.5)
        contrast = params.get('contrast', 100) / 100.0
        result = (result - 128) * contrast + 128
        
        # Brightness
        brightness = params.get('brightness', 0)
        result += brightness
        
        # Saturation
        saturation = params.get('saturation', 100) / 100.0
        if saturation != 1.0:
            gray = np.dot(result[..., :3], [0.299, 0.587, 0.114])
            for c in range(3):
                result[..., c] = gray + (result[..., c] - gray) * saturation
        
        # Clamp to valid range
        result = np.clip(result, 0, 255)
        
        return result.astype(np.uint8)
    
    def _apply_levels(self, image: np.ndarray, params: Dict) -> np.ndarray:
        """Apply levels adjustment"""
        result = image.copy().astype(float)
        
        # Input levels (black, mid, white)
        in_black = params.get('input_black', 0) / 255.0
        in_mid = params.get('input_mid', 128) / 255.0
        in_white = params.get('input_white', 255) / 255.0
        
        # Output levels
        out_black = params.get('output_black', 0) / 255.0
        out_white = params.get('output_white', 255) / 255.0
        
        # Normalize to input range
        result = (result / 255.0 - in_black) / (in_white - in_black) * (out_white - out_black) + out_black
        
        # Clamp
        result = np.clip(result, 0, 1) * 255
        
        return result.astype(np.uint8)
    
    def _apply_hue_saturation(self, image: np.ndarray, params: Dict) -> np.ndarray:
        """Apply hue/saturation adjustment"""
        result = image.copy().astype(float)
        
        saturation = params.get('saturation', 100) / 100.0
        hue_shift = params.get('hue', 0) * (np.pi / 180)  # Convert to radians
        
        if saturation != 1.0 or hue_shift != 0:
            # Convert to HSV-like working space
            for y in range(result.shape[0]):
                for x in range(result.shape[1]):
                    r, g, b = result[y, x, :3]
                    
                    # Calculate luminance
                    max_val = max(r, g, b)
                    min_val = min(r, g, b)
                    luma = (max_val + min_val) / 2
                    
                    # Desaturate/saturate
                    if saturation != 1.0 and max_val != min_val:
                        for c in range(3):
                            result[y, x, c] = luma + (result[y, x, c] - luma) * saturation
            
            result = np.clip(result, 0, 255)
        
        return result.astype(np.uint8)
    
    def _apply_fill(self, image: np.ndarray, params: Dict) -> np.ndarray:
        """Apply fill color"""
        fill_color = params.get('color', [0, 0, 0, 255])
        mode = params.get('mode', 'normal')
        
        if mode == 'normal':
            # Replace entire frame with fill color
            h, w = image.shape[:2]
            result = np.zeros((h, w, 4), dtype=np.uint8)
            result[..., :3] = fill_color[:3]
            result[..., 3] = fill_color[3] if len(fill_color) > 3 else 255
            return result
        else:
            # Blend modes would go here
            return image


# Global effects engine instance
effects_engine: Optional[LegacyEffectsEngine] = None


def get_legacy_effects_engine() -> LegacyEffectsEngine:
    """Get or create effects engine instance"""
    global effects_engine
    if effects_engine is None:
        effects_engine = LegacyEffectsEngine()
    return effects_engine
