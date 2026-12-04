# Video Editor AI - Backend

Flask-based backend server for the Video Editor AI web application.

## Features

- **Video Upload & Storage** - Upload videos by file path (not loaded into memory)
- **Video Metadata Extraction** - FFmpeg/ffprobe for resolution, FPS, codec, duration, bitrate, audio info
- **Video Library Management** - Browse, search, delete videos
- **Test Video Generation** - Create test videos (colors, patterns, SMPTE bars)
- **Video Analysis** - AI-powered scene detection and edit suggestions (placeholder)
- **Storyboard Generation** - AI-powered storyboard from script (placeholder)

### Advanced Features (Phase 1-5)

- **Project Manager** - Full project CRUD with settings, tracks, clips, timeline
- **Timeline Manager** - Multi-track timeline (video/audio/text/fx tracks)
- **Transitions Manager** - 8 transition types with timeline-based preview
- **Keyframes Manager** - Property animation with position, rotation, scale, opacity, effects
- **Text Layer Manager** - 3D text with fonts, alignment, animations
- **Shape Layer Manager** - Custom shapes with fills, strokes, transforms, repeaters
- **Export Engine** - Standalone C++20/CUDA Frame Server + FFmpeg/NVENC GPU acceleration
- **Audio Mixer** - Per-track volume, mute/solo, pan, master volume, waveform extraction
- **Effect Controls** - 27 effects from AE2026 (Transform, Color Correction, Blur/Sharpen, Keying, Distortion, Generative, Stylize, Utility)
- **User Authentication** - Registration, login, session management, role-based access

## Setup

### Prerequisites

- Python 3.8+
- FFmpeg (for video metadata extraction)

### Installation

```bash
cd D:/AI video audit/Cosmic Nix/backend

# Install dependencies
pip install flask werkzeug

# Start server
python server.py
```

### Access

- Server: http://127.0.0.1:5000
- Upload folder: `D:/AI video audit/Cosmic Nix/uploads/`
- Demo videos: `D:/AI video audit/Cosmic Nix/demo_test/`

## Flex Product Manager Integration

Cosmic Nix and Flex Product Manager share the same plugins in both directions.

**Flex → Cosmic Nix.** Every Flex panel (CEP), effect (`.aex`), preset (`.ffx`),
shader (`.csod`) and script (`.jsx` / `.jsxbin`) found on disk is registered in
`backend/installed_plugins.json` with `source: "flex-product-manager"` and
`flexAutoImported: true`. This happens on every plugin scan, on backend start,
and from the **Flex ↻** button in the plugin manager. Removing an auto-imported
item suppresses it (recorded in `flex_state.json`) until the explicit sync runs.

**Cosmic Nix ← Flex.** `scripts/install-flex-bridge.ps1` builds a portable copy
of Flex Product Manager at `%LOCALAPPDATA%\CosmicNix\FlexProductManager` whose
`app.asar` is extracted and patched, so install/remove actions are reported to
Cosmic Nix. The official install in `Program Files` is never modified. Re-run
the script with `-Refresh` after Flex Product Manager updates.

Endpoints:

- `GET /api/ae/flex/status` — Flex install, discovered counts, synced count, last bridge contact.
- `POST /api/ae/flex/sync` — force a full re-read and re-register (clears uninstall suppressions).
- `POST /api/ae/flex/bridge-event` — install/remove event from the patched Flex app.
- `GET /api/ae/flex/bridge` — cheap liveness/status probe used by the Flex top bar.

Installs made while Cosmic Nix is offline are queued as JSON in
`%LOCALAPPDATA%\CosmicNix\flex_bridge\events` and applied on the next sync.

## API Endpoints

### GET /
Serve the main HTML page (index.html)

### POST /api/video/upload
Upload a video file.

**Request:** multipart/form-data with file field

**Response:**
```json
{
  "success": true,
  "path": "/path/to/video.mp4",
  "filename": "video.mp4",
  "metadata": { ... }
}
```

