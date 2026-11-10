"""Command-line interface for the UI Update Engine.

Usage:
    python -m updater <command> [options]

Commands:
    scan              Scan workspace for incoming files
    import <path>     Import a file, directory, or archive
    list              List all updates
    show <id>         Show update details
    analyse <path>    Analyse a target project (read-only)
    plan <update>     Create integration plan
    apply <update>    Apply an approved plan
    validate <update> Run validation
    pipeline <src>    Run full pipeline
    rollback <update>  Rollback to backup
    history           Show update history
    backups           List available backups
    dashboard         Show dashboard summary
    serve             Start local HTTP API
    help              Show this help
"""
import argparse
import json
import sys
from pathlib import Path
from typing import List, Optional

from . import __version__, config, store
from .adapters import detect_adapter
from .analysis import analyse_project, get_or_create_profile
from .backup import list_backups, rollback
from .history import project_update_history, summary_stats
from .intake import create_update, import_archive, import_directory, import_file, intake_summary, scan_workspace
from .models import Status
from .pipeline import run_pipeline
from .planner import create_plan, plan_summary
from .report import (generate_dashboard_report, generate_project_report,
                     generate_update_report, save_report)
from .validate import validate_all, validation_summary


def cmd_scan(args):
    """Scan workspace for incoming files."""
    files = scan_workspace()
    summary = intake_summary()
    print(f"Workspace: {summary['workspace']}")
    print(f"Total files: {summary['total_files']}")
    print(f"By kind: {summary['by_kind']}")
    print(f"Self excluded: {summary['self_excluded']}")
    if files:
        print(f"\nFiles:")
        for f in files[:20]:
            print(f"  {f.relative_to(config.WORKSPACE)}")
        if len(files) > 20:
            print(f"  ... and {len(files) - 20} more")


def cmd_import(args):
    """Import a file, directory, or archive."""
    source = Path(args.path)
    if not source.exists():
        print(f"ERROR: not found: {source}")
        return 1

    if source.is_file() and source.suffix.lower() == ".zip":
        files, rejected = import_archive(source)
        print(f"Imported {len(files)} files from archive")
        if rejected:
            print(f"Rejected {len(rejected)} dangerous members:")
            for r in rejected:
                print(f"  {r}")
    elif source.is_file():
        sf = import_file(source)
        if sf:
            print(f"Imported: {sf.rel_path} ({sf.size:,}B, {sf.kind}, {sf.detected})")
            files = [sf]
        else:
            print(f"Could not import: {source}")
            return 1
    elif source.is_dir():
        files = import_directory(source)
        print(f"Imported {len(files)} files from directory")
    else:
        print(f"ERROR: unsupported source: {source}")
        return 1

    # Create an update from the imported files.
    update = create_update(source.name, files, str(source))
    print(f"Update created: {update.update_id}")
    print(f"Category: {update.category.value}")
    return 0


def cmd_list(args):
    """List all updates."""
    updates = store.list_updates()
    if not updates:
        print("No updates found")
        return 0
    print(f"{'ID':<40} {'Name':<30} {'Status':<20} {'Category':<25}")
    print("-" * 115)
    for u in updates:
        print(f"{u.update_id:<40} {u.name:<30} {u.status.value:<20} {u.category.value:<25}")
    return 0


def cmd_show(args):
    """Show update details."""
    upd = store.load_update(args.id)
    if not upd:
        print(f"Update not found: {args.id}")
        return 1
    print(f"Update: {upd.name}")
    print(f"ID: {upd.update_id}")
    print(f"Status: {upd.status.value}")
    print(f"Category: {upd.category.value}")
    print(f"Imported: {upd.imported_at}")
    print(f"Origin: {upd.origin}")
    print(f"\nFiles ({len(upd.files)}):")
    for f in upd.files:
        print(f"  {f.rel_path} ({f.size:,}B, {f.kind}, {f.detected})")
    if upd.notes:
        print(f"\nTimeline:")
        for n in upd.notes:
            print(f"  {n}")
    return 0


