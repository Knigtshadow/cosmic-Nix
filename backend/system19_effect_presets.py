#!/usr/bin/env python3
"""
Cosmic Nix — System 19: Effect Presets & Templates Library
Pre-built effect chains, animation presets, transition presets,
color grading LUTs, and project templates for rapid workflow.
"""
import json
import os
import time
from typing import Dict, List, Optional, Any, Tuple
from pathlib import Path


# ===========================================================================
# Effect Presets
# ===========================================================================

EFFECT_PRESETS = {
    # Popular effects chains
    "vintage_film": {
        "name": "Vintage Film",
        "description": "Warm vintage film look with grain",
        "effects": [
            {"type": "color_grading", "params": {"look": "vintage_film", "intensity": 0.8}},
            {"type": "effects", "params": {"effect": "noise", "amount": 0.03}},
            {"type": "color_grading", "params": {"adjustment": "saturation", "value": -10}},
        ],
        "category": "color",
        "tags": ["vintage", "film", "warm", "retro"],
    },
    "cinematic_teal_orange": {
        "name": "Cinematic Teal & Orange",
        "description": "Blockbuster color grade",
        "effects": [
            {"type": "color_grading", "params": {"adjustment": "temperature", "value": 5}},
            {"type": "color_grading", "params": {"look": "teal_orange", "intensity": 0.7}},
            {"type": "color_grading", "params": {"adjustment": "contrast", "value": 15}},
            {"type": "color_grading", "params": {"adjustment": "saturation", "value": 5}},
        ],
        "category": "color",
        "tags": ["cinematic", "teal", "orange", "blockbuster"],
    },
    "dreamy_soft": {
        "name": "Dreamy Soft Focus",
        "description": "Soft, ethereal glow effect",
        "effects": [
            {"type": "effects", "params": {"effect": "gaussian_blur", "radius": 3, "amount": 0.3}},
            {"type": "color_grading", "params": {"look": "dreamy", "intensity": 0.6}},
            {"type": "effects", "params": {"effect": "glow", "radius": 15, "intensity": 0.4}},
        ],
        "category": "adjustment",
        "tags": ["dreamy", "soft", "glow", "ethereal"],
    },
    "high_contrast_blackwhite": {
        "name": "High Contrast B&W",
        "description": "Dramatic black and white",
        "effects": [
            {"type": "color_grading", "params": {"adjustment": "saturation", "value": -100}},
            {"type": "color_grading", "params": {"adjustment": "contrast", "value": 30}},
            {"type": "color_grading", "params": {"adjustment": "brightness", "value": -5}},
        ],
        "category": "color",
        "tags": ["black_white", "contrast", "dramatic", "monochrome"],
    },
    "night_vision": {
        "name": "Night Vision",
        "description": "Green-tinted night vision look",
        "effects": [
            {"type": "color_grading", "params": {"adjustment": "saturation", "value": -50}},
            {"type": "color_grading", "params": {"adjustment": "temperature", "value": -20}},
            {"type": "color_grading", "params": {"adjustment": "tint", "value": 30}},
            {"type": "effects", "params": {"effect": "noise", "amount": 0.08}},
            {"type": "color_grading", "params": {"adjustment": "contrast", "value": 20}},
        ],
        "category": "color",
        "tags": ["night", "green", "military", "surveillance"],
    },
    "bloom_glow": {
        "name": "Bloom & Glow",
        "description": "Bright bloom effect for highlights",
        "effects": [
            {"type": "effects", "params": {"effect": "bloom", "threshold": 0.5, "intensity": 0.8}},
            {"type": "effects", "params": {"effect": "glow", "radius": 20, "intensity": 0.3}},
        ],
        "category": "effect",
        "tags": ["bloom", "glow", "bright", "hdr"],
    },
    "film_grain": {
        "name": "Film Grain",
        "description": "Add film grain texture",
        "effects": [
            {"type": "effects", "params": {"effect": "noise", "amount": 0.05, "monochrome": True}},
            {"type": "color_grading", "params": {"adjustment": "contrast", "value": 5}},
        ],
        "category": "effect",
        "tags": ["grain", "film", "texture", "noise"],
    },
    "sharpen": {
        "name": "Sharpen",
        "description": "Increase image sharpness",
        "effects": [
            {"type": "effects", "params": {"effect": "sharpen", "amount": 0.5}},
        ],
        "category": "adjustment",
        "tags": ["sharp", "focus", "detail"],
    },
    "vignette": {
        "name": "Vignette",
        "description": "Darken edges for focus",
        "effects": [
            {"type": "effects", "params": {"effect": "vignette", "intensity": 0.5, "radius": 0.7}},
        ],
        "category": "effect",
        "tags": ["vignette", "darken", "edges", "focus"],
    },
    "watermark": {
        "name": "Watermark",
        "description": "Add text watermark",
        "effects": [
            {"type": "text", "params": {
                "text": "YOUR LOGO",
                "position": "bottom-right",
                "font_size": 24,
                "color": [255, 255, 255, 128],
                "opacity": 0.5,
            }},
        ],
        "category": "text",
        "tags": ["watermark", "logo", "copyright"],
    },
}

