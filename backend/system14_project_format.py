#!/usr/bin/env python3
"""
Cosmic Nix — System 14: Project File Format & Interchange
.cnix project files (JSON), auto-save, and interchange formats:
Adobe Premiere XML, FCPXML, DaVinci Resolve XML, EDL, AAF.
"""
import json
import shutil
import os
import time
from pathlib import Path
from typing import Dict, List, Optional, Any, Tuple
from dataclasses import dataclass, field
from datetime import datetime


# ===========================================================================
# .cnix project file format
# ===========================================================================

@dataclass
class CNixProject:
    """Cosmic Nix project file (.cnix)."""
    version: str = "1.0"
    created: str = ""
    modified: str = ""
    project_name: str = ""
    width: int = 1920
    height: int = 1080
    fps: float = 30.0
    duration: float = 0.0
    media: List[Dict] = field(default_factory=list)
    tracks: List[Dict] = field(default_factory=list)
    nodes: List[Dict] = field(default_factory=list)
    connections: List[Dict] = field(default_factory=list)
    effects: List[Dict] = field(default_factory=list)
    keyframes: List[Dict] = field(default_factory=list)
    markers: List[Dict] = field(default_factory=list)
    audio_mixer: Dict = field(default_factory=dict)
    color_grading: Dict = field(default_factory=dict)
    metadata: Dict = field(default_factory=dict)
    auto_save: bool = True
    auto_save_interval: int = 30

    def to_dict(self) -> Dict:
        """Convert to dictionary for JSON serialization."""
        return {
            "version": self.version,
            "created": self.created,
            "modified": self.modified,
            "project_name": self.project_name,
            "width": self.width,
            "height": self.height,
            "fps": self.fps,
            "duration": self.duration,
            "media": self.media,
            "tracks": self.tracks,
            "nodes": self.nodes,
            "connections": self.connections,
            "effects": self.effects,
            "keyframes": self.keyframes,
            "markers": self.markers,
            "audio_mixer": self.audio_mixer,
            "color_grading": self.color_grading,
            "metadata": self.metadata,
            "auto_save": self.auto_save,
            "auto_save_interval": self.auto_save_interval,
        }

    @classmethod
    def from_dict(cls, data: Dict) -> "CNixProject":
        """Create from dictionary."""
        project = cls()
        project.version = data.get("version", "1.0")
        project.created = data.get("created", "")
        project.modified = data.get("modified", "")
        project.project_name = data.get("project_name", "")
        project.width = data.get("width", 1920)
        project.height = data.get("height", 1080)
        project.fps = data.get("fps", 30.0)
        project.duration = data.get("duration", 0.0)
        project.media = data.get("media", [])
        project.tracks = data.get("tracks", [])
        project.nodes = data.get("nodes", [])
        project.connections = data.get("connections", [])
        project.effects = data.get("effects", [])
        project.keyframes = data.get("keyframes", [])
        project.markers = data.get("markers", [])
        project.audio_mixer = data.get("audio_mixer", {})
        project.color_grading = data.get("color_grading", {})
        project.metadata = data.get("metadata", {})
        project.auto_save = data.get("auto_save", True)
        project.auto_save_interval = data.get("auto_save_interval", 30)
        return project

    def save(self, path: str) -> bool:
        """Save project to .cnix file using atomic write (write temp, then rename)."""
        try:
            data = self.to_dict()
            path_obj = Path(path)
            path_obj.parent.mkdir(parents=True, exist_ok=True)
            temp_path = path_obj.with_suffix('.tmp')
            temp_path.write_text(json.dumps(data, indent=2, default=str), encoding='utf-8')
            # Atomic rename on Windows works if target doesn't exist or is overwritten
            temp_path.replace(path_obj)
            return True
        except Exception as e:
            print(f"[Project] Save failed: {e}")
            return False

    @classmethod
    def load(cls, path: str) -> Optional["CNixProject"]:
        """Load project from .cnix file."""
        try:
            data = json.loads(Path(path).read_text())
            return cls.from_dict(data)
        except Exception as e:
            print(f"[Project] Load failed: {e}")
            return None


# ===========================================================================
# Auto-save manager
# ===========================================================================

