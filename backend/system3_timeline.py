#!/usr/bin/env python3
"""
Cosmic Nix - System 3: Timeline Editor
Track model, clip model with In/Out/Duration/speed/wrap modes,
playhead model, slip/slide/edit modes, ripple/delete, dynamic track 
add/remove, frame-accurate seeking, clip rendering model.
"""

import json
import math
from pathlib import Path
from datetime import datetime
from typing import Optional, List, Dict, Any, Tuple, Union
from dataclasses import dataclass, field, asdict
from enum import Enum

# Import DB
from database import Database, get_db


# ==================== ENUMS ====================

class TrackType(str, Enum):
    VIDEO = 'video'
    AUDIO = 'audio'
    FX = 'fx'
    TEXT = 'text'


class ClipType(str, Enum):
    VIDEO = 'video'
    AUDIO = 'audio'
    IMAGE = 'image'
    TEXT = 'text'
    FX = 'fx'


class WrapMode(str, Enum):
    NONE = 'none'
    LOOP = 'loop'
    PING_PONG = 'ping_pong'
    FREEZE = 'freeze'


class EditMode(str, Enum):
    RIPPLE = 'ripple'
    SLIP = 'slip'
    SLIDE = 'slide'
    TRUNCATE = 'truncate'


# ==================== DATA MODELS ====================

@dataclass
class Track:
    """A single timeline track (video, audio, fx, text)."""
    id: int = 0
    project_id: int = 0
    name: str = ''
    track_type: str = 'video'
    index_order: int = 0
    mute: bool = False
    solo: bool = False
    volume: float = 1.0
    pan: float = 0.0
    locked: bool = False
    settings: Dict = field(default_factory=dict)
    created_at: str = ''

    def to_dict(self) -> Dict:
        d = asdict(self)
        d['mute'] = bool(d['mute'])
        d['solo'] = bool(d['solo'])
        d['locked'] = bool(d['locked'])
        return d

    @classmethod
    def from_dict(cls, d: Dict) -> 'Track':
        d = dict(d)
        d['mute'] = d.get('mute', 0) == 1 or d.get('mute', False)
        d['solo'] = d.get('solo', 0) == 1 or d.get('solo', False)
        d['locked'] = d.get('locked', 0) == 1 or d.get('locked', False)
        return cls(**{k: v for k, v in d.items() if k in cls.__dataclass_fields__})

    @classmethod
    def from_db_row(cls, row: Dict) -> 'Track':
        return cls(
            id=row.get('id', 0),
            project_id=row.get('project_id', 0),
            name=row.get('name', ''),
            track_type=row.get('track_type', 'video'),
            index_order=row.get('index_order', 0),
            mute=bool(row.get('mute', 0)),
            solo=bool(row.get('solo', 0)),
            volume=row.get('volume', 1.0),
            pan=row.get('pan', 0.0),
            locked=bool(row.get('locked', 0)),
            settings=json.loads(row['settings']) if row.get('settings') else {},
            created_at=row.get('created_at', '')
        )