### GET /api/video/library
List all uploaded videos.

**Response:**
```json
{
  "success": true,
  "videos": [...],
  "count": 5
}
```

### POST /api/video/metadata
Get video metadata from file path.

**Request:**
```json
{
  "path": "/absolute/path/to/video.mp4"
}
```

**Response:**
```json
{
  "success": true,
  "path": "/path/to/video.mp4",
  "filename": "video.mp4",
  "format": {
    "name": "mov,mp4,m4a,3gp,3g2,mj2",
    "duration": 10.0,
    "bit_rate": 123456,
    "size": 1234567
  },
  "video_stream": {
    "codec": "h264",
    "width": 1920,
    "height": 1080,
    "frame_rate": 30.0,
    "bit_rate": 123456
  },
  "audio_stream": {
    "codec": "aac",
    "sample_rate": 44100,
    "channels": 2
  }
}
```

### POST /api/video/delete
Delete a video from uploads.

**Request:**
```json
{
  "path": "/path/to/video.mp4"
}
```

**Response:**
```json
{
  "success": true,
  "message": "Deleted: video.mp4"
}
```

### POST /api/video/create-test
Create a test video.

**Request:**
```json
{
  "duration": 30,
  "resolution": "1280x720"
}
```

**Response:**
```json
{
  "success": true,
  "path": "/path/to/test_video.mp4",
  "message": "Test video created"
}
```

### POST /api/video/analyze
Analyze video and suggest edits (placeholder).

**Request:**
```json
{
  "path": "/absolute/path/to/video.mp4"
}
```

**Response:**
```json
{
  "success": true,
  "analysis": {
    "scenes": [...],
    "suggestions": [...]
  }
}
```

### POST /api/script/generate
Generate storyboard from script (placeholder).

**Request:**
```json
{
  "script": "Your script content here..."
}
```

**Response:**
```json
{
  "success": true,
  "storyboard": [...]
}
```

## Configuration

Configuration is in `config.py`:
- `BASE_DIR`: Workspace root directory
- `UPLOAD_FOLDER`: Where uploaded videos are stored
- `DEMO_FOLDER`: Where demo/test videos are stored
- `MAX_CONTENT_LENGTH`: Maximum upload size (500MB)
- `ALLOWED_EXTENSIONS`: Allowed video file extensions
- `SECRET_KEY`: Flask secret key

## Frontend

The frontend is served from `templates/index.html` and is based on the AI_Moodboard_V5.1.html / Cosmic Nix.html design.

### API Integration

The frontend connects to the backend via REST API at `http://127.0.0.1:5000/api`:

**Video Library:**
- `GET /api/video/library` - Load video thumbnails
- `POST /api/video/metadata` - Get video metadata
- `POST /api/video/delete` - Delete video
- `POST /api/video/create-test` - Create test video

**Projects:**
- `GET /api/project` - List all projects
- `POST /api/project` - Create new project
- `GET /api/project/<id>` - Get project with tracks
- `PUT /api/project/<id>` - Update project
- `DELETE /api/project/<id>` - Delete project
- `POST /api/project/<id>/markers` - Add marker

**Tracks:**
- `POST /api/track` - Create track
- `GET /api/track/<id>` - Get track with clips
- `DELETE /api/track/<id>` - Delete track

**Clips:**
- `POST /api/track/<id>/clips` - Add clip to track
- `PUT /api/clips/<id>` - Update clip (move, trim)
- `DELETE /api/clips/<id>` - Delete clip

**Effects:**
- `GET /api/effects/list` - List all effects
- `POST /api/clips/<id>/effects` - Add effect to clip
- `PUT /api/clips/<id>/effects/<index>` - Update effect parameters
- `DELETE /api/clips/<id>/effects/<index>` - Remove effect

**Render:**
- `GET /api/render/capabilities` - Get render capabilities
- `POST /api/render` - Render project
- `POST /api/render/test` - Test render
- `GET /api/render/<job_id>/status` - Check render status

## License

MIT License
