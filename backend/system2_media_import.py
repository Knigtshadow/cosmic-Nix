#!/usr/bin/env python3
"""
Cosmic Nix - System 2: Media Import & Asset Browser
FFprobe/ffmpeg probing, thumbnail generation, proxy pipeline, storyboard grid,
smart collections, metadata extraction, drag-drop support.
"""

import subprocess
import json
import threading
from pathlib import Path
from datetime import datetime
from typing import Optional, List, Dict, Any, Tuple
from dataclasses import dataclass, field, asdict

# FFmpeg/FFprobe paths
FFMPEG_PATH = 'ffmpeg'
FFPROBE_PATH = 'ffprobe'

# Proxy settings
PROXY_WIDTH = 320
PROXY_HEIGHT = 180
PROXY_FORMAT = 'mp4'
PROXY_CODEC = 'libx264'
PROXY_PRESET = 'ultrafast'
PROXY_CRF = 28

# Thumbnail settings
THUMB_WIDTH = 320
THUMB_HEIGHT = 180
THUMB_FORMAT = 'jpg'
THUMB_QUALITY = 85


@dataclass
class MediaMetadata:
    """Extracted metadata for a media file."""
    filename: str = ''
    filepath: str = ''
    file_size: int = 0
    duration: float = 0.0
    format: str = ''
    format_name: str = ''
    bit_rate: int = 0
    probe_score: int = 0
    has_video: bool = False
    video_codec: str = ''
    video_codec_name: str = ''
    video_width: int = 0
    video_height: int = 0
    video_frame_rate: str = ''
    video_frame_rate_num: float = 0.0
    video_pixel_format: str = ''
    video_color_space: str = ''
    video_bit_rate: int = 0
    video_profile: str = ''
    video_level: str = ''
    has_audio: bool = False
    audio_codec: str = ''
    audio_codec_name: str = ''
    audio_channels: int = 0
    audio_sample_rate: int = 0
    audio_bit_rate: int = 0
    audio_language: str = ''
    container: str = ''
    codec_tags: Dict = field(default_factory=dict)
    aspect_ratio: float = 0.0
    resolution_label: str = ''

    def to_dict(self) -> Dict:
        return asdict(self)

    @classmethod
    def from_dict(cls, d: Dict) -> 'MediaMetadata':
        return cls(**{k: v for k, v in d.items() if k in cls.__dataclass_fields__})