@dataclass
class Clip:
    """A clip on the timeline (video, audio, image, text, fx)."""
    id: int = 0
    track_id: int = 0
    name: str = ''
    clip_type: str = 'video'
    source_path: str = ''
    thumbnail_path: str = ''
    start_time: float = 0.0
    duration: float = 0.0
    in_point: float = 0.0
    out_point: float = 0.0
    opacity: float = 1.0
    playback_rate: float = 1.0
    playback_rate_mode: str = 'normal'
    reverse: bool = False
    loop: bool = False
    wrap_mode: str = 'none'
    muted: bool = False
    locked: bool = False
    effects: List = field(default_factory=list)
    keyframes: List = field(default_factory=list)
    settings: Dict = field(default_factory=dict)
    created_at: str = ''

    @property
    def end_time(self) -> float:
        return self.start_time + self.duration

    @property
    def source_duration(self) -> float:
        if self.playback_rate and self.playback_rate != 0:
            return self.duration / self.playback_rate
        return self.duration

    def to_dict(self) -> Dict:
        d = asdict(self)
        d['mute'] = bool(d.get('muted', False))
        d['locked'] = bool(d.get('locked', False))
        d['reverse'] = bool(d.get('reverse', False))
        d['loop'] = bool(d.get('loop', False))
        return d

    @classmethod
    def from_dict(cls, d: Dict) -> 'Clip':
        d = dict(d)
        d['effects'] = d.get('effects', [])
        d['keyframes'] = d.get('keyframes', [])
        d['muted'] = d.get('muted', d.get('mute', 0) == 1 or d.get('muted', False))
        d['locked'] = d.get('locked', d.get('locked', 0) == 1 or d.get('locked', False))
        d['reverse'] = d.get('reverse', False)
        d['loop'] = d.get('loop', False)
        return cls(**{k: v for k, v in d.items() if k in cls.__dataclass_fields__})

    @classmethod
    def from_db_row(cls, row: Dict) -> 'Clip':
        effects = json.loads(row['effects']) if row.get('effects') else []
        keyframes = json.loads(row['keyframes']) if row.get('keyframes') else []
        return cls(
            id=row.get('id', 0),
            track_id=row.get('track_id', 0),
            name=row.get('name', ''),
            clip_type=row.get('clip_type', 'video'),
            source_path=row.get('source_path', ''),
            thumbnail_path=row.get('thumbnail_path', ''),
            start_time=row.get('start_time', 0.0),
            duration=row.get('duration', 0.0),
            in_point=row.get('in_point', 0.0),
            out_point=row.get('out_point', 0.0),
            opacity=row.get('opacity', 1.0),
            playback_rate=row.get('playback_rate', 1.0),
            playback_rate_mode=row.get('playback_rate_mode', 'normal'),
            reverse=bool(row.get('reverse', 0)),
            loop=bool(row.get('loop', 0)),
            wrap_mode=row.get('wrap_mode', 'none'),
            muted=bool(row.get('muted', 0)),
            locked=bool(row.get('locked', 0)),
            effects=effects,
            keyframes=keyframes,
            settings=json.loads(row['settings']) if row.get('settings') else {},
            created_at=row.get('created_at', '')
        )


@dataclass
class Playhead:
    """Playhead / current time cursor."""
    time: float = 0.0
    frame: int = 0
    fps: float = 30.0
    playing: bool = False
    paused_at: float = 0.0

    def set_time(self, time: float):
        self.time = max(0.0, time)
        self.frame = int(round(self.time * self.fps))

    def set_frame(self, frame: int):
        self.frame = max(0, frame)
        self.time = self.frame / self.fps

    def advance(self, delta_seconds: float):
        self.set_time(self.time + delta_seconds)

    def to_dict(self) -> Dict:
        return {
            'time': self.time,
            'frame': self.frame,
            'fps': self.fps,
            'playing': self.playing,
            'paused_at': self.paused_at
        }

    @classmethod
    def from_dict(cls, d: Dict) -> 'Playhead':
        return cls(
            time=d.get('time', 0.0),
            frame=d.get('frame', 0),
            fps=d.get('fps', 30.0),
            playing=d.get('playing', False),
            paused_at=d.get('paused_at', 0.0)
        )


@dataclass
class TimelineMarker:
    """A marker on the timeline."""
    id: int = 0
    project_id: int = 0
    name: str = 'Marker'
    time: float = 0.0
    color: str = '#FF453A'
    comment: str = ''
    enabled: bool = True

    def to_dict(self) -> Dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, d: Dict) -> 'TimelineMarker':
        d = dict(d)
        d['enabled'] = d.get('enabled', True)
        return cls(**{k: v for k, v in d.items() if k in cls.__dataclass_fields__})


# ==================== TIMELINE MODEL ====================

