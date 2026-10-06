"""Pipeline orchestration: IMPORT → ANALYZE → CLASSIFY → MAP → PLAN → BACKUP → APPLY → VALIDATE → RECORD"""
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from . import config, store
from .adapters import detect_adapter
from .analysis import analyse_project, get_or_create_profile
from .apply import apply_plan, can_apply
from .backup import create_backup, rollback
from .history import record_apply, record_rollback, record_validation
from .intake import create_update, import_file, import_archive, import_directory
from .models import (Decision, IncomingUpdate, Plan, Project, RiskLevel,
                     Status, UpdateCategory)
from .planner import create_plan, plan_summary
from .validate import validate_all, validation_summary


def run_pipeline(
    source: Path,
    project_root: Optional[Path] = None,
    project_name: str = "",
    auto_apply: bool = False,
) -> Tuple[Optional[IncomingUpdate], Optional[Plan], List[str]]:
    """Run the full pipeline from source to applied update.

    Returns (update, plan, messages).
    """
    messages = []

    # Step 1: Import
    messages.append("STEP 1: Import")
    source = Path(source)
    if source.is_file() and source.suffix.lower() == ".zip":
        files, rejected = import_archive(source)
        messages.append(f"  Imported {len(files)} files from archive, {len(rejected)} rejected")
    elif source.is_file():
        sf = import_file(source)
        files = [sf] if sf else []
        messages.append(f"  Imported {len(files)} file(s)")
    elif source.is_dir():
        files = import_directory(source)
        messages.append(f"  Imported {len(files)} files from directory")
    else:
        messages.append(f"  ERROR: source not found: {source}")
        return None, None, messages

    if not files:
        messages.append("  ERROR: no files imported")
        return None, None, messages

    # Step 2: Create update
    messages.append("STEP 2: Create update")
    update = create_update(source.name, files, str(source))
    messages.append(f"  Update ID: {update.update_id}")
    messages.append(f"  Category: {update.category.value}")

    # Step 3: Analyse target project
    messages.append("STEP 3: Analyse target project")
    if project_root is None:
        # Try to auto-detect from registered projects.
        projects = store.list_projects()
        if len(projects) == 1:
            project_root = Path(projects[0].root)
            messages.append(f"  Auto-detected project: {projects[0].name}")
        else:
            messages.append("  ERROR: no target project specified and multiple projects registered")
            return update, None, messages

    try:
        project, arch = get_or_create_profile(project_root, project_name)
        messages.append(f"  Project: {project.name} ({project.adapter})")
        messages.append(f"  Framework: {project.framework}")
    except Exception as e:
        messages.append(f"  ERROR: {e}")
        return update, None, messages

    # Step 4: Create plan
    messages.append("STEP 4: Create integration plan")
    adapter, _ = detect_adapter(project_root)
    plan = create_plan(update, project, arch, adapter)
    messages.append(f"  Plan ID: {plan.plan_id}")
    messages.append(f"  Decision: {plan.decision.value}")
    messages.append(f"  Risk: {plan.risk.value}")
    messages.append(f"  Changes: {len(plan.changes)}")

    if plan.warnings:
        messages.append("  Warnings:")
        for w in plan.warnings:
            messages.append(f"    ! {w}")

    # Step 5: Check if we can apply
    messages.append("STEP 5: Check apply eligibility")
    can, reason = can_apply(plan)
    messages.append(f"  Can apply: {can} ({reason})")

    if not can:
        messages.append("  Plan requires manual review — stopping")
        store.set_status(update.update_id, Status.AWAITING_APPROVAL, reason)
        return update, plan, messages

    if not auto_apply:
        messages.append("  Auto-apply disabled — stopping before apply")
        store.set_status(update.update_id, Status.PLANNED, "awaiting approval")
        return update, plan, messages

    # Step 6: Backup
    messages.append("STEP 6: Create backup")
    backup_dir = create_backup(plan, project_root)
    messages.append(f"  Backup: {backup_dir}")

    # Step 7: Apply
    messages.append("STEP 7: Apply changes")
    store.set_status(update.update_id, Status.APPLYING)
    success, apply_msgs = apply_plan(plan, project_root)
    for m in apply_msgs:
        messages.append(f"  {m}")
    record_apply(update.update_id, apply_msgs)

    if not success:
        messages.append("  Apply failed — rolling back")
        rollback(plan, project_root, backup_dir)
        record_rollback(update.update_id, str(backup_dir))
        store.set_status(update.update_id, Status.FAILED, "apply failed, rolled back")
        return update, plan, messages

    # Step 8: Validate
    messages.append("STEP 8: Validate")
    store.set_status(update.update_id, Status.VALIDATING)
    results = validate_all(project, arch, plan)
    for r in results:
        mark = "PASS" if r.passed else ("SKIP" if r.skipped else "FAIL")
        messages.append(f"  [{mark}] {r.kind}/{r.name}: {r.detail}")
    record_validation(update.update_id, results)

    # Step 9: Finalize
    all_passed = all(r.passed or r.skipped for r in results)
    if all_passed:
        store.set_status(update.update_id, Status.APPLIED, "all validation passed")
        messages.append("STEP 9: APPLIED successfully")
    else:
        failed = [r for r in results if not r.passed and not r.skipped]
        messages.append(f"STEP 9: FAILED — {len(failed)} validation(s) failed")
        messages.append("  Rolling back")
        rollback(plan, project_root, backup_dir)
        record_rollback(update.update_id, str(backup_dir))
        store.set_status(update.update_id, Status.FAILED, "validation failed, rolled back")

    return update, plan, messages
