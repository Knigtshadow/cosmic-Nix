"""Backup, versioning, and rollback.

File-level snapshots with hash verification. Never uses git reset --hard.
Never overwrites the only copy of a working file.
"""
import hashlib
import json
import shutil
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from . import config, security, store
from .models import Plan


def create_backup(plan: Plan, project_root: Path) -> Path:
    """Create a snapshot of all files that would be affected by a plan."""
    root = Path(project_root)
    backup_dir = config.BACKUPS / plan.plan_id
    backup_dir.mkdir(parents=True, exist_ok=True)

    manifest = {
        "plan_id": plan.plan_id,
        "created_at": store.now_iso(),
        "project_root": str(root),
        "files": [],
    }

    # Backup every file the plan would modify or create.
    targets = set()
    for c in plan.changes:
        if c.action in ("modify", "create") and c.target:
            targets.add(c.target)

    for rel in sorted(targets):
        src = root / rel
        if not src.is_file():
            continue
        # Preserve directory structure in the backup.
        dst = backup_dir / rel
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)

        digest = hashlib.sha256(src.read_bytes()).hexdigest()
        manifest["files"].append({
            "path": rel,
            "size": src.stat().st_size,
            "sha256": digest,
        })

    # Write manifest atomically.
    manifest_path = backup_dir / "manifest.json"
    tmp = manifest_path.with_suffix(".tmp")
    tmp.write_text(json.dumps(manifest, indent=2), encoding="utf-8", newline=chr(10))
    tmp.replace(manifest_path)

    return backup_dir


def verify_backup(backup_dir: Path) -> bool:
    """Verify all files in a backup match their recorded hashes."""
    manifest_path = backup_dir / "manifest.json"
    if not manifest_path.exists():
        return False
    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return False

    for entry in manifest.get("files", []):
        f = backup_dir / entry["path"]
        if not f.is_file():
            return False
        digest = hashlib.sha256(f.read_bytes()).hexdigest()
        if digest != entry["sha256"]:
            return False
    return True


def rollback(plan: Plan, project_root: Path, backup_dir: Optional[Path] = None) -> bool:
    """Restore files from a backup. Only touches files that were backed up."""
    root = Path(project_root)
    backup_dir = Path(backup_dir) if backup_dir else config.BACKUPS / plan.plan_id

    if not backup_dir.exists():
        return False

    manifest_path = backup_dir / "manifest.json"
    if not manifest_path.exists():
        return False

    try:
        manifest = json.loads(manifest_path.read_text(encoding="utf-8"))
    except (json.JSONDecodeError, OSError):
        return False

    restored = 0
    for entry in manifest.get("files", []):
        src = backup_dir / entry["path"]
        dst = root / entry["path"]
        if not src.is_file():
            continue
        dst.parent.mkdir(parents=True, exist_ok=True)
        shutil.copy2(src, dst)
        restored += 1

    return restored > 0


def list_backups() -> List[Dict]:
    """List all available backups."""
    if not config.BACKUPS.exists():
        return []
    out = []
    for d in sorted(config.BACKUPS.iterdir()):
        if not d.is_dir():
            continue
        manifest = d / "manifest.json"
        if not manifest.exists():
            continue
        try:
            m = json.loads(manifest.read_text(encoding="utf-8"))
            out.append({
                "plan_id": m.get("plan_id", d.name),
                "created_at": m.get("created_at", ""),
                "file_count": len(m.get("files", [])),
                "path": str(d),
                "verified": verify_backup(d),
            })
        except (json.JSONDecodeError, OSError):
            continue
    return out
