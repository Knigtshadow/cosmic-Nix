# Video Editor AI - Complete Setup Guide

## Project Structure

```
D:/AI projects/Applications/Cosmic_Nix/
├── AI_Moodboard_V5.1.html          ← Main HTML design (standalone, no backend needed)
└── Cosmic Nix/
    ├── backend/                    ← Flask backend server
    │   ├── server.py              ← Main server file
    │   ├── requirements.txt       ← Backend dependencies
    │   └── README.md              ← Backend documentation
    ├── templates/
    │   └── index.html             ← Main page (copied from AI_Moodboard_V5.1.html)
    ├── uploads/                    ← Uploaded videos
    ├── demo_test/                  ← Test videos (optional)
    └── app/
        └── services/
            └── video_info.py      ← Video metadata service
```

---

## Installation (Step-by-Step)

### **Step 1: Install Backend Dependencies**

Open terminal and run:

```bash
cd D:/AI projects/Applications/Cosmic_Nix/backend
pip install -r requirements.txt
```

**What this installs:**
- Flask (web server)
- ffmpeg-python (video processing)
- Werkzeug (file handling)

---

### **Step 2: Start the Flask Server**

```bash
cd D:/AI projects/Applications/Cosmic_Nix/backend
python server.py
```

**Expected output:**
```
VIDEO EDITOR AI - FLASK SERVER
======================================================================

Server running at: http://127.0.0.1:5000
Upload folder: D:/AI projects/Applications/Cosmic_Nix/Cosmic Nix/uploads
Demo folder: D:/AI projects/Applications/Cosmic_Nix/Cosmic Nix/demo_test

Press Ctrl+C to stop the server
======================================================================
```

---

### **Step 3: Open in Browser**

Open browser to: **http://127.0.0.1:5000**

You should see the Video Editor AI interface (from AI_Moodboard_V5.1.html).

---

## Features

### **1. Standalone HTML Mode (No Server)**

Just open the HTML file directly:

```bash
# Open in browser:
D:/AI projects/Applications/Cosmic_Nix/Cosmic Nix/templates/index.html
```

**No installation needed!**

---

### **2. Flask Backend Mode (With Upload)**

Run the server:

```bash
cd D:/AI projects/Applications/Cosmic_Nix/backend
python server.py
```

**Then open:** http://127.0.0.1:5000

**Features available:**
- ✅ Video upload (drag & drop or click to select)
- ✅ Video metadata extraction
- ✅ Video library management
- ✅ Video deletion
- ✅ Test video generation

---

## API Endpoints

### **Get Video Metadata**
```bash
POST /api/video/metadata
Content-Type: application/json

{"path": "uploads/test_10s.mp4"}
```

### **Upload Video**
```bash
POST /api/video/upload
Content-Type: multipart/form-data

file: <video file>
```

### **Get Video Library**
```bash
GET /api/video/library
```

### **Delete Video**
```bash
POST /api/video/delete
Content-Type: application/json

{"path": "uploads/test_10s.mp4"}
```

### **Create Test Video**
```bash
POST /api/video/create-test
Content-Type: application/json

{"duration": 10, "resolution": "640x360"}
```

---

## Video Upload Workflow

1. **Open** http://127.0.0.1:5000
2. **Click** the upload area in Source Material section
3. **Select** a video file from `demo_test/` or upload new
4. **Wait** for upload to complete
5. **Check** Video Library panel (bottom of Source Material)
6. **Click** ✓ to select a video
7. **Click** 🗑️ to delete a video

---

## Troubleshooting

### **Issue: "ModuleNotFoundError: No module named 'flask'"**

**Fix:**
```bash
pip install flask
```

### **Issue: "ffmpeg is not found"**

**Fix:** Install FFmpeg first:

**Windows:**
```bash
# Download FFmpeg from: https://www.gyan.dev/ffmpeg/builds/
# Extract to: C:/ffmpeg
# Add to PATH: C:/ffmpeg/bin
```

### **Issue: "Template not found"**

**Fix:** Make sure `templates/index.html` exists:

```bash
# Check:
ls templates/

# If empty, restore from original:
cp D:/AI projects/Applications/Cosmic_Nix/AI_Moodboard_V5.1.html templates/index.html
```

---

## Next Steps

1. ✅ Install dependencies (Step 1)
2. ✅ Start server (Step 2)
3. ✅ Open in browser (Step 3)
4. ✅ Test video upload
5. ✅ Test video library
6. ✅ Test video deletion

---

**Ready to start? Run Step 1:**

```bash
cd D:/AI projects/Applications/Cosmic_Nix/backend
pip install -r requirements.txt
```

Then tell me when it's done! 🚀