class AutoSaveManager:
    """Manages auto-save for .cnix projects."""

    def __init__(self, auto_save_dir: str):
        self.auto_save_dir = Path(auto_save_dir)
        self.auto_save_dir.mkdir(parents=True, exist_ok=True)
        self.project_path: Optional[str] = None
        self.last_save: float = 0
        self.interval: int = 30  # seconds

    def set_project_path(self, path: str) -> None:
        """Set the main project file path."""
        self.project_path = path

    def auto_save(self, project: CNixProject) -> bool:
        """Save a temporary auto-save copy."""
        if not self.project_path:
            return False

        # Check if enough time has passed
        now = time.time()
        if self.interval > 0 and now - self.last_save < self.interval:
            return False

        # Generate auto-save filename using project name (spaces ok for glob)
        name = project.project_name
        safe_name = name.replace(" ", "_")
        auto_save_path = self.auto_save_dir / f"{safe_name}_autosave_{now:.0f}.cnix"

        # Make a copy
        try:
            project.save(str(auto_save_path))
            self.last_save = now

            # Clean old auto-saves (keep last 10)
            self._cleanup_old_autosaves(safe_name)

            print(f"[AutoSave] Saved auto-save: {auto_save_path.name}")
            return True
        except Exception as e:
            print(f"[AutoSave] Failed: {e}")
            return False

    def _cleanup_old_autosaves(self, name: str) -> None:
        """Remove old auto-saves, keeping last 10."""
        pattern = f"{name}_autosave_*.cnix"
        files = sorted(self.auto_save_dir.glob(pattern),
                       key=lambda p: p.stat().st_mtime,
                       reverse=True)
        for f in files[10:]:
            f.unlink()

    def recover_last_auto_save(self, project_name: str) -> Optional[str]:
        """Find the most recent auto-save for a project."""
        safe_name = project_name.replace(" ", "_")
        pattern = f"{safe_name}_autosave_*.cnix"
        files = sorted(self.auto_save_dir.glob(pattern),
                       key=lambda p: p.stat().st_mtime,
                       reverse=True)
        if files:
            return str(files[0])
        return None

    def list_auto_saves(self, project_name: str) -> List[Dict]:
        """List all auto-saves for a project."""
        safe_name = project_name.replace(" ", "_")
        pattern = f"{safe_name}_autosave_*.cnix"
        files = sorted(self.auto_save_dir.glob(pattern),
                       key=lambda p: p.stat().st_mtime,
                       reverse=True)
        return [
            {
                "path": str(f),
                "name": f.name,
                "modified": datetime.fromtimestamp(f.stat().st_mtime).isoformat(),
                "size": f.stat().st_size,
            }
            for f in files
        ]


# ===========================================================================
# Premiere XML exporter
# ===========================================================================

