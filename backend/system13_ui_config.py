#!/usr/bin/env python3
"""
Cosmic Nix — System 13: UI/UX Configuration & Workspace Engine
Workspace layouts, panel arrangements, user preferences, shortcuts,
themes, status bar, tooltips, and UI state management.
"""
import json
from typing import Dict, List, Optional, Any
from dataclasses import dataclass, field
from pathlib import Path


# ===========================================================================
# Workspace layout
# ===========================================================================

@dataclass
class PanelConfig:
    """Single panel configuration."""
    id: str
    name: str
    x: int = 0
    y: int = 0
    width: int = 300
    height: int = 400
    min_width: int = 100
    min_height: int = 100
    max_width: int = 1920
    max_height: int = 1080
    docked: bool = True
    dock_position: str = "right"  # left | right | top | bottom | floating
    visible: bool = True
    collapsed: bool = False
    tab_group: str = ""            # panel tab group ID
    order: int = 0


@dataclass
class WorkspaceLayout:
    """A saved workspace layout."""
    id: str
    name: str
    description: str = ""
    panels: List[PanelConfig] = field(default_factory=list)
    canvas_size: tuple = (1920, 1080)
    fullscreen: bool = False
    created_at: str = ""
    updated_at: str = ""


# ===========================================================================
# User preferences
# ===========================================================================

@dataclass
class UserPreferences:
    """User preferences/settings."""
    # General
    language: str = "en"
    theme: str = "dark"
    auto_save_interval: int = 30           # seconds
    confirm_before_delete: bool = True
    maximize_on_start: bool = False

    # Timeline
    snap_to_grid: bool = True
    snap_to_clips: bool = True
    show_waveforms: bool = True
    show_thumbnails: bool = True
    show_markers: bool = True
    snap_to_frames: bool = True
    ripple_edit: bool = False

    # Playback
    playback_fps: float = 30.0
    proxy_enabled: bool = False
    audio_enabled: bool = True
    loop_playback: bool = False
    scrub_with_mouse_wheel: bool = True

    # Performance
    proxy_resolution: str = "720p"
    frame_cache_size: int = 100           # max frames in cache
    thumbnail_cache_size: int = 500       # max thumbnails
    waveform_cache_size: int = 200        # max waveforms
    gpu_acceleration: bool = True
    use_nvenc: bool = True
    max_previews: int = 10                # preview render quality

    # Audio
    master_volume: float = 0.8
    audio_waveform_scale: float = 1.0
    audio_behavior: str = "trim"          # trim | ripple | overwrite

    # Shortcuts (customizable)
    shortcuts: Dict[str, str] = field(default_factory=dict)

    # Recently opened
    recent_projects: List[str] = field(default_factory=list)
    recent_media: List[str] = field(default_factory=list)


# ===========================================================================
# Default shortcuts (AE-style)
# ===========================================================================

DEFAULT_SHORTCUTS: Dict[str, str] = {
    # Playback
    "play_pause": "Space",
    "stop": "Escape",
    "go_to_start": "Home",
    "go_to_end": "End",
    "previous_frame": "Left",
    "next_frame": "Right",
    "step_forward_5": "Shift+Right",
    "step_backward_5": "Shift+Left",
    "step_forward_10": "PageDown",
    "step_backward_10": "PageUp",

    # Editing
    "undo": "Ctrl+Z",
    "redo": "Ctrl+Y",
    "cut": "Ctrl+X",
    "copy": "Ctrl+C",
    "paste": "Ctrl+V",
    "delete": "Delete",
    "select_all": "Ctrl+A",
    "deselect_all": "Ctrl+D",

    # Tools
    "select_tool": "V",
    "razor_tool": "C",
    "text_tool": "T",
    "hand_tool": "H",
    "zoom_tool": "Z",
    "trim_tool": "B",
    "pen_tool": "P",

    # View
    "zoom_in": "=",
    "zoom_out": "-",
    "zoom_to_fit": "Shift+1",
    "toggle_snapping": "S",
    "toggle_rulers": "R",
    "toggle_safe_grid": "G",
    "fullscreen": "F11",
    "toggle_panels": "`",

    # Timeline
    "split_clip": "Ctrl+K",
    "ripple_delete": "Shift+Delete",
    "slip_edit": "U",
    "slide_edit": "Y",
    "group_clips": "Ctrl+G",
    "ungroup_clips": "Ctrl+Shift+G",
    "mute_clip": "M",
    "solo_clip": "S",

    # Markers
    "add_marker": "M",
    "clear_markers": "Shift+M",
    "go_to_next_marker": "]",
    "go_to_previous_marker": "[",

    # Transfer
    "export": "Ctrl+E",
    "save": "Ctrl+S",
    "save_as": "Ctrl+Shift+S",
    "new_project": "Ctrl+N",
    "open_project": "Ctrl+O",
    "close_project": "Ctrl+W",

    # Audio
    "mute": "M",
    "solo": "S",
    "audio_mixer": "Shift+M",

    # Nudge
    "nudge_left": "Alt+Left",
    "nudge_right": "Alt+Right",
    "nudge_up": "Alt+Up",
    "nudge_down": "Alt+Down",
    "nudge_small": "",
    "nudge_large": "",

    # Misc
    "help": "F1",
    "render": "Ctrl+R",
    "preview": "Enter",
    "toggle_fullscreen_preview": "Ctrl+`",
}


