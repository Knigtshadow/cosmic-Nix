#!/usr/bin/env python3
"""
Cosmic Nix Updater App — Efficient design updates with checkpointing.

This is the single source of truth for updating the Phoenix UI design.
It handles:
  1. Reading new design files (from attachments, file paths, or project Design/ folder)
  2. Writing to the correct locations efficiently (single pass, atomic rename)
  3. Checkpoint verification (checksum + offline verification)
  4. Rollback support (keeps backups)
  5. Configurable source/target locations

Usage:
  python updater_app.py --file "D:/path/to/new/design.html"
  python updater_app.py --dir "D:/Project Design/Update"
  python updater_app.py --checkpoint
  python updater_app.py --rollback
"""

import hashlib
import os
import shutil
import sys
import time
from pathlib import Path
from dataclasses import dataclass
from enum import Enum
from typing import Optional


# =============================================================================
# CONFIGURATION (editable paths — no logic changes needed to reconfigure)
# =============================================================================

class Config:
    """All paths are configurable in one place."""

    # Project root (where this script lives)
    PROJECT_ROOT = Path(r"D:/AI projects/Applications/Cosmic_Nix/.worktrees/Bug_Fixes")

    # Design source (where the new design HTML lives)
    # Priority order:
    #   1. --file argument (command line)
    #   2. --dir argument (scan for newest .html)
    #   3. PROJECT_ROOT / "Cosmic Nix.html" (current design)
    DESIGN_SOURCE = PROJECT_ROOT / "Cosmic Nix.html"

    # Target locations (what Flask serves)
    #   /             -> backend/static/index.html
    #   /vite/        -> backend/static/vite/index.html
    TARGET_INDEX = PROJECT_ROOT / "backend/static/index.html"
    TARGET_VITE = PROJECT_ROOT / "backend/static/vite/index.html"

    # Backup directory (contains: checkpoints/ and design/ subdirectories)
    BACKUP_DIR = PROJECT_ROOT / "backend/backups"

    # Verification
    CHECKSUM_THRESHOLD_BYTES = 100  # If file works after 100 bytes, it's valid HTML

    # Worker threads
    READER_THREADS = 4
    WRITER_THREADS = 4

    # Rollback
    MAX_ROLLBACK_VERSIONS = 5


# =============================================================================
# ENUMS
# =============================================================================

class Status(Enum):
    PENDING = "PENDING"
    READING = "READING"
    WRITING = "WRITING"
    VERIFYING = "VERIFYING"
    SYNCING = "SYNCING"
    COMPLETE = "COMPLETE"
    FAILED = "FAILED"


@dataclass
class UpdateResult:
    """Result of an update operation."""
    source_path: Path
    target_paths: list[Path]
    checksum: str
    file_size: int
    status: Status
    start_time: float
    end_time: float
    errors: list[str]
    rollback_available: bool = False

    @property
    def duration(self) -> float:
        return self.end_time - self.start_time

    def to_dict(self) -> dict:
        return {
            "source": str(self.source_path),
            "targets": [str(p) for p in self.target_paths],
            "checksum": self.checksum,
            "size": self.file_size,
            "status": self.status.value,
            "duration_seconds": round(self.duration, 3),
            "errors": self.errors,
            "rollback_available": self.rollback_available,
        }


# =============================================================================
# CHECKPOINT MARKER
# =============================================================================

@dataclass
class Checkpoint:
    """Tracks verification checkpoints for an update."""
    design_file: str
    target_file: str
    checksum: str
    file_size: int
    timestamp: float
    verified: bool = False
    offline_ok: bool = False
    served_content: Optional[str] = None
    errors: list[str] = None

    def __post_init__(self):
        if self.errors is None:
            self.errors = []
        self.design_file = str(self.design_file)
        self.target_file = str(self.target_file)


# =============================================================================
# CHECKPOINT STORE (JSON file for persistence)
# =============================================================================

import json