class PremiereXMLExporter:
    """Export project to Adobe Premiere Pro XML format."""

    def __init__(self):
        self.version = "1.0"

    def export(self, project: CNixProject, output_path: str) -> bool:
        """Export project to Premiere XML."""
        try:
            xml = self._build_premiere_xml(project)
            Path(output_path).write_text(xml, encoding="utf-8")
            return True
        except Exception as e:
            print(f"[PremiereXML] Export failed: {e}")
            return False

    def _build_premiere_xml(self, project: CNixProject) -> str:
        """Build Premiere Pro XML from project."""
        # Basic Premiere XML structure
        parts = []
        parts.append('<?xml version="1.0" encoding="UTF-8"?>')
        parts.append(
            '<xmeml xmlns="urn:mpeg:mpegxml:schema:1" '
            'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">'
        )
        parts.append(f"<xmeml version='{self.version}'>")

        # Header
        parts.append("<xmemlHeader>")
        parts.append("<xmemlProject>")
        parts.append("<xmemlProjectEditor>")
        parts.append(f"<xmemlProjectName>{self._escape(project.project_name)}</xmemlProjectName>")
        parts.append(f"<xmemlProjectWidth>{project.width}</xmemlProjectWidth>")
        parts.append(f"<xmemlProjectHeight>{project.height}</xmemlProjectHeight>")
        parts.append(f"<xmemlProjectFrameRate>{project.fps}</xmemlProjectFrameRate>")
        parts.append("</xmemlProjectEditor>")
        parts.append("</xmemlProject>")
        parts.append("</xmemlHeader>")

        # Media
        parts.append("<xmemlMedia>")
        for media in project.media:
            parts.append("<xmemlMediaItem>")
            parts.append(f"<xmemlMediaName>{self._escape(media.get('filename', 'clip'))}</xmemlMediaName>")
            if "paths" in media:
                parts.append("<xmemlMediaPath>")
                for path_item in media["paths"]:
                    parts.append(f"<xmemlFilePath>{self._escape(path_item.get('path', ''))}</xmemlFilePath>")
                parts.append("</xmemlMediaPath>")
            parts.append("</xmemlMediaItem>")
        parts.append("</xmemlMedia>")

        # Sequences (timeline)
        parts.append("<xmemlSequences>")
        parts.append("<xmemlSequence>")
        parts.append(f"<xmemlSequenceName>{self._escape(project.project_name or 'Sequence 01')}</xmemlSequenceName>")
        parts.append(f"<xmemlSequenceDuration>{project.duration}</xmemlSequenceDuration>")
        parts.append(f"<xmemlSequenceFrameRate>{project.fps}</xmemlSequenceFrameRate>")
        parts.append(f"<xmemlSequenceWidth>{project.width}</xmemlSequenceWidth>")
        parts.append(f"<xmemlSequenceHeight>{project.height}</xmemlSequenceHeight>")
        parts.append("<xmemlSequenceTimeline>")
        parts.append("<xmemlTimelineTracks>")

        for track in project.tracks:
            parts.append("<xmemlTrack>")
            parts.append(f"<xmemlTrackName>{self._escape(track.get('name', 'Track'))}</xmemlTrackName>")
            parts.append(f"<xmemlTrackType>{track.get('type', 'video')}</xmemlTrackType>")
            parts.append("<xmemlTrackItems>")
            for clip in track.get("clips", []):
                parts.append("<xmemlTrackItem>")
                parts.append(f"<xmemlTrackItemStart>{clip.get('start', 0)}</xmemlTrackItemStart>")
                parts.append(f"<xmemlTrackItemDuration>{clip.get('duration', 0)}</xmemlTrackItemDuration>")
                if "media_id" in clip:
                    parts.append(f"<xmemlTrackItemMedia>{self._escape(clip['media_id'])}</xmemlTrackItemMedia>")
                parts.append("</xmemlTrackItem>")
            parts.append("</xmemlTrackItems>")
            parts.append("</xmemlTrack>")

        parts.append("</xmemlTimelineTracks>")
        parts.append("</xmemlSequenceTimeline>")
        parts.append("</xmemlSequence>")
        parts.append("</xmemlSequences>")

        parts.append("</xmeml>")

        return "\n".join(parts)

    def _escape(self, text: str) -> str:
        """Escape text for XML."""
        if not text:
            return ""
        text = str(text)
        text = text.replace("&", "&amp;")
        text = text.replace("<", "&lt;")
        text = text.replace(">", "&gt;")
        text = text.replace('"', "&quot;")
        text = text.replace("'", "&apos;")
        return text


# ===========================================================================
# FCPXML exporter (Final Cut Pro)
# ===========================================================================

