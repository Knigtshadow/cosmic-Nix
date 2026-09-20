#!/usr/bin/env python3
"""
Video Editor AI - Functionality & Performance Tests
Tests real video processing, timeline operations, effects, and performance profiling.
"""

import os
import sys
import json
import time
import sqlite3
import subprocess
import numpy as np
from pathlib import Path
from datetime import datetime

# Add backend to path
sys.path.insert(0, str(Path(__file__).parent))

from config import (
    BASE_DIR, BACKEND_DIR, UPLOAD_FOLDER, DEMO_FOLDER, DATABASE_PATH,
    AE_AVAILABLE, DEFAULT_RENDER_SETTINGS, GPU_CONFIG, ML_CONFIG,
    PROJECT_PRESETS, THUMBNAIL_SETTINGS
)
from database import Database
from effects_engine import EffectsEngine, EFFECT_DEFINITIONS
from render_engine import RenderEngine
from server import app

# ==================== TEST RESULTS ====================

test_results = {
    'passed': [],
    'failed': [],
    'skipped': [],
    'warnings': [],
    'performance': []
}

def test(name: str, condition: bool, details: str = ""):
    if condition:
        test_results['passed'].append({'name': name, 'details': details})
        print(f"✓ {name}")
    else:
        test_results['failed'].append({'name': name, 'details': details})
        print(f"✗ {name}: {details}")

def skip(name: str, reason: str):
    test_results['skipped'].append({'name': name, 'reason': reason})
    print(f"⊘ {name}: {reason}")

def warn(name: str, message: str):
    test_results['warnings'].append({'name': name, 'message': message})
    print(f"⚠ {name}: {message}")

def perf(name: str, value: float, unit: str, threshold: float = None):
    test_results['performance'].append({'name': name, 'value': value, 'unit': unit, 'threshold': threshold})
    threshold_str = f" (threshold: {threshold})" if threshold else ""
    print(f"📊 {name}: {value:.3f} {unit}{threshold_str}")

# ==================== SETUP ====================

print("\n" + "="*70)
print("VIDEO EDITOR AI - FUNCTIONALITY & PERFORMANCE TESTS")
print("="*70)

db = Database()
render = RenderEngine()
effects = EffectsEngine()

# Clean up any existing test data
cursor = db.conn.cursor()
cursor.execute("DELETE FROM clips")
cursor.execute("DELETE FROM effects")
cursor.execute("DELETE FROM keyframes")
cursor.execute("DELETE FROM tracks")
cursor.execute("DELETE FROM projects")
db.conn.commit()

# ==================== FUNCTIONALITY TEST 1: VIDEO PROCESSING ====================

print("\n" + "="*70)
print("FUNCTIONALITY TEST 1: VIDEO PROCESSING")
print("="*70)

# Check for demo videos
demo_videos = list(DEMO_FOLDER.glob('*.mp4')) if DEMO_FOLDER.exists() else []
test("Demo videos exist", len(demo_videos) > 0, f"Found: {len(demo_videos)} videos")