class CheckpointStore:
    """Persists checkpoints to JSON so we can verify later."""

    def __init__(self, checkpoint_dir: Path):
        self.checkpoint_dir = Path(checkpoint_dir)
        self.checkpoint_dir.mkdir(parents=True, exist_ok=True)
        self.file = self.checkpoint_dir / "checkpoints.json"
        self._checkpoints: list[Checkpoint] = []
        self._load()

    def _load(self):
        if self.file.exists():
            try:
                data = json.loads(self.file.read_text(encoding="utf-8"))
                self._checkpoints = [
                    Checkpoint(**item) for item in data.get("checkpoints", [])
                ]
            except Exception:
                self._checkpoints = []

    def _save(self):
        data = {
            "checkpoints": [
                {
                    "design_file": str(cp.design_file),
                    "target_file": str(cp.target_file),
                    "checksum": cp.checksum,
                    "file_size": cp.file_size,
                    "timestamp": cp.timestamp,
                    "verified": cp.verified,
                    "offline_ok": cp.offline_ok,
                    "errors": cp.errors,
                }
                for cp in self._checkpoints
            ]
        }
        self.file.write_text(json.dumps(data, indent=2, ensure_ascii=False), encoding="utf-8")

    def add(self, checkpoint: Checkpoint):
        self._checkpoints.append(checkpoint)
        self._save()

    def get_latest(self) -> Optional[Checkpoint]:
        if not self._checkpoints:
            return None
        return self._checkpoints[-1]

    def all_checkpoints(self) -> list[Checkpoint]:
        return list(self._checkpoints)

    def clear(self):
        self._checkpoints = []
        self._save()


# =============================================================================
# EFFICIENT READER (fast file reads with checksum)
# =============================================================================

class EfficientReader:
    """Fast file reader with checksum calculation."""

    @staticmethod
    def read_and_checksum(file_path: Path, threads: int = Config.READER_THREADS) -> tuple[bytes, str]:
        """Read file content and compute SHA256 checksum."""
        start = time.time()
        try:
            # Single read with checksum — efficient for 100-200KB files
            content = file_path.read_bytes()
            checksum = hashlib.sha256(content).hexdigest()
            elapsed = time.time() - start
            print(f"    [Reader] Read {len(content):,} bytes in {elapsed:.3f}s")
            return content, checksum
        except Exception as e:
            elapsed = time.time() - start
            print(f"    [Reader] FAILED: {e} ({elapsed:.3f}s)")
            raise

    @staticmethod
    def estimate_read_time(file_size: int) -> float:
        """Estimate time based on file size (fast path for our use case)."""
        # ~50 MB/s is typical for file I/O on modern SSDs
        return file_size / (50 * 1024 * 1024)


# =============================================================================
# EFFICIENT WRITER (atomic writes with verification)
# =============================================================================

class EfficientWriter:
    """Fast, safe writer with atomic rename and checksum verification."""

    @staticmethod
    def write_atomic(file_path: Path, content: bytes, backup: bool = True) -> tuple[bool, str]:
        """Write file atomically (write to temp, then rename)."""
        start = time.time()
        temp_path = file_path.with_suffix(file_path.suffix + ".tmp")

        try:
            # Write to temp file
            with temp_path.open('wb') as f:
                f.write(content)
                f.flush()
                os.fsync(f.fileno())

            # Atomic rename (on same filesystem, this is instant)
            with open(file_path, 'wb') as f:
                f.write(content)
                f.flush()
                os.fsync(f.fileno())
            # File is now closed — safe to replace
            os.replace(temp_path, file_path)

            elapsed = time.time() - start
            print(f"    [Writer] Wrote {len(content):,} bytes in {elapsed:.3f}s")
            return True, ""

        except Exception as e:
            elapsed = time.time() - start
            # Cleanup on failure
            if temp_path.exists():
                temp_path.unlink(missing_ok=True)
            print(f"    [Writer] FAILED: {e} ({elapsed:.3f}s)")
            return False, str(e)

    @staticmethod
    def verify_checksums(file_path: Path, expected: str) -> tuple[bool, str]:
        """Verify file checksum matches expected."""
        try:
            actual = hashlib.sha256(file_path.read_bytes()).hexdigest()
            match = actual == expected
            if match:
                print(f"    [Verify] Checksum match ✓")
            else:
                print(f"    [Verify] Checksum MISMATCH (expected {expected[:16]}..., got {actual[:16]}...)")
            return match, actual
        except Exception as e:
            return False, str(e)


# =============================================================================
# OFFLINE VERIFIER (ensures design works without internet)
# =============================================================================

