# Video Editor AI - Backend

Flask-based backend server for the Video Editor AI web application.

## Features

- Video upload and storage
- Video metadata extraction (FFmpeg/ffprobe)
- Video library management
- Test video generation
- Video analysis (placeholder)
- Storyboard generation (placeholder)

## Setup

### Prerequisites

- Python 3.8+
- FFmpeg (for video metadata extraction)

### Installation

```bash
cd D:/AI video audit/workspace/backend

# Install dependencies
pip install flask werkzeug

# Start server
python server.py
```

### Access

- Server: http://127.0.0.1:5000
- Upload folder: `D:/AI video audit/workspace/uploads/`
- Demo videos: `D:/AI video audit/workspace/demo_test/`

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

The frontend is served from `templates/index.html` and is based on the AI_Moodboard_V5.1.html design.

## License

MIT License