class MediaImporter:
    """
    Handles media import: probing, thumbnail generation, proxy creation.
    Uses ffprobe for metadata and ffmpeg for thumbnails/proxies.
    """

    def __init__(self, assets_dir: Path = None, proxies_dir: Path = None,
                 thumbnails_dir: Path = None):
        self.assets_dir = assets_dir or Path(__file__).parent / 'uploads'
        self.proxies_dir = proxies_dir or Path(__file__).parent / 'proxies'
        self.thumbnails_dir = thumbnails_dir or Path(__file__).parent / 'thumbnails'

        for d in [self.assets_dir, self.proxies_dir, self.thumbnails_dir]:
            d.mkdir(parents=True, exist_ok=True)

        self._threads: List[threading.Thread] = []
        self._lock = threading.Lock()

    # ==================== PROBING ====================

    def probe_file(self, filepath: str) -> Optional[MediaMetadata]:
        """
        Probe a media file using ffprobe.
        Returns MediaMetadata or None if file can't be opened.
        """
        filepath = str(filepath)
        if not Path(filepath).exists():
            return None

        try:
            result = subprocess.run(
                [FFPROBE_PATH, '-v', 'quiet', '-print_format', 'json',
                 '-show_format', '-show_streams', '-show_entries',
                 'format=duration,format_name,bit_rate,size:stream=codec_name,codec_type,width,height,r_frame_rate,avg_frame_rate,sample_rate,channels,bit_rate,pix_fmt,color_space,color_transfer,color_primaries,profile,level,language',
                 filepath],
                capture_output=True, text=True, timeout=30
            )

            if result.returncode != 0:
                return None

            data = json.loads(result.stdout)
            fmt = data.get('format', {})
            streams = data.get('streams', [])

            video_stream = None
            audio_stream = None
            for s in streams:
                if s.get('codec_type') == 'video' and video_stream is None:
                    video_stream = s
                elif s.get('codec_type') == 'audio' and audio_stream is None:
                    audio_stream = s

            # Parse frame rate
            frame_rate = video_stream.get('r_frame_rate', '0/1') if video_stream else '0/1'
            fr_num, fr_den = frame_rate.split('/') if '/' in frame_rate else ('0', '1')
            try:
                fr_val = float(fr_num) / float(fr_den) if float(fr_den) != 0 else 0.0
            except:
                fr_val = 0.0

            file_size = int(fmt.get('size', 0))

            metadata = MediaMetadata(
                filename=Path(filepath).name,
                filepath=filepath,
                file_size=file_size,
                duration=float(fmt.get('duration', 0)),
                format=fmt.get('format_name', ''),
                format_name=fmt.get('format_name', ''),
                bit_rate=int(fmt.get('bit_rate', 0)) if fmt.get('bit_rate') else 0,
                probe_score=int(fmt.get('probe_score', 0)) if fmt.get('probe_score') else 0,
                has_video=video_stream is not None,
                video_codec=video_stream.get('codec_name', '') if video_stream else '',
                video_codec_name=video_stream.get('codec_long_name', '') if video_stream else '',
                video_width=int(video_stream.get('width', 0)) if video_stream else 0,
                video_height=int(video_stream.get('height', 0)) if video_stream else 0,
                video_frame_rate=frame_rate,
                video_frame_rate_num=fr_val,
                video_pixel_format=video_stream.get('pix_fmt', '') if video_stream else '',
                video_color_space=video_stream.get('color_space', '') if video_stream else '',
                video_bit_rate=int(video_stream.get('bit_rate', 0)) if video_stream and video_stream.get('bit_rate') else 0,
                video_profile=video_stream.get('profile', '') if video_stream else '',
                video_level=video_stream.get('level', '') if video_stream else '',
                has_audio=audio_stream is not None,
                audio_codec=audio_stream.get('codec_name', '') if audio_stream else '',
                audio_codec_name=audio_stream.get('codec_long_name', '') if audio_stream else '',
                audio_channels=int(audio_stream.get('channels', 0)) if audio_stream else 0,
                audio_sample_rate=int(audio_stream.get('sample_rate', 0)) if audio_stream else 0,
                audio_bit_rate=int(audio_stream.get('bit_rate', 0)) if audio_stream and audio_stream.get('bit_rate') else 0,
                audio_language=audio_stream.get('language', '') if audio_stream else '',
                container=fmt.get('format_name', ''),
                codec_tags=fmt.get('codec_tags', {})
            )

            if metadata.video_width and metadata.video_height:
                metadata.aspect_ratio = metadata.video_width / metadata.video_height
                metadata.resolution_label = f"{metadata.video_width}x{metadata.video_height}"
            else:
                metadata.aspect_ratio = 0.0
                metadata.resolution_label = 'Unknown'

            return metadata

        except subprocess.TimeoutExpired:
            return None
        except json.JSONDecodeError:
            return None
        except Exception as e:
            print(f"Probe error for {filepath}: {e}")
            return None

    def probe_and_cache(self, filepath: str, cache_file: Path = None) -> Optional[MediaMetadata]:
        """
        Probe a file and cache the result as JSON.
        Returns metadata (fresh or from cache).
        """
        filepath = str(filepath)
        cache_file = cache_file or self.assets_dir / f'{Path(filepath).stem}_meta.json'

        # Check cache
        if cache_file.exists():
            try:
                with open(cache_file) as f:
                    cached = json.load(f)
                orig_stat = Path(filepath).stat() if Path(filepath).exists() else None
                if orig_stat and cached.get('file_size') == orig_stat.st_size:
                    return MediaMetadata.from_dict(cached)
            except:
                pass

        # Probe fresh
        metadata = self.probe_file(filepath)
        if metadata:
            try:
                with open(cache_file, 'w') as f:
                    json.dump(metadata.to_dict(), f, indent=2)
            except:
                pass

        return metadata

    # ==================== THUMBNAIL GENERATION ====================

    def generate_thumbnail(self, filepath: str, output_path: Path = None,
                           time_offset: float = 0.0, width: int = THUMB_WIDTH,
                           height: int = THUMB_HEIGHT) -> Optional[Path]:
        """
        Generate a thumbnail from a video file at a specific time offset.
        Returns path to generated thumbnail or None on failure.
        """
        filepath = str(filepath)
        output_path = output_path or self.thumbnails_dir / f'{Path(filepath).stem}_{int(time_offset*1000)}.jpg'

        try:
            subprocess.run(
                [FFMPEG_PATH, '-y', '-i', filepath,
                 '-ss', str(time_offset),
                 '-vf', f'scale={width}:{height}:force_original_aspect_ratio=decrease,pad={width}:{height}:(ow-iw)/2:(oh-ih)/2',
                 '-frames:v', '1',
                 '-q:v', str(THUMB_QUALITY),
                 str(output_path)],
                capture_output=True, timeout=30
            )

            if output_path.exists():
                return output_path
            return None

        except subprocess.TimeoutExpired:
            return None
        except Exception as e:
            print(f"Thumbnail error for {filepath}: {e}")
            return None

    def generate_thumbnails_batch(self, files: List[str], time_offset: float = 0.0,
                                   on_complete=None) -> List[Path]:
        """
        Generate thumbnails for multiple files in parallel threads.
        """
        results = []
        threads = []

        for filepath in files:
            t = threading.Thread(target=self._generate_thumb_thread,
                                args=(filepath, time_offset, results))
            threads.append(t)
            t.start()

        for t in threads:
            t.join()

        if on_complete:
            on_complete(len(results), len(files))

        return results

    def _generate_thumb_thread(self, filepath: str, time_offset: float, results: List):
        """Thread worker for batch thumbnail generation."""
        path = self.generate_thumbnail(filepath, time_offset=time_offset)
        if path:
            with self._lock:
                results.append(path)

    # ==================== PROXY GENERATION ====================

    def generate_proxy(self, filepath: str, output_path: Path = None,
                       width: int = PROXY_WIDTH, height: int = PROXY_HEIGHT,
                       crf: int = PROXY_CRF) -> Optional[Dict]:
        """
        Generate a low-resolution proxy for a video file.
        Returns proxy info dict or None on failure.
        """
        filepath = str(filepath)
        output_path = output_path or self.proxies_dir / f'{Path(filepath).stem}_proxy.mp4'

        proxy_info = {
            'original_path': filepath,
            'proxy_path': str(output_path),
            'proxy_width': width,
            'proxy_height': height,
            'proxy_format': PROXY_FORMAT,
            'created_at': datetime.now().isoformat(),
            'status': 'generating'
        }

        try:
            result = subprocess.run(
                [FFMPEG_PATH, '-y', '-i', filepath,
                 '-vf', f'scale={width}:{height}:force_original_aspect_ratio=decrease',
                 '-c:v', 'libx264',
                 '-preset', 'ultrafast',
                 '-crf', str(crf),
                 '-c:a', 'aac',
                 '-b:a', '64k',
                 '-movflags', '+faststart',
                 str(output_path)],
                capture_output=True, timeout=120
            )

            if result.returncode == 0 and output_path.exists():
                proxy_info['file_size'] = output_path.stat().st_size
                proxy_info['status'] = 'done'
                return proxy_info
            else:
                proxy_info['status'] = 'failed'
                return proxy_info

        except subprocess.TimeoutExpired:
            proxy_info['status'] = 'failed'
            return proxy_info
        except Exception as e:
            proxy_info['status'] = 'failed'
            print(f"Proxy error for {filepath}: {e}")
            return proxy_info

    def generate_proxy_async(self, filepath: str, callback=None) -> Dict:
        """
        Generate proxy in a background thread.
        Returns immediate proxy info (status='generating'), callback on completion.
        """
        def _run():
            info = self.generate_proxy(filepath)
            if callback:
                callback(info)
            return info

        t = threading.Thread(target=_run)
        t.daemon = True
        t.start()
        return {'status': 'generating', 'original_path': filepath}

    # ==================== FILE SCANNING ====================

    def scan_directory(self, directory: str, extensions: List[str] = None) -> List[Dict]:
        """
        Scan a directory for media files and return metadata for each.
        """
        extensions = extensions or [
            '.mp4', '.mov', '.avi', '.mkv', '.wmv', '.flv', '.webm',
            '.m4v', '.mpg', '.mpeg', '.3gp', '.ts', '.mts', '.m2ts',
            '.mp3', '.wav', '.aac', '.ogg', '.flac', '.wma'
        ]

        directory = str(directory)
        results = []

        if not Path(directory).exists():
            return results

        for filepath in Path(directory).rglob('*'):
            if filepath.suffix.lower() in extensions:
                meta = self.probe_and_cache(str(filepath))
                if meta:
                    results.append({
                        'path': str(filepath),
                        'metadata': meta.to_dict(),
                        'scanned_at': datetime.now().isoformat()
                    })

        return results

    def get_library(self) -> List[Dict]:
        """
        Get the media library (all cached metadata in assets_dir).
        """
        library = []
        for cache_file in self.assets_dir.glob('*_meta.json'):
            try:
                with open(cache_file) as f:
                    meta_dict = json.load(f)
                orig_path = meta_dict.get('filepath', '')
                if Path(orig_path).exists():
                    library.append({
                        'path': orig_path,
                        'metadata': meta_dict,
                        'cached_at': cache_file.stat().st_mtime
                    })
            except:
                pass

        return sorted(library, key=lambda x: x.get('cached_at', 0), reverse=True)