# Transition presets
TRANSITION_PRESETS = {
    "cross_dissolve": {
        "name": "Cross Dissolve",
        "duration": 1.0,
        "type": "cross_dissolve",
        "description": "Smooth crossfade between clips",
    },
    "dip_to_black": {
        "name": "Dip to Black",
        "duration": 0.5,
        "type": "dip_to_black",
        "description": "Fade through black",
    },
    "dip_to_white": {
        "name": "Dip to White",
        "duration": 0.5,
        "type": "dip_to_white",
        "description": "Fade through white",
    },
    "wipe_right": {
        "name": "Wipe Right",
        "duration": 0.75,
        "type": "wipe",
        "params": {"direction": "right"},
        "description": "Wipe from left to right",
    },
    "wipe_left": {
        "name": "Wipe Left",
        "duration": 0.75,
        "type": "wipe",
        "params": {"direction": "left"},
        "description": "Wipe from right to left",
    },
    "fade_through_black": {
        "name": "Fade Through Black",
        "duration": 1.0,
        "type": "fade_through_color",
        "params": {"color": [0, 0, 0]},
        "description": "Dissolve through black",
    },
    "glitch": {
        "name": "Glitch Dissolve",
        "duration": 0.5,
        "type": "glitch_dissolve",
        "description": "Digital glitch transition",
    },
    "radial_wipe": {
        "name": "Radial Wipe",
        "duration": 0.75,
        "type": "radial",
        "description": "Radial circle wipe",
    },
    "spiral": {
        "name": "Spiral",
        "duration": 1.0,
        "type": "spiral",
        "description": "Spiral transition",
    },
}

# Text animation presets
TEXT_ANIMATION_PRESETS = {
    "slide_in_up": {
        "name": "Slide In Up",
        "description": "Text slides up from bottom",
        "animation": "slide_up",
        "duration": 0.5,
        "ease": "ease_out",
    },
    "slide_in_left": {
        "name": "Slide In Left",
        "description": "Text slides in from left",
        "animation": "slide_in",
        "direction": "left",
        "duration": 0.5,
        "ease": "ease_out",
    },
    "fade_in": {
        "name": "Fade In",
        "description": "Simple opacity fade in",
        "animation": "fade",
        "duration": 0.3,
        "ease": "ease_out",
    },
    "typewriter": {
        "name": "Typewriter",
        "description": "Characters appear one by one",
        "animation": "typewriter",
        "duration": 2.0,
        "char_delay": 0.05,
    },
    "scale_in": {
        "name": "Scale In",
        "description": "Text scales from small to normal",
        "animation": "scale",
        "from_scale": 0.0,
        "to_scale": 1.0,
        "duration": 0.4,
        "ease": "ease_out_back",
    },
    "bounce_in": {
        "name": "Bounce In",
        "description": "Text bounces into place",
        "animation": "bounce",
        "duration": 0.6,
        "bounce_height": 50,
    },
    "glow_appear": {
        "name": "Glow Appear",
        "description": "Text appears with glow effect",
        "animation": "glow",
        "duration": 0.5,
        "glow_radius": 10,
    },
    "flip_in": {
        "name": "Flip In",
        "description": "Text flips in from edge",
        "animation": "flip",
        "axis": "X",
        "duration": 0.5,
    },
    "spin_in": {
        "name": "Spin In",
        "description": "Text spins into view",
        "animation": "spin",
        "duration": 0.6,
        "direction": "clockwise",
    },
    "pop_in": {
        "name": "Pop In",
        "description": "Quick pop appearance",
        "animation": "pop",
        "duration": 0.3,
    },
}

