#!/usr/bin/env python3
"""
Adobe After Effects 2026 Plugin, Preset (.ffx) & GPU Shader (.csod) Scanner + Installer.

Discovers real installed Adobe & third-party `.aex` plugins, `.ffx` Animation Presets,
and `.csod` GPU shaders on disk, maps each item to its Cosmic Nix real-time execution engine
(WebGL2 GPU Shader, RTX Neural AI, or AE 2026 Multi-Frame Rendering), and persists the user's
Installed Plugins library in `backend/installed_plugins.json`.
"""
from __future__ import annotations

import hashlib
import json
import os
from pathlib import Path
from typing import Any, Dict, List, Optional

DEFAULT_AE_SUPPORT = Path(os.environ.get("AE_SUPPORT_DIR", r"E:\Adobe Apps\Adobe After Effects 2026\Support Files"))
STATE_FILE = Path(__file__).resolve().parent / "installed_plugins.json"

_CACHE: Optional[Dict[str, Any]] = None


def _slug_id(kind: str, rel_or_path: str) -> str:
    h = hashlib.sha1(f"{kind}:{rel_or_path.lower()}".encode("utf-8", errors="ignore")).hexdigest()[:12]
    return f"{kind}_{h}"


def _clean_display_name(stem: str) -> str:
    name = stem.replace("_", " ").strip()
    if name.startswith("ADBE "):
        name = name[5:]
    # Humanize common third-party / AE filenames
    replacements = {
        "DeepGlow2": "Deep Glow 2",
        "AutoFill2": "AutoFill 2",
        "GaussianSplatting": "Gaussian Splatting",
        "AE Glass": "AE Glass",
        "FlexGlow": "Flex Glow",
        "FlexSwitcher": "Flex Switcher",
        "LinkupPro": "Linkup Pro",
        "PlyImporter": "PLY Importer",
        "Fast Box Blur": "Fast Box Blur",
        "ApplyColorLUT": "Apply Color LUT",
        "Alpha Levels": "Alpha Levels",
        "3DGlasses": "3D Glasses",
        "AddGrain": "Add Grain",
    }
    return replacements.get(name, name)


def _infer_category_and_engine(stem: str, rel_parts: tuple[str, ...], kind: str) -> Dict[str, Any]:
    lower = f"{stem} {' '.join(rel_parts)}".lower()
    folder_cat = rel_parts[0] if len(rel_parts) > 1 else ("Plugins" if kind == "aex" else "Presets")
    if folder_cat.lower() in ("effects", "(adobepsl)", "extensions", "extras"):
        folder_cat = rel_parts[1] if len(rel_parts) > 2 else "Core AE Effects"

    vendor = "Adobe After Effects"
    if "videocopilot" in lower or "optical" in lower or "saber" in lower or "element" in lower:
        vendor = "VideoCopilot"
    elif "topaz" in lower:
        vendor = "Topaz Labs"
    elif "cineware" in lower or "maxon" in lower:
        vendor = "Maxon"
    elif any(k in lower for k in ("deepglow", "shadow studio", "autofill", "plugin everything")):
        vendor = "Plugin Everything"

    # Execution mapping in Cosmic Nix live preview
    engine = "ae-mfr"
    gpu_accelerated = kind == "csod"
    category = folder_cat

    if any(k in lower for k in ("keylight", "ultra", "key", "matte", "extract", "unmult", "despill", "spill")):
        category = "Keying"
        engine = "webgl2"
        gpu_accelerated = True
    elif any(k in lower for k in ("roto", "isolate", "topaz", "ml", "depth", "segment", "gaussian")):
        if "blur" not in lower:
            category = "AI & Matte"
            engine = "ai-neural"
            gpu_accelerated = True
        else:
            category = "Blur & Sharpen"
            engine = "webgl2"
            gpu_accelerated = True
    elif any(k in lower for k in ("blur", "sharpen", "unsharp")):
        category = "Blur & Sharpen"
        engine = "webgl2"
        gpu_accelerated = True
    elif any(k in lower for k in ("glow", "shadow", "vignette", "mosaic", "pixel", "edges", "glitch", "chromatic", "grain", "noise", "posterize", "threshold")):
        category = "Stylize"
        engine = "webgl2"
        gpu_accelerated = True
    elif any(k in lower for k in ("lumetri", "exposure", "level", "curve", "hue", "sat", "tint", "tritone", "brightness", "contrast", "color", "lut", "invert")):
        category = "Color Correction"
        engine = "webgl2"
        gpu_accelerated = True
    elif any(k in lower for k in ("wave", "bulge", "spherize", "warp", "distort", "twirl", "ripple", "lens")):
        category = "Distort"
        engine = "webgl2"
        gpu_accelerated = True
    elif kind == "ffx":
        category = rel_parts[0] if len(rel_parts) > 1 else "Animation Presets"
        engine = "webgl2"
        gpu_accelerated = True

    match_name = f"ADBE {stem}"
    if "keylight" in lower:
        match_name = "Keylight 906"
    elif "lumetri" in lower:
        match_name = "ADBE Lumetri"
    elif "gaussian blur" in lower:
        match_name = "ADBE Gaussian Blur 2"
    elif "glow" in lower:
        match_name = "ADBE Glo2"

    return {
        "category": category,
        "vendor": vendor,
        "cosmicEngine": engine,
        "gpuAccelerated": gpu_accelerated,
        "matchName": match_name,
    }


def _load_installed_ids() -> Dict[str, Dict[str, Any]]:
    if not STATE_FILE.is_file():
        return {}
    try:
        raw = json.loads(STATE_FILE.read_text(encoding="utf-8"))
        if isinstance(raw, dict):
            return raw.get("installed", {}) if "installed" in raw else raw
    except Exception:
        pass
    return {}