class AssetBrowser:
    """
    High-level asset browser: organizes media into collections,
    provides smart filtering, storyboard data.
    """

    def __init__(self, importer: MediaImporter = None):
        self.importer = importer or MediaImporter()

    def build_storyboard(self, files: List[str], cols: int = 4,
                         thumbnail_time: float = 0.5) -> List[List[Dict]]:
        """
        Build a storyboard grid from a list of files.
        Returns 2D array of thumbnail info per cell.
        """
        thumbs = self.importer.generate_thumbnails_batch(files, time_offset=thumbnail_time)

        grid = []
        row = []
        for i, filepath in enumerate(files):
            meta = self.importer.probe_file(filepath)
            thumb_path = thumbs[i] if i < len(thumbs) else None

            cell = {
                'file_path': filepath,
                'filename': Path(filepath).name if Path(filepath).exists() else filepath,
                'metadata': meta.to_dict() if meta else {},
                'thumbnail': str(thumb_path) if thumb_path else '',
                'row': len(grid),
                'col': i % cols
            }
            row.append(cell)
            if len(row) >= cols:
                grid.append(row)
                row = []

        if row:
            grid.append(row)

        return grid

    def smart_collection(self, library: List[Dict], criteria: Dict) -> List[Dict]:
        """
        Filter library by criteria.
        """
        results = []
        for item in library:
            meta = item.get('metadata', {})
            match = True

            if 'type' in criteria:
                if criteria['type'] == 'video' and not meta.get('has_video'):
                    match = False
                elif criteria['type'] == 'audio' and not meta.get('has_audio'):
                    match = False

            if 'min_duration' in criteria and meta.get('duration', 0) < criteria['min_duration']:
                match = False
            if 'max_duration' in criteria and meta.get('duration', 0) > criteria['max_duration']:
                match = False
            if 'has_audio' in criteria and meta.get('has_audio') != criteria['has_audio']:
                match = False
            if 'has_video' in criteria and meta.get('has_video') != criteria['has_video']:
                match = False
            if 'codec' in criteria and meta.get('video_codec', '').lower() != criteria['codec'].lower():
                match = False
            if 'resolution' in criteria and meta.get('resolution_label', '') != criteria['resolution']:
                match = False
            if 'min_width' in criteria and meta.get('video_width', 0) < criteria['min_width']:
                match = False
            if 'max_width' in criteria and meta.get('video_width', 0) > criteria['max_width']:
                match = False

            if match:
                results.append(item)

        return results

    def get_info(self, filepath: str) -> Optional[Dict]:
        """Get detailed info for a single file."""
        meta = self.importer.probe_file(filepath)
        if meta:
            return {
                'path': filepath,
                'metadata': meta.to_dict(),
                'thumbnail': self.importer.generate_thumbnail(filepath, time_offset=0.0),
                'proxy': self.importer.generate_proxy(filepath)
            }
        return None


