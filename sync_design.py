#!/usr/bin/env python3
"""
Sync the latest design HTML to the Flask server's templates folder.
Run after each design iteration so the browser shows the latest version.
"""
import shutil
import sys
from pathlib import Path

ROOT = Path(__file__).parent  # D:/AI projects/Applications/Cosmic_Nix

# Canonical source of truth for the design.
SOURCE = ROOT / "Cosmic Nix.html"

# Every location the app serves the design from:
#   /                 -> backend/static/index.html   (server.py route '/')
#   /index.html       -> backend/static/index.html   (Flask static handler)
#   /vite/index.html  -> backend/static/vite/index.html
TARGETS = [
    ROOT / "backend" / "static" / "index.html",
    ROOT / "backend" / "static" / "vite" / "index.html",
]


def sha256(path):
    import hashlib
    return hashlib.sha256(path.read_bytes()).hexdigest()


if __name__ == "__main__":
    if not SOURCE.exists():
        print(f"SOURCE NOT FOUND: {SOURCE}")
        print("Refusing to sync - the canonical design is missing.")
        sys.exit(1)

    src_hash = sha256(SOURCE)
    print(f"Source : {SOURCE.name}")
    print(f"         {SOURCE.stat().st_size:,} bytes  sha {src_hash[:16]}\n")

    changed = 0
    for target in TARGETS:
        if not target.parent.exists():
            print(f"SKIP (no dir): {target}")
            continue
        if target.exists() and sha256(target) == src_hash:
            print(f"up to date   : {target}")
            continue
        shutil.copy2(SOURCE, target)
        ok = sha256(target) == src_hash
        print(f"{'synced       ' if ok else 'FAILED       '}: {target}")
        changed += 1

    print(f"\n{changed} file(s) updated.")
    print("Server: http://localhost:5000/  (refresh browser to see)")
