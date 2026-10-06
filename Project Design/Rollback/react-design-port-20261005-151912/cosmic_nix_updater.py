#!/usr/bin/env python3
"""
Cosmic Nix Design Updater
=========================
Applies a new design HTML across every frontend file that serves the design,
converting CDN URLs to local vendor paths so the app runs fully offline.

Usage:
    python cosmic_nix_updater.py <new_design_file>
    python cosmic_nix_updater.py status | backup | verify | push
    python cosmic_nix_updater.py rollback <backup_dir>

Safety model
------------
`backend/static/vite/index.html` is the Vite BUILD ARTIFACT - the real React
app that `/` serves. It is NOT a design copy, and writing static design HTML
over it would replace the working application with the mock. It is therefore
listed in PROTECTED and `update_files()` refuses to touch it.
"""

import re
import sys
import shutil
import subprocess
from pathlib import Path
from datetime import datetime

# === Configuration ===
ROOT = Path("D:/AI projects/Applications/Cosmic_Nix")
VENDOR = ROOT / "backend/static/vite/vendor"
BACKUP_DIR = ROOT / "Project Design/Rollback"

# Design copies that must carry the current design.
FRONTEND_FILES = [
    "Cosmic Nix.html",
    "backend/Cosmic Nix.html",
    "backend/static/index.html",
    "backend/static/Cosmic-nix-update1-12.html",   # served at /design
    "backend/static/Cosmic-nix-update1-13.html",
    "backend/static/Cosmic-nix-update1-14.html",   # archive for this update
    "cosmic-Nix/backend/static/index.html",
    "cosmic-Nix/backend/static/vite/index.html",
    "cosmic-Nix/Cosmic Nix.html",
    "cosmic-Nix/backend/Cosmic Nix.html",
]

# Build artifacts / app sources. NEVER overwrite these with design HTML.
PROTECTED = [
    "backend/static/vite/index.html",
]

# CDN to local vendor path mapping
CDN_REPLACEMENTS = {
    "https://unpkg.com/react@18/umd/react.development.js": "/vite/vendor/react.production.min.js",
    "https://unpkg.com/react-dom@18/umd/react-dom.development.js": "/vite/vendor/react-dom.production.min.js",
    "https://unpkg.com/@babel/standalone/babel.min.js": "/vite/vendor/babel.min.js",
    "https://cdn.tailwindcss.com": "/vite/vendor/tailwind.min.js",
    "https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js": "/vite/vendor/three.min.js",
    "https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css": "/vite/vendor/fontawesome/css/all.min.css",
}

# === Helper Functions ===

def run_cmd(cmd):
    """Run a git command and return combined output."""
    result = subprocess.run(
        ['git', '-C', str(ROOT), *cmd],
        capture_output=True, text=True, timeout=60
    )
    return result.stdout + result.stderr


def check_vendor_complete():
    """Verify all required vendor files exist.

    Compares RELATIVE paths: rglob names lose their directory, so
    'fontawesome/css/all.min.css' would never match as a bare filename.
    """
    required = {
        "react.production.min.js",
        "react-dom.production.min.js",
        "babel.min.js",
        "tailwind.min.js",
        "three.min.js",
        "fontawesome/css/all.min.css",
        "fontawesome/webfonts/fa-solid-900.woff2",
        "fontawesome/webfonts/fa-brands-400.woff2",
        "fontawesome/webfonts/fa-regular-400.woff2",
        "fontawesome/webfonts/fa-v4compatibility.woff2",
    }
    if not VENDOR.exists():
        print("Missing vendor directory: %s" % VENDOR)
        return False

    existing = {f.relative_to(VENDOR).as_posix() for f in VENDOR.rglob("*") if f.is_file()}
    missing = required - existing
    if missing:
        print("Missing vendor files: %s" % sorted(missing))
        return False
    print("OK: all %d required vendor files present" % len(required))
    return True


def convert_cdn_urls(content):
    """Convert CDN URLs to local vendor paths."""
    replaced = []
    for cdn, local in CDN_REPLACEMENTS.items():
        if cdn in content:
            content = content.replace(cdn, local)
            replaced.append(cdn)
    return content, replaced


def backup_files():
    """Create timestamped backup of all frontend files."""
    timestamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    backup_path = BACKUP_DIR / ("update-%s" % timestamp)

    backed_up = []
    for rel in FRONTEND_FILES + PROTECTED:
        src = ROOT / rel
        if not src.exists():
            continue
        dst = backup_path / rel
        dst.parent.mkdir(parents=True, exist_ok=True)   # nested rel paths need this
        shutil.copy2(src, dst)
        backed_up.append(rel)

    print("Backed up %d files to %s" % (len(backed_up), backup_path.name))
    return backup_path