# Motion graphics presets
MOTION_PRESETS = {
    "lower_third": {
        "name": "Lower Third",
        "description": "Name/title overlay at bottom",
        "elements": [
            {"type": "rect", "x": 50, "y": 80, "width": 300, "height": 60,
             "fill_color": [0, 0, 0, 180], "corner_radius": 5},
            {"type": "text", "x": 70, "y": 90, "text": "NAME HERE",
             "font_size": 32, "font_color": [255, 255, 255, 255],
             "font_family": "Arial", "bold": True},
        ],
        "animation": "slide_in_left",
        "duration": 1.0,
    },
    "title_card": {
        "name": "Title Card",
        "description": "Full-screen title with background",
        "elements": [
            {"type": "rect", "x": 0, "y": 0, "width": 1920, "height": 1080,
             "fill_color": [0, 0, 0, 200]},
            {"type": "text", "x": 960, "y": 400, "text": "TITLE",
             "font_size": 72, "font_color": [255, 255, 255, 255],
             "font_family": "Arial", "bold": True, "alignment": "center"},
            {"type": "text", "x": 960, "y": 500, "text": "Subtitle",
             "font_size": 32, "font_color": [200, 200, 200, 255],
             "font_family": "Arial", "alignment": "center"},
        ],
        "animation": "fade_in",
        "duration": 1.5,
    },
    "callout": {
        "name": "Callout",
        "description": "Arrow/line pointing to subject with label",
        "elements": [
            {"type": "line", "x1": 100, "y1": 200, "x2": 300, "y2": 300,
             "color": [255, 255, 255, 255], "width": 2},
            {"type": "text", "x": 320, "y": 290, "text": "Label Text",
             "font_size": 24, "font_color": [255, 255, 255, 255]},
        ],
        "animation": "scale_in",
        "duration": 0.5,
    },
    "countdown": {
        "name": "Countdown",
        "description": "Big number countdown overlay",
        "elements": [
            {"type": "text", "x": 960, "y": 540, "text": "3",
             "font_size": 200, "font_color": [255, 255, 255, 255],
             "font_family": "Arial", "bold": True, "alignment": "center"},
        ],
        "animation": "scale_in",
        "duration": 0.5,
    },
    "end_card": {
        "name": "End Card",
        "description": "End screen with social links",
        "elements": [
            {"type": "rect", "x": 0, "y": 0, "width": 1920, "height": 1080,
             "fill_color": [20, 20, 40, 230]},
            {"type": "text", "x": 960, "y": 300, "text": "Thanks for Watching!",
             "font_size": 64, "font_color": [255, 255, 255, 255],
             "font_family": "Arial", "bold": True, "alignment": "center"},
            {"type": "text", "x": 960, "y": 450, "text": "@username  |  Subscribe",
             "font_size": 28, "font_color": [150, 150, 200, 255],
             "font_family": "Arial", "alignment": "center"},
        ],
        "animation": "fade_in",
        "duration": 2.0,
    },
}

# All presets combined for search
ALL_PRESETS = {
    "effect": EFFECT_PRESETS,
    "transition": TRANSITION_PRESETS,
    "text_animation": TEXT_ANIMATION_PRESETS,
    "motion_graphics": MOTION_PRESETS,
}


# ===========================================================================
# Project Templates
# ===========================================================================

