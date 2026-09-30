#!/usr/bin/env python3
"""
Sync the latest design HTML to the Flask server's templates folder.
Run after each design iteration so the browser shows the latest version.
"""
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).parent  # D:/AI video audit

# Source: whichever design file we're working on
SOURCE = ROOT / "Project Design" / "Update" / "Crimson and Cosmic - redesigned.html"

# Target: what Flask serves at http://localhost:5000/
# server.py line 197: send_from_directory(..., 'static', 'index.html')
TARGET = ROOT / "Cosmic Nix" / "backend" / "static" / "index.html"

if __name__ == "__main__":
    if not SOURCE.exists():
        print(f"SOURCE NOT FOUND: {SOURCE}")
        sys.exit(1)
    shutil.copy2(SOURCE, TARGET)
    print(f"Synced: {SOURCE.name} -> {TARGET.name}")
    print(f"  Size: {SOURCE.stat().st_size} bytes")
    print(f"  Server: http://localhost:5000/  (refresh browser to see)")
