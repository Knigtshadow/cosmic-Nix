"""JSON persistence for project profiles and update history.

Atomic writes (tmp + os.replace) so a crash can never leave a half-written
record. JSON over SQLite: these records are small, append-mostly, and must stay
human-readable and diffable by the operator without tooling.
"""
import json
import os
import re
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

from . import config
from .models import IncomingUpdate, Plan, Project, Status


def now_iso() -> str:
    return datetime.now().isoformat(timespec="seconds")


def _slug(text: str, fallback: str = "item") -> str:
    s = re.sub(r"[^A-Za-z0-9._-]+", "-", (text or "").strip()).strip("-._")
    return s[:80] or fallback


def new_id(prefix: str, name: str = "") -> str:
    stamp = datetime.now().strftime("%Y%m%d-%H%M%S")
    tail = _slug(name)
    return f"{prefix}-{stamp}-{tail}" if name else f"{prefix}-{stamp}"


def write_json(path: Path, payload) -> Path:
    """Atomic JSON write."""
    path = Path(path)
    path.parent.mkdir(parents=True, exist_ok=True)
    tmp = path.with_suffix(path.suffix + ".tmp")
    with open(tmp, "w", encoding="utf-8", newline="\n") as fh:
        json.dump(payload, fh, indent=2, ensure_ascii=False)
        fh.flush()
        os.fsync(fh.fileno())
    os.replace(tmp, path)
    return path


def read_json(path: Path, default=None):
    path = Path(path)
    if not path.is_file():
        return default
    try:
        with open(path, "r", encoding="utf-8") as fh:
            return json.load(fh)
    except (OSError, json.JSONDecodeError):
        return default


# --- Projects --------------------------------------------------------------

def profile_path(project_id: str) -> Path:
    return config.PROFILES / f"{_slug(project_id)}.json"


def save_project(project: Project) -> Path:
    return write_json(profile_path(project.project_id), project.to_dict())


def load_project(project_id: str) -> Optional[Project]:
    d = read_json(profile_path(project_id))
    return Project.from_dict(d) if d else None


def list_projects() -> List[Project]:
    out = []
    if not config.PROFILES.exists():
        return out
    for p in sorted(config.PROFILES.glob("*.json")):
        d = read_json(p)
        if d:
            try:
                out.append(Project.from_dict(d))
            except TypeError:
                continue
    return out


def find_project_by_root(root) -> Optional[Project]:
    target = str(Path(root).resolve())
    for proj in list_projects():
        try:
            if str(Path(proj.root).resolve()) == target:
                return proj
        except OSError:
            continue
    return None


# --- Updates ---------------------------------------------------------------

def update_path(update_id: str) -> Path:
    return config.HISTORY / f"{_slug(update_id)}.json"


def save_update(update: IncomingUpdate) -> Path:
    return write_json(update_path(update.update_id), update.to_dict())


def load_update(update_id: str) -> Optional[IncomingUpdate]:
    d = read_json(update_path(update_id))
    return IncomingUpdate.from_dict(d) if d else None


def list_updates() -> List[IncomingUpdate]:
    out = []
    if not config.HISTORY.exists():
        return out
    for p in sorted(config.HISTORY.glob("*.json")):
        d = read_json(p)
        if d:
            try:
                out.append(IncomingUpdate.from_dict(d))
            except (TypeError, ValueError):
                continue
    return sorted(out, key=lambda u: u.imported_at, reverse=True)


def set_status(update_id: str, status: Status, note: str = "") -> Optional[IncomingUpdate]:
    upd = load_update(update_id)
    if not upd:
        return None
    upd.status = status
    if note:
        upd.notes.append(f"[{now_iso()}] {status.value}: {note}")
    save_update(upd)
    return upd


def append_note(update_id: str, note: str) -> Optional[IncomingUpdate]:
    upd = load_update(update_id)
    if not upd:
        return None
    upd.notes.append(f"[{now_iso()}] {note}")
    save_update(upd)
    return upd


# --- Plans -----------------------------------------------------------------

def plan_path(plan_id: str) -> Path:
    return config.HISTORY / f"plan-{_slug(plan_id)}.json"


def save_plan(plan: Plan) -> Path:
    return write_json(plan_path(plan.plan_id), plan.to_dict())


def load_plan(plan_id: str) -> Optional[Plan]:
    d = read_json(plan_path(plan_id))
    return Plan.from_dict(d) if d else None


def latest_plan_for(update_id: str) -> Optional[Plan]:
    if not config.HISTORY.exists():
        return None
    found = []
    for p in config.HISTORY.glob("plan-*.json"):
        d = read_json(p)
        if d and d.get("update_id") == update_id:
            found.append(d)
    if not found:
        return None
    found.sort(key=lambda d: d.get("created_at", ""), reverse=True)
    return Plan.from_dict(found[0])


# --- Reports ---------------------------------------------------------------

def write_report(name: str, text: str) -> Path:
    path = config.REPORTS / f"{_slug(name)}.md"
    path.parent.mkdir(parents=True, exist_ok=True)
    path.write_text(text, encoding="utf-8", newline="\n")
    return path


def ensure_dirs() -> None:
    for d in config.ALL_DIRS:
        Path(d).mkdir(parents=True, exist_ok=True)