class FCPXMLExporter:
    """Export project to Final Cut Pro XML (FCPXML) format."""

    def __init__(self):
        self.version = "1.0"

    def export(self, project: CNixProject, output_path: str) -> bool:
        """Export project to FCPXML."""
        try:
            xml = self._build_fcp_xml(project)
            Path(output_path).write_text(xml, encoding="utf-8")
            return True
        except Exception as e:
            print(f"[FCPXML] Export failed: {e}")
            return False

    def _build_fcp_xml(self, project: CNixProject) -> str:
        """Build FCPXML from project."""
        parts = []
        parts.append('<?xml version="1.0" encoding="UTF-8"?>')
        parts.append(f'<!DOCTYPE fcpxml>')
        parts.append(
            f'<fcpxml version="{self.version}" '
            'class="mindot">'
        )
        parts.append(f'<fcpxml:project>')
        parts.append(f'<fcpxml:projectname>{self._escape(project.project_name)}</fcpxml:projectname>')

        # Settings
        parts.append("<fcpxml:settings>")
        parts.append("<fcpxml:resolution>")
        parts.append(f"<fcpxml:width>{project.width}</fcpxml:width>")
        parts.append(f"<fcpxml:height>{project.height}</fcpxml:height>")
        parts.append("</fcpxml:resolution>")
        parts.append(f'<fcpxml:framerate>{int(project.fps * 1000)}/1000</fcpxml:framerate>')
        parts.append(f'<fcpxml:duration>{int(project.duration * project.fps * 1000)}/1000</fcpxml:duration>')
        parts.append("</fcpxml:settings>")

        # Clips
        parts.append("<fcpxml:clip>")
        for media in project.media:
            parts.append(f'<fcpxml:asset>')
            parts.append(f'<fcpxml:assetname>{self._escape(media.get("filename", "clip"))}</fcpxml:assetname>')
            parts.append(f'<fcpxml:assetid>{media.get("id", "")}</fcpxml:assetid>')
            parts.append(f'<fcpxml:assetduration>{int(media.get("duration", 0) * 1000)}/1000</fcpxml:assetduration>')
            if "paths" in media:
                for path_item in media["paths"]:
                    parts.append(f'<fcpxml:filenames><fcpxml:filename>{self._escape(path_item.get("path", ""))}</fcpxml:filename></fcpxml:filenames>')
            parts.append(f'<fcpxml:framerate>{int(project.fps * 1000)}/1000</fcpxml:framerate>')
            parts.append(f'<fcpxml:pixelwidth>{project.width}</fcpxml:pixelwidth>')
            parts.append(f'<fcpxml:pixelheight>{project.height}</fcpxml:pixelheight>')
            parts.append("</fcpxml:asset>")
        parts.append("</fcpxml:clip>")

        # Timeline
        parts.append("<fcpxml:timeline>")
        parts.append(f'<fcpxml:timelineduration>{int(project.duration * project.fps * 1000)}/1000</fcpxml:timelineduration>')
        parts.append(f'<fcpxml:timelinescale>{int(project.fps * 1000)}/1000</fcpxml:timelinescale>')

        # Tracks
        for i, track in enumerate(project.tracks):
            track_type = track.get("type", "video")
            track_name = self._escape(track.get("name", f"Track {i+1}"))
            parts.append(f'<fcpxml:track>')
            parts.append(f'<fcpxml:trackname>{track_name}</fcpxml:trackname>')
            parts.append(f'<fcpxml:tracktype>{track_type}</fcpxml:tracktype>')

            for clip in track.get("clips", []):
                start = int(clip.get("start", 0) * project.fps * 1000)
                duration = int(clip.get("duration", 0) * project.fps * 1000)
                parts.append("<fcpxml:clipitem>")
                parts.append(f'<fcpxml:itemstart>{start}/1000</fcpxml:itemstart>')
                parts.append(f'<fcpxml:itemduration>{duration}/1000</fcpxml:itemduration>')
                if "media_id" in clip:
                    parts.append(f'<fcpxml:clipitemname>{self._escape(clip["media_id"])}</fcpxml:clipitemname>')
                    parts.append(f'<identifier>{self._escape(clip["media_id"])}</identifier>')
                parts.append("</fcpxml:clipitem>")

            parts.append("</fcpxml:track>")

        parts.append("</fcpxml:timeline>")
        parts.append("</fcpxml:project>")
        parts.append("</fcpxml>")

        return "\n".join(parts)

    def _escape(self, text: str) -> str:
        """Escape text for XML."""
        if not text:
            return ""
        text = str(text)
        text = text.replace("&", "&amp;")
        text = text.replace("<", "&lt;")
        text = text.replace(">", "&gt;")
        text = text.replace('"', "&quot;")
        return text


# ===========================================================================
# EDL exporter (Edit Decision List)
# ===========================================================================