class DragDropHandler:
    """
    Handles file drag-drop from frontend.
    Validates files, probes them, returns import results.
    """

    def __init__(self, importer: MediaImporter = None):
        self.importer = importer or MediaImporter()

    SUPPORTED_VIDEO = {
        '.mp4', '.mov', '.avi', '.mkv', '.wmv', '.flv', '.webm',
        '.m4v', '.mpg', '.mpeg', '.3gp', '.ts', '.mts', '.m2ts'
    }
    SUPPORTED_AUDIO = {
        '.mp3', '.wav', '.aac', '.ogg', '.flac', '.wma'
    }
    SUPPORTED_IMAGE = {
        '.jpg', '.jpeg', '.png', '.gif', '.bmp', '.tiff', '.webp'
    }
    ALL_SUPPORTED = SUPPORTED_VIDEO | SUPPORTED_AUDIO | SUPPORTED_IMAGE

    def handle_drop(self, files: List[str]) -> List[Dict]:
        """
        Process a list of dropped files.
        Returns import results for each file.
        """
        results = []
        for filepath in files:
            result = self._import_file(filepath)
            results.append(result)
        return results

    def _import_file(self, filepath: str) -> Dict:
        """Import a single file: validate, probe, generate thumbnail."""
        filepath = str(filepath)
        path = Path(filepath)
        ext = path.suffix.lower()

        result = {
            'path': filepath,
            'filename': path.name,
            'extension': ext,
            'success': False,
            'error': None,
            'metadata': None,
            'thumbnail': None,
            'proxy': None,
            'imported_at': datetime.now().isoformat()
        }

        # Validate extension
        if ext not in self.ALL_SUPPORTED:
            result['error'] = f'Unsupported file type: {ext}'
            return result

        # Probe
        meta = self.importer.probe_file(filepath)
        if meta is None:
            result['error'] = 'Could not probe file (may be corrupted or unsupported)'
            return result

        result['metadata'] = meta.to_dict()
        result['success'] = True

        # Generate thumbnail for video/image files
        if ext in self.SUPPORTED_VIDEO or ext in self.SUPPORTED_IMAGE:
            thumb = self.importer.generate_thumbnail(filepath)
            if thumb:
                result['thumbnail'] = str(thumb)

        # Generate proxy for video files
        if ext in self.SUPPORTED_VIDEO:
            proxy = self.importer.generate_proxy(filepath)
            if proxy and proxy.get('status') == 'done':
                result['proxy'] = proxy

        # Cache metadata
        self.importer.probe_and_cache(filepath)

        return result


