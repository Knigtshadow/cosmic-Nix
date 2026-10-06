"""
Hermes plugin for the UI Update Engine.

Exposes the updater CLI as agent tools so Hermes can invoke it directly.
All protection mechanisms live in the core engine — this plugin is a thin
wrapper and cannot bypass them.
"""
import subprocess
import sys
from pathlib import Path
from typing import Any, Dict, List, Optional

# The updater package lives alongside this plugin, in the tools/ui-update-engine/
# workspace that this repo mirrors. The root hermes-plugin/ is a thin wrapper
# around that workspace; the real UpdaterApp lives at tools/ui-update-engine/UpdaterApp.
# We resolve it relative to THIS file so it works regardless of where the repo
# is checked out (worktree vs mirror).
import os
import sys
from pathlib import Path

_R = Path(__file__).resolve().parent.parent  # repo root
_ROOT = Path(__file__).resolve().parent      # hermes-plugin/

# The UpdaterApp is a subdirectory of tools/ui-update-engine/ inside the repo.
# It may also be present as an alternate sibling layout, so we allow both.
_UPDATER_CANDIDATES = [
    _R / "tools" / "ui-update-engine" / "UpdaterApp",
    _R / "UpdaterApp",
]

_UPDATER_ROOT: Path = None
for candidate in _UPDATER_CANDIDATES:
    if candidate.exists() and (candidate / "updater" / "__init__.py").exists():
        _UPDATER_ROOT = candidate
        break

if _UPDATER_ROOT is None:
    raise ImportError(
        "Cannot find the UpdaterApp package. "
        "Expected it at tools/ui-update-engine/UpdaterApp (relative to repo root)"
    )

if str(_UPDATER_ROOT) not in sys.path:
    sys.path.insert(0, str(_UPDATER_ROOT))


def _run_cli(*args: str, timeout: int = 120) -> Dict[str, Any]:
    """Run the updater CLI and return parsed output."""
    cmd = [sys.executable, "-m", "updater"] + list(args)
    try:
        proc = subprocess.run(
            cmd, capture_output=True, text=True,
            timeout=timeout, errors="replace",
            cwd=str(_UPDATER_ROOT),
        )
        return {
            "success": proc.returncode == 0,
            "stdout": proc.stdout,
            "stderr": proc.stderr,
            "exit_code": proc.returncode,
        }
    except subprocess.TimeoutExpired:
        return {"success": False, "stdout": "", "stderr": "timeout", "exit_code": -1}
    except Exception as e:
        return {"success": False, "stdout": "", "stderr": str(e), "exit_code": -1}


# --- Tool definitions ------------------------------------------------------

TOOLS = [
    {
        "name": "ui_update_scan",
        "description": "Scan the UI Update workspace for incoming design files.",
        "parameters": {"type": "object", "properties": {}},
    },
    {
        "name": "ui_update_import",
        "description": "Import a design file, directory, or archive into the update engine.",
        "parameters": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "File or directory path to import"},
            },
            "required": ["path"],
        },
    },
    {
        "name": "ui_update_list",
        "description": "List all registered updates.",
        "parameters": {"type": "object", "properties": {}},
    },
    {
        "name": "ui_update_analyse",
        "description": "Analyse a target project's architecture (read-only, never modifies).",
        "parameters": {
            "type": "object",
            "properties": {
                "path": {"type": "string", "description": "Project root directory"},
                "name": {"type": "string", "description": "Optional project name"},
            },
            "required": ["path"],
        },
    },
    {
        "name": "ui_update_plan",
        "description": "Create an integration plan for an update against a project.",
        "parameters": {
            "type": "object",
            "properties": {
                "update_id": {"type": "string"},
                "project_id": {"type": "string"},
            },
            "required": ["update_id", "project_id"],
        },
    },
    {
        "name": "ui_update_apply",
        "description": "Apply an approved plan. Only works for SAFE or SAFE_WITH_VALIDATION decisions.",
        "parameters": {
            "type": "object",
            "properties": {
                "update_id": {"type": "string"},
            },
            "required": ["update_id"],
        },
    },
    {
        "name": "ui_update_validate",
        "description": "Run validation (static, build, functional, visual) on an applied update.",
        "parameters": {
            "type": "object",
            "properties": {
                "update_id": {"type": "string"},
            },
            "required": ["update_id"],
        },
    },
    {
        "name": "ui_update_pipeline",
        "description": "Run the full pipeline: import → analyse → plan → backup → apply → validate.",
        "parameters": {
            "type": "object",
            "properties": {
                "source": {"type": "string", "description": "Source file or directory"},
                "project_root": {"type": "string", "description": "Target project root"},
                "dry_run": {"type": "boolean", "description": "Plan only, do not apply"},
            },
            "required": ["source"],
        },
    },
    {
        "name": "ui_update_rollback",
        "description": "Rollback an update to its backup snapshot.",
        "parameters": {
            "type": "object",
            "properties": {
                "update_id": {"type": "string"},
            },
            "required": ["update_id"],
        },
    },
    {
        "name": "ui_update_dashboard",
        "description": "Show dashboard summary: projects, updates, status counts.",
        "parameters": {"type": "object", "properties": {}},
    },
    {
        "name": "ui_update_backups",
        "description": "List all available backups for rollback.",
        "parameters": {"type": "object", "properties": {}},
    },
]


def get_tools() -> List[Dict]:
    """Return tool definitions for Hermes to discover."""
    return TOOLS


def call_tool(name: str, arguments: Dict[str, Any]) -> Dict[str, Any]:
    """Dispatch a tool call to the updater CLI."""
    if name == "ui_update_scan":
        return _run_cli("scan")
    elif name == "ui_update_import":
        return _run_cli("import", arguments.get("path", ""))
    elif name == "ui_update_list":
        return _run_cli("list")
    elif name == "ui_update_analyse":
        args = ["analyse", arguments.get("path", "")]
        if arguments.get("name"):
            args += ["--name", arguments["name"]]
        return _run_cli(*args)
    elif name == "ui_update_plan":
        return _run_cli("plan", arguments.get("update_id", ""),
                        "--project", arguments.get("project_id", ""))
    elif name == "ui_update_apply":
        return _run_cli("apply", arguments.get("update_id", ""))
    elif name == "ui_update_validate":
        return _run_cli("validate", arguments.get("update_id", ""))
    elif name == "ui_update_pipeline":
        args = ["pipeline", arguments.get("source", "")]
        if arguments.get("project_root"):
            args += ["--project", arguments["project_root"]]
        if arguments.get("dry_run"):
            args += ["--dry-run"]
        return _run_cli(*args, timeout=300)
    elif name == "ui_update_rollback":
        return _run_cli("rollback", arguments.get("update_id", ""))
    elif name == "ui_update_dashboard":
        return _run_cli("dashboard")
    elif name == "ui_update_backups":
        return _run_cli("backups")
    else:
        return {"success": False, "stdout": "", "stderr": f"unknown tool: {name}", "exit_code": -1}


# --- Hermes plugin interface ------------------------------------------------

def initialize() -> Dict[str, Any]:
    """Called by Hermes when the plugin is loaded."""
    return {
        "name": "ui-update-engine",
        "version": "1.0.0",
        "tools": [t["name"] for t in TOOLS],
        "ready": True,
    }


def execute(tool_name: str, **kwargs) -> str:
    """Execute a tool and return a human-readable result string."""
    result = call_tool(tool_name, kwargs)
    if result["success"]:
        return result["stdout"] or "OK"
    return f"ERROR: {result['stderr'] or result['stdout']}"
