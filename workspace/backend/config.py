# Backend Configuration
import os
from pathlib import Path

# Base path (workspace root)
BASE_DIR = Path(__file__).parent.parent  # goes up from backend/ to workspace/

# Upload folder
UPLOAD_FOLDER = BASE_DIR / 'uploads'

# Demo/test videos folder
DEMO_FOLDER = BASE_DIR / 'demo_test'

# Max upload size: 500MB
MAX_CONTENT_LENGTH = 500 * 1024 * 1024

# Allowed video extensions
ALLOWED_EXTENSIONS = {'mp4', 'mov', 'avi', 'mkv', 'webm', 'm4v'}

# Development secret key (change in production)
SECRET_KEY = os.environ.get('SECRET_KEY', 'dev-secret-key-change-in-production')
