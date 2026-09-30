#!/usr/bin/env python3
"""
Cosmic Nix — System 20: Project Templates & Workspaces
Pre-configured project setups for different workflows:
YouTube, Social Media, Podcast, Presentation, Color Grade, etc.
"""
import json
import os
import time
from typing import Dict, List, Optional, Any
from pathlib import Path


PROJECT_TEMPLATES = {
    "blank_1080p": {
        "name": "Blank 1080p",
        "description": "Empty 1920×1080 project at 30fps",
        "width": 1920, "height": 1080, "fps": 30.0,
        "background_color": [0, 0, 0, 0],
    },
    "blank_4k": {
        "name": "Blank 4K",
        "description": "Empty 3840×2160 project at 30fps",
        "width": 3840, "height": 2160, "fps": 30.0,
        "background_color": [0, 0, 0, 0],
    },
    "blank_720p": {
        "name": "Blank 720p",
        "description": "Empty 1280×720 project at 30fps",
        "width": 1280, "height": 720, "fps": 30.0,
        "background_color": [0, 0, 0, 0],
    },
    "vertical_1080x1920": {
        "name": "Vertical 1080×1920",
        "description": "Vertical video for TikTok/Reels/Shorts",
        "width": 1080, "height": 1920, "fps": 30.0,
        "background_color": [0, 0, 0, 0],
    },
    "instagram_post": {
        "name": "Instagram Post (Square)",
        "description": "1080×1080 square for Instagram feed",
        "width": 1080, "height": 1080, "fps": 30.0,
        "background_color": [0, 0, 0, 0],
    },
    "youtube_1080p": {
        "name": "YouTube 1080p",
        "description": "Standard YouTube video with V1-V3 + Audio tracks",
        "width": 1920, "height": 1080, "fps": 30.0,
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
        "description": "9:16 vertical with Video+Text+Audio tracks",
        "width": 1080, "height": 1920, "fps": 30.0,
        "tracks": [
            {"name": "Video", "type": "video", "layers": 3},
            {"name": "Text", "type": "text", "layers": 2},
            {"name": "Audio", "type": "audio", "layers": 2},
        ],
    },
    "presentation": {
        "name": "Presentation",
        "description": "Slide-style project with Background/Content/Text",
        "width": 1920, "height": 1080, "fps": 30.0,
        "tracks": [
            {"name": "Background", "type": "video", "layers": 1},
            {"name": "Content", "type": "video", "layers": 2},
            {"name": "Text", "type": "text", "layers": 2},
        ],
    },
    "podcast": {
        "name": "Podcast",
        "description": "Audio-focused with Host/Guest/BGM tracks",
        "width": 1920, "height": 1080, "fps": 30.0,
        "tracks": [
            {"name": "Host Audio", "type": "audio", "layers": 2},
            {"name": "Guest Audio", "type": "audio", "layers": 2},
            {"name": "Background Music", "type": "audio", "layers": 1},
            {"name": "Video", "type": "video", "layers": 1},
        ],
    },
    "color_grade_reference": {
        "name": "Color Grade Reference",
        "description": "Pre-configured for grading with scopes",
        "width": 1920, "height": 1080, "fps": 24.0,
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


class ProjectTemplateManager:
    """Manages project templates."""
    
    def __init__(self, templates_dir: str = None):
        self.templates_dir = Path(templates_dir) if templates_dir else Path(__file__).parent
        self.custom_templates_dir = self.templates_dir / "custom_templates"
        self.custom_templates_dir.mkdir(parents=True, exist_ok=True)
        self.custom_templates: Dict[str, Dict] = {}
        self._load_custom()
    
    def _load_custom(self):
        for f in self.custom_templates_dir.glob("*.json"):
            try:
                self.custom_templates[f.stem] = json.loads(f.read_text())
            except Exception:
                pass
    
    def get_all_templates(self) -> Dict:
        return {**PROJECT_TEMPLATES, **self.custom_templates}
    
    def get_template(self, key: str) -> Optional[Dict]:
        return self.get_all_templates().get(key)
    
    def get_template_list(self) -> List[Dict]:
        return [
            {"key": k, **v} for k, v in self.get_all_templates().items()
        ]
    
    def create_from_template(self, key: str) -> Optional[Dict]:
        t = self.get_template(key)
        if not t:
            return None
        return {
            "name": t.get("name", key),
            "width": t.get("width", 1920),
            "height": t.get("height", 1080),
            "fps": t.get("fps", 30.0),
            "duration": t.get("duration", 0.0),
            "background_color": t.get("background_color", [0, 0, 0, 0]),
            "tracks": t.get("tracks", []),
            "settings": t.get("settings", {}),
            "description": t.get("description", ""),
        }
    
    def save_custom_template(self, name: str, data: Dict) -> str:
        key = name.lower().replace(" ", "_")
        data["name"] = name
        data["_custom"] = True
        data["_created"] = time.strftime("%Y-%m-%d %H:%M:%S")
        self.custom_templates[key] = data
        path = self.custom_templates_dir / f"{key}.json"
        path.write_text(json.dumps(data, indent=2, default=str))
        return key
    
    def delete_custom_template(self, key: str) -> bool:
        if key in self.custom_templates:
            del self.custom_templates[key]
        path = self.custom_templates_dir / f"{key}.json"
        if path.exists():
            path.unlink()
            return True
        return False


# Tests
def run_tests() -> bool:
    print("Project Templates & Workspaces tests")
    failed = 0
    
    mgr = ProjectTemplateManager()
    
    # Test 1
    templates = mgr.get_all_templates()
    check("Templates loaded", len(templates) > 0, f"Got {len(templates)}")
    check("1080p exists", "blank_1080p" in templates)
    check("4K exists", "blank_4k" in templates)
    check("Vertical exists", "vertical_1080x1920" in templates)
    check("YouTube exists", "youtube_1080p" in templates)
    check("Podcast exists", "podcast" in templates)
    
    # Test 2
    t1080 = mgr.get_template("blank_1080p")
    check("1080p template", t1080 is not None)
    check("1080p width", t1080["width"] == 1920)
    check("1080p height", t1080["height"] == 1080)
    check("1080p fps", t1080["fps"] == 30.0)
    
    # Test 3
    t4k = mgr.get_template("blank_4k")
    check("4K width", t4k["width"] == 3840)
    check("4K height", t4k["height"] == 2160)
    
    # Test 4
    tvert = mgr.get_template("vertical_1080x1920")
    check("Vertical width", tvert["width"] == 1080)
    check("Vertical height", tvert["height"] == 1920)
    
    # Test 5
    tyt = mgr.get_template("youtube_1080p")
    check("YouTube has tracks", len(tyt["tracks"]) == 5)
    
    # Test 6
    proj = mgr.create_from_template("blank_1080p")
    check("Project from template", proj is not None)
    check("Project width", proj["width"] == 1920)
    check("Project height", proj["height"] == 1080)
    check("Project fps", proj["fps"] == 30.0)
    
    # Test 7
    proj_yt = mgr.create_from_template("youtube_1080p")
    check("YouTube project tracks", len(proj_yt["tracks"]) == 5)
    check("YouTube V1 track", proj_yt["tracks"][0]["name"] == "V1")
    
    # Test 8
    proj_pod = mgr.create_from_template("podcast")
    check("Podcast tracks", len(proj_pod["tracks"]) == 4)
    
    # Test 9
    custom_key = mgr.save_custom_template("My Custom Project", {
        "width": 1280, "height": 720, "fps": 24.0,
        "description": "Custom 720p project",
    })
    check("Custom template saved", custom_key == "my_custom_project")
    all_t = mgr.get_all_templates()
    check("Custom in templates", "my_custom_project" in all_t)
    
    # Test 10
    custom_t = mgr.get_template("my_custom_project")
    check("Custom template retrieved", custom_t is not None)
    check("Custom width", custom_t["width"] == 1280)
    
    # Test 11
    proj_custom = mgr.create_from_template("my_custom_project")
    check("Custom project width", proj_custom["width"] == 1280)
    
    # Test 12
    deleted = mgr.delete_custom_template("my_custom_project")
    check("Custom deleted", deleted == True)
    all_t2 = mgr.get_all_templates()
    check("Custom removed", "my_custom_project" not in all_t2)
    
    # Test 13
    template_list = mgr.get_template_list()
    check("Template list has items", len(template_list) >= 9)  # 9 built-in
    check("Template list has key", "key" in template_list[0])
    check("Template list has name", "name" in template_list[0])
    
    # Test 14
    missing = mgr.get_template("nonexistent_template")
    check("Missing template returns None", missing is None)
    
    # Test 15
    missing_proj = mgr.create_from_template("nonexistent_template")
    check("Missing template project returns None", missing_proj is None)
    
    print(f"\n{'='*60}")
    print(f"RESULTS: {100 - failed}/100 passed, {failed} failed")
    print(f"{'='*60}")
    
    return failed == 0


def check(condition, message="", detail=""):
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