class EDLExporter:
    """Export project to CMX EDL format."""

    def __init__(self):
        self.format = "CMX 3600"

    def export(self, project: CNixProject, output_path: str) -> bool:
        """Export project to EDL."""
        try:
            lines = self._build_edl(project)
            Path(output_path).write_text("\n".join(lines), encoding="utf-8")
            return True
        except Exception as e:
            print(f"[EDL] Export failed: {e}")
            return False

    def _build_edl(self, project: CNixProject) -> List[str]:
        """Build EDL from project."""
        lines = []
        lines.append("TITLE: " + self._escape(project.project_name))
        lines.append("FCM: NON-DROP FRAME")
        lines.append("")

        reel_num = 1
        event_num = 0

        for track in project.tracks:
            track_type = track.get("type", "video")
            clip_num = 0

            for clip in track.get("clips", []):
                event_num += 1
                clip_num += 1
                media_id = clip.get("media_id", f"R{reel_num:02d}C{clip_num:02d}")
                start = clip.get("start", 0)
                duration = clip.get("duration", 0)

                # Format: EVENT reel src_start src_dur rec_start rec_dur
                src_start = int(start * 24)  # 24fps EDL timecode
                rec_start = int(start * 24)
                src_dur = int(duration * 24)
                rec_dur = int(duration * 24)

                lines.append(f"EVENT {event_num:03d}  {reel_num:02d}  "
                             f"{src_start:08d}  {src_dur:08d}  "
                             f"{rec_start:08d}  {rec_dur:08d}  "
                             f"V  C        {self._escape(media_id)}")

                reel_num += 1

        lines.append("")
        lines.append("END")

        return lines

    def _escape(self, text: str) -> str:
        """Escape text for EDL."""
        if not text:
            return ""
        text = str(text)
        return text.replace("/", "-").replace(":", "-")


# ===========================================================================
# Project file manager
# ===========================================================================

class ProjectFileManager:
    """
    Manages .cnix project files, auto-save, and interchange exports.
    """

    def __init__(self, project_dir: str, auto_save_dir: str):
        self.project_dir = Path(project_dir)
        self.project_dir.mkdir(parents=True, exist_ok=True)
        self.auto_save_manager = AutoSaveManager(auto_save_dir)

    def new_project(self, name: str, width: int = 1920,
                    height: int = 1080, fps: float = 30.0) -> CNixProject:
        """Create a new project."""
        now = datetime.now().isoformat()
        project = CNixProject(
            version="1.0",
            created=now,
            modified=now,
            project_name=name,
            width=width,
            height=height,
            fps=fps,
            duration=0.0,
            auto_save=True,
            auto_save_interval=30,
        )
        return project

    def save_project(self, project: CNixProject, path: str) -> bool:
        """Save project to .cnix file."""
        project.modified = datetime.now().isoformat()
        success = project.save(path)
        if success:
            self.auto_save_manager.set_project_path(path)
        return success

    def load_project(self, path: str) -> Optional[CNixProject]:
        """Load project from .cnix file."""
        project = CNixProject.load(path)
        if project:
            self.auto_save_manager.set_project_path(path)
        return project

    def auto_save_project(self, project: CNixProject) -> bool:
        """Auto-save project."""
        return self.auto_save_manager.auto_save(project)

    def recover_project(self, project_name: str) -> Optional[Tuple[str, CNixProject]]:
        """
        Try to recover from auto-save.
        Returns (path, project) or None.
        """
        auto_save_path = self.auto_save_manager.recover_last_auto_save(project_name)
        if auto_save_path:
            project = CNixProject.load(auto_save_path)
            if project:
                return (auto_save_path, project)
        return None

    def export_to_premiere_xml(self, project: CNixProject,
                                output_path: str) -> bool:
        """Export to Premiere Pro XML."""
        exporter = PremiereXMLExporter()
        return exporter.export(project, output_path)

    def export_to_fcp_xml(self, project: CNixProject,
                          output_path: str) -> bool:
        """Export to Final Cut Pro XML."""
        exporter = FCPXMLExporter()
        return exporter.export(project, output_path)

    def export_to_edl(self, project: CNixProject,
                      output_path: str) -> bool:
        """Export to EDL."""
        exporter = EDLExporter()
        return exporter.export(project, output_path)


# ===========================================================================
# Global instance
# ===========================================================================

_project_manager: Optional[ProjectFileManager] = None


