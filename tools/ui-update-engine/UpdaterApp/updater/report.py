"""Report generation: human-readable markdown reports."""
from pathlib import Path
from typing import Dict, List, Optional

from . import config, store
from .models import IncomingUpdate, Plan, Project, Status
from .planner import plan_summary
from .validate import validation_summary


def generate_update_report(update: IncomingUpdate, plan: Optional[Plan] = None) -> str:
    """Generate a full report for an update."""
    lines = [
        f"# Update Report: {update.name}",
        "",
        f"**Update ID:** {update.update_id}",
        f"**Status:** {update.status.value}",
        f"**Category:** {update.category.value}",
        f"**Imported:** {update.imported_at}",
        f"**Origin:** {update.origin}",
        "",
        "## Files",
        "",
    ]
    for f in update.files:
        lines.append(f"- `{f.rel_path}` ({f.size:,}B, {f.kind}, {f.detected})")

    if plan:
        lines.append("")
        lines.append("## Integration Plan")
        lines.append("")
        lines.append(plan_summary(plan))

    if update.notes:
        lines.append("")
        lines.append("## Timeline")
        lines.append("")
        for n in update.notes:
            lines.append(f"- {n}")

    return chr(10).join(lines)


def generate_project_report(project: Project) -> str:
    """Generate a report for a project profile."""
    lines = [
        f"# Project Report: {project.name}",
        "",
        f"**Project ID:** {project.project_id}",
        f"**Root:** {project.root}",
        f"**Adapter:** {project.adapter}",
        f"**Framework:** {project.framework}",
        f"**Language:** {project.language}",
        f"**Build System:** {project.build_system}",
        f"**Package Manager:** {project.package_manager}",
        f"**Registered:** {project.registered_at}",
        f"**Last Analysed:** {project.analysed_at}",
        "",
        "## Entry Points",
        "",
    ]
    for e in project.entry_points:
        lines.append(f"- `{e}`")

    lines.extend(["", "## Design Surfaces", ""])
    for d in project.design_surfaces:
        lines.append(f"- `{d}`")

    lines.extend(["", "## Artifact Paths (protected)", ""])
    for a in project.artifact_paths:
        lines.append(f"- `{a}`")

    lines.extend(["", "## Validation Commands", ""])
    for c in project.validation_commands:
        lines.append(f"- `{c['name']}` ({c['kind']}): `{' '.join(c['argv'])}`")

    lines.extend(["", "## Conventions", ""])
    for k, v in project.conventions.items():
        lines.append(f"- **{k}:** {v}")

    return chr(10).join(lines)


def generate_dashboard_report() -> str:
    """Generate a dashboard summary report."""
    stats = store.summary_stats() if hasattr(store, 'summary_stats') else {}
    from .history import summary_stats as ss
    stats = ss()

    lines = [
        "# UI Update Engine — Dashboard",
        "",
        f"**Generated:** {store.now_iso()}",
        "",
        "## Overview",
        "",
        f"- **Projects:** {stats.get('total_projects', 0)}",
        f"- **Updates:** {stats.get('total_updates', 0)}",
        "",
        "## Updates by Status",
        "",
    ]
    for status, count in stats.get("by_status", {}).items():
        lines.append(f"- {status}: {count}")

    lines.extend(["", "## Projects", ""])
    for p in stats.get("projects", []):
        lines.append(f"- **{p['name']}** ({p['adapter']})")

    lines.extend(["", "## Recent Updates", ""])
    for u in stats.get("recent_updates", []):
        lines.append(f"- {u['name']} — {u['status']}")

    return chr(10).join(lines)


def save_report(name: str, content: str) -> Path:
    """Save a report to the Reports directory."""
    return store.write_report(name, content)