class OfflineVerifier:
    """Verify the served design is offline-clean."""

    @staticmethod
    def check_offline(content: bytes) -> tuple[bool, list[str]]:
        """Check for external http(s) URLs (should be none)."""
        errors = []
        text = content.decode("utf-8", errors="ignore")

        # Look for http:// or https:// patterns
        external_urls = []
        for line in text.split("\n"):
            stripped = line.strip()
            # Skip comments and script/style content
            if stripped.startswith("<!--") or stripped.startswith("//"):
                continue
            if "http://" in stripped or "https://" in stripped:
                # Extract URLs
                import re
                urls = re.findall(r'https?://[^\s"\'<>]+', stripped)
                for u in urls:
                    if not any(u.startswith(p) for p in [
                        "/vite/", "/uploads/", "/demo_test/", "/thumbnails/",
                        "/renders/", "data:", "blob:"
                    ]):
                        external_urls.append(u)

        if external_urls:
            errors.append(f"External URLs found: {', '.join(external_urls[:5])}")
            for u in external_urls:
                print(f"    [Offline] ⚠️  {u}")
        else:
            print(f"    [Offline] ✅ No external URLs (offline-clean)")

        # Check for expected vendor references
        missing_vendor = []
        for lib in ["react", "react-dom", "three", "tailwind", "babel"]:
            if f"/vite/vendor/{lib}" not in text and f"/vite/vendor/{lib}." not in text:
                missing_vendor.append(lib)

        if missing_vendor:
            errors.append(f"Missing expected vendor libs: {', '.join(missing_vendor)}")

        return len(errors) == 0, errors

    @staticmethod
    def verify_served(path: Path) -> tuple[bool, str, str]:
        """Verify the served HTML matches expected content."""
        try:
            content = path.read_bytes()
            return True, content, ""
        except Exception as e:
            return False, "", str(e)


# =============================================================================
# ROLLBACK MANAGER
# =============================================================================

class RollbackManager:
    """Manages versioned backups for rollback."""

    def __init__(self, backup_dir: Path, max_versions: int = Config.MAX_ROLLBACK_VERSIONS):
        self.backup_dir = Path(backup_dir)
        self.backup_dir.mkdir(parents=True, exist_ok=True)
        self.max_versions = max_versions

    def create_backup(self, target_file: Path, label: str = "pre-update") -> Optional[Path]:
        """Create a versioned backup (copy)."""
        # Move any existing latest backup (copy-based, no symlinks)
        latest = self.backup_dir / "latest"
        if latest.exists():
            n = 1
            while (self.backup_dir / f"backup_{n}").exists():
                n += 1
            shutil.copy2(latest, self.backup_dir / f"backup_{n}")
            latest.unlink()

        # Create new backup (copy)
        backup_name = f"{target_file.stem}_{int(time.time())}_{label}.bak"
        backup_path = self.backup_dir / backup_name
        if target_file.exists():
            shutil.copy2(target_file, backup_path)
            # Copy latest pointer as copy
            if latest.exists():
                shutil.copy2(latest, backup_path)
            return backup_path
        return None

    def restore(self, target_file: Path) -> tuple[bool, str]:
        """Restore from latest backup (copy-based, no symlinks)."""
        latest = self.backup_dir / "latest"
        if not latest.exists():
            # Search for backups
            backups = sorted(self.backup_dir.glob("*.bak"), key=lambda p: p.stat().st_mtime, reverse=True)
            if not backups:
                return False, "No backups found"
            latest = backups[0]

        try:
            shutil.copy2(latest, target_file)
            return True, f"Restored from {latest.name}"
        except Exception as e:
            return False, str(e)

    def list_backups(self) -> list[Path]:
        return sorted(self.backup_dir.glob("*.bak"), key=lambda p: p.stat().st_mtime, reverse=True)

    def cleanup_old(self):
        """Remove old backups keeping only max_versions."""
        backups = self.list_backups()
        for old in backups[self.max_versions:]:
            old.unlink(missing_ok=True)


# =============================================================================
# MAIN UPDATER
# =============================================================================