def update_files(new_design):
    """Apply new design to all frontend design files."""
    new_design = Path(new_design)
    if not new_design.is_absolute():
        new_design = ROOT / new_design
    if not new_design.exists():
        print("Design file not found: %s" % new_design)
        return False

    content = new_design.read_text(encoding='utf-8', errors='replace')
    converted, replaced = convert_cdn_urls(content)
    print("   CDN -> vendor rewrites: %d" % len(replaced))

    updated = []
    for rel in FRONTEND_FILES:
        if rel in PROTECTED:
            continue
        path = ROOT / rel
        path.parent.mkdir(parents=True, exist_ok=True)
        path.write_text(converted, encoding='utf-8', newline='')
        updated.append(rel)

    print("Updated %d design files" % len(updated))
    for rel in updated:
        print("     - %s" % rel)
    for rel in PROTECTED:
        print("     PROTECTED (untouched): %s" % rel)
    return True


def commit_changes(design_name):
    """Stage and commit the updated design files."""
    run_cmd(['add', '--'] + FRONTEND_FILES)

    staged = run_cmd(['diff', '--cached', '--name-only']).strip()
    if not staged:
        print("No staged changes to commit")
        return False

    msg = "feat(ui): apply %s" % design_name
    print("Committing: %s" % msg)
    print(run_cmd(['commit', '-m', msg]))
    return True


def verify_offline():
    """Verify every design file is free of external references."""
    print("\n=== Offline Verification ===")
    ok = True
    for rel in FRONTEND_FILES:
        path = ROOT / rel
        if not path.exists():
            print("  missing: %s" % rel)
            ok = False
            continue
        content = path.read_text(encoding='utf-8', errors='replace')
        refs = re.findall(r'https?://[^\s"\'<>)]+', content)
        if refs:
            print("  FAIL %s: %d external ref(s)" % (rel, len(refs)))
            for r in refs[:4]:
                print("       - %s" % r)
            ok = False
        else:
            print("  OK   %s" % rel)

    print("\n=== Vendor Health Check ===")
    if not check_vendor_complete():
        ok = False
    return ok


def show_status():
    """Show current git status and recent commits."""
    print("\n=== Git Status ===")
    print(run_cmd(['status', '--short']))
    print("\n=== Recent Commits ===")
    print(run_cmd(['log', '-5', '--oneline', '--decorate']))


def show_backup():
    """Show available backups for rollback."""
    if not BACKUP_DIR.exists():
        print("No backups directory found")
        return
    backups = sorted(BACKUP_DIR.glob("update-*"), key=lambda p: p.stat().st_ctime)
    if not backups:
        print("No backups found")
        return
    print("\n=== Available Rollbacks ===")
    for i, b in enumerate(backups, 1):
        print("%d. %s" % (i, b.name))


def rollback(backup_dir):
    """Restore from a specific backup."""
    backup_dir = Path(backup_dir)
    if not backup_dir.is_absolute():
        backup_dir = BACKUP_DIR / backup_dir
    if not backup_dir.exists():
        print("Backup not found: %s" % backup_dir)
        return False

    print("Rolling back to: %s" % backup_dir.name)
    for rel in FRONTEND_FILES:
        src = backup_dir / rel
        if src.exists():
            dst = ROOT / rel
            dst.parent.mkdir(parents=True, exist_ok=True)
            shutil.copy2(src, dst)
            print("  restored %s" % rel)
    print("Rollback complete")
    return True


def push_to_remote():
    """Push changes to the local bare remote."""
    print("\n=== Pushing to local-origin ===")
    out = run_cmd(['push', '-u', 'local-origin', 'HEAD'])
    print(out.strip() or "(no output)")
    low = out.lower()
    return "rejected" not in low and "error" not in low


# === Main Entry Point ===

def main():
    if len(sys.argv) < 2:
        print(__doc__)
        return

    raw = sys.argv[1]
    cmd = raw.lower()

    if cmd in ('status', 'st'):
        show_status()
    elif cmd in ('backup', 'bk'):
        show_backup()
    elif cmd in ('rollback', 'rlbk'):
        if len(sys.argv) < 3:
            print("Usage: python cosmic_nix_updater.py rollback <backup_dir>")
            return
        rollback(sys.argv[2])
    elif cmd == 'verify':
        sys.exit(0 if verify_offline() else 1)
    elif cmd == 'push':
        push_to_remote()
    elif Path(raw).exists() or '/' in raw or '\\' in raw:
        if not check_vendor_complete():
            print("Vendor files incomplete. Run: python cosmic_nix_updater.py verify")
            sys.exit(1)

        design = Path(raw)
        backup_files()
        if not update_files(design):
            sys.exit(1)
        commit_changes(design.name)
        ok = verify_offline()
        push_to_remote()
        print("\nDesign %s applied." % design.name)
        sys.exit(0 if ok else 1)
    else:
        print("Unknown command: %s" % raw)


if __name__ == "__main__":
    main()
