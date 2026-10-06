"""Apply approved changes to a target project.

Only writes files that are:
1. In the plan's change list
2. Classified as DESIGN surface by the adapter
3. Explicitly approved (decision is SAFE or SAFE_WITH_VALIDATION)

Never writes to ARTIFACT, SOURCE, or CONFIG surfaces.
"""
import shutil
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from . import config, security, store
from .models import Change, Decision, Plan, RiskLevel, Surface, Status


def apply_plan(
    plan: Plan,
    project_root: Path,
    update_files_dir: Optional[Path] = None,
) -> Tuple[bool, List[str]]:
    """Apply a plan to a project. Returns (success, messages)."""
    root = Path(project_root)
    messages = []

    # Re-verify the plan is still safe to apply.
    if plan.decision == Decision.BLOCKED:
        return False, ["Plan is BLOCKED — cannot apply"]

    if plan.decision == Decision.REQUIRES_APPROVAL:
        return False, ["Plan requires explicit approval — cannot auto-apply"]

    # Get the adapter to re-classify surfaces at apply time.
    from .adapters import detect_adapter
    adapter, _ = detect_adapter(root)
    if not adapter:
        return False, ["No adapter detected for project"]

    # Determine the source directory for incoming files.
    if update_files_dir is None:
        update_files_dir = config.INCOMING / "Designs"

    applied = 0
    skipped = 0

    for change in plan.changes:
        if change.action != "modify":
            skipped += 1
            continue

        # Re-classify at apply time — the project may have changed.
        surface = adapter.classify_surface(root, change.target)
        if surface != Surface.DESIGN:
            messages.append(f"SKIP {change.target}: surface is {surface.value}, not DESIGN")
            skipped += 1
            continue

        # Find the incoming file.
        incoming = update_files_dir / change.source
        if not incoming.exists():
            # Try other intake subdirs
            for sub in ("Components", "Features", "Assets", "Packages"):
                alt = config.INCOMING / sub / change.source
                if alt.exists():
                    incoming = alt
                    break

        if not incoming.exists():
            messages.append(f"SKIP {change.target}: incoming file '{change.source}' not found")
            skipped += 1
            continue

        # Read and convert CDN URLs.
        content = security.safe_read_text(incoming, config.MAX_FILE_BYTES)
        if not content:
            messages.append(f"SKIP {change.target}: could not read incoming file")
            skipped += 1
            continue

        # Convert CDN URLs to local vendor paths.
        from .adapters.static_design import CDN_MAP
        for cdn, local in CDN_MAP.items():
            content = content.replace(cdn, local)

        # Write the file.
        target = root / change.target
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8", newline=chr(10))
        messages.append(f"APPLIED {change.target}")
        applied += 1

    messages.append(f"Applied {applied} files, skipped {skipped}")
    return applied > 0, messages


def can_apply(plan: Plan) -> Tuple[bool, str]:
    """Check if a plan can be auto-applied."""
    if plan.decision == Decision.BLOCKED:
        return False, "Plan is BLOCKED"
    if plan.decision == Decision.REQUIRES_APPROVAL:
        return False, "Plan requires explicit approval"
    if plan.risk == RiskLevel.CRITICAL:
        return False, "CRITICAL risk — manual review required"
    return True, "OK"