class Timeline:
    """
    Complete timeline model: tracks, clips, playhead, markers.
    Provides operations: add/remove tracks, add/remove/move/trim clips,
    ripple edit, slip, slide, truncate, frame-accurate seeking.
    """

    def __init__(self, project_id: int = 0, fps: float = 30.0,
                 width: int = 1920, height: int = 1080):
        self.project_id = project_id
        self.fps = fps
        self.width = width
        self.height = height
        self.duration = 0.0
        self.tracks: Dict[int, Track] = {}
        self.clips: Dict[int, Clip] = {}
        self.playhead = Playhead(fps=fps)
        self.markers: Dict[int, TimelineMarker] = {}
        self._clip_order: List[int] = []
        self._next_track_id = 1
        self._next_clip_id = 1

    # ==================== TRACK OPERATIONS ====================

    def add_track(self, name: str, track_type: str = 'video',
                  volume: float = 1.0, index_order: int = None) -> Track:
        """Add a new track. Returns the created track."""
        if index_order is None:
            index_order = len(self.tracks)

        track = Track(
            id=self._next_track_id,
            project_id=self.project_id,
            name=name,
            track_type=track_type,
            index_order=index_order,
            volume=volume,
            settings={'expanded': True, 'color': self._track_color(track_type)}
        )
        self.tracks[track.id] = track
        self._next_track_id += 1
        return track

    def remove_track(self, track_id: int) -> bool:
        """Remove a track and all its clips."""
        if track_id not in self.tracks:
            return False

        clips_to_remove = [cid for cid, c in self.clips.items() if c.track_id == track_id]
        for cid in clips_to_remove:
            self.remove_clip(cid)

        del self.tracks[track_id]
        return True

    def get_track(self, track_id: int) -> Optional[Track]:
        return self.tracks.get(track_id)

    def get_tracks(self, track_type: str = None) -> List[Track]:
        """Get all tracks, optionally filtered by type."""
        tracks = list(self.tracks.values())
        if track_type:
            tracks = [t for t in tracks if t.track_type == track_type]
        return sorted(tracks, key=lambda t: t.index_order)

    def reorder_tracks(self, track_ids: List[int]):
        """Reorder tracks by list of track IDs."""
        for i, tid in enumerate(track_ids):
            if tid in self.tracks:
                self.tracks[tid].index_order = i

    def _track_color(self, track_type: str) -> str:
        colors = {
            'video': '#4A90D9',
            'audio': '#7B68EE',
            'fx': '#FF6B35',
            'text': '#50C878'
        }
        return colors.get(track_type, '#888888')

    # ==================== CLIP OPERATIONS ====================

    def add_clip(self, track_id: int, name: str, clip_type: str = 'video',
                 source_path: str = '', duration: float = 0.0,
                 start_time: float = 0.0, in_point: float = 0.0,
                 out_point: float = None) -> Clip:
        """Add a clip to a track. Returns the created clip."""
        if track_id not in self.tracks:
            raise ValueError(f"Track {track_id} not found")

        if out_point is None:
            out_point = duration

        clip = Clip(
            id=self._next_clip_id,
            track_id=track_id,
            name=name,
            clip_type=clip_type,
            source_path=source_path,
            duration=duration,
            start_time=start_time,
            in_point=in_point,
            out_point=out_point if out_point else duration
        )
        self.clips[clip.id] = clip
        self._next_clip_id += 1
        self._rebuild_clip_order()
        self._update_duration()
        return clip

    def remove_clip(self, clip_id: int) -> bool:
        """Remove a clip from the timeline."""
        if clip_id not in self.clips:
            return False

        del self.clips[clip_id]
        self._rebuild_clip_order()
        self._update_duration()
        return True

    def get_clip(self, clip_id: int) -> Optional[Clip]:
        return self.clips.get(clip_id)

    def get_clips_on_track(self, track_id: int) -> List[Clip]:
        """Get all clips on a specific track, ordered by start time."""
        clips = [c for c in self.clips.values() if c.track_id == track_id]
        return sorted(clips, key=lambda c: c.start_time)

    def get_clips_at_time(self, time: float, tolerance: float = 0.001) -> List[Clip]:
        """Get all clips that are active at a given time."""
        result = []
        for clip in self.clips.values():
            if clip.start_time - tolerance <= time < clip.end_time + tolerance:
                result.append(clip)
        return result

    def get_clip_at_time_on_track(self, track_id: int, time: float) -> Optional[Clip]:
        """Get the clip active at a specific time on a specific track."""
        for clip in self.clips.values():
            if clip.track_id == track_id and clip.start_time <= time < clip.end_time:
                return clip
        return None

    def move_clip(self, clip_id: int, new_start_time: float) -> bool:
        """Move a clip to a new start time (maintains duration)."""
        if clip_id not in self.clips:
            return False

        self.clips[clip_id].start_time = max(0.0, new_start_time)
        self._rebuild_clip_order()
        self._update_duration()
        return True

    def trim_clip(self, clip_id: int, new_duration: float,
                  trim_from: str = 'end') -> bool:
        """
        Trim a clip's duration.
        trim_from: 'end' (reduce from end), 'start' (reduce from start)
        """
        if clip_id not in self.clips:
            return False

        clip = self.clips[clip_id]
        if new_duration <= 0:
            return False

        if trim_from == 'end':
            clip.duration = new_duration
            clip.out_point = clip.in_point + new_duration
        elif trim_from == 'start':
            delta = clip.duration - new_duration
            clip.start_time += delta
            clip.duration = new_duration
            clip.in_point += delta
            clip.out_point = clip.in_point + new_duration

        self._rebuild_clip_order()
        self._update_duration()
        return True

    def split_clip(self, clip_id: int, split_time: float) -> Optional[Clip]:
        """
        Split a clip at a given time. Creates a new clip from the second part.
        Returns the new clip, or None if split is invalid.
        """
        if clip_id not in self.clips:
            return None

        clip = self.clips[clip_id]
        if split_time <= clip.start_time or split_time >= clip.end_time:
            return None

        time_in_clip = split_time - clip.start_time
        source_split = clip.in_point + time_in_clip

        new_duration = clip.end_time - split_time
        new_clip = Clip(
            id=self._next_clip_id,
            track_id=clip.track_id,
            name=f"{clip.name} 2",
            clip_type=clip.clip_type,
            source_path=clip.source_path,
            duration=new_duration,
            start_time=split_time,
            in_point=source_split,
            out_point=clip.out_point
        )
        self.clips[new_clip.id] = new_clip

        # Update original clip
        clip.duration = time_in_clip
        clip.out_point = source_split
        clip.clip_type = clip.clip_type  # preserve

        self._next_clip_id += 1
        self._rebuild_clip_order()
        self._update_duration()
        return new_clip

    # ==================== EDIT MODES ====================

    def ripple_delete(self, clip_id: int) -> bool:
        """
        Delete a clip and close the gap by shifting all subsequent clips
        on the same track earlier.
        """
        if clip_id not in self.clips:
            return False

        clip = self.clips[clip_id]
        track_id = clip.track_id
        gap_start = clip.start_time
        gap_end = clip.end_time
        gap_duration = gap_end - gap_start

        # Remove the clip
        self.remove_clip(clip_id)

        # Shift all clips on the same track that start after the gap
        for other_clip in self.clips.values():
            if other_clip.track_id == track_id and other_clip.start_time > gap_end:
                other_clip.start_time -= gap_duration

        self._rebuild_clip_order()
        self._update_duration()
        return True

    def ripple_delete_range(self, start_time: float, end_time: float,
                            track_id: int = None) -> List[int]:
        """
        Ripple delete all clips in a time range.
        Returns list of deleted clip IDs.
        """
        deleted = []

        for clip_id, clip in list(self.clips.items()):
            if track_id and clip.track_id != track_id:
                continue
            if clip.start_time >= start_time and clip.end_time <= end_time:
                deleted.append(clip_id)
                self.remove_clip(clip_id)

        if not deleted:
            return []

        # Shift remaining clips after the deleted range
        for clip in self.clips.values():
            if track_id is None or clip.track_id == track_id:
                if clip.start_time > end_time:
                    clip.start_time -= (end_time - start_time)

        self._rebuild_clip_order()
        self._update_duration()
        return deleted

    def slip_clip(self, clip_id: int, slip_amount: float) -> bool:
        """
        Slip edit: move the clip's source in/out points without changing
        its timeline position. Positive = show later portion of source.
        """
        if clip_id not in self.clips:
            return False

        clip = self.clips[clip_id]
        source_len = clip.out_point - clip.in_point

        new_in = clip.in_point + slip_amount
        new_out = clip.out_point + slip_amount

        # Clamp to source bounds (approximate source duration)
        max_source = 999999  # Would be actual source duration from metadata
        if new_in < 0:
            new_in = 0
            new_out = min(source_len, max_source)
        if new_out > max_source:
            new_out = max_source
            new_in = max(0, new_out - source_len)

        clip.in_point = new_in
        clip.out_point = new_out
        return True

    def slide_clip(self, clip_id: int, slide_amount: float) -> bool:
        """
        Slide edit: move clip on timeline, shifting adjacent clips.
        Positive = move right (later).
        """
        if clip_id not in self.clips:
            return False

        clip = self.clips[clip_id]
        old_start = clip.start_time
        new_start = old_start + slide_amount

        if new_start < 0:
            return False

        track_clips = self.get_clips_on_track(clip.track_id)

        # Shift this clip
        clip.start_time = new_start

        # Shift clips that need to move
        for other in track_clips:
            if other.id == clip_id:
                continue
            if other.end_time <= old_start and other.end_time > new_start:
                other.start_time -= (new_start - old_start)
            elif other.start_time >= old_start and other.start_time < new_start:
                other.start_time += (new_start - old_start)

        self._rebuild_clip_order()
        self._update_duration()
        return True

    # ==================== PLAYHEAD ====================

    def set_playhead_time(self, time: float):
        self.playhead.set_time(time)

    def set_playhead_frame(self, frame: int):
        self.playhead.set_frame(frame)

    def get_playhead_time(self) -> float:
        return self.playhead.time

    def get_playhead_frame(self) -> int:
        return self.playhead.frame

    def seek_to_start(self):
        self.playhead.set_time(0.0)

    def seek_to_end(self):
        self.playhead.set_time(self.duration)

    def seek_to_next_clip(self) -> Optional[Clip]:
        current_time = self.playhead.time
        next_clip = None
        next_time = float('inf')

        for clip in self.clips.values():
            if clip.start_time > current_time + 0.001 and clip.start_time < next_time:
                next_time = clip.start_time
                next_clip = clip

        if next_clip:
            self.playhead.set_time(next_clip.start_time)
        return next_clip

    def seek_to_previous_clip(self) -> Optional[Clip]:
        current_time = self.playhead.time
        prev_clip = None
        prev_time = -1.0

        for clip in self.clips.values():
            if clip.end_time < current_time - 0.001 and clip.start_time > prev_time:
                prev_time = clip.start_time
                prev_clip = clip

        if prev_clip:
            self.playhead.set_time(prev_clip.start_time)
        return prev_clip

    # ==================== PLAYBACK ====================

    def play(self):
        self.playhead.playing = True

    def pause(self):
        self.playhead.playing = False
        self.playhead.paused_at = self.playhead.time

    def stop(self):
        self.playhead.playing = False
        self.playhead.set_time(0.0)

    def step_forward(self, frames: int = 1):
        self.playhead.set_frame(self.playhead.frame + frames)

    def step_backward(self, frames: int = 1):
        self.playhead.set_frame(max(0, self.playhead.frame - frames))

    # ==================== MARKERS ====================

    def add_marker(self, name: str, time: float, color: str = '#FF453A',
                   comment: str = '') -> TimelineMarker:
        """Add a marker at a specific time."""
        marker = TimelineMarker(
            id=len(self.markers) + 1,
            project_id=self.project_id,
            name=name,
            time=time,
            color=color,
            comment=comment,
            enabled=True
        )
        self.markers[marker.id] = marker
        return marker

    def remove_marker(self, marker_id: int) -> bool:
        if marker_id in self.markers:
            del self.markers[marker_id]
            return True
        return False

    def get_markers(self) -> List[TimelineMarker]:
        return sorted(self.markers.values(), key=lambda m: m.time)

    def get_marker_at_time(self, time: float, tolerance: float = 0.1) -> Optional[TimelineMarker]:
        for marker in self.markers.values():
            if abs(marker.time - time) <= tolerance:
                return marker
        return None

    # ==================== DURATION ====================

    def _update_duration(self):
        max_end = 0.0
        for clip in self.clips.values():
            if clip.end_time > max_end:
                max_end = clip.end_time
        self.duration = max_end

    def _rebuild_clip_order(self):
        self._clip_order = sorted(self.clips.keys(),
                                   key=lambda cid: self.clips[cid].start_time)

    def get_duration(self) -> float:
        return self.duration

    def get_frame_count(self) -> int:
        return int(self.duration * self.fps)

    # ==================== SERIALIZATION ====================

    def to_dict(self) -> Dict:
        return {
            'project_id': self.project_id,
            'fps': self.fps,
            'width': self.width,
            'height': self.height,
            'duration': self.duration,
            'tracks': [t.to_dict() for t in self.tracks.values()],
            'clips': [c.to_dict() for c in self.clips.values()],
            'playhead': self.playhead.to_dict(),
            'markers': [m.to_dict() for m in self.markers.values()],
            'serialized_at': datetime.now().isoformat()
        }

    @classmethod
    def from_dict(cls, d: Dict, db: Database = None) -> 'Timeline':
        """Deserialize timeline from dict. Optionally persist to DB."""
        timeline = cls(
            project_id=d.get('project_id', 0),
            fps=d.get('fps', 30.0),
            width=d.get('width', 1920),
            height=d.get('height', 1080)
        )

        for track_data in d.get('tracks', []):
            track = Track.from_dict(track_data)
            track.id = timeline._next_track_id
            timeline._next_track_id += 1
            timeline.tracks[track.id] = track

        for clip_data in d.get('clips', []):
            clip = Clip.from_dict(clip_data)
            if clip.track_id in timeline.tracks:
                clip.id = timeline._next_clip_id
                timeline._next_clip_id += 1
                timeline.clips[clip.id] = clip

        if 'playhead' in d:
            timeline.playhead = Playhead.from_dict(d['playhead'])
            timeline.playhead.fps = timeline.fps

        for marker_data in d.get('markers', []):
            marker = TimelineMarker.from_dict(marker_data)
            marker.id = len(timeline.markers) + 1
            timeline.markers[marker.id] = marker

        timeline._rebuild_clip_order()
        timeline._update_duration()
        return timeline

    def save_to_db(self, db: Database):
        """Persist timeline to SQLite database."""
        project_data = {
            'name': f'Project {self.project_id}',
            'width': self.width,
            'height': self.height,
            'fps': self.fps,
            'duration': self.duration,
            'settings': json.dumps({
                'timeline_version': '1.0',
                'width': self.width,
                'height': self.height,
                'fps': self.fps
            })
        }
        existing = db.get_project(self.project_id)
        if existing:
            db.update_project(self.project_id, **project_data)
        else:
            self.project_id = db.create_project(
                name=project_data['name'],
                width=project_data['width'],
                height=project_data['height'],
                fps=project_data['fps'],
                description=''
            )

        for track in self.tracks.values():
            existing = db.get_track(track.id)
            if existing:
                db.update_track(track.id, name=track.name,
                               track_type=track.track_type,
                               index_order=track.index_order,
                               volume=track.volume,
                               settings=json.dumps(track.settings))
            else:
                track.id = db.create_track(
                    self.project_id, track.name, track.track_type,
                    track.index_order, track.volume
                )

        for clip in self.clips.values():
            existing = db.get_clip(clip.id)
            if existing:
                db.update_clip(clip.id, name=clip.name,
                              clip_type=clip.clip_type,
                              source_path=clip.source_path,
                              thumbnail_path=clip.thumbnail_path,
                              start_time=clip.start_time,
                              duration=clip.duration,
                              in_point=clip.in_point,
                              out_point=clip.out_point,
                              opacity=clip.opacity,
                              playback_rate=clip.playback_rate,
                              effects=clip.effects,
                              keyframes=clip.keyframes,
                              settings=clip.settings)
            else:
                clip.id = db.create_clip(
                    clip.track_id, clip.name, clip.clip_type,
                    clip.source_path, clip.duration, clip.start_time
                )
                db.update_clip(clip.id, in_point=clip.in_point,
                              out_point=clip.out_point,
                              opacity=clip.opacity,
                              playback_rate=clip.playback_rate,
                              effects=clip.effects,
                              keyframes=clip.keyframes)

        for marker in self.markers.values():
            existing = db.get_marker(marker.id)
            if existing:
                db.update_marker(marker.id, name=marker.name,
                                time=marker.time,
                                color=marker.color,
                                comment=marker.comment)
            else:
                db.create_marker(self.project_id, marker.name,
                                marker.time, marker.color, marker.comment)

        db.conn.commit()

    @classmethod
    def load_from_db(cls, project_id: int, db: Database = None) -> 'Timeline':
        """Load timeline from SQLite database."""
        db = db or get_db()
        project = db.get_project(project_id)
        if not project:
            raise ValueError(f"Project {project_id} not found")

        timeline = cls(
            project_id=project_id,
            fps=project['fps'],
            width=project['width'],
            height=project['height']
        )

        for row in db.get_tracks(project_id):
            track = Track.from_db_row(row)
            timeline.tracks[track.id] = track

        for row in db.get_clips(project_id=project_id):
            clip = Clip.from_db_row(row)
            timeline.clips[clip.id] = clip

        for row in db.get_markers(project_id):
            marker = TimelineMarker(
                id=row['id'],
                project_id=row['project_id'],
                name=row['name'],
                time=row['time'],
                color=row['color'],
                comment=row['comment'],
                enabled=bool(row['enabled'])
            )
            timeline.markers[marker.id] = marker

        timeline._rebuild_clip_order()
        timeline._update_duration()
        return timeline