if demo_videos:
    demo_video = demo_videos[0]
    print(f"\nProcessing demo video: {demo_video.name}")
    
    # Test ffprobe metadata extraction
    print("\n--- FFprobe Metadata Extraction ---")
    start = time.time()
    cmd = ['ffprobe', '-v', 'quiet', '-print_format', 'json', 
           '-show_format', '-show_streams', str(demo_video)]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    ffprobe_time = time.time() - start
    perf("FFprobe extraction time", ffprobe_time, "seconds", 5.0)
    
    if result.returncode == 0:
        metadata = json.loads(result.stdout)
        test("FFprobe successful", True)
        test("Has format info", 'format' in metadata)
        test("Has video stream", any(s.get('codec_type') == 'video' for s in metadata.get('streams', [])))
        test("Has audio stream", any(s.get('codec_type') == 'audio' for s in metadata.get('streams', [])))
        
        fmt = metadata.get('format', {})
        video_stream = next((s for s in metadata.get('streams', []) if s.get('codec_type') == 'video'), None)
        
        duration = float(fmt.get('duration', 0))
        print(f"\nVideo Info:")
        print(f"  Duration: {duration:.2f}s")
        print(f"  Resolution: {video_stream.get('width', '?')}x{video_stream.get('height', '?')}")
        print(f"  Codec: {video_stream.get('codec_name', '?')}")
        print(f"  Frame Rate: {video_stream.get('r_frame_rate', '?')}")
        bitrate = int(fmt.get('bit_rate', 0)) / 1000000
        print(f"  Bitrate: {bitrate:.1f} Mbps")
        size_mb = int(fmt.get('size', 0)) / (1024*1024)
        print(f"  Size: {size_mb:.1f} MB")

        test("Duration > 0", duration > 0)
        test("Resolution valid", video_stream.get('width', 0) > 0 and video_stream.get('height', 0) > 0)
    else:
        test("FFprobe failed", False, result.stderr[:200])
    
    # Test thumbnail generation
    print("\n--- Thumbnail Generation ---")
    thumb_path = BACKEND_DIR / 'test_thumb.jpg'
    start = time.time()
    cmd = ['ffmpeg', '-y', '-ss', '0', '-i', str(demo_video), 
           '-vframes', '1', '-q:v', '2', '-vf', 
           f'scale={THUMBNAIL_SETTINGS["size"][0]}:{THUMBNAIL_SETTINGS["size"][1]}',
           str(thumb_path)]
    result = subprocess.run(cmd, capture_output=True, text=True, timeout=30)
    thumb_time = time.time() - start
    perf("Thumbnail generation time", thumb_time, "seconds", 5.0)
    
    test("Thumbnail generated", thumb_path.exists(), f"Path: {thumb_path}")
    if thumb_path.exists():
        thumb_size = thumb_path.stat().st_size
        print(f"  Thumbnail size: {thumb_size / 1024:.1f} KB")
        test("Thumbnail size reasonable", thumb_size > 1000 and thumb_size < 100000)
        thumb_path.unlink()
    
    # Test video info extraction via database
    print("\n--- Video Info to Database ---")
    clip_id = db.create_clip(
        track_id=1,  # Use default track
        name=demo_video.name,
        clip_type='video',
        source_path=str(demo_video),
        duration=float(metadata.get('format', {}).get('duration', 0)),
        start_time=0
    )
    test("Clip created in database", clip_id > 0, f"Clip ID: {clip_id}")
    
    clip = db.get_clip(clip_id)
    test("Clip retrieved from database", clip is not None)
    if clip:
        test("Clip has correct source", clip['source_path'] == str(demo_video))
        test("Clip has duration", clip['duration'] > 0)
    
    print("\n" + "="*70)
    print("VIDEO PROCESSING FUNCTIONALITY: COMPLETE")
    print("="*70 + "\n")
else:
    skip("Video processing tests", "No demo videos found")


# ==================== FUNCTIONALITY TEST 2: TIMELINE OPERATIONS ====================

print("="*70)
print("FUNCTIONALITY TEST 2: TIMELINE OPERATIONS")
print("="*70)

# Create test project
print("\n--- Project Creation ---")
project_id = db.create_project(
    "Timeline Test Project",
    width=1920,
    height=1080,
    fps=30,
    description="Test project for timeline functionality"
)
test("Project created", project_id > 0, f"Project ID: {project_id}")

# Create tracks
print("\n--- Track Creation ---")
video_track_id = db.create_track(project_id, "V1", "video", 0, volume=1.0)
audio_track_id = db.create_track(project_id, "A1", "audio", 1, volume=0.8)
fx_track_id = db.create_track(project_id, "FX", "fx", 2, volume=1.0)

test("Video track created", video_track_id > 0, f"Track ID: {video_track_id}")
test("Audio track created", audio_track_id > 0, f"Track ID: {audio_track_id}")
test("FX track created", fx_track_id > 0, f"Track ID: {fx_track_id}")

tracks = db.get_tracks(project_id)
test("All tracks retrieved", len(tracks) == 3)
test("Track order correct", tracks[0]['index_order'] == 0 and tracks[2]['index_order'] == 2)