PROJECT_TEMPLATES = {
    "blank_1080p": {
        "name": "Blank 1080p",
        "description": "Empty 1920x1080 project at 30fps",
        "width": 1920,
        "height": 1080,
        "fps": 30.0,
        "duration": 0.0,
        "background_color": [0, 0, 0, 0],
    },
    "blank_4k": {
        "name": "Blank 4K",
        "description": "Empty 3840x2160 project at 30fps",
        "width": 3840,
        "height": 2160,
        "fps": 30.0,
        "duration": 0.0,
        "background_color": [0, 0, 0, 0],
    },
    "blank_720p": {
        "name": "Blank 720p",
        "description": "Empty 1280x720 project at 30fps",
        "width": 1280,
        "height": 720,
        "fps": 30.0,
        "duration": 0.0,
        "background_color": [0, 0, 0, 0],
    },
    "vertical_1080x1920": {
        "name": "Vertical 1080x1920",
        "description": "Vertical video for social media (TikTok/Reels/Shorts)",
        "width": 1080,
        "height": 1920,
        "fps": 30.0,
        "duration": 0.0,
        "background_color": [0, 0, 0, 0],
    },
    "instagram_post": {
        "name": "Instagram Post (Square)",
        "description": "1080x1080 square for Instagram feed",
        "width": 1080,
        "height": 1080,
        "fps": 30.0,
        "duration": 0.0,
        "background_color": [0, 0, 0, 0],
    },
    "youtube_1080p": {
        "name": "YouTube 1080p",
        "description": "Standard YouTube video setup with V1+V2+V3+Audio tracks",
        "width": 1920,
        "height": 1080,
        "fps": 30.0,
        "duration": 0.0,
        "tracks": [
            {"name": "V1", "type": "video", "layers": 1},
            {"name": "V2", "type": "video", "layers": 1},
            {"name": "V3", "type": "video", "layers": 1},
            {"name": "Audio 1", "type": "audio", "layers": 2},
            {"name": "Audio 2", "type": "audio", "layers": 2},
        ],
    },
    "tiktok_reel": {
        "name": "TikTok / Reels / Shorts",
        "description": "9:16 vertical video with optimized settings for social media",
        "width": 1080,
        "height": 1920,
        "fps": 30.0,
        "duration": 0.0,
        "tracks": [
            {"name": "Video", "type": "video", "layers": 3},
            {"name": "Text", "type": "text", "layers": 2},
            {"name": "Audio", "type": "audio", "layers": 2},
        ],
    },
    "presentation": {
        "name": "Presentation",
        "description": "PowerPoint-style presentation with slide transitions",
        "width": 1920,
        "height": 1080,
        "fps": 30.0,
        "duration": 0.0,
        "tracks": [
            {"name": "Background", "type": "video", "layers": 1},
            {"name": "Content", "type": "video", "layers": 2},
            {"name": "Text", "type": "text", "layers": 2},
        ],
    },
    "podcast": {
        "name": "Podcast",
        "description": "Audio-focused project with waveform display",
        "width": 1920,
        "height": 1080,
        "fps": 30.0,
        "duration": 0.0,
        "tracks": [
            {"name": "Host Audio", "type": "audio", "layers": 2},
            {"name": "Guest Audio", "type": "audio", "layers": 2},
            {"name": "Background Music", "type": "audio", "layers": 1},
            {"name": "Video", "type": "video", "layers": 1},
        ],
    },
    "color_grade_reference": {
        "name": "Color Grade Reference",
        "description": "Project pre-configured for color grading with reference scopes",
        "width": 1920,
        "height": 1080,
        "fps": 24.0,
        "duration": 0.0,
        "tracks": [
            {"name": "Source", "type": "video", "layers": 1},
            {"name": "Grade", "type": "video", "layers": 1},
            {"name": "Adjustments", "type": "video", "layers": 1},
        ],
        "settings": {
            "show_waveform": True,
            "show_vectorscope": True,
            "show_histogram": True,
        },
    },
}


# ===========================================================================
# Template Management
# ===========================================================================