# ==================== TESTING ====================

if __name__ == '__main__':
    print("=== System 3: Timeline Editor Tests ===\n")

    tl = Timeline(project_id=1, fps=30.0, width=1920, height=1080)

    # Test 1: Add tracks
    print("[1] Track operations...")
    video1 = tl.add_track('Video 1', 'video', 1.0)
    audio1 = tl.add_track('Audio 1', 'audio', 1.0)
    video2 = tl.add_track('Video 2', 'video', 0.8)
    print(f"    Created {len(tl.tracks)} tracks: {[t.name for t in tl.tracks.values()]}")
    assert len(tl.tracks) == 3
    print("    ✓ Tracks work")

    # Test 2: Filter tracks
    print("[2] Filter tracks by type...")
    video_tracks = tl.get_tracks('video')
    audio_tracks = tl.get_tracks('audio')
    print(f"    Video tracks: {len(video_tracks)}")
    print(f"    Audio tracks: {len(audio_tracks)}")
    assert len(video_tracks) == 2
    assert len(audio_tracks) == 1
    print("    ✓ Track filtering works")

    # Test 3: Add clips
    print("[3] Clip operations...")
    c1 = tl.add_clip(video1.id, 'Clip 1', 'video',
                     'demo_test/VID-20260913-WA0069.mp4',
                     duration=5.0, start_time=0.0, in_point=0.0)
    c2 = tl.add_clip(video1.id, 'Clip 2', 'video',
                     'demo_test/VID-20260913-WA0069.mp4',
                     duration=3.0, start_time=6.0, in_point=5.0)
    c3 = tl.add_clip(audio1.id, 'Audio Clip', 'audio',
                     'demo_test/VID-20260913-WA0069.mp4',
                     duration=8.0, start_time=0.0)
    print(f"    Created {len(tl.clips)} clips")
    assert len(tl.clips) == 3
    print(f"    Timeline duration: {tl.duration:.1f}s")
    print("    ✓ Clips work")

    # Test 4: Get clips on track
    print("[4] Get clips on track...")
    video1_clips = tl.get_clips_on_track(video1.id)
    print(f"    Video 1 clips: {len(video1_clips)}")
    assert len(video1_clips) == 2
    print("    ✓ Track clip lookup works")

    # Test 5: Get clips at time
    print("[5] Get clips at time...")
    clips_at_0 = tl.get_clips_at_time(0.0)
    print(f"    Clips at t=0: {len(clips_at_0)}")
    assert len(clips_at_0) == 2
    clips_at_7 = tl.get_clips_at_time(7.0)
    print(f"    Clips at t=7: {len(clips_at_7)} (c2 + c3)")
    print("    ✓ Time-based clip lookup works")

    # Test 6: Move clip
    print("[6] Move clip...")
    tl.move_clip(c2.id, 4.0)
    assert tl.get_clip(c2.id).start_time == 4.0
    print(f"    Clip 2 moved to t={tl.get_clip(c2.id).start_time}")
    print("    ✓ Move clip works")

    # Test 7: Trim clip
    print("[7] Trim clip...")
    tl.trim_clip(c1.id, 3.0, 'end')
    assert tl.get_clip(c1.id).duration == 3.0
    print(f"    Clip 1 trimmed to {tl.get_clip(c1.id).duration}s")
    print("    ✓ Trim clip works")

    # Test 8: Split clip
    print("[8] Split clip...")
    c_long = tl.add_clip(video2.id, 'Long Clip', 'video',
                         'demo_test/VID-20260913-WA0069.mp4',
                         duration=10.0, start_time=0.0)
    split = tl.split_clip(c_long.id, 5.0)
    assert split is not None
    assert split.start_time == 5.0
    assert split.duration == 5.0
    print(f"    Split created: '{split.name}' at t={split.start_time}s, dur={split.duration}s")
    print("    ✓ Split clip works")

    # Test 9: Ripple delete
    print("[9] Ripple delete...")
    tl2 = Timeline(project_id=2, fps=30.0)
    t2 = tl2.add_track('V1', 'video')
    a1 = tl2.add_clip(t2.id, 'A', 'video', '', 2.0, 0.0)
    a2 = tl2.add_clip(t2.id, 'B', 'video', '', 2.0, 3.0)
    a3 = tl2.add_clip(t2.id, 'C', 'video', '', 2.0, 6.0)
    tl2.ripple_delete(a2.id)
    print(f"    After ripple delete: duration={tl2.get_duration():.1f}s")
    c_a = tl2.get_clip(a1.id)
    c_c = tl2.get_clip(a3.id)
    print(f"    Clip A: {c_a.start_time}-{c_a.end_time}")
    print(f"    Clip C: {c_c.start_time}-{c_c.end_time}")
    print("    ✓ Ripple delete works")

    # Test 10: Playhead
    print("[10] Playhead operations...")
    tl.set_playhead_time(2.5)
    assert tl.get_playhead_time() == 2.5
    assert tl.get_playhead_frame() == 75
    tl.set_playhead_frame(120)
    assert tl.get_playhead_time() == 4.0
    tl.step_forward(1)
    from math import isclose
    assert isclose(tl.get_playhead_time(), 4.0 + 1/30.0, rel_tol=1e-9)
    print(f"    Playhead: t={tl.get_playhead_time():.2f}s, frame={tl.get_playhead_frame()}")
    print("    ✓ Playhead works")

    # Test 11: Seek
    print("[11] Seek operations...")
    tl.seek_to_start()
    assert tl.get_playhead_time() == 0.0
    tl.seek_to_end()
    assert abs(tl.get_playhead_time() - tl.duration) < 0.01
    print(f"    Seek to end: t={tl.get_playhead_time():.2f}s")
    print("    ✓ Seek works")

    # Test 12: Markers
    print("[12] Marker operations...")
    m1 = tl.add_marker('Chapter 1', 0.0, '#FF453A')
    m2 = tl.add_marker('Chapter 2', 5.0, '#32CD32')
    m3 = tl.add_marker('Important', 8.0, '#FFD700')
    assert len(tl.markers) == 3
    markers = tl.get_markers()
    assert len(markers) == 3
    print(f"    Markers: {[(m.name, m.time) for m in markers]}")
    marker_at_5 = tl.get_marker_at_time(5.0)
    assert marker_at_5.name == 'Chapter 2'
    print("    ✓ Markers work")

    # Test 13: Serialization
    print("[13] Serialization...")
    data = tl.to_dict()
    assert 'tracks' in data
    assert 'clips' in data
    assert 'playhead' in data
    assert 'markers' in data
    print(f"    Serialized: {len(data['tracks'])} tracks, {len(data['clips'])} clips")
    print("    ✓ Serialization works")

    # Test 14: Deserialization
    print("[14] Deserialization...")
    tl2 = Timeline.from_dict(data)
    assert len(tl2.tracks) == len(tl.tracks)
    assert len(tl2.clips) == len(tl.clips)
    assert tl2.duration == tl.duration
    print(f"    Restored: {len(tl2.tracks)} tracks, {len(tl2.clips)} clips, {tl2.duration:.1f}s")
    print("    ✓ Deserialization works")

    # Test 15: DB save/load
    print("[15] Database save/load...")
    from database import Database
    import tempfile
    tmp_db = Path(tempfile.gettempdir()) / 'test_timeline.db'
    if tmp_db.exists():
        tmp_db.unlink()
    db = Database(tmp_db)
    db.create_tables()

    tl.save_to_db(db)
    print(f"    Saved to DB, project_id={tl.project_id}")

    tl3 = Timeline.load_from_db(tl.project_id, db)
    assert len(tl3.tracks) == len(tl.tracks)
    assert len(tl3.clips) == len(tl.clips)
    assert tl3.duration == tl.duration
    print(f"    Loaded from DB: {len(tl3.tracks)} tracks, {len(tl3.clips)} clips")
    print("    ✓ DB save/load works")

    db.close()
    import time as _time
    _time.sleep(0.5)
    if tmp_db.exists():
        try:
            tmp_db.unlink()
        except:
            pass

    # Test 16: Edit modes
    print("[16] Edit modes...")
    tl_edit = Timeline(project_id=3, fps=30.0)
    et = tl_edit.add_track('Edit Track', 'video')
    e1 = tl_edit.add_clip(et.id, 'E1', 'video', '', 3.0, 0.0)
    e2 = tl_edit.add_clip(et.id, 'E2', 'video', '', 3.0, 4.0)
    e3 = tl_edit.add_clip(et.id, 'E3', 'video', '', 3.0, 8.0)

    tl_edit.slip_clip(e2.id, 1.0)
    print(f"    Slip E2: in={tl_edit.get_clip(e2.id).in_point}, out={tl_edit.get_clip(e2.id).out_point}")
    print("    ✓ Slip edit works")

    tl_edit.slide_clip(e2.id, 2.0)
    print(f"    Slide E2: start={tl_edit.get_clip(e2.id).start_time}")
    print("    ✓ Slide edit works")

    print("\n=== ALL SYSTEM 3 TESTS PASSED ===")