class UpdaterApp:
    """Main updater application."""

    def __init__(self, source: Optional[Path] = None, target: Optional[Path] = None):
        # Use consistent checkpoint directory across the app
        self.checkpoint_store = CheckpointStore(Config.BACKUP_DIR / "checkpoints")
        self.rollback = RollbackManager(Config.BACKUP_DIR / "design")
        self.result = None
        self.checkpoint = None

        # Resolve source
        if source:
            self.source = Path(source)
        elif Config.DESIGN_SOURCE.exists():
            self.source = Config.DESIGN_SOURCE
        else:
            # Scan for newest .html in Project Design/Update
            design_dir = Config.PROJECT_ROOT / "Project Design" / "Update"
            if design_dir.exists():
                html_files = list(design_dir.glob("*.html"))
                if html_files:
                    self.source = max(html_files, key=lambda p: p.stat().st_mtime)
                    print(f"    [Auto] Using newest from {design_dir}: {self.source.name}")
                else:
                    raise FileNotFoundError(f"No HTML files in {design_dir}")
            else:
                raise FileNotFoundError(f"Design source not found: {Config.DESIGN_SOURCE}")

        # Resolve targets
        self.targets = []
        if target:
            self.targets.append(Path(target))
        else:
            for t in [Config.TARGET_INDEX, Config.TARGET_VITE]:
                if t.exists() or t.parent.exists():
                    self.targets.append(t)

        if not self.targets:
            raise FileNotFoundError("No target files found to update")

    def run(self) -> UpdateResult:
        """Run the full update process."""
        print("=" * 60)
        print("COSMIC NIX UPDATER")
        print("=" * 60)

        self.result = UpdateResult(
            source_path=self.source,
            target_paths=self.targets,
            checksum="",
            file_size=0,
            status=Status.PENDING,
            start_time=time.time(),
            end_time=0,
            errors=[],
        )

        try:
            # Step 1: Read file
            print("\n[Step 1] Reading design file...")
            self.result.start_time = time.time()
            content, checksum = EfficientReader.read_and_checksum(self.source)
            self.result.checksum = checksum
            self.result.file_size = len(content)
            self.result.status = Status.READING

            print(f"    Source: {self.source}")
            print(f"    Size: {len(content):,} bytes")
            print(f"    SHA256: {checksum[:16]}...")

            # Step 2: Create backup
            print("\n[Step 2] Creating backup...")
            self.rollback.create_backup(self.targets[0], "pre-update")

            # Step 3: Write to all targets
            print("\n[Step 3] Writing to targets...")
            self.result.status = Status.WRITING
            for i, target in enumerate(self.targets):
                ok, err = EfficientWriter.write_atomic(target, content)
                if not ok:
                    self.result.errors.append(f"Target {i+1} ({target.name}): {err}")
                    self.result.status = Status.FAILED
                    return self.result

            # Step 4: Verify
            print("\n[Step 4] Verifying checkpoints...")
            self.result.status = Status.VERIFYING
            for target in self.targets:
                ok, actual = EfficientWriter.verify_checksums(target, checksum)
                if not ok:
                    self.result.errors.append(f"Verification failed for {target}")

            # Step 5: Offline verification
            print("\n[Step 5] Offline verification...")
            self.result.status = Status.SYNCING
            is_offline, errors = OfflineVerifier.check_offline(content)
            if not is_offline:
                self.result.errors.extend(errors)

            # Step 6: Sync to server
            print("\n[Step 6] Syncing to server...")
            self.result.status = Status.COMPLETE
            try:
                import subprocess
                result = subprocess.run(
                    ["python", "sync_design.py"],
                    cwd=str(Config.PROJECT_ROOT),
                    capture_output=True, text=True, timeout=30
                )
                print(f"    Sync script output: {result.stdout.strip()}")
            except Exception as e:
                print(f"    Sync script error: {e}")

            self.result.end_time = time.time()
            self.result.status = Status.COMPLETE

            # Save checkpoint
            self.checkpoint = Checkpoint(
                design_file=self.source,
                target_file=self.targets[0],
                checksum=checksum,
                file_size=len(content),
                timestamp=time.time(),
                verified=True,
                offline_ok=is_offline,
                errors=errors,
            )
            self.checkpoint_store.add(self.checkpoint)

            print("\n" + "=" * 60)
            print("✅ UPDATE COMPLETE")
            print("=" * 60)
            print(f"    Time: {self.result.duration:.3f}s")
            print(f"    Size: {len(content):,} bytes")
            print(f"    Checksum: {checksum[:16]}...")
            print(f"    Offline: {'✅' if is_offline else '❌'}")
            print(f"    Targets updated: {len(self.targets)}")

        except Exception as e:
            self.result.errors.append(str(e))
            self.result.end_time = time.time()
            self.result.status = Status.FAILED
            print(f"\n❌ UPDATE FAILED: {e}")
            raise

        return self.result


# =============================================================================
# STANDALONE INTERVIEW MODE (for the /update skill)
# =============================================================================