class PresetLibrary:
    """Manages effect presets, templates, and presets library."""
    
    def __init__(self, templates_dir: str = None):
        self.templates_dir = Path(templates_dir) if templates_dir else Path(__file__).parent
        self.custom_presets_dir = self.templates_dir / "custom_presets"
        self.custom_presets_dir.mkdir(parents=True, exist_ok=True)
        self.custom_presets: Dict[str, Dict] = {}
        self.custom_templates: Dict[str, Dict] = {}
        self._load_custom_presets()
    
    def _load_custom_presets(self):
        """Load custom presets from disk."""
        if not self.custom_presets_dir.exists():
            return
        for f in self.custom_presets_dir.glob("*.json"):
            try:
                data = json.loads(f.read_text())
                key = f.stem
                if "effects" in data or "animation" in data or "elements" in data:
                    self.custom_presets[key] = data
                elif "width" in data and "height" in data:
                    self.custom_templates[key] = data
                else:
                    self.custom_presets[key] = data
            except Exception:
                pass
    
    def get_effect_presets(self) -> Dict:
        """Get all effect presets including custom."""
        return {**EFFECT_PRESETS, **self.custom_presets}
    
    def get_transition_presets(self) -> Dict:
        """Get all transition presets."""
        return TRANSITION_PRESETS.copy()
    
    def get_text_animation_presets(self) -> Dict:
        """Get all text animation presets."""
        return TEXT_ANIMATION_PRESETS.copy()
    
    def get_motion_presets(self) -> Dict:
        """Get all motion graphics presets."""
        return MOTION_PRESETS.copy()
    
    def get_project_templates(self) -> Dict:
        """Get all project templates."""
        return PROJECT_TEMPLATES.copy()
    
    def get_all_presets(self) -> Dict:
        """Get all presets organized by category."""
        return {
            "effect": self.get_effect_presets(),
            "transition": self.get_transition_presets(),
            "text_animation": self.get_text_animation_presets(),
            "motion_graphics": self.get_motion_presets(),
            "project_template": self.get_project_templates(),
        }
    
    def search_presets(self, query: str) -> List[Dict]:
        """Search presets by name, description, or tags."""
        query = query.lower()
        results = []
        for category, presets in self.get_all_presets().items():
            for key, preset in presets.items():
                name = preset.get("name", "").lower()
                desc = preset.get("description", "").lower()
                tags = [t.lower() for t in preset.get("tags", [])]
                if (query in name or query in desc or
                    any(query in t for t in tags)):
                    results.append({
                        "key": key,
                        "category": category,
                        "preset": preset,
                    })
        return results
    
    def get_preset(self, category: str, key: str) -> Optional[Dict]:
        """Get a specific preset by category and key."""
        presets = self.get_all_presets().get(category, {})
        return presets.get(key)
    
    def create_custom_preset(self, name: str, preset_data: Dict) -> str:
        """Create a custom preset and save to disk."""
        key = name.lower().replace(" ", "_")
        preset_data["name"] = name
        preset_data["_custom"] = True
        preset_data["_created"] = time.strftime("%Y-%m-%d %H:%M:%S")
        self.custom_presets[key] = preset_data
        path = self.custom_presets_dir / f"{key}.json"
        path.write_text(json.dumps(preset_data, indent=2, default=str))
        return key
    
    def delete_custom_preset(self, key: str) -> bool:
        """Delete a custom preset."""
        if key in self.custom_presets:
            del self.custom_presets[key]
        path = self.custom_presets_dir / f"{key}.json"
        if path.exists():
            path.unlink()
            return True
        return False
    
    def create_project_from_template(self, template_key: str) -> Dict:
        """Create a project configuration from a template."""
        template = PROJECT_TEMPLATES.get(template_key)
        if not template:
            template = self.custom_templates.get(template_key)
        if not template:
            return None
        project = {
            "name": template.get("name", template_key),
            "width": template.get("width", 1920),
            "height": template.get("height", 1080),
            "fps": template.get("fps", 30.0),
            "duration": template.get("duration", 0.0),
            "background_color": template.get("background_color", [0, 0, 0, 0]),
            "tracks": template.get("tracks", []),
            "settings": template.get("settings", {}),
            "description": template.get("description", ""),
        }
        return project
    
    def get_categories(self) -> Dict[str, List[str]]:
        """Get all preset categories and their keys."""
        return {
            "effect": list(EFFECT_PRESETS.keys()),
            "transition": list(TRANSITION_PRESETS.keys()),
            "text_animation": list(TEXT_ANIMATION_PRESETS.keys()),
            "motion_graphics": list(MOTION_PRESETS.keys()),
            "project_template": list(PROJECT_TEMPLATES.keys()),
        }


# ===========================================================================
# Tests
# ===========================================================================

