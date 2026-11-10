"""Application analysis: build an architecture map of a target project.

Read-only. Never modifies the target. Results are cached in a project profile
and invalidated when the manifest hash changes.
"""
import hashlib
import json
import re
from pathlib import Path
from typing import Dict, List, Optional, Tuple

from . import config, security, store
from .adapters import detect_adapter
from .models import Project, Surface


def manifest_hash(root: Path) -> str:
    """Hash of project structure + key file contents, for cache invalidation."""
    root = Path(root)
    h = hashlib.sha256()
    # Include file listing (relative paths + sizes) so renames/deletes invalidate.
    for p in sorted(root.rglob("*")):
        if not p.is_file() or security.is_secret_path(p):
            continue
        try:
            rel = p.relative_to(root).as_posix()
            h.update(rel.encode())
            h.update(str(p.stat().st_size).encode())
        except (OSError, ValueError):
            continue
    return h.hexdigest()[:16]


def analyse_project(root: Path, name: str = "") -> Tuple[Project, Dict]:
    """Detect adapter, analyse architecture, cache profile. Read-only.

    Reuses an existing profile for the same root instead of creating a
    duplicate — the project_id must remain stable across analyses.
    """
    root = Path(root).resolve()
    if not root.is_dir():
        raise ValueError(f"not a directory: {root}")

    adapter, confidence = detect_adapter(root)
    if not adapter:
        raise ValueError(f"no adapter detected for {root}")

    arch = adapter.analyse(root)
    mhash = manifest_hash(root)

    # Reuse existing profile to keep project_id stable.
    existing = store.find_project_by_root(root)
    if existing:
        project_id = existing.project_id
        registered = existing.registered_at
    else:
        project_id = store.new_id("proj", name or root.name)
        registered = store.now_iso()

    proj = Project(
        project_id=project_id,
        name=name or root.name,
        root=str(root),
        adapter=adapter.name,
        framework=arch.get("kind", ""),
        language=_detect_language(arch),
        build_system=_detect_build_system(arch),
        package_manager=_detect_package_manager(root),
        entry_points=_detect_entry_points(root, arch),
        validation_commands=[c.to_dict() for c in adapter.validation_commands(root, arch)],
        architecture=arch,
        design_surfaces=adapter.design_targets(root, arch),
        artifact_paths=adapter.artifact_paths(root, arch),
        conventions=_detect_conventions(root, arch),
        manifest_hash=mhash,
        registered_at=registered,
        analysed_at=store.now_iso(),
    )
    store.save_project(proj)
    return proj, arch


def _detect_language(arch: Dict) -> str:
    if arch.get("has_typescript"):
        return "typescript"
    if arch.get("kind") == "react_vite":
        return "typescript"
    if arch.get("kind") == "static_design":
        return "javascript"
    return "unknown"


def _detect_build_system(arch: Dict) -> str:
    if arch.get("kind") == "react_vite":
        return "vite"
    return "none"


def _detect_package_manager(root: Path) -> str:
    if (root / "package-lock.json").exists():
        return "npm"
    if (root / "pnpm-lock.yaml").exists():
        return "pnpm"
    if (root / "yarn.lock").exists():
        return "yarn"
    return "unknown"


def _detect_entry_points(root: Path, arch: Dict) -> List[str]:
    entries = []
    fe = arch.get("frontend_dir", "frontend")
    for cand in ("index.html", "main.tsx", "main.ts", "App.tsx", "App.ts"):
        p = root / fe / cand
        if p.exists():
            entries.append(p.relative_to(root).as_posix())
    return entries


def _detect_conventions(root: Path, arch: Dict) -> Dict:
    """Detect styling conventions, state management, routing."""
    conv = {}
    fe = arch.get("frontend_dir", "frontend")

    # Tailwind?
    for cfg in ("tailwind.config.js", "tailwind.config.ts"):
        if (root / fe / cfg).exists():
            conv["styling"] = "tailwind"
            break
    else:
        # Check for CSS modules or styled-components
        src = root / fe / "src"
        if src.is_dir():
            for p in src.rglob("*.module.css"):
                conv["styling"] = "css-modules"
                break
            for p in src.rglob("*.tsx"):
                txt = security.safe_read_text(p, 50_000)
                if "styled-components" in txt or "@emotion" in txt:
                    conv["styling"] = "styled-components"
                    break

    # State management
    stores = arch.get("stores", [])
    if stores:
        conv["state_management"] = "custom-stores"
        conv["store_files"] = stores

    # Routing
    src = root / fe / "src"
    if src.is_dir():
        for p in src.rglob("*.tsx"):
            txt = security.safe_read_text(p, 50_000)
            if "react-router" in txt or "createBrowserRouter" in txt:
                conv["routing"] = "react-router"
                break

    return conv


def profile_is_stale(project: Project) -> bool:
    """True if the project's manifest hash no longer matches the profile."""
    current = manifest_hash(Path(project.root))
    return current != project.manifest_hash


def get_or_create_profile(root: Path, name: str = "") -> Tuple[Project, Dict]:
    """Return cached profile if fresh, else re-analyse."""
    root = Path(root).resolve()
    existing = store.find_project_by_root(root)
    if existing and not profile_is_stale(existing):
        return existing, existing.architecture
    return analyse_project(root, name)
