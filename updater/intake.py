"""File intake: scan workspace, import packages, dedupe, classify.

Never deletes incoming files. Never overwrites originals. Never executes
incoming content.
"""
import hashlib
import shutil
import zipfile
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from . import config, security, store
from .models import IncomingUpdate, SourceFile, Status, UpdateCategory

# ---------------------------------------------------------------------------
# Scanning
# ---------------------------------------------------------------------------

def scan_workspace() -> List[Path]:
    """Find all candidate files in the workspace, excluding the updater itself."""
    found = []
    for p in config.WORKSPACE.rglob("*"):
        if not p.is_file():
            continue
        # Never scan the updater's own source as an incoming update.
        if config.SELF_DIR in p.parents:
            continue
        if security.is_secret_path(p):
            continue
        if p.suffix.lower() in config.SUPPORTED_EXTENSIONS:
            found.append(p)
    return sorted(found)


def classify_file(path: Path) -> str:
    """Determine file kind from extension."""
    ext = path.suffix.lower()
    if ext in config.DESIGN_EXTENSIONS:
        return "design"
    if ext in config.STYLE_EXTENSIONS:
        return "style"
    if ext in config.CODE_EXTENSIONS:
        return "code"
    if ext in config.DATA_EXTENSIONS:
        return "data"
    if ext in config.ASSET_EXTENSIONS:
        return "asset"
    if ext in config.ARCHIVE_EXTENSIONS:
        return "archive"
    return "unknown"


def detect_tech(path: Path) -> str:
    """Detect technology from file content (static analysis only)."""
    ext = path.suffix.lower()
    if ext in (".html", ".htm"):
        txt = security.safe_read_text(path, 200_000)
        if not txt:
            return "html"
        if "type=\"text/babel\"" in txt.replace("'", '"'):
            return "html+babel"
        if "react" in txt.lower() and "root" in txt.lower():
            return "html+react"
        return "html"
    if ext in (".tsx", ".jsx"):
        return "react"
    if ext == ".vue":
        return "vue"
    if ext == ".ts":
        return "typescript"
    if ext == ".js":
        return "javascript"
    if ext == ".css":
        return "css"
    if ext == ".json":
        return "json"
    if ext == ".svg":
        return "svg"
    if ext in (".png", ".jpg", ".jpeg", ".gif", ".webp"):
        return "image"
    if ext in (".woff", ".woff2", ".ttf", ".otf"):
        return "font"
    if ext == ".zip":
        return "zip"
    return "unknown"


def sha256_file(path: Path) -> str:
    h = hashlib.sha256()
    with open(path, "rb") as fh:
        while True:
            chunk = fh.read(64 * 1024)
            if not chunk:
                break
            h.update(chunk)
    return h.hexdigest()


# ---------------------------------------------------------------------------
# Import
# ---------------------------------------------------------------------------

def import_file(source: Path, target_dir: Optional[Path] = None) -> Optional[SourceFile]:
    """Import a single file into the intake area. Returns SourceFile or None."""
    source = Path(source)
    if not source.is_file():
        return None
    if security.is_secret_path(source):
        return None
    if source.suffix.lower() not in config.SUPPORTED_EXTENSIONS:
        return None

    dest_dir = target_dir or config.INCOMING / "Designs"
    dest_dir = Path(dest_dir)
    dest_dir.mkdir(parents=True, exist_ok=True)

    # Deduplicate by content hash: same file imported twice = one entry.
    digest = sha256_file(source)
    existing = _find_by_hash(digest)
    if existing:
        return existing

    dest = dest_dir / source.name
    if dest.exists() and sha256_file(dest) != digest:
        # Same name, different content — keep both with a suffix.
        stem = dest.stem
        suffix = dest.suffix
        i = 2
        while (dest_dir / f"{stem}-{i}{suffix}").exists():
            i += 1
        dest = dest_dir / f"{stem}-{i}{suffix}"

    shutil.copy2(source, dest)
    return SourceFile(
        rel_path=dest.name,
        size=dest.stat().st_size,
        sha256=digest,
        kind=classify_file(dest),
        detected=detect_tech(dest),
    )