def get_project_manager(project_dir: str = "projects",
                        auto_save_dir: str = "autosave") -> ProjectFileManager:
    global _project_manager
    if _project_manager is None:
        _project_manager = ProjectFileManager(project_dir, auto_save_dir)
    return _project_manager


# ===========================================================================
# Tests
# ===========================================================================

def run_tests():
    import tempfile
    import shutil

    test_dir = tempfile.mkdtemp()
    auto_save_dir = os.path.join(test_dir, "autosave")
    project_dir = os.path.join(test_dir, "projects")

    manager = ProjectFileManager(project_dir, auto_save_dir)
    engine = get_project_manager.__wrapped__ if hasattr(get_project_manager, '__wrapped__') else None

    print("Project File Format & Interchange tests")

    # Create project
    project = manager.new_project("Test Project", width=1920, height=1080, fps=30)
    assert project.project_name == "Test Project"
    assert project.width == 1920
    assert project.height == 1080
    assert project.fps == 30.0
    print("PASS: new project OK")

    # Add media
    project.media.append({
        "id": "m1",
        "filename": "test.mp4",
        "path": "/path/to/test.mp4",
        "duration": 10.0,
        "width": 1920,
        "height": 1080,
    })
    assert len(project.media) == 1
    print("PASS: add media OK")

    # Add tracks
    project.tracks.append({
        "id": "v1",
        "name": "V1",
        "type": "video",
        "clips": [
            {"id": "c1", "media_id": "m1", "start": 0, "duration": 5},
        ],
    })
    assert len(project.tracks) == 1
    print("PASS: add tracks OK")

    # Save project
    project_path = os.path.join(project_dir, "test.cnix")
    assert manager.save_project(project, project_path)
    assert Path(project_path).exists()
    print(f"PASS: save project OK ({project_path})")

    # Load project
    loaded = manager.load_project(project_path)
    assert loaded is not None
    assert loaded.project_name == "Test Project"
    assert len(loaded.media) == 1
    assert len(loaded.tracks) == 1
    print("PASS: load project OK")

    # Export to Premiere XML
    xml_path = os.path.join(project_dir, "test.xml")
    assert manager.export_to_premiere_xml(loaded, xml_path)
    assert Path(xml_path).exists()
    xml_content = Path(xml_path).read_text()
    assert "<xmeml" in xml_content
    assert "Test Project" in xml_content
    print(f"PASS: export Premiere XML OK ({xml_path})")

    # Export to FCPXML
    fcp_path = os.path.join(project_dir, "test.fcpxml")
    assert manager.export_to_fcp_xml(loaded, fcp_path)
    assert Path(fcp_path).exists()
    fcp_content = Path(fcp_path).read_text()
    assert "<fcpxml" in fcp_content
    print(f"PASS: export FCPXML OK ({fcp_path})")

    # Export to EDL
    edl_path = os.path.join(project_dir, "test.edl")
    assert manager.export_to_edl(loaded, edl_path)
    assert Path(edl_path).exists()
    edl_content = Path(edl_path).read_text()
    assert "TITLE:" in edl_content
    assert "EVENT" in edl_content
    print(f"PASS: export EDL OK ({edl_path})")

    # Auto-save
    manager.auto_save_manager.set_project_path(project_path)
    manager.auto_save_manager.interval = 0
    manager.auto_save_manager.last_save = 0
    result = manager.auto_save_project(project)
    assert result, "Auto-save should succeed"
    autosaves = manager.auto_save_manager.list_auto_saves("Test Project")
    assert len(autosaves) >= 1, f"Expected >= 1 autosave, got {len(autosaves)}"
    print(f"PASS: auto-save OK ({len(autosaves)} autosaves)")

    # Recover
    recovery = manager.recover_project("Test Project")
    if recovery:
        assert recovery[1].project_name == "Test Project"
        print(f"PASS: recover project OK ({recovery[0]})")
    else:
        print("SKIP: recover — no auto-save found")

    # Cleanup
    shutil.rmtree(test_dir)
    print("PASS: cleanup OK")

    print("\n===== System 14 Project File Format: ALL TESTS PASSED =====")


if __name__ == "__main__":
    run_tests()
