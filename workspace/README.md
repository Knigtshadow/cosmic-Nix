# Video Editor AI

A web-based video editing application with AI-powered features.

## Features

- Video upload and management
- Video metadata extraction (duration, resolution, codec)
- Node-based visual editing interface
- Timeline with video/audio/FX tracks
- AI-powered storyboard generation
- Script-to-storyboard conversion
- Glass-morphism UI with Tailwind CSS animations

## Tech Stack

- **Backend**: Flask (Python)
- **Frontend**: HTML, JavaScript, Tailwind CSS
- **Video Processing**: FFmpeg/ffprobe

## Setup

### Prerequisites

- Python 3.8+
- FFmpeg (for video metadata extraction)

### Installation

```bash
cd video-editor-ai
pip install -r requirements.txt
python server.py
```

### Access

- Server: http://127.0.0.1:5000

## API Endpoints

### Video Upload
`POST /api/video/upload` - Upload a video file

### Video Library
`GET /api/video/library` - List all uploaded videos

### Video Metadata
`POST /api/video/metadata` - Get video metadata from path

### Video Delete
`POST /api/video/delete` - Delete a video from uploads

### Create Test Video
`POST /api/video/create-test` - Generate a test video

### Video Analysis
`POST /api/video/analyze` - Analyze video and suggest edits (placeholder)

## Project Structure

```
├── server.py          # Flask backend
├── config.py          # Configuration
├── requirements.txt   # Dependencies
├── templates/
│   └── index.html     # Frontend (from AI_Moodboard_V5.1.html)
├── uploads/           # Video storage
└── demo_test/         # Test videos
```

## License

MIT