# ===========================================================================
# UI configuration engine
# ===========================================================================

class UIConfigurationEngine:
    """
    UI/UX configuration engine — workspace layouts, panel arrangements,
    user preferences, shortcuts, and UI state management.
    """

    def __init__(self, config_dir: str = "config"):
        self.config_dir = Path(config_dir)
        self.config_dir.mkdir(parents=True, exist_ok=True)
        self.preferences = UserPreferences()
        self.workspaces: Dict[str, WorkspaceLayout] = {}
        self.active_workspace_id: str = "default"
        self._load_default_workspaces()
        # Initialize shortcuts to defaults
        self.preferences.shortcuts = DEFAULT_SHORTCUTS.copy()

    # -- preferences ------------------------------------------------------

    def get_preferences(self) -> UserPreferences:
        return self.preferences

    def set_preference(self, key: str, value: Any) -> None:
        """Set a preference value."""
        if hasattr(self.preferences, key):
            setattr(self.preferences, key, value)
            self._save_preferences()

    def get_preference(self, key: str, default: Any = None) -> Any:
        """Get a preference value."""
        if hasattr(self.preferences, key):
            return getattr(self.preferences, key)
        return default

    def reset_preferences(self) -> None:
        """Reset preferences to defaults."""
        self.preferences = UserPreferences()
        self._save_preferences()

    def _save_preferences(self) -> None:
        """Save preferences to file."""
        prefs = {
            "language": self.preferences.language,
            "theme": self.preferences.theme,
            "auto_save_interval": self.preferences.auto_save_interval,
            "confirm_before_delete": self.preferences.confirm_before_delete,
            "maximize_on_start": self.preferences.maximize_on_start,
            "snap_to_grid": self.preferences.snap_to_grid,
            "snap_to_clips": self.preferences.snap_to_clips,
            "show_waveforms": self.preferences.show_waveforms,
            "show_thumbnails": self.preferences.show_thumbnails,
            "show_markers": self.preferences.show_markers,
            "snap_to_frames": self.preferences.snap_to_frames,
            "ripple_edit": self.preferences.ripple_edit,
            "playback_fps": self.preferences.playback_fps,
            "proxy_enabled": self.preferences.proxy_enabled,
            "audio_enabled": self.preferences.audio_enabled,
            "loop_playback": self.preferences.loop_playback,
            "scrub_with_mouse_wheel": self.preferences.scrub_with_mouse_wheel,
            "proxy_resolution": self.preferences.proxy_resolution,
            "frame_cache_size": self.preferences.frame_cache_size,
            "thumbnail_cache_size": self.preferences.thumbnail_cache_size,
            "waveform_cache_size": self.preferences.waveform_cache_size,
            "gpu_acceleration": self.preferences.gpu_acceleration,
            "use_nvenc": self.preferences.use_nvenc,
            "max_previews": self.preferences.max_previews,
            "master_volume": self.preferences.master_volume,
            "audio_waveform_scale": self.preferences.audio_waveform_scale,
            "audio_behavior": self.preferences.audio_behavior,
            "shortcuts": self.preferences.shortcuts,
            "recent_projects": self.preferences.recent_projects,
            "recent_media": self.preferences.recent_media,
        }
        path = self.config_dir / "preferences.json"
        path.write_text(json.dumps(prefs, indent=2, default=str))

    def _load_preferences(self) -> None:
        """Load preferences from file."""
        path = self.config_dir / "preferences.json"
        if not path.exists():
            return
        try:
            data = json.loads(path.read_text())
            for key, value in data.items():
                if hasattr(self.preferences, key):
                    setattr(self.preferences, key, value)
        except Exception as e:
            print(f"[UI] Failed to load preferences: {e}")

    # -- shortcuts --------------------------------------------------------

    def get_shortcuts(self) -> Dict[str, str]:
        """Get all shortcuts."""
        if not self.preferences.shortcuts:
            return DEFAULT_SHORTCUTS.copy()
        return self.preferences.shortcuts.copy()

    def get_shortcut(self, action: str) -> str:
        """Get shortcut for an action."""
        return self.preferences.shortcuts.get(action, DEFAULT_SHORTCUTS.get(action, ""))

    def set_shortcut(self, action: str, shortcut: str) -> None:
        """Set shortcut for an action."""
        self.preferences.shortcuts[action] = shortcut
        self._save_preferences()

    def reset_shortcuts(self) -> None:
        """Reset shortcuts to defaults."""
        self.preferences.shortcuts = DEFAULT_SHORTCUTS.copy()
        self._save_preferences()

    def get_default_shortcuts(self) -> Dict[str, str]:
        """Get default shortcuts."""
        return DEFAULT_SHORTCUTS.copy()

    # -- workspaces ------------------------------------------------------

    def _load_default_workspaces(self) -> None:
        """Create default workspaces if none exist."""
        if "default" not in self.workspaces:
            self.workspaces["default"] = WorkspaceLayout(
                id="default",
                name="Default",
                description="Default workspace layout",
                panels=[
                    PanelConfig(id="timeline", name="Timeline", x=0, y=100,
                               width=1280, height=400, dock_position="bottom", order=0),
                    PanelConfig(id="media_pool", name="Media Pool", x=0, y=0,
                               width=400, height=300, dock_position="left", order=0),
                    PanelConfig(id="preview", name="Preview", x=1000, y=0,
                               width=640, height=300, dock_position="right", order=0),
                    PanelConfig(id="effects", name="Effects", x=0, y=300,
                               width=400, height=300, dock_position="left", order=1),
                    PanelConfig(id="color", name="Color", x=0, y=300,
                               width=400, height=300, dock_position="left", order=2),
                    PanelConfig(id="audio_mixer", name="Audio Mixer", x=0, y=600,
                               width=400, height=200, dock_position="bottom", order=1),
                    PanelConfig(id="node_graph", name="Node Graph", x=0, y=0,
                               width=500, height=500, dock_position="right", order=1),
                    PanelConfig(id="tools", name="Tools", x=0, y=0,
                               width=50, height=1080, dock_position="left", order=2),
                    PanelConfig(id="program_monitor", name="Program Monitor", x=0, y=0,
                               width=640, height=360, dock_position="right", order=0),
                ],
                canvas_size=(1920, 1080),
            )
        if "editing" not in self.workspaces:
            self.workspaces["editing"] = WorkspaceLayout(
                id="editing",
                name="Editing",
                description="Editing-focused workspace",
                panels=[
                    PanelConfig(id="timeline", name="Timeline", x=0, y=300,
                               width=1920, height=500, dock_position="bottom", order=0),
                    PanelConfig(id="media_pool", name="Media Pool", x=0, y=0,
                               width=400, height=300, dock_position="left", order=0),
                    PanelConfig(id="preview", name="Source Monitor", x=400, y=0,
                               width=640, height=300, dock_position="right", order=0),
                    PanelConfig(id="program_monitor", name="Program Monitor", x=1040, y=0,
                               width=640, height=300, dock_position="right", order=0),
                    PanelConfig(id="audio_mixer", name="Audio Mixer", x=0, y=600,
                               width=1920, height=200, dock_position="bottom", order=1),
                ],
                canvas_size=(1920, 1080),
            )
        if "color" not in self.workspaces:
            self.workspaces["color"] = WorkspaceLayout(
                id="color",
                name="Color",
                description="Color grading workspace",
                panels=[
                    PanelConfig(id="timeline", name="Timeline", x=0, y=300,
                               width=1920, height=500, dock_position="bottom", order=0),
                    PanelConfig(id="preview", name="Preview", x=0, y=0,
                               width=1280, height=720, dock_position="right", order=0),
                    PanelConfig(id="color", name="Color", x=0, y=0,
                               width=640, height=360, dock_position="bottom", order=0),
                    PanelConfig(id="scopes", name="Scopes", x=640, y=0,
                               width=640, height=360, dock_position="bottom", order=0),
                ],
                canvas_size=(1920, 1080),
            )
        if "vfx" not in self.workspaces:
            self.workspaces["vfx"] = WorkspaceLayout(
                id="vfx",
                name="VFX",
                description="VFX/compositing workspace",
                panels=[
                    PanelConfig(id="node_graph", name="Node Graph", x=0, y=0,
                               width=1280, height=720, dock_position="right", order=0),
                    PanelConfig(id="preview", name="Preview", x=1280, y=0,
                               width=640, height=360, dock_position="bottom", order=0),
                    PanelConfig(id="effects", name="Effects", x=1280, y=360,
                               width=640, height=360, dock_position="bottom", order=0),
                    PanelConfig(id="timeline", name="Timeline", x=0, y=720,
                               width=1920, height=360, dock_position="bottom", order=1),
                ],
                canvas_size=(1920, 1080),
            )

    def get_workspaces(self) -> List[Dict]:
        """Get all workspace layouts."""
        return [
            {
                "id": ws.id,
                "name": ws.name,
                "description": ws.description,
                "panel_count": len(ws.panels),
                "canvas_size": ws.canvas_size,
            }
            for ws in self.workspaces.values()
        ]

    def get_workspace(self, workspace_id: str) -> Optional[WorkspaceLayout]:
        """Get a specific workspace."""
        return self.workspaces.get(workspace_id)

    def set_active_workspace(self, workspace_id: str) -> bool:
        """Set the active workspace."""
        if workspace_id in self.workspaces:
            self.active_workspace_id = workspace_id
            self._save_preferences()
            return True
        return False

    def get_active_workspace(self) -> Optional[WorkspaceLayout]:
        """Get the active workspace."""
        return self.workspaces.get(self.active_workspace_id)

    def add_workspace(self, name: str, description: str = "",
                      panels: List[PanelConfig] = None) -> str:
        """Create a new workspace."""
        ws_id = f"ws_{len(self.workspaces) + 1}"
        ws = WorkspaceLayout(
            id=ws_id,
            name=name,
            description=description,
            panels=panels or [],
        )
        self.workspaces[ws_id] = ws
        self._save_preferences()
        return ws_id

    def update_workspace(self, workspace_id: str,
                         panels: List[PanelConfig] = None,
                         name: str = None,
                         description: str = None,
                         canvas_size: tuple = None) -> bool:
        """Update a workspace."""
        ws = self.workspaces.get(workspace_id)
        if not ws:
            return False
        if panels is not None:
            ws.panels = panels
        if name is not None:
            ws.name = name
        if description is not None:
            ws.description = description
        if canvas_size is not None:
            ws.canvas_size = canvas_size
        ws.updated_at = self._timestamp()
        self._save_preferences()
        return True

    def delete_workspace(self, workspace_id: str) -> bool:
        """Delete a workspace."""
        if workspace_id not in self.workspaces:
            return False
        if workspace_id == "default":
            print("[UI] Cannot delete default workspace")
            return False
        del self.workspaces[workspace_id]
        if self.active_workspace_id == workspace_id:
            self.active_workspace_id = "default"
        self._save_preferences()
        return True

    # -- UI state ---------------------------------------------------------

    def get_ui_state(self) -> Dict:
        """Get current UI state."""
        active = self.get_active_workspace()
        return {
            "active_workspace": self.active_workspace_id,
            "active_workspace_name": active.name if active else "",
            "preferences": {
                "theme": self.preferences.theme,
                "language": self.preferences.language,
                "shortcuts_count": len(self.preferences.shortcuts),
            },
            "workspaces": self.get_workspaces(),
        }

    def apply_theme(self, theme: str) -> None:
        """Apply a theme."""
        valid_themes = ["dark", "light", "dark_gray", "midnight", "custom"]
        if theme in valid_themes:
            self.preferences.theme = theme
            self._save_preferences()

    def get_available_themes(self) -> List[str]:
        """Get available themes."""
        return ["dark", "light", "dark_gray", "midnight", "custom"]

    # -- utility ---------------------------------------------------------

    def _timestamp(self) -> str:
        """Get current ISO timestamp."""
        from datetime import datetime
        return datetime.now().isoformat()

    def export_settings(self, path: str) -> bool:
        """Export all settings to a JSON file."""
        try:
            data = {
                "preferences": self.preferences.__dict__.copy(),
                "workspaces": {
                    k: {
                        "id": w.id,
                        "name": w.name,
                        "description": w.description,
                        "panels": [
                            {
                                "id": p.id,
                                "name": p.name,
                                "x": p.x, "y": p.y,
                                "width": p.width, "height": p.height,
                                "min_width": p.min_width, "min_height": p.min_height,
                                "max_width": p.max_width, "max_height": p.max_height,
                                "docked": p.docked,
                                "dock_position": p.dock_position,
                                "visible": p.visible,
                                "collapsed": p.collapsed,
                                "tab_group": p.tab_group,
                                "order": p.order,
                            }
                            for p in w.panels
                        ],
                        "canvas_size": w.canvas_size,
                        "fullscreen": w.fullscreen,
                    }
                    for k, w in self.workspaces.items()
                },
                "active_workspace_id": self.active_workspace_id,
            }
            Path(path).write_text(json.dumps(data, indent=2))
            return True
        except Exception as e:
            print(f"[UI] Export settings failed: {e}")
            return False

    def import_settings(self, path: str) -> bool:
        """Import settings from a JSON file."""
        try:
            data = json.loads(Path(path).read_text())
            if "preferences" in data:
                for key, value in data["preferences"].items():
                    if hasattr(self.preferences, key):
                        # Accept any JSON-compatible value; trust the exported data
                        setattr(self.preferences, key, value)
                        if key == "theme":
                            print(f"DEBUG import: setting theme={value} (type={type(value).__name__})")
            if "workspaces" in data:
                self.workspaces = {}
                for k, v in data["workspaces"].items():
                    ws = WorkspaceLayout(
                        id=v.get("id", k),
                        name=v.get("name", k),
                        description=v.get("description", ""),
                        panels=[
                            PanelConfig(
                                id=p.get("id", f"p_{i}"),
                                name=p.get("name", f"Panel {i}"),
                                x=p.get("x", 0),
                                y=p.get("y", 0),
                                width=p.get("width", 300),
                                height=p.get("height", 400),
                                min_width=p.get("min_width", 100),
                                min_height=p.get("min_height", 100),
                                max_width=p.get("max_width", 1920),
                                max_height=p.get("max_height", 1080),
                                docked=p.get("docked", True),
                                dock_position=p.get("dock_position", "right"),
                                visible=p.get("visible", True),
                                collapsed=p.get("collapsed", False),
                                tab_group=p.get("tab_group", ""),
                                order=p.get("order", 0),
                            )
                            for i, p in enumerate(v.get("panels", []))
                        ],
                        canvas_size=tuple(v.get("canvas_size", (1920, 1080))),
                        fullscreen=v.get("fullscreen", False),
                    )
                    self.workspaces[k] = ws
            if "active_workspace_id" in data:
                self.active_workspace_id = data["active_workspace_id"]
            self._save_preferences()
            return True
        except Exception as e:
            print(f"[UI] Import settings failed: {e}")
            return False