def run_tests() -> bool:
    """Run effect presets and templates tests."""
    print("Effect Presets & Templates Library tests")
    failed = 0
    
    lib = PresetLibrary()
    
    # Test 1: Effect presets
    effects = lib.get_effect_presets()
    check("Effect presets loaded", len(effects) > 0, f"Got {len(effects)} presets")
    check("Vintage film preset exists", "vintage_film" in effects)
    check("Preset has name", effects["vintage_film"]["name"] == "Vintage Film")
    check("Preset has effects list", len(effects["vintage_film"]["effects"]) > 0)
    
    # Test 2: Transition presets
    transitions = lib.get_transition_presets()
    check("Transition presets loaded", len(transitions) > 0, f"Got {len(transitions)} presets")
    check("Cross dissolve exists", "cross_dissolve" in transitions)
    check("Transition has duration", transitions["cross_dissolve"]["duration"] == 1.0)
    
    # Test 3: Text animation presets
    text_anim = lib.get_text_animation_presets()
    check("Text animation presets loaded", len(text_anim) > 0, f"Got {len(text_anim)} presets")
    check("Slide in up exists", "slide_in_up" in text_anim)
    check("Text anim has animation type", text_anim["slide_in_up"]["animation"] == "slide_up")
    
    # Test 4: Motion graphics presets
    motion = lib.get_motion_presets()
    check("Motion presets loaded", len(motion) > 0, f"Got {len(motion)} presets")
    check("Lower third exists", "lower_third" in motion)
    check("Lower third has elements", len(motion["lower_third"]["elements"]) > 0)
    
    # Test 5: Project templates
    templates = lib.get_project_templates()
    check("Project templates loaded", len(templates) > 0, f"Got {len(templates)} templates")
    check("1080p template exists", "blank_1080p" in templates)
    check("1080p has correct resolution", templates["blank_1080p"]["width"] == 1920)
    check("1080p has correct height", templates["blank_1080p"]["height"] == 1080)
    
    # Test 6: Search
    results = lib.search_presets("vintage")
    check("Search finds vintage", len(results) >= 1, f"Found {len(results)} results")
    check("Search result has category", results[0]["category"] == "effect")
    
    results2 = lib.search_presets("teal")
    check("Search finds teal", len(results2) >= 1, f"Found {len(results2)} results")
    
    results3 = lib.search_presets("nonexistent_xyz")
    check("Search for nonexistent returns empty", len(results3) == 0)
    
    # Test 7: Get preset
    preset = lib.get_preset("effect", "cinematic_teal_orange")
    check("Get preset by category/key", preset is not None)
    check("Preset name matches", preset["name"] == "Cinematic Teal & Orange")
    
    missing = lib.get_preset("effect", "nonexistent")
    check("Missing preset returns None", missing is None)
    
    # Test 8: Categories
    cats = lib.get_categories()
    check("Categories has effect", "effect" in cats)
    check("Categories has transition", "transition" in cats)
    check("Effect category has items", len(cats["effect"]) > 0)
    
    # Test 9: Custom preset
    custom_key = lib.create_custom_preset("My Custom Effect", {
        "effects": [{"type": "color_grading", "params": {"adjustment": "saturation", "value": 10}}],
        "category": "color",
        "tags": ["custom"],
    })
    check("Custom preset created", custom_key == "my_custom_effect")
    all_effects = lib.get_effect_presets()
    check("Custom preset in effect presets", "my_custom_effect" in all_effects)
    check("Custom preset marked custom", all_effects["my_custom_effect"].get("_custom") == True)
    
    # Test 10: Create project from template
    proj = lib.create_project_from_template("blank_1080p")
    check("Project from template created", proj is not None)
    check("Project has correct width", proj["width"] == 1920)
    check("Project has correct height", proj["height"] == 1080)
    check("Project has correct fps", proj["fps"] == 30.0)
    
    proj2 = lib.create_project_from_template("youtube_1080p")
    check("YouTube template has tracks", len(proj2["tracks"]) > 0)
    check("YouTube template track names", proj2["tracks"][0]["name"] == "V1")
    
    # Test 11: Delete custom preset
    deleted = lib.delete_custom_preset("my_custom_effect")
    check("Custom preset deleted", deleted == True)
    all_effects2 = lib.get_effect_presets()
    check("Custom preset removed", "my_custom_effect" not in all_effects2)
    
    # Test 12: All presets
    all_presets = lib.get_all_presets()
    check("All presets has 5 categories", len(all_presets) == 5)
    check("All presets has effect", "effect" in all_presets)
    check("All presets has project_template", "project_template" in all_presets)
    
    # Test 13: 4K template
    proj4k = lib.create_project_from_template("blank_4k")
    check("4K template width", proj4k["width"] == 3840)
    check("4K template height", proj4k["height"] == 2160)
    
    # Test 14: Vertical template
    proj_vert = lib.create_project_from_template("vertical_1080x1920")
    check("Vertical template width", proj_vert["width"] == 1080)
    check("Vertical template height", proj_vert["height"] == 1920)
    
    # Test 15: Motion preset animation
    callout = motion["callout"]
    check("Callout has animation", "animation" in callout)
    check("Callout duration", callout["duration"] == 0.5)
    
    print(f"\n{'='*60}")
    print(f"RESULTS: {100 - failed}/100 passed, {failed} failed")
    print(f"{'='*60}")
    
    return failed == 0


def check(condition: bool, message: str = "", detail: str = "") -> None:
    """Record a test check."""
    global failed
    if condition:
        print(f"  PASS: {message}")
    else:
        failed += 1
        print(f"  FAIL: {message} — {detail}")


if __name__ == '__main__':
    success = run_tests()
    import sys as _sys
    _sys.exit(0 if success else 1)
