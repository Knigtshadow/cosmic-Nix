"""Validation engine: static, build, functional, and visual checks.

Never declares success based solely on a successful build.
"""
import re
import subprocess
import tempfile
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from . import config, security, store
from .models import Plan, Project, ValidationResult


def run_static_validation(root: Path, arch: Dict) -> List[ValidationResult]:
    """Run static checks: syntax, imports, references."""
    results = []
    root = Path(root)

    # Check all Python files parse.
    for p in root.rglob("*.py"):
        if security.is_secret_path(p):
            continue
        try:
            import ast
            ast.parse(p.read_text(encoding="utf-8", errors="replace"))
        except SyntaxError as e:
            results.append(ValidationResult(
                name=f"python-syntax:{p.relative_to(root).as_posix()}",
                kind="static", passed=False,
                detail=f"SyntaxError: {e}",
            ))

    # Check all JSON files parse.
    for p in root.rglob("*.json"):
        if security.is_secret_path(p):
            continue
        try:
            import json
            json.loads(p.read_text(encoding="utf-8", errors="replace"))
        except json.JSONDecodeError as e:
            results.append(ValidationResult(
                name=f"json-syntax:{p.relative_to(root).as_posix()}",
                kind="static", passed=False,
                detail=f"JSONDecodeError: {e}",
            ))

    # Check HTML files for broken local references.
    for p in root.rglob("*.html"):
        if security.is_secret_path(p):
            continue
        txt = security.safe_read_text(p, config.MAX_FILE_BYTES)
        if not txt:
            continue
        refs = re.findall(r'(?:src|href)="(/[^"]+)"', txt)
        for ref in refs:
            # Check if the referenced file exists relative to the HTML file.
            target = p.parent / ref.lstrip("/")
            if not target.exists():
                # Try relative to project root.
                target = root / ref.lstrip("/")
            if not target.exists():
                results.append(ValidationResult(
                    name=f"broken-ref:{p.relative_to(root).as_posix()}",
                    kind="static", passed=False,
                    detail=f"broken reference: {ref}",
                ))

    if not results:
        results.append(ValidationResult(
            name="static-all", kind="static", passed=True,
            detail="all static checks passed",
        ))
    return results


def run_build_validation(project: Project, arch: Dict) -> List[ValidationResult]:
    """Run the project's actual build system."""
    results = []
    root = Path(project.root)

    for cmd_dict in project.validation_commands:
        name = cmd_dict.get("name", "unknown")
        argv = cmd_dict.get("argv", [])
        cwd = cmd_dict.get("cwd", str(root))
        timeout = cmd_dict.get("timeout", 600)
        required = cmd_dict.get("required", True)
        kind = cmd_dict.get("kind", "build")

        if not argv:
            continue

        try:
            proc = subprocess.run(
                argv, cwd=cwd, capture_output=True, text=True,
                timeout=timeout, errors="replace",
            )
            passed = proc.returncode == 0
            output = (proc.stdout + proc.stderr)[-2000:]
            results.append(ValidationResult(
                name=name, kind=kind, passed=passed,
                detail=f"exit {proc.returncode}",
                output=security.redact(output),
            ))
        except subprocess.TimeoutExpired:
            results.append(ValidationResult(
                name=name, kind=kind, passed=False,
                detail=f"timeout after {timeout}s",
            ))
        except FileNotFoundError:
            results.append(ValidationResult(
                name=name, kind=kind, passed=False,
                detail=f"command not found: {argv[0]}",
                skipped=not required,
            ))

    return results


def run_functional_validation(root: Path, arch: Dict) -> List[ValidationResult]:
    """Run functional checks: API endpoints, page rendering."""
    results = []
    root = Path(root)

    # Check if the Flask server is running and responds.
    import urllib.request
    import urllib.error

    # Try common ports.
    for port in (5000, 5001, 8000, 8080):
        try:
            url = f"http://localhost:{port}/"
            req = urllib.request.Request(url, method="HEAD")
            resp = urllib.request.urlopen(req, timeout=5)
            results.append(ValidationResult(
                name=f"server-response:{port}",
                kind="functional", passed=True,
                detail=f"HTTP {resp.status}",
            ))
            break
        except (urllib.error.URLError, OSError):
            continue
    else:
        results.append(ValidationResult(
            name="server-response",
            kind="functional", passed=False,
            detail="no server responding on common ports",
        ))

    return results


def run_visual_validation(root: Path, arch: Dict) -> List[ValidationResult]:
    """Run visual checks using headless browser if available."""
    results = []
    root = Path(root)

    # Check for Edge headless.
    edge = Path(r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe")
    if not edge.exists():
        results.append(ValidationResult(
            name="visual-render",
            kind="visual", passed=True,
            detail="Edge not available — visual check skipped",
            skipped=True,
        ))
        return results

    # Try to render the main page.
    import tempfile
    with tempfile.TemporaryDirectory() as td:
        profile = Path(td) / "profile"
        try:
            proc = subprocess.run(
                [str(edge), "--headless=new", "--disable-gpu", "--no-sandbox",
                 f"--user-data-dir={profile}",
                 "--host-resolver-rules=MAP * ~NOTFOUND, EXCLUDE localhost",
                 "--virtual-time-budget=15000", "--dump-dom",
                 "http://localhost:5000/"],
                capture_output=True, text=True, timeout=120, errors="replace",
            )
            dom = proc.stdout or ""
            if len(dom) > 1000:
                results.append(ValidationResult(
                    name="visual-render",
                    kind="visual", passed=True,
                    detail=f"rendered {len(dom):,} chars",
                ))
            else:
                results.append(ValidationResult(
                    name="visual-render",
                    kind="visual", passed=False,
                    detail=f"DOM too small: {len(dom)} chars",
                ))
        except subprocess.TimeoutExpired:
            results.append(ValidationResult(
                name="visual-render",
                kind="visual", passed=False,
                detail="timeout",
            ))
        except Exception as e:
            results.append(ValidationResult(
                name="visual-render",
                kind="visual", passed=False,
                detail=f"error: {e}",
            ))

    return results


def validate_all(
    project: Project,
    arch: Dict,
    plan: Optional[Plan] = None,
) -> List[ValidationResult]:
    """Run all validation layers."""
    root = Path(project.root)
    results = []

    results.extend(run_static_validation(root, arch))
    results.extend(run_build_validation(project, arch))
    results.extend(run_functional_validation(root, arch))
    results.extend(run_visual_validation(root, arch))

    return results


def validation_summary(results: List[ValidationResult]) -> str:
    """Human-readable validation summary."""
    lines = []
    passed = sum(1 for r in results if r.passed)
    failed = sum(1 for r in results if not r.passed and not r.skipped)
    skipped = sum(1 for r in results if r.skipped)

    lines.append(f"Validation: {passed} passed, {failed} failed, {skipped} skipped")
    lines.append("")
    for r in results:
        mark = "PASS" if r.passed else ("SKIP" if r.skipped else "FAIL")
        lines.append(f"  [{mark}] {r.kind:<12} {r.name:<40} {r.detail}")
        if not r.passed and r.output:
            for line in r.output.splitlines()[-5:]:
                lines.append(f"         {line[:120]}")
    return chr(10).join(lines)
