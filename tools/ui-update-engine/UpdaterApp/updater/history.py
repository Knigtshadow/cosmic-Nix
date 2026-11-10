"""Update history and intelligent memory.

Append-only ledger. Never rewrites past entries.
"""
from datetime import datetime
from pathlib import Path
from typing import Dict, List, Optional

from . import config, store
from .models import IncomingUpdate, Plan, Project, Status, ValidationResult


def record_validation(update_id: str, results: List[ValidationResult]) -> None:
    """Append validation results to an update's history."""
    upd = store.load_update(update_id)
    if not upd:
        return
    for r in results:
        upd.notes.append(
            f"[{store.now_iso()}] VALIDATION {r.kind}/{r.name}: "
            f"{'PASS' if r.passed else 'FAIL'} — {r.detail}"
        )
    store.save_update(upd)


def record_apply(update_id: str, messages: List[str]) -> None:
    """Record the outcome of applying a plan."""
    upd = store.load_update(update_id)
    if not upd:
        return
    for m in messages:
        upd.notes.append(f"[{store.now_iso()}] APPLY: {m}")
    store.save_update(upd)


def record_rollback(update_id: str, backup_dir: str) -> None:
    """Record a rollback event."""
    upd = store.load_update(update_id)
    if not upd:
        return
    upd.notes.append(f"[{store.now_iso()}] ROLLBACK: restored from {backup_dir}")
    upd.status = Status.ROLLED_BACK
    store.save_update(upd)


def get_update_timeline(update_id: str) -> List[str]:
    """Get the full timeline of an update."""
    upd = store.load_update(update_id)
    if not upd:
        return []
    return upd.notes


def project_update_history(project_id: str) -> List[Dict]:
    """Get all updates that targeted a specific project."""
    out = []
    for upd in store.list_updates():
        plan = store.latest_plan_for(upd.update_id)
        if plan and plan.project_id == project_id:
            out.append({
                "update_id": upd.update_id,
                "name": upd.name,
                "status": upd.status.value,
                "imported_at": upd.imported_at,
                "category": upd.category.value,
                "plan_id": plan.plan_id if plan else None,
                "decision": plan.decision.value if plan else None,
            })
    return out


def summary_stats() -> Dict:
    """Summary statistics for the dashboard."""
    updates = store.list_updates()
    projects = store.list_projects()

    by_status: Dict[str, int] = {}
    for u in updates:
        by_status[u.status.value] = by_status.get(u.status.value, 0) + 1

    return {
        "total_projects": len(projects),
        "total_updates": len(updates),
        "by_status": by_status,
        "projects": [{"id": p.project_id, "name": p.name, "adapter": p.adapter}
                     for p in projects],
        "recent_updates": [
            {"id": u.update_id, "name": u.name, "status": u.status.value}
            for u in updates[:10]
        ],
    }