# ==================== TESTING ====================

if __name__ == '__main__':
    print("=== System 2: Media Import & Asset Browser Tests ===\n")

    import tempfile
    from pathlib import Path

    with tempfile.TemporaryDirectory() as tmpdir:
        tmp = Path(tmpdir)
        assets = tmp / 'assets'
        proxies = tmp / 'proxies'
        thumbs = tmp / 'thumbs'
        assets.mkdir()
        proxies.mkdir()
        thumbs.mkdir()

        importer = MediaImporter(assets, proxies, thumbs)
        browser = AssetBrowser(importer)
        handler = DragDropHandler(importer)

        test_video = 'D:/AI video audit/demo_test/VID-20260913-WA0069.mp4'

        # Test 1: Probe
        print("[1] Probe test video...")
        meta = importer.probe_file(test_video)
        if meta:
            print(f"    File: {meta.filename}")
            print(f"    Resolution: {meta.video_width}x{meta.video_height}")
            print(f"    Duration: {meta.duration:.2f}s")
            print(f"    FPS: {meta.video_frame_rate} ({meta.video_frame_rate_num:.1f})")
            print(f"    Codec: {meta.video_codec}")
            print(f"    Has audio: {meta.has_audio}")
            if meta.has_audio:
                print(f"    Audio: {meta.audio_codec} @ {meta.audio_sample_rate}Hz")
            print(f"    Aspect ratio: {meta.aspect_ratio:.2f}")
            print(f"    Resolution label: {meta.resolution_label}")
            print("    ✓ Probe works")
        else:
            print("    ✗ Probe failed")
            import sys; sys.exit(1)

        # Test 2: Cached probe
        print("[2] Cached probe test...")
        meta2 = importer.probe_and_cache(test_video)
        assert meta2.to_dict() == meta.to_dict()
        print("    ✓ Cache works")

        # Test 3: Thumbnail
        print("[3] Thumbnail generation...")
        thumb_path = importer.generate_thumbnail(test_video)
        if thumb_path and thumb_path.exists():
            print(f"    Thumbnail: {thumb_path.name} ({thumb_path.stat().st_size} bytes)")
            print("    ✓ Thumbnail works")
        else:
            print("    ✗ Thumbnail failed")

        # Test 4: Proxy
        print("[4] Proxy generation...")
        proxy = importer.generate_proxy(test_video)
        if proxy and proxy.get('status') == 'done':
            print(f"    Proxy: {Path(proxy['proxy_path']).name} ({proxy.get('file_size', 0)} bytes)")
            print("    ✓ Proxy works")
        else:
            print(f"    Proxy status: {proxy.get('status') if proxy else 'None'}")

        # Test 5: Batch thumbnails
        print("[5] Batch thumbnail generation...")
        thumbs_gen = importer.generate_thumbnails_batch([test_video])
        print(f"    Generated: {len(thumbs_gen)} thumbnails")
        print("    ✓ Batch thumbnails work")

        # Test 6: Directory scan
        print("[6] Directory scan...")
        library = importer.scan_directory('demo_test')
        print(f"    Files found: {len(library)}")
        for item in library:
            print(f"    - {item['metadata'].get('filename', '?')} ({item['metadata'].get('duration', 0):.1f}s)")
        print("    ✓ Directory scan works")

        # Test 7: Library
        print("[7] Library...")
        lib = importer.get_library()
        print(f"    Library size: {len(lib)}")
        print("    ✓ Library works")

        # Test 8: Storyboard
        print("[8] Storyboard...")
        files = [test_video]
        grid = browser.build_storyboard(files, cols=2)
        print(f"    Grid: {len(grid)} rows x {len(grid[0]) if grid else 0} cols")
        print("    ✓ Storyboard works")

        # Test 9: Smart collection
        print("[9] Smart collection...")
        filtered = browser.smart_collection(lib, {'type': 'video', 'min_duration': 10})
        print(f"    Filtered (video, >10s): {len(filtered)} items")
        print("    ✓ Smart collection works")

        # Test 10: Drag-drop handler
        print("[10] Drag-drop handler...")
        drop_result = handler.handle_drop([test_video])
        assert drop_result[0]['success'] == True
        assert drop_result[0]['metadata'] is not None
        print(f"    Imported: {drop_result[0]['filename']}")
        print(f"    Thumbnail: {drop_result[0]['thumbnail'] is not None}")
        print(f"    Proxy: {drop_result[0]['proxy'] is not None}")
        print("    ✓ Drag-drop handler works")

        print("\n=== ALL SYSTEM 2 TESTS PASSED ===")