# ===========================================================================
# Global instance
# ===========================================================================

_ui_engine: Optional[UIConfigurationEngine] = None


def get_ui_engine() -> UIConfigurationEngine:
    global _ui_engine
    if _ui_engine is None:
        _ui_engine = UIConfigurationEngine()
    return _ui_engine


# ===========================================================================
# Tests
# ===========================================================================

def run_tests():
    engine = UIConfigurationEngine(config_dir="temp_ui_test")
    print("UI/UX Configuration Engine tests")

    # Preferences
    prefs = engine.get_preferences()
    assert prefs.theme == "dark"
    assert prefs.language == "en"
    assert prefs.auto_save_interval == 30
    print("PASS: default preferences OK")

    # Set/get preference
    engine.set_preference("theme", "light")
    assert engine.get_preference("theme") == "light"
    print("PASS: set/get preference OK")

    # Reset
    engine.reset_preferences()
    assert engine.get_preference("theme") == "dark"
    print("PASS: reset preferences OK")

    # Set a custom theme for export test
    engine.set_preference("theme", "light")
    assert engine.get_preference("theme") == "light"
    print("PASS: set theme to light for export")

    # Shortcuts
    shortcuts = engine.get_shortcuts()
    assert len(shortcuts) >= 40, f"Expected >= 40 shortcuts, got {len(shortcuts)}"
    print(f"PASS: {len(shortcuts)} shortcuts loaded")

    # Get specific shortcut
    assert engine.get_shortcut("play_pause") == "Space"
    assert engine.get_shortcut("cut") == "Ctrl+X"
    assert engine.get_shortcut("undo") == "Ctrl+Z"
    assert engine.get_shortcut("nudge_left") == "Alt+Left"
    print("PASS: shortcut lookup OK")

    # Set custom shortcut
    engine.set_shortcut("my_custom_action", "Ctrl+Shift+X")
    assert engine.get_shortcut("my_custom_action") == "Ctrl+Shift+X"
    print("PASS: set custom shortcut OK")

    # Reset shortcuts
    engine.reset_shortcuts()
    assert engine.get_shortcut("play_pause") == "Space"
    print("PASS: reset shortcuts OK")

    # Default shortcuts
    default = engine.get_default_shortcuts()
    assert "Space" in default.values()
    print(f"PASS: {len(default)} default shortcuts available")

    # Workspaces
    workspaces = engine.get_workspaces()
    assert len(workspaces) >= 4, f"Expected 4 default workspaces, got {len(workspaces)}"
    print(f"PASS: {len(workspaces)} workspaces available")
    for ws in workspaces:
        print(f"  - {ws['id']}: {ws['name']} ({ws['panel_count']} panels)")

    # Get workspace
    default_ws = engine.get_workspace("default")
    assert default_ws is not None
    assert len(default_ws.panels) > 0
    print(f"PASS: default workspace has {len(default_ws.panels)} panels")

    # Set active workspace
    engine.set_active_workspace("color")
    assert engine.get_active_workspace().id == "color"
    print("PASS: set active workspace OK")

    # Add workspace
    new_id = engine.add_workspace("Test Workspace", "Test description")
    assert new_id in engine.workspaces
    print(f"PASS: add workspace OK (id={new_id})")

    # Update workspace
    engine.update_workspace(new_id, name="Updated Workspace",
                           description="Updated description")
    updated = engine.get_workspace(new_id)
    assert updated.name == "Updated Workspace"
    assert updated.description == "Updated description"
    print("PASS: update workspace OK")

    # Delete workspace
    engine.delete_workspace(new_id)
    assert new_id not in engine.workspaces
    print("PASS: delete workspace OK")

    # UI state
    state = engine.get_ui_state()
    assert state["active_workspace"] == "color"
    assert "preferences" in state
    assert "workspaces" in state
    print("PASS: get UI state OK")

    # Themes
    engine.apply_theme("midnight")
    assert engine.get_preference("theme") == "midnight"
    print("PASS: apply theme OK")
    themes = engine.get_available_themes()
    assert "dark" in themes
    assert "light" in themes
    print(f"PASS: {len(themes)} themes available")

    # Export/import
    import tempfile
    with tempfile.NamedTemporaryFile(suffix='.json', delete=False) as f:
        export_path = f.name
    assert engine.export_settings(export_path)
    assert Path(export_path).exists()
    print(f"PASS: export settings OK ({export_path})")

    # Import to new engine
    engine2 = UIConfigurationEngine(config_dir="temp_ui_test2")
    assert engine2.import_settings(export_path)
    assert engine2.get_preference("theme") == "midnight"
    print("PASS: import settings OK")

    # Cleanup
    Path(export_path).unlink(missing_ok=True)
    import shutil
    shutil.rmtree("temp_ui_test", ignore_errors=True)
    shutil.rmtree("temp_ui_test2", ignore_errors=True)
    print("PASS: cleanup OK")

    print("\n===== System 13 UI/UX Configuration: ALL TESTS PASSED =====")


if __name__ == "__main__":
    run_tests()
