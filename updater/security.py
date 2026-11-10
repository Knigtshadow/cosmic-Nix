"""Security primitives. Untrusted input handling.

These functions are the only sanctioned way to touch paths or archives.
They must not be bypassable by a caller flag.
"""
import fnmatch
import os
import re
import zipfile
from pathlib import Path
from typing import Iterable, List, Optional, Tuple

from . import config

# ---------------------------------------------------------------------------
# Path containment
# ---------------------------------------------------------------------------

class SecurityError(Exception):
    """Raised when an operation would escape an authorised root."""


def resolve_inside(root: Path, candidate) -> Path:
    """Resolve `candidate` and assert it stays inside `root`.

    Uses os.path.commonpath on fully-resolved absolute paths so that `..`,
    symlinks, and drive-relative paths cannot escape.
    """
    root = Path(root).resolve()
    cand = Path(candidate)
    if not cand.is_absolute():
        cand = root / cand
    try:
        cand = cand.resolve()
    except OSError as e:
        raise SecurityError(f"cannot resolve {candidate!r}: {e}") from e

    if os.path.commonpath([str(root), str(cand)]) != str(root):
        raise SecurityError(f"path escapes root: {candidate!r} not inside {root}")
    return cand


def is_inside(root: Path, candidate) -> bool:
    try:
        resolve_inside(root, candidate)
        return True
    except SecurityError:
        return False


# ---------------------------------------------------------------------------
# Secrets
# ---------------------------------------------------------------------------

def is_secret_path(path: Path) -> bool:
    """True if this path must never be read into analysis or reports."""
    name = path.name
    for pat in config.SECRET_PATTERNS:
        if fnmatch.fnmatch(name.lower(), pat.lower()):
            return True
    for part in path.parts:
        if part in config.SECRET_DIRS:
            return True
    return False


_SECRET_ASSIGN = re.compile(
    r"""(?i)\b(api[_-]?key|secret|token|password|passwd|pwd|auth|bearer|
            private[_-]?key|access[_-]?key|client[_-]?secret)\b
        \s*[:=]\s*["']?([^"'\s,;]{4,})""",
    re.VERBOSE,
)


def redact(text: str) -> str:
    """Mask credential-looking values before text reaches a report."""
    if not text:
        return text
    text = _SECRET_ASSIGN.sub(lambda m: f"{m.group(1)}=<redacted>", text)
    # Common key shapes regardless of context.
    text = re.sub(r"\bAKIA[0-9A-Z]{16}\b", "<redacted-aws-key>", text)
    text = re.sub(r"\bsk-[A-Za-z0-9]{20,}\b", "<redacted-api-key>", text)
    text = re.sub(r"\bgh[pousr]_[A-Za-z0-9]{20,}\b", "<redacted-gh-token>", text)
    return text


def safe_read_text(path: Path, limit: Optional[int] = None) -> str:
    """Read text from a file, refusing secrets and oversized files.

    Returns "" rather than raising for unreadable/unwanted files so callers
    can treat absence as "nothing to analyse".
    """
    try:
        if is_secret_path(path):
            return ""
        if not path.is_file():
            return ""
        cap = limit or config.MAX_FILE_BYTES
        if path.stat().st_size > cap:
            return ""
        return path.read_text(encoding="utf-8", errors="replace")
    except OSError:
        return ""


# ---------------------------------------------------------------------------
# Archives
# ---------------------------------------------------------------------------

def _is_dangerous_member(name: str) -> bool:
    """Reject absolute paths, drive letters, and traversal in archive members."""
    if not name or name in (".", "./"):
        return True
    n = name.replace("\\", "/")
    if n.startswith("/") or n.startswith("~"):
        return True
    if re.match(r"^[A-Za-z]:", n):          # C:\... or C:/...
        return True
    parts = [p for p in n.split("/") if p not in ("", ".")]
    if any(p == ".." for p in parts):
        return True
    return False


def inspect_archive(path: Path) -> Tuple[List[str], List[str]]:
    """Return (safe_members, rejected_members) without extracting anything."""
    safe, rejected = [], []
    try:
        with zipfile.ZipFile(path) as zf:
            infos = zf.infolist()
            if len(infos) > config.MAX_ARCHIVE_MEMBERS:
                raise SecurityError(
                    f"archive has {len(infos)} members "
                    f"(limit {config.MAX_ARCHIVE_MEMBERS})")
            total = 0
            for info in infos:
                if _is_dangerous_member(info.filename):
                    rejected.append(info.filename)
                    continue
                total += info.file_size
                if total > config.MAX_ARCHIVE_BYTES:
                    raise SecurityError("archive expands beyond size limit")
                safe.append(info.filename)
    except zipfile.BadZipFile as e:
        raise SecurityError(f"not a valid zip: {e}") from e
    return safe, rejected


def safe_extract_archive(path: Path, dest: Path) -> Tuple[List[Path], List[str]]:
    """Extract only safe members, one at a time, into `dest`.

    Never uses extractall(): each member is re-validated and written through
    an explicit path check so a crafted archive cannot escape `dest`.
    """
    dest = Path(dest).resolve()
    dest.mkdir(parents=True, exist_ok=True)
    safe, rejected = inspect_archive(path)
    written: List[Path] = []

    with zipfile.ZipFile(path) as zf:
        for name in safe:
            info = zf.getinfo(name)
            if info.is_dir():
                continue
            target = resolve_inside(dest, name)
            target.parent.mkdir(parents=True, exist_ok=True)
            with zf.open(info) as src, open(target, "wb") as out:
                while True:
                    chunk = src.read(64 * 1024)
                    if not chunk:
                        break
                    out.write(chunk)
            written.append(target)
    return written, rejected