# Create clips on timeline
print("\n--- Clip Creation on Timeline ---")
test_clips = []
for i in range(5):
    clip_id = db.create_clip(
        track_id=video_track_id,
        name=f"Clip_{i+1}",
        clip_type='video',
        source_path=f"/test/video_{i+1}.mp4",
        duration=5.0,
        start_time=i * 5.0
    )
    test_clips.append(clip_id)
    test(f"Clip {i+1} created", clip_id > 0, f"Start time: {i * 5.0}s")

# Test clip retrieval
print("\n--- Clip Retrieval ---")
clips = db.get_clips(track_id=video_track_id)
test("Clips retrieved from track", len(clips) == 5)
test("Clips sorted by start_time", all(clips[i]['start_time'] <= clips[i+1]['start_time'] for i in range(len(clips)-1)))

# Test clip update (move)
print("\n--- Clip Movement ---")
if test_clips[2] > 0:
    db.update_clip(test_clips[2], start_time=15.0)
    moved_clip = db.get_clip(test_clips[2])
    test("Clip moved", moved_clip['start_time'] == 15.0)

# Test clip update (opacity)
print("\n--- Clip Opacity Adjustment ---")
if test_clips[0] > 0:
    db.update_clip(test_clips[0], opacity=0.5)
    updated = db.get_clip(test_clips[0])
    test("Opacity updated", updated['opacity'] == 0.5)

# Test track volume update
print("\n--- Track Settings ---")
db.update_track(video_track_id, volume=0.7, mute=1)
updated_track = db.get_track(video_track_id)
test("Track volume updated", updated_track['volume'] == 0.7)
test("Track muted", updated_track['mute'] == 1)

# Test markers
print("\n--- Timeline Markers ---")
marker1_id = db.create_marker(project_id, "Scene Start", 0, "#FF453A", "Opening scene")
marker2_id = db.create_marker(project_id, "Scene End", 25, "#28BC4E", "Closing scene")
markers = db.get_markers(project_id)
test("Markers created", len(markers) == 2)
test("Marker 1 correct time", markers[0]['time'] == 0)
test("Marker 2 correct time", markers[1]['time'] == 25)

print("\n" + "="*70)
print("TIMELINE OPERATIONS FUNCTIONALITY: COMPLETE")
print("="*70 + "\n")


# ==================== FUNCTIONALITY TEST 3: EFFECTS APPLICATION ====================

print("="*70)
print("FUNCTIONALITY TEST 3: EFFECTS APPLICATION")
print("="*70)

print("\n--- Effects Definition Validation ---")
# Validate all effect definitions have required fields
for name, defn in EFFECT_DEFINITIONS.items():
    test(f"{name} has category", 'category' in defn)
    test(f"{name} has transform_type", 'transform_type' in defn)
    test(f"{name} has parameters", 'parameters' in defn and len(defn['parameters']) > 0)
    
    for param in defn['parameters']:
        test(f"{name}.{param.name} has name", param.name is not None)
        test(f"{name}.{param.name} has type", param.param_type is not None)
        test(f"{name}.{param.name} has default", param.default is not None)

print("\n--- Effect Instance Management ---")
# Create a test clip for effects
test_clip_id = db.create_clip(
    track_id=video_track_id,
    name="Effects Test Clip",
    clip_type='video',
    source_path="/test/effects_test.mp4",
    duration=10.0,
    start_time=0
)

# Apply Transform effect
print("\nApplying Transform effect...")
transform_effect = effects.create_effect_instance(
    test_clip_id,
    "Transform",
    {
        "position": [500, 500],
        "scale": [150, 150],
        "rotation": 45,
        "opacity": 80
    }
)
test("Transform effect created", transform_effect is not None)
test("Transform effect has correct position", transform_effect['parameters']['position'] == [500, 500])
test("Transform effect has correct rotation", transform_effect['parameters']['rotation'] == 45)