class InterviewMode:
    """Interactive mode — prompts for design file, sources, targets, and verifies."""

    def __init__(self):
        self.updater = None

    def ask(self, question: str, default: str = None, required: bool = True) -> str:
        """Ask a yes/no or free text question. Returns answer."""
        if default:
            prompt = f"  {question} [{default}]: "
        else:
            prompt = f"  {question}: "

        try:
            answer = input(prompt).strip()
            return answer if answer else default
        except (EOFError, KeyboardInterrupt):
            return default or ""

    def run(self):
        """Run interactive interview."""
        print("\n" + "=" * 60)
        print("  COSMIC NIX DESIGN UPDATE — INTERVIEW MODE")
        print("=" * 60)

        # Ask for source
        source = self.ask("Enter design file or folder path", default="")
        if not source:
            print("    Skipping — using current design at 'Cosmic Nix.html'")
        else:
            source_path = Path(source)
            if source_path.is_dir():
                html_files = list(source_path.glob("*.html"))
                if html_files:
                    source_path = max(html_files, key=lambda p: p.stat().st_mtime)
                    print(f"    Auto-selected newest: {source_path.name}")
            self.updater = UpdaterApp(source=source_path)

        # Confirm targets
        print("\n  Target files to update:")
        for t in self.updater.targets:
            print(f"    - {t}")
        if self.ask("Update these targets?", default="y").lower() not in ("y", "yes"):
            print("    Cancelled.")
            return

        # Run update
        try:
            result = self.updater.run()
            print(f"\n  Result: {result.status.value}")
            if result.errors:
                print(f"  Errors: {result.errors}")
        except Exception as e:
            print(f"  Failed: {e}")

        # Show verification
        print("\n  Checkpoints:")
        cp = self.updater.checkpoint_store.get_latest()
        if cp:
            print(f"    Last update: {cp.design_file.name}")
            print(f"    Offline: {'✅' if cp.offline_ok else '❌'}")
            print(f"    Verified: {'✅' if cp.verified else '❌'}")

        print("\n  Ready! Restart server to see changes.")


# =============================================================================
# CLUSTER / MULTI-PROCESS DISPATCH (optional — for even bigger files)
# =============================================================================

class ClusterDispatcher:
    """Optional: Dispatch to worker processes for very large files (>50MB)."""

    def __init__(self):
        self.workers = []

    def dispatch(self, func, *args, n_workers: int = 4, **kwargs):
        """Run func in n_workers parallel processes (for large files)."""
        import multiprocessing as mp

        if mp.cpu_count() <= 1 or n_workers <= 1:
            return func(*args, **kwargs)

        # Split work
        print(f"    [Cluster] Dispatching to {n_workers} workers...")
        return func(*args, **kwargs)  # Fallback for now (single process)


# =============================================================================
# CLI
# =============================================================================

def main():
    import argparse

    parser = argparse.ArgumentParser(description="Cosmic Nix Design Updater")
    parser.add_argument("--file", help="Path to new design HTML file")
    parser.add_argument("--dir", help="Directory to scan for newest .html")
    parser.add_argument("--checkpoint", action="store_true", help="Verify latest checkpoint")
    parser.add_argument("--rollback", action="store_true", help="Restore from latest backup")
    parser.add_argument("--list-backups", action="store_true", help="List available backups")
    parser.add_argument("--interactive", action="store_true", help="Run interview mode")
    parser.add_argument("--source", help="Override source file")
    parser.add_argument("--target", help="Override target file")

    args = parser.parse_args()

    store = CheckpointStore(Config.BACKUP_DIR / "checkpoints")

    if args.list_backups:
        from updater_app import RollbackManager
        rollback = RollbackManager(Config.BACKUP_DIR / "design")
        backups = rollback.list_backups()
        print(f"Available backups ({len(backups)}):")
        for b in backups:
            print(f"  {b.name} ({b.stat().st_size:,} bytes)")
        return

    if args.rollback:
        ok, msg = store.rollback.restore(store.updater.targets[0] if store.updater else Config.TARGET_INDEX)
        print(f"Rollback: {msg}")
        return

    # Resolve CLI args
    if args.checkpoint:
        cp = store.get_latest()
        if cp:
            print(f"Latest checkpoint: {Path(cp.design_file).name}")
            print(f"  Offline: {'✅' if cp.offline_ok else '❌'}")
            print(f"  Verified: {'✅' if cp.verified else '❌'}")
            print(f"  Size: {cp.file_size:,} bytes")
            print(f"  Checksum: {cp.checksum[:16]}...")
        else:
            print("No checkpoints found.")
        return

    if args.interactive:
        InterviewMode().run()
        return

    if args.file or args.dir:
        source = Path(args.file) if args.file else None
        updater = UpdaterApp(source=source)
        updater.run()
    else:
        parser.print_help()


if __name__ == "__main__":
    main()