def cmd_analyse(args):
    """Analyse a target project (read-only)."""
    root = Path(args.path)
    if not root.is_dir():
        print(f"ERROR: not a directory: {root}")
        return 1
    try:
        project, arch = analyse_project(root, args.name)
    except Exception as e:
        print(f"ERROR: {e}")
        return 1

    print(f"Project: {project.name}")
    print(f"ID: {project.project_id}")
    print(f"Adapter: {project.adapter}")
    print(f"Framework: {project.framework}")
    print(f"Language: {project.language}")
    print(f"Build System: {project.build_system}")
    print(f"\nEntry Points:")
    for e in project.entry_points:
        print(f"  {e}")
    print(f"\nDesign Surfaces ({len(project.design_surfaces)}):")
    for d in project.design_surfaces[:10]:
        print(f"  {d}")
    if len(project.design_surfaces) > 10:
        print(f"  ... and {len(project.design_surfaces) - 10} more")
    print(f"\nArtifact Paths (protected):")
    for a in project.artifact_paths:
        print(f"  {a}")
    print(f"\nValidation Commands:")
    for c in project.validation_commands:
        print(f"  [{c['kind']}] {c['name']}: {' '.join(c['argv'])}")

    if args.report:
        rp = save_report(f"project-{project.name}", generate_project_report(project))
        print(f"\nReport saved: {rp}")
    return 0


def cmd_plan(args):
    """Create integration plan."""
    upd = store.load_update(args.update)
    if not upd:
        print(f"Update not found: {args.update}")
        return 1

    if not args.project:
        projects = store.list_projects()
        if len(projects) == 1:
            project = projects[0]
        else:
            print("ERROR: specify --project or register a project first")
            return 1
    else:
        project = store.load_project(args.project)
        if not project:
            print(f"Project not found: {args.project}")
            return 1

    root = Path(project.root)
    adapter, _ = detect_adapter(root)
    if not adapter:
        print(f"ERROR: no adapter for {root}")
        return 1

    arch = adapter.analyse(root)
    plan = create_plan(upd, project, arch, adapter)
    print(plan_summary(plan))

    if args.report:
        rp = save_report(f"plan-{plan.plan_id}", plan_summary(plan))
        print(f"\nReport saved: {rp}")
    return 0


def cmd_apply(args):
    """Apply an approved plan."""
    upd = store.load_update(args.update)
    if not upd:
        print(f"Update not found: {args.update}")
        return 1

    plan = store.latest_plan_for(args.update)
    if not plan:
        print(f"No plan found for update {args.update}")
        return 1

    project = store.load_project(plan.project_id)
    if not project:
        print(f"Project not found: {plan.project_id}")
        return 1

    from .apply import apply_plan, can_apply
    can, reason = can_apply(plan)
    if not can:
        print(f"Cannot apply: {reason}")
        return 1

    success, messages = apply_plan(plan, Path(project.root))
    for m in messages:
        print(m)
    return 0 if success else 1


def cmd_validate(args):
    """Run validation."""
    upd = store.load_update(args.update)
    if not upd:
        print(f"Update not found: {args.update}")
        return 1

    plan = store.latest_plan_for(args.update)
    if not plan:
        print(f"No plan found for update {args.update}")
        return 1

    project = store.load_project(plan.project_id)
    if not project:
        print(f"Project not found: {plan.project_id}")
        return 1

    root = Path(project.root)
    adapter, _ = detect_adapter(root)
    arch = adapter.analyse(root) if adapter else {}
    results = validate_all(project, arch, plan)
    print(validation_summary(results))
    return 0 if all(r.passed or r.skipped for r in results) else 1


def cmd_pipeline(args):
    """Run full pipeline."""
    source = Path(args.source)
    project_root = Path(args.project) if args.project else None
    update, plan, messages = run_pipeline(source, project_root, auto_apply=not args.dry_run)
    for m in messages:
        print(m)
    return 0 if update else 1


def cmd_rollback(args):
    """Rollback to backup."""
    upd = store.load_update(args.update)
    if not upd:
        print(f"Update not found: {args.update}")
        return 1

    plan = store.latest_plan_for(args.update)
    if not plan:
        print(f"No plan found for update {args.update}")
        return 1

    project = store.load_project(plan.project_id)
    if not project:
        print(f"Project not found: {plan.project_id}")
        return 1

    backup_dir = Path(args.backup) if args.backup else None
    ok = rollback(plan, Path(project.root), backup_dir)
    if ok:
        print("Rollback successful")
        from .history import record_rollback
        record_rollback(args.update, str(backup_dir or config.BACKUPS / plan.plan_id))
    else:
        print("Rollback failed")
    return 0 if ok else 1