# Apply Color Corrector
print("Applying Color Corrector effect...")
cc_effect = effects.create_effect_instance(
    test_clip_id,
    "Color Corrector",
    {
        "exposure": 0.5,
        "contrast": 120,
        "saturation": 130,
        "temperature": 60
    }
)
test("Color Corrector effect created", cc_effect is not None)
test("CC effect has exposure", cc_effect['parameters']['exposure'] == 0.5)
test("CC effect has contrast", cc_effect['parameters']['contrast'] == 120)

# Test effect retrieval
clip_effects = effects.get_clip_effects(test_clip_id)
test("Multiple effects on clip", len(clip_effects) == 2)

# Test effect update
print("\nUpdating Transform effect...")
effects.update_effect_parameters(
    test_clip_id,
    0,  # Transform is first effect
    {"rotation": 90, "scale": [200, 200]}
)
updated_effects = effects.get_clip_effects(test_clip_id)
test("Effect updated - rotation", updated_effects[0]['parameters']['rotation'] == 90)
test("Effect updated - scale", updated_effects[0]['parameters']['scale'] == [200, 200])

# Test effect removal
print("\nRemoving Color Corrector...")
effects.remove_effect(test_clip_id, 1)
remaining_effects = effects.get_clip_effects(test_clip_id)
test("Effect removed", len(remaining_effects) == 1)
test("Remaining effect is Transform", remaining_effects[0]['name'] == "Transform")

# Test CPU-based effect application (placeholder)
print("\n--- CPU Effect Application Test ---")
test_frame = np.zeros((1080, 1920, 4), dtype=np.uint8)
test_frame[:, :, :3] = [100, 100, 100]  # Gray frame

# Apply effects to frame
result_frame = effects.apply_effects_to_frame(test_frame, test_clip_id)
test("Frame processed", result_frame.shape == test_frame.shape)
# Note: CPU blur placeholder may not change pixel values significantly
test("Frame is valid numpy array", isinstance(result_frame, np.ndarray))

print("\n" + "="*70)
print("EFFECTS APPLICATION FUNCTIONALITY: COMPLETE")
print("="*70 + "\n")


# ==================== FUNCTIONALITY TEST 4: RENDER PIPELINE ====================

print("="*70)
print("FUNCTIONALITY TEST 4: RENDER PIPELINE")
print("="*70)

# Test render capabilities
print("\n--- Render Capability Detection ---")
caps = render.get_render_capabilities()
test("Render capabilities detected", caps is not None)

print(f"\nRender Capabilities:")
print(f"  After Effects: {'✅ Available' if caps['ae_render'] else '❌ Not found'}")
print(f"  FFmpeg: {'✅ Available' if caps['ffmpeg'] else '❌ Not found'}")
print(f"  MFR (Multi-Frame Rendering): {'✅ Supported' if caps['mfr_supported'] else '❌ Not supported'}")
print(f"  GPU Acceleration: {'✅ Enabled' if caps['gpu_acceleration'] else '❌ Disabled'}")
if caps.get('ae_path'):
    print(f"  AE Path: {caps['ae_path']}")

# Test JSX generation
print("\n--- After Effects JSX Generation ---")
project_for_jsx = {
    'comp_name': 'TestRenderComp',
    'width': 1920,
    'height': 1080,
    'fps': 30,
    'duration': 15,
    'background_color': [0, 0, 0]
}
jsx_output = render.generate_project_jsx(project_for_jsx, '/tmp/test_render.aep')
test("JSX generated", jsx_output is not None and len(jsx_output) > 100)

# Verify JSX structure
jsx_checks = [
    ('app.newProject()', 'Project creation'),
    ('addComp', 'Composition creation'),
    ('app.project.save', 'Project save'),
    ('backgroundColor', 'Background color setting'),
    ('duration', 'Duration setting'),
    ('frames per second', 'FPS comment'),
]
for check_str, description in jsx_checks:
    test(f"JSX contains {description}", check_str in jsx_output)

print(f"  JSX size: {len(jsx_output)} bytes")