def import_archive(source: Path) -> Tuple[List[SourceFile], List[str]]:
    """Safely extract a zip and import its contents."""
    source = Path(source)
    safe, rejected = security.inspect_archive(source)
    if not safe:
        return [], rejected

    dest = config.INCOMING / "Packages" / source.stem
    written, rej = security.safe_extract_archive(source, dest)
    rejected.extend(rej)

    files = []
    for w in written:
        if w.suffix.lower() in config.SUPPORTED_EXTENSIONS:
            sf = import_file(w, config.INCOMING / "Packages")
            if sf:
                files.append(sf)
    return files, rejected


def import_directory(source: Path) -> List[SourceFile]:
    """Import all supported files from a directory tree."""
    source = Path(source)
    files = []
    for p in sorted(source.rglob("*")):
        if p.is_file() and p.suffix.lower() in config.SUPPORTED_EXTENSIONS:
            sf = import_file(p)
            if sf:
                files.append(sf)
    return files


def _find_by_hash(digest: str) -> Optional[SourceFile]:
    """Check if a file with this hash is already imported."""
    for d in (config.INCOMING,):
        if not d.exists():
            continue
        for p in d.rglob("*"):
            if p.is_file() and p.suffix.lower() in config.SUPPORTED_EXTENSIONS:
                if sha256_file(p) == digest:
                    return SourceFile(
                        rel_path=p.name, size=p.stat().st_size,
                        sha256=digest, kind=classify_file(p),
                        detected=detect_tech(p),
                    )
    return None


# ---------------------------------------------------------------------------
# Update creation
# ---------------------------------------------------------------------------

def create_update(name: str, files: List[SourceFile], origin: str = "") -> IncomingUpdate:
    """Register a new update package."""
    uid = store.new_id("upd", name)
    upd = IncomingUpdate(
        update_id=uid,
        name=name,
        origin=origin or str(config.WORKSPACE),
        imported_at=store.now_iso(),
        files=files,
    )
    upd.category = classify_update(files)
    store.save_update(upd)
    return upd


def classify_update(files: List[SourceFile]) -> UpdateCategory:
    """Classify an update package by its file composition."""
    if not files:
        return UpdateCategory.UNKNOWN

    kinds = {f.kind for f in files}
    detected = {f.detected for f in files}

    has_design = "design" in kinds
    has_code = "code" in kinds
    has_style = "style" in kinds
    has_asset = "asset" in kinds
    has_archive = "archive" in kinds

    # Single HTML file with no code = likely a full redesign or component redesign.
    if has_design and not has_code and not has_style:
        if len(files) == 1:
            return UpdateCategory.FULL_REDESIGN
        return UpdateCategory.COMPONENT_REDESIGN

    # HTML + CSS = styling or layout update.
    if has_design and has_style and not has_code:
        return UpdateCategory.STYLING

    # Code files present = new feature or component.
    if has_code:
        if has_design:
            return UpdateCategory.MIXED
        return UpdateCategory.NEW_FEATURE

    # Only assets.
    if has_asset and not has_design and not has_code:
        return UpdateCategory.ASSET_REPLACEMENT

    # Archive = mixed until inspected.
    if has_archive:
        return UpdateCategory.MIXED

    return UpdateCategory.UNKNOWN


# ---------------------------------------------------------------------------
# Intake report
# ---------------------------------------------------------------------------

def intake_summary() -> Dict:
    """Summary of current intake state."""
    files = scan_workspace()
    by_kind: Dict[str, int] = {}
    for f in files:
        k = classify_file(f)
        by_kind[k] = by_kind.get(k, 0) + 1
    return {
        "workspace": str(config.WORKSPACE),
        "total_files": len(files),
        "by_kind": by_kind,
        "incoming_dir": str(config.INCOMING),
        "self_excluded": str(config.SELF_DIR),
    }