def cmd_history(args):
    """Show update history."""
    stats = summary_stats()
    print(f"Projects: {stats['total_projects']}")
    print(f"Updates: {stats['total_updates']}")
    print(f"\nBy status:")
    for s, c in stats.get("by_status", {}).items():
        print(f"  {s}: {c}")
    print(f"\nRecent updates:")
    for u in stats.get("recent_updates", []):
        print(f"  {u['name']} — {u['status']}")
    return 0


def cmd_dashboard(args):
    """Show dashboard summary."""
    print(generate_dashboard_report())
    return 0


def cmd_serve(args):
    """Start local HTTP API."""
    from .api import serve
    serve(host=args.host, port=args.port)
    return 0


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="updater",
        description="UI Update Engine — safely integrate new frontend designs",
    )
    parser.add_argument("--version", action="version", version=f"%(prog)s {__version__}")
    sub = parser.add_subparsers(dest="command")

    sub.add_parser("scan", help="scan workspace for incoming files")

    p = sub.add_parser("import", help="import a file, directory, or archive")
    p.add_argument("path", help="path to import")

    sub.add_parser("list", help="list all updates")

    p = sub.add_parser("show", help="show update details")
    p.add_argument("id", help="update ID")

    p = sub.add_parser("analyse", help="analyse a target project")
    p.add_argument("path", help="project root")
    p.add_argument("--name", default="", help="project name")
    p.add_argument("--report", action="store_true", help="save report")

    p = sub.add_parser("plan", help="create integration plan")
    p.add_argument("update", help="update ID")
    p.add_argument("--project", default="", help="project ID")
    p.add_argument("--report", action="store_true", help="save report")

    p = sub.add_parser("apply", help="apply an approved plan")
    p.add_argument("update", help="update ID")

    p = sub.add_parser("validate", help="run validation")
    p.add_argument("update", help="update ID")

    p = sub.add_parser("pipeline", help="run full pipeline")
    p.add_argument("source", help="source file or directory")
    p.add_argument("--project", default="", help="project root")
    p.add_argument("--dry-run", action="store_true", help="plan only, do not apply")

    p = sub.add_parser("rollback", help="rollback to backup")
    p.add_argument("update", help="update ID")
    p.add_argument("--backup", default="", help="backup directory")

    sub.add_parser("history", help="show update history")
    sub.add_parser("backups", help="list available backups")
    sub.add_parser("dashboard", help="show dashboard summary")

    p = sub.add_parser("serve", help="start local HTTP API")
    p.add_argument("--host", default=config.DEFAULT_HOST)
    p.add_argument("--port", type=int, default=config.DEFAULT_PORT)

    sub.add_parser("help", help="show this help")

    return parser


def main(argv: Optional[List[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    if not args.command or args.command == "help":
        parser.print_help()
        return 0

    store.ensure_dirs()

def cmd_backups(args):
    """List available backups."""
    backups = list_backups()
    if not backups:
        print("No backups found")
        return 0
    print(f"{'Plan ID':<45} {'Created':<22} {'Files':<8} {'Verified':<10}")
    print("-" * 85)
    for b in backups:
        print(f"{b['plan_id']:<45} {b['created_at']:<22} {b['file_count']:<8} {'Yes' if b['verified'] else 'No':<10}")
    return 0


def cmd_history_detail(args):
    """Show detailed history for an update."""
    upd = store.load_update(args.id)
    if not upd:
        print(f"Update not found: {args.id}")
        return 1
    print(f"Update: {upd.name}")
    print(f"Status: {upd.status.value}")
    print(f"Category: {upd.category.value}")
    print(f"\nTimeline:")
    for n in upd.notes:
        print(f"  {n}")
    return 0


    cmds = {
        "scan": cmd_scan,
        "import": cmd_import,
        "list": cmd_list,
        "show": cmd_show,
        "analyse": cmd_analyse,
        "plan": cmd_plan,
        "apply": cmd_apply,
        "validate": cmd_validate,
        "pipeline": cmd_pipeline,
        "rollback": cmd_rollback,
        "history": cmd_history,
        "backups": cmd_backups,
        "dashboard": cmd_dashboard,
        "serve": cmd_serve,
    }

    handler = cmds.get(args.command)
    if not handler:
        parser.print_help()
        return 1

    try:
        return handler(args) or 0
    except KeyboardInterrupt:
        print("\nInterrupted")
        return 130
    except Exception as e:
        print(f"ERROR: {e}")
        return 1


if __name__ == "__main__":
    sys.exit(main())