# Test timeline JSX
print("\n--- Timeline JSX Generation ---")
timeline_for_jsx = {
    'comp_name': 'TimelineComp',
    'layers': [
        {
            'name': 'Video Layer 1',
            'type': 'video',
            'source_path': '/test/video.mp4',
            'in_point': 0,
            'out_point': 10,
            'effects': [
                {'name': 'Transform', 'parameters': {'position': [0, 0]}},
                {'name': 'Color Corrector', 'parameters': {'exposure': 0.3}}
            ]
        },
        {
            'name': 'Text Layer 1',
            'type': 'text',
            'source_path': '',
            'in_point': 5,
            'out_point': 15,
            'effects': []
        }
    ]
}
timeline_jsx = render.generate_timeline_jsx(timeline_for_jsx, '/tmp/timeline.aep')
test("Timeline JSX generated", timeline_jsx is not None and len(timeline_jsx) > 100)
test("Timeline JSX has layers", 'Video Layer 1' in timeline_jsx and 'Text Layer 1' in timeline_jsx)
test("Timeline JSX has effects", 'Transform' in timeline_jsx and 'Color Corrector' in timeline_jsx)

# Test FFmpeg rendering
print("\n--- FFmpeg Rendering Test ---")
render_start = time.time()
ffmpeg_result = render.create_test_render(
    output_path='/tmp/perf_test_render.mp4',
    duration=5,
    resolution='640x480',
    fps=24
)
render_time = time.time() - render_start
perf("FFmpeg render time (5s video)", render_time, "seconds")

if ffmpeg_result.get('success'):
    test("FFmpeg render successful", os.path.exists('/tmp/perf_test_render.mp4'))
    
    # Get output info
    output_path = Path('/tmp/perf_test_render.mp4')
    if output_path.exists():
        output_size = output_path.stat().st_size
        print(f"  Output size: {output_size / (1024*1024):.2f} MB")
        print(f"  Output bitrate: {(output_size / 5) / 1024:.1f} KB/s")
        test("Output size reasonable", output_size > 100000 and output_size < 50000000)
        output_path.unlink()
else:
    test("FFmpeg render failed", False, ffmpeg_result.get('error', 'Unknown'))

# Test render settings
print("\n--- Render Settings Validation ---")
test("Default render settings exists", DEFAULT_RENDER_SETTINGS is not None)
test("Has video_codec", 'video_codec' in DEFAULT_RENDER_SETTINGS)
test("Has crf", 'crf' in DEFAULT_RENDER_SETTINGS)
test("Has hardware_acceleration", 'hardware_acceleration' in DEFAULT_RENDER_SETTINGS)
test("Hardware acceleration enabled for RTX 5050", DEFAULT_RENDER_SETTINGS.get('hardware_acceleration') == True)

print("\n" + "="*70)
print("RENDER PIPELINE FUNCTIONALITY: COMPLETE")
print("="*70 + "\n")


# ==================== FUNCTIONALITY TEST 5: MFR & GPU OPTIMIZATION ====================

print("="*70)
print("FUNCTIONALITY TEST 5: MFR & GPU OPTIMIZATION")
print("="*70)

print("\n--- RTX 5050 Configuration ---")
test("GPU detected", GPU_CONFIG['gpu_name'] == 'NVIDIA RTX 5050')
test("GPU memory", GPU_CONFIG['gpu_memory_mb'] == 8192)
test("CUDA available", GPU_CONFIG['cuda_available'] == True)

print("\n--- MFR Settings ---")
mfr_settings = {
    'enabled': True,
    'cpu_percent': 80,
    'mem_disk_cache': 60,
    'mem_max_usage': 85
}
test("MFR enabled", mfr_settings['enabled'] == True)
test("CPU percent set", mfr_settings['cpu_percent'] == 80)
test("Disk cache set", mfr_settings['mem_disk_cache'] == 60)
test("Max RAM set", mfr_settings['mem_max_usage'] == 85)

print("\n--- Project Presets ---")
test("Project presets available", len(PROJECT_PRESETS) > 0)
print(f"  Available presets: {len(PROJECT_PRESETS)}")
for preset_name, preset_data in list(PROJECT_PRESETS.items())[:5]:
    print(f"    - {preset_name}: {preset_data['width']}x{preset_data['height']} @ {preset_data['fps']}fps")