def _save_installed_map(installed: Dict[str, Dict[str, Any]]) -> None:
    STATE_FILE.write_text(
        json.dumps({"installed": installed}, indent=2, ensure_ascii=False),
        encoding="utf-8",
    )


def scan_ae_plugins(ae_root: Optional[str] = None, force: bool = False) -> Dict[str, Any]:
    global _CACHE
    root = Path(ae_root) if ae_root else DEFAULT_AE_SUPPORT
    if _CACHE is not None and not force and ae_root is None:
        installed_map = _load_installed_ids()
        for item in _CACHE["plugins"]:
            item["installed"] = item["id"] in installed_map
        _CACHE["counts"]["installed"] = len(installed_map)
        return _CACHE

    installed_map = _load_installed_ids()
    plugins: List[Dict[str, Any]] = []
    seen_ids = set()

    counts = {"aex": 0, "ffx": 0, "csod": 0, "total": 0, "installed": len(installed_map)}
    scan_specs = [
        ("aex", root / "Plug-ins", "*.aex"),
        ("ffx", root / "Presets", "*.ffx"),
        ("csod", root / "PTX", "*.csod"),
        ("csod", root / "HLSL", "*.csod"),
    ]

    for kind, base_dir, pattern in scan_specs:
        if not base_dir.is_dir():
            continue
        for fpath in sorted(base_dir.rglob(pattern)):
            try:
                rel = fpath.relative_to(base_dir)
                stat = fpath.stat()
            except OSError:
                continue
            pid = _slug_id(kind, str(rel))
            if pid in seen_ids:
                continue
            seen_ids.add(pid)
            meta = _infer_category_and_engine(fpath.stem, rel.parts, kind)
            item = {
                "id": pid,
                "name": _clean_display_name(fpath.stem),
                "filename": fpath.name,
                "kind": kind,
                "path": str(fpath),
                "relativePath": str(rel).replace("\\", "/"),
                "sizeKB": round(stat.st_size / 1024.0, 1),
                "installed": pid in installed_map,
                **meta,
            }
            plugins.append(item)
            counts[kind] = counts.get(kind, 0) + 1

    # Include any custom-imported plugins not already under default AE root
    for pid, custom in installed_map.items():
        if pid not in seen_ids:
            entry = dict(custom)
            entry["installed"] = True
            plugins.append(entry)
            seen_ids.add(pid)

    counts["total"] = len(plugins)
    categories = sorted({p["category"] for p in plugins})
    result = {
        "status": "success",
        "aeRoot": str(root),
        "aeExists": root.is_dir(),
        "counts": counts,
        "categories": categories,
        "plugins": plugins,
    }
    if ae_root is None:
        _CACHE = result
    return result


def get_installed_plugins() -> List[Dict[str, Any]]:
    installed_map = _load_installed_ids()
    # Preserve insertion order; enrich with live scan if missing fields
    return [dict(v, installed=True) for v in installed_map.values()]


def install_plugins_by_ids(plugin_ids: List[str], ae_root: Optional[str] = None) -> Dict[str, Any]:
    catalog = scan_ae_plugins(ae_root=ae_root, force=False)
    by_id = {p["id"]: p for p in catalog["plugins"]}
    installed_map = _load_installed_ids()
    newly_added = []
    for pid in plugin_ids:
        item = by_id.get(pid)
        if item:
            copy = dict(item)
            copy["installed"] = True
            installed_map[pid] = copy
            item["installed"] = True
            newly_added.append(copy)
    _save_installed_map(installed_map)
    catalog["counts"]["installed"] = len(installed_map)
    return {"installed": list(installed_map.values()), "added": newly_added, "counts": catalog["counts"]}


def uninstall_plugin_by_id(plugin_id: str) -> Dict[str, Any]:
    installed_map = _load_installed_ids()
    removed = installed_map.pop(plugin_id, None)
    _save_installed_map(installed_map)
    if _CACHE is not None:
        for item in _CACHE["plugins"]:
            if item["id"] == plugin_id:
                item["installed"] = False
        _CACHE["counts"]["installed"] = len(installed_map)
    return {"removed": removed is not None, "installed": list(installed_map.values())}


def import_custom_plugin_path(raw_path: str) -> Dict[str, Any]:
    target = Path(raw_path.strip().strip('"'))
    if not target.exists():
        raise FileNotFoundError(f"Path not found: {target}")

    files: List[Path] = []
    if target.is_file():
        ext = target.suffix.lower()
        if ext not in (".aex", ".ffx", ".csod"):
            raise ValueError(f"Unsupported plugin extension '{ext}'. Expected .aex, .ffx, or .csod")
        files.append(target)
    else:
        for ext in ("*.aex", "*.ffx", "*.csod"):
            files.extend(sorted(target.rglob(ext))[:200])

    installed_map = _load_installed_ids()
    imported: List[Dict[str, Any]] = []
    for fpath in files:
        kind = fpath.suffix.lower().lstrip(".")
        pid = _slug_id(kind, str(fpath))
        meta = _infer_category_and_engine(fpath.stem, (fpath.parent.name, fpath.name), kind)
        entry = {
            "id": pid,
            "name": _clean_display_name(fpath.stem),
            "filename": fpath.name,
            "kind": kind,
            "path": str(fpath),
            "relativePath": fpath.name,
            "sizeKB": round(fpath.stat().st_size / 1024.0, 1),
            "installed": True,
            "customImported": True,
            **meta,
        }
        installed_map[pid] = entry
        imported.append(entry)

    _save_installed_map(installed_map)
    if _CACHE is not None:
        scan_ae_plugins(force=True)
    return {"imported": imported, "count": len(imported), "installed": list(installed_map.values())}