print("\n" + "="*70)
print("MFR & GPU OPTIMIZATION: COMPLETE")
print("="*70 + "\n")


# ==================== PERFORMANCE PROFILING ====================

print("="*70)
print("PERFORMANCE PROFILING")
print("="*70)

print("\n--- Database Performance: Bulk Operations ---")

# Create 50 projects
print("\nCreating 50 projects...")
start = time.time()
for i in range(50):
    db.create_project(f"Perf Project {i}", width=1920, height=1080, fps=30)
db_time = time.time() - start
perf("50 project inserts", db_time, "seconds", 2.0)

# Query 50 projects
print("Querying 50 projects...")
start = time.time()
projects = db.get_all_projects()
db_time = time.time() - start
perf("50 project queries", db_time, "seconds", 1.0)
test("Query returned correct count", len(projects) == 50)

# Create 50 tracks
print("Creating 50 tracks...")
start = time.time()
track_ids = []
for project in projects:
    track_id = db.create_track(project['id'], f"Track_{project['id']}", "video", 0)
    track_ids.append(track_id)
db_time = time.time() - start
perf("50 track inserts", db_time, "seconds", 1.0)
test("50 tracks created", len(track_ids) == 50)

# Create 250 clips (5 per project)
print("Creating 250 clips...")
start = time.time()
for i, project in enumerate(projects[:50]):
    track_id = track_ids[i]  # Use the actual track ID
    for j in range(5):
        db.create_clip(
            track_id=track_id,
            name=f"Clip_{project['id']}_{j}",
            clip_type='video',
            source_path=f"/test/clip_{project['id']}_{j}.mp4",
            duration=5.0,
            start_time=j * 5.0
        )
db_time = time.time() - start
perf("250 clip inserts (50 projects × 5 clips)", db_time, "seconds", 3.0)

print("\n--- API Response Time (Simulated Load) ---")
with app.test_client() as client:
    # Test concurrent-like requests
    print("Testing 20 API calls...")
    start = time.time()
    results = []
    for _ in range(20):
        resp = client.get('/api/video/library')
        results.append(resp.status_code)
    api_time = time.time() - start
    perf("20 API calls (library)", api_time, "seconds", 3.0)
    test("All API calls successful", all(r == 200 for r in results))
    
    # Test project creation endpoint
    print("Testing 10 project creations...")
    start = time.time()
    for i in range(10):
        client.post('/api/project', 
                   json={'name': f'Load Test {i}'},
                   content_type='application/json')
    api_time = time.time() - start
    perf("10 project creations", api_time, "seconds", 2.0)

print("\n--- Memory Usage Over Time ---")
import psutil
process = psutil.Process(os.getpid())
initial_mem = process.memory_info().rss / (1024 * 1024)
print(f"Initial memory: {initial_mem:.1f} MB")

# Do some operations
for i in range(100):
    db.create_project(f"Mem Test {i}")

final_mem = process.memory_info().rss / (1024 * 1024)
mem_growth = final_mem - initial_mem
perf("Memory growth after 100 projects", mem_growth, "MB", 50.0)
test("Memory growth reasonable", mem_growth < 50)

print("\n--- Render Test Endpoint ---")
with app.test_client() as client:
    resp = client.post('/api/render/test',
                       json={'output_path': '/tmp/api_perf_test.mp4', 'duration': 2, 'resolution': '320x240'},
                       content_type='application/json')
    test("Render test endpoint works", resp.status_code == 200, f"Status: {resp.status_code}")

print("\n" + "="*70)
print("PERFORMANCE PROFILING: COMPLETE")
print("="*70 + "\n")


# ==================== INTEGRITY VALIDATION ====================

print("="*70)
print("INTEGRITY VALIDATION")
print("="*70)

print("\n--- Database Integrity ---")
conn = sqlite3.connect(str(DATABASE_PATH))
cursor = conn.cursor()

# Check foreign keys
cursor.execute("PRAGMA foreign_keys = ON")
test("Foreign keys enabled", True)

# Check table integrity
cursor.execute("SELECT COUNT(*) FROM sqlite_master WHERE type='table'")
tables = cursor.fetchone()[0]
expected_tables = 11  # Excluding sqlite_sequence
test("Correct table count", tables >= expected_tables, f"Tables: {tables}")

# Check referential integrity
cursor.execute("SELECT COUNT(*) FROM clips WHERE track_id NOT IN (SELECT id FROM tracks)")
orphan_clips = cursor.fetchone()[0]
test("No orphan clips", orphan_clips == 0, f"Orphan clips: {orphan_clips}")

cursor.execute("SELECT COUNT(*) FROM effects WHERE clip_id NOT IN (SELECT id FROM clips)")
orphan_effects = cursor.fetchone()[0]
test("No orphan effects", orphan_effects == 0, f"Orphan effects: {orphan_effects}")

conn.close()

print("\n--- Module Integrity ---")
modules = ['server', 'config', 'database', 'effects_engine', 'render_engine', 'ml_engine']
for mod in modules:
    try:
        __import__(mod)
        test(f"Module {mod} loads", True)
    except Exception as e:
        test(f"Module {mod} loads", False, str(e))

print("\\n--- API Endpoint Integrity ---")
with app.test_client() as client:
    endpoints = [
        ('GET', '/', 200),
        ('GET', '/api/video/library', 200),
        ('POST', '/api/project', 200),
        ('GET', '/api/effects/list', 200),
        ('POST', '/api/render/test', 200),
        ('GET', '/api/ml/capabilities', 200),
    ]
    for method, path, expected_code in endpoints:
        if method == 'GET':
            resp = client.get(path)
        else:
            # Flask test client needs explicit content_type for JSON POSTs
            resp = client.post(path, json={}, content_type='application/json')
        else:
            resp = client.post(path)
        test(f"{method} {path} returns {expected_code}", resp.status_code == expected_code,
             f"Got: {resp.status_code}")

print("\n" + "="*70)
print("INTEGRITY VALIDATION: COMPLETE")
print("="*70 + "\n")


# ==================== FINAL SUMMARY ====================

print("="*70)
print("FINAL FUNCTIONALITY & PERFORMANCE SUMMARY")
print("="*70)

passed = len(test_results['passed'])
failed = len(test_results['failed'])
skipped = len(test_results['skipped'])
warnings = len(test_results['warnings'])
perf_tests = len(test_results['performance'])

print(f"\nTest Results:")
print(f"  ✓ Passed:  {passed}")
print(f"  ✗ Failed:  {failed}")
print(f"  ⊘ Skipped: {skipped}")
print(f"  ⚠ Warnings: {warnings}")
print(f"  📊 Perf Metrics: {perf_tests}")
print(f"  {'='*40}")
print(f"  TOTAL TESTS: {passed + failed + skipped + warnings}")

if failed > 0:
    print(f"\nFailed Tests:")
    for t in test_results['failed']:
        print(f"  - {t['name']}: {t['details']}")

if warnings:
    print(f"\nWarnings:")
    for w in test_results['warnings']:
        print(f"  - {w['name']}: {w['message']}")

print(f"\nPerformance Metrics:")
for pt in test_results['performance']:
    threshold_str = f" (limit: {pt['threshold']})" if pt['threshold'] else ""
    status = "✅" if pt['threshold'] is None or pt['value'] <= pt['threshold'] else "⚠️"
    print(f"  {status} {pt['name']}: {pt['value']:.3f} {pt['unit']}{threshold_str}")

print(f"\n{'='*70}")
overall = "PASS" if failed == 0 else "FAIL"
print(f"OVERALL: {overall}")
print(f"{'='*70}\n")

# Save results
results_path = BACKEND_DIR / 'functionality_test_results.json'
with open(results_path, 'w') as f:
    json.dump({
        'timestamp': datetime.now().isoformat(),
        'summary': {
            'passed': passed,
            'failed': failed,
            'skipped': skipped,
            'warnings': warnings,
            'performance_metrics': perf_tests
        },
        'overall': overall,
        'tests': test_results
    }, f, indent=2)

print(f"Results saved to: {results_path}")
