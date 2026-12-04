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
import shutil
import tempfile
import xml.etree.ElementTree as ET
import zipfile
from pathlib import Path
from typing import Any, Dict, List, Optional

DEFAULT_AE_SUPPORT = Path(os.environ.get("AE_SUPPORT_DIR", r"E:\Adobe Apps\Adobe After Effects 2026\Support Files"))
MEDIACORE_DIR = Path(os.environ.get("AE_MEDIACORE_DIR", r"C:\Program Files\Adobe\Common\Plug-ins\7.0\MediaCore"))
CEP_EXTENSION_DIRS = [
    Path(os.environ.get("APPDATA", "")) / "Adobe" / "CEP" / "extensions",
    Path(r"C:\Program Files\Common Files\Adobe\CEP\extensions"),
    Path(r"C:\Program Files (x86)\Common Files\Adobe\CEP\extensions"),
]
_COSMIC_ROOT = os.environ.get("COSMIC_ROOT", "").strip()
STATE_FILE = (
    (Path(_COSMIC_ROOT) / "installed_plugins.json")
    if _COSMIC_ROOT
    else (Path(__file__).resolve().parent / "installed_plugins.json")
)

_CACHE: Optional[Dict[str, Any]] = None


def _slug_id(kind: str, rel_or_path: str) -> str:
    h = hashlib.sha1(f"{kind}:{rel_or_path.lower()}".encode("utf-8", errors="ignore")).hexdigest()[:12]
    return f"{kind}_{h}"


def _path_key(raw: Any) -> str:
    try:
        return str(Path(str(raw)).resolve()).lower()
    except OSError:
        return str(raw).lower()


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
    # Drop Cosmic Nix container folders so categories stay meaningful.
    rel_parts = tuple(
        p for p in rel_parts if p.lower() != "cosmic nix" and not p.startswith("zxp_")
    )
    lower = f"{stem} {' '.join(rel_parts)}".lower()
    folder_cat = rel_parts[0] if len(rel_parts) > 1 else ("Plugins" if kind == "aex" else "Presets")
    if folder_cat.lower() in ("effects", "(adobepsl)", "extensions", "extras"):
        folder_cat = rel_parts[1] if len(rel_parts) > 2 else "Core AE Effects"
    if folder_cat.lower() in ("presets", "ptx", "hlsl"):
        folder_cat = "Animation Presets" if kind == "ffx" else "GPU Shaders"

    vendor = "Adobe After Effects"
    if "flex" in lower:
        vendor = "Flex Studio"
    elif "videocopilot" in lower or "optical" in lower or "saber" in lower or "element" in lower:
        vendor = "VideoCopilot"
    elif "topaz" in lower:
        vendor = "Topaz Labs"
    elif "cineware" in lower or "maxon" in lower:
        vendor = "Maxon"
    elif "aejuice" in lower:
        vendor = "AEJuice"
    elif "misterhorse" in lower or "animationcomposer" in lower:
        vendor = "Mister Horse"
    elif any(k in lower for k in ("deepglow", "shadow studio", "autofill", "plugin everything")):
        vendor = "Plugin Everything"

    # Execution mapping in Cosmic Nix live preview
    engine = "ae-mfr"
    gpu_accelerated = kind == "csod"
    category = folder_cat
    nix_effect_id: Optional[str] = None

    if "liquidglass" in lower or "liquid glass" in lower or "ae glass" in lower:
        category = "Stylize"
        engine = "nix-helper"
        gpu_accelerated = True
        nix_effect_id = "nix.flex.liquidglass"
    elif "flexglow" in lower or "deepglow" in lower or "deep glow" in lower:
        category = "Stylize"
        engine = "nix-helper"
        gpu_accelerated = True
        nix_effect_id = "nix.flex.glow"
    elif "shadow studio" in lower:
        category = "Perspective"
        engine = "nix-helper"
        gpu_accelerated = True
        nix_effect_id = "nix.ae.shadowstudio"
    elif any(k in lower for k in ("keylight", "ultra", "key", "matte", "extract", "unmult", "despill", "spill")):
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
        category = folder_cat
        engine = "webgl2"
        gpu_accelerated = True
    elif kind == "cep":
        category = "CEP Extensions"
        engine = "ae-cep"
    elif kind in ("jsx", "jsxbin"):
        category = "Scripts"
        engine = "nix-script" if kind == "jsx" else "ae-jsxbin"

    match_name = f"ADBE {stem}"
    if "keylight" in lower:
        match_name = "Keylight 906"
    elif "lumetri" in lower:
        match_name = "ADBE Lumetri"
    elif "gaussian blur" in lower:
        match_name = "ADBE Gaussian Blur 2"
    elif "glow" in lower and "flex" not in lower and "deep" not in lower:
        match_name = "ADBE Glo2"

    return {
        "category": category,
        "vendor": vendor,
        "cosmicEngine": engine,
        "gpuAccelerated": gpu_accelerated,
        "matchName": match_name,
        "nixEffectId": nix_effect_id,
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


# ══════════════════════════════════════════════════════════════════════════════
# ZXP PACKAGE INSTALLER (signed ZIP packages built for After Effects)
# ══════════════════════════════════════════════════════════════════════════════

_ALLOWED_INSTALL_ROOTS = (
    DEFAULT_AE_SUPPORT,
    MEDIACORE_DIR,
    *CEP_EXTENSION_DIRS,
)


def _is_within(target: Path, root: Path) -> bool:
    try:
        target.resolve().relative_to(root.resolve())
        return True
    except (ValueError, OSError):
        return False


def _safe_extract_zip(zf: zipfile.ZipFile, dest: Path) -> None:
    """Extract a ZIP without allowing absolute paths or `..` traversal."""
    dest = dest.resolve()
    for info in zf.infolist():
        name = info.filename.replace("\\", "/")
        parts = [p for p in name.split("/") if p not in ("", ".")]
        if name.startswith("/") or any(p == ".." for p in parts) or (len(name) > 1 and name[1] == ":"):
            raise ValueError(f"Unsafe path inside ZXP package: {info.filename}")
        target = (dest / name).resolve()
        if not _is_within(target, dest):
            raise ValueError(f"Unsafe path inside ZXP package: {info.filename}")
    zf.extractall(dest)


def _zxp_plugin_destination(ext: str, root: Path) -> Path:
    if ext == ".aex":
        base = root / "Plug-ins"
        return base if base.is_dir() else root / "Plug-ins" / "Cosmic Nix"
    if ext == ".ffx":
        return root / "Presets" / "Cosmic Nix"
    if ext == ".csod":
        return root / "PTX" / "Cosmic Nix"
    if ext in (".jsx", ".jsxbin"):
        return root / "Scripts" / "Cosmic Nix"
    return root / "Plug-ins" / "Cosmic Nix"


def _managed_roots() -> List[Path]:
    roots = [r for r in _ALLOWED_INSTALL_ROOTS if r]
    return roots


def _remove_managed_path(raw_path: str) -> bool:
    """Delete an installed item, but only when it lives under a known Adobe root."""
    target = Path(raw_path)
    if not any(_is_within(target, root) for root in _managed_roots()):
        return False
    try:
        if target.is_dir() and not target.is_symlink():
            shutil.rmtree(target, ignore_errors=False)
        elif target.exists():
            target.unlink()
        else:
            return False
    except OSError:
        return False
    # Prune now-empty parent folders, stopping at the first non-empty one.
    parent = target.parent
    for _ in range(4):
        try:
            if parent.is_dir() and not any(parent.iterdir()):
                parent.rmdir()
                parent = parent.parent
            else:
                break
        except OSError:
            break
    return True


def install_zxp_package(
    raw_path: str, ae_root: Optional[str] = None, display_name: Optional[str] = None
) -> Dict[str, Any]:
    """Install a `.zxp` (ZXP/ZXP signature = ZIP) package built for After Effects.

    A single ZXP can carry any mix of `.aex` plugins, `.ffx` presets, `.csod`
    shaders, `.jsx` scripts and CEP extension bundles. Each asset is copied to
    the location After Effects loads it from, then registered in
    `installed_plugins.json` so it appears in the Cosmic Nix plugin manager and
    can be uninstalled cleanly.
    """
    target = Path(raw_path.strip().strip('"'))
    if not target.is_file():
        raise FileNotFoundError(f"ZXP package not found: {target}")
    if target.suffix.lower() != ".zxp":
        raise ValueError(f"Unsupported package extension '{target.suffix}'. Expected .zxp")
    if not zipfile.is_zipfile(target):
        raise ValueError(f"'{target.name}' is not a valid ZXP/ZIP package")

    root = Path(ae_root) if ae_root else DEFAULT_AE_SUPPORT
    pkg_id = _slug_id("zxp", f"{target.resolve()}|{target.stat().st_size}|{int(target.stat().st_mtime)}")
    pkg_name = _clean_display_name(display_name.strip()) if display_name and display_name.strip() else _clean_display_name(target.stem)

    staging = Path(tempfile.mkdtemp(prefix=f"cx_zxp_{pkg_id}_"))

    try:
        with zipfile.ZipFile(target, "r") as zf:
            _safe_extract_zip(zf, staging)
    except zipfile.BadZipFile as exc:
        shutil.rmtree(staging, ignore_errors=True)
        raise ValueError(f"Could not read ZXP package: {exc}") from exc

    installed_map = _load_installed_ids()
    imported: List[Dict[str, Any]] = []
    managed_paths: List[str] = []

    def register(path: Path, kind: str, display: Optional[str] = None) -> None:
        pid = _slug_id(kind, f"{path}|{pkg_id}")
        meta = _infer_category_and_engine(display or path.stem, (), kind)
        entry = {
            "id": pid,
            "name": display or _clean_display_name(path.stem),
            "filename": path.name,
            "kind": kind,
            "path": str(path),
            "relativePath": path.name,
            "sizeKB": round(path.stat().st_size / 1024.0, 1) if path.is_file() else 0.0,
            "installed": True,
            "customImported": True,
            "zxpPackage": pkg_id,
            "zxpPackageName": pkg_name,
            "sourcePackage": str(target),
            **meta,
        }
        installed_map[pid] = entry
        imported.append(entry)

    try:
        # ── CEP extension bundles: copy the whole bundle to the user CEP folder ──
        cep_dest_root = CEP_EXTENSION_DIRS[0]
        for manifest in sorted(staging.rglob("manifest.xml")):
            if manifest.parent.name.lower() != "csxs":
                continue
            bundle_dir = manifest.parent.parent
            if bundle_dir == staging:
                continue
            try:
                bundle_name = ET.parse(str(manifest)).getroot().attrib.get(
                    "ExtensionBundleId", bundle_dir.name
                )
            except Exception:
                bundle_name = bundle_dir.name
            dest = cep_dest_root / (bundle_dir.name or bundle_name)
            if dest.exists():
                dest = cep_dest_root / f"{bundle_dir.name}-CosmicNix"
            cep_dest_root.mkdir(parents=True, exist_ok=True)
            shutil.copytree(bundle_dir, dest, dirs_exist_ok=True)
            managed_paths.append(str(dest))
            register(dest, "cep", display=bundle_name or bundle_dir.name)

        # ── Raw plugin / preset / script / shader files ──
        for ext, kind in (
            (".aex", "aex"),
            (".ffx", "ffx"),
            (".csod", "csod"),
            (".jsx", "jsx"),
            (".jsxbin", "jsxbin"),
        ):
            for src in sorted(staging.rglob(f"*{ext}")):
                if not src.is_file():
                    continue
                try:
                    rel_parent = src.parent.relative_to(staging)
                except ValueError:
                    rel_parent = Path("")
                dest_dir = _zxp_plugin_destination(ext, root) / pkg_id / rel_parent
                dest_dir.mkdir(parents=True, exist_ok=True)
                dest = dest_dir / src.name
                shutil.copy2(src, dest)
                managed_paths.append(str(dest))
                register(dest, kind)

        if not imported:
            raise ValueError(
                "No installable After Effects assets (.aex/.ffx/.csod/.jsx/.jsxbin/CEP) "
                f"were found inside {target.name}"
            )

        # Package-level row so the ZXP shows up as a single unit in the manager UI.
        installed_map[pkg_id] = {
            "id": pkg_id,
            "name": pkg_name,
            "filename": target.name,
            "kind": "zxp",
            "path": str(target),
            "relativePath": target.name,
            "sizeKB": round(target.stat().st_size / 1024.0, 1),
            "installed": True,
            "customImported": True,
            "zxpPackage": pkg_id,
            "zxpPackageName": pkg_name,
            "category": "ZXP Packages",
            "vendor": "ZXP Package",
            "cosmicEngine": "ae-mfr",
            "gpuAccelerated": False,
            "matchName": "",
            "managedPaths": managed_paths,
            "assetCount": len(imported),
        }
    finally:
        shutil.rmtree(staging, ignore_errors=True)

    _save_installed_map(installed_map)
    if _CACHE is not None:
        scan_ae_plugins(ae_root=ae_root, force=True)

    return {
        "packageId": pkg_id,
        "package": pkg_name,
        "path": str(target),
        "imported": imported,
        "count": len(imported),
        "installed": list(installed_map.values()),
    }


def scan_ae_plugins(ae_root: Optional[str] = None, force: bool = False) -> Dict[str, Any]:
    global _CACHE
    root = Path(ae_root) if ae_root else DEFAULT_AE_SUPPORT

    # Flex Product Manager installs panels and effects on disk; pull in anything
    # new before the catalog is built so it appears without a manual import.
    try:
        import flex_integration
        flex_integration.sync_flex_products()
    except Exception:
        pass

    if _CACHE is not None and not force and ae_root is None:
        installed_map = _load_installed_ids()
        for item in _CACHE["plugins"]:
            item["installed"] = item["id"] in installed_map
        _CACHE["counts"]["installed"] = len(installed_map)
        return _CACHE

    installed_map = _load_installed_ids()
    plugins: List[Dict[str, Any]] = []
    seen_ids = set()
    # Paths already tracked as installed (incl. ZXP-deployed files) must not be
    # listed twice: the registry entry appended below is the canonical row.
    registered_paths = {
        _path_key(v["path"])
        for v in installed_map.values()
        if isinstance(v, dict) and v.get("path")
    }

    counts = {"aex": 0, "ffx": 0, "csod": 0, "cep": 0, "jsx": 0, "jsxbin": 0, "zxp": 0, "total": 0, "installed": len(installed_map)}
    scan_specs = [
        ("aex", root / "Plug-ins", "*.aex"),
        ("ffx", root / "Plug-ins", "*.ffx"),
        ("ffx", root / "Presets", "*.ffx"),
        ("csod", root / "PTX", "*.csod"),
        ("csod", root / "HLSL", "*.csod"),
        ("aex", MEDIACORE_DIR, "*.aex"),
        ("ffx", MEDIACORE_DIR, "*.ffx"),
        ("jsx", root / "Scripts", "*.jsx"),
        ("jsxbin", root / "Scripts", "*.jsxbin"),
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
            if _path_key(fpath) in registered_paths:
                continue
            pid = _slug_id(kind, str(fpath))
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
            if kind == "jsx":
                item["nixCompatible"] = True
            elif kind == "jsxbin":
                item["nixCompatible"] = False
                item["aeOnly"] = True
            plugins.append(item)
            counts[kind] = counts.get(kind, 0) + 1

    # Scan Adobe CEP extensions (e.g., Flex GUI Pro) + any bundled .ffx presets
    for cep_root in CEP_EXTENSION_DIRS:
        if not cep_root.is_dir():
            continue
        for ext_dir in sorted(cep_root.iterdir()):
            if not ext_dir.is_dir():
                continue
            if _path_key(ext_dir) in registered_paths:
                continue
            manifest_path = ext_dir / "CSXS" / "manifest.xml"
            bundle_id = ext_dir.name
            bundle_name = ext_dir.name
            version = ""
            if manifest_path.is_file():
                try:
                    tree = ET.parse(str(manifest_path))
                    root_el = tree.getroot()
                    bundle_id = root_el.attrib.get("ExtensionBundleId", bundle_id)
                    bundle_name = root_el.attrib.get("ExtensionBundleName", bundle_name)
                    version = root_el.attrib.get("ExtensionBundleVersion", "")
                except Exception:
                    pass
            pid = _slug_id("cep", str(ext_dir))
            if pid not in seen_ids:
                seen_ids.add(pid)
                meta = _infer_category_and_engine(bundle_name, ("CEP", ext_dir.name), "cep")
                plugins.append({
                    "id": pid,
                    "name": f"{bundle_name} v{version}".strip() if version else bundle_name,
                    "filename": ext_dir.name,
                    "bundleId": bundle_id,
                    "version": version,
                    "kind": "cep",
                    "path": str(ext_dir),
                    "relativePath": ext_dir.name,
                    "sizeKB": 0.0,
                    "installed": pid in installed_map or "flex" in bundle_id.lower(),
                    "nixCompatible": False,
                    "aeOnly": True,
                    **meta,
                })
                counts["cep"] += 1
            for ffx in sorted(ext_dir.rglob("*.ffx")):
                try:
                    fstat = ffx.stat()
                except OSError:
                    continue
                if _path_key(ffx) in registered_paths:
                    continue
                fpid = _slug_id("ffx", str(ffx))
                if fpid in seen_ids:
                    continue
                seen_ids.add(fpid)
                fmeta = _infer_category_and_engine(ffx.stem, (bundle_name, ffx.name), "ffx")
                plugins.append({
                    "id": fpid,
                    "name": _clean_display_name(ffx.stem),
                    "filename": ffx.name,
                    "kind": "ffx",
                    "path": str(ffx),
                    "relativePath": str(ffx.relative_to(ext_dir)).replace("\\", "/"),
                    "sizeKB": round(fstat.st_size / 1024.0, 1),
                    "installed": True,
                    **fmeta,
                })
                counts["ffx"] += 1

    # Include any custom-imported plugins not already under default AE root
    for pid, custom in installed_map.items():
        if pid not in seen_ids:
            entry = dict(custom)
            entry["installed"] = True
            plugins.append(entry)
            seen_ids.add(pid)
            entry_kind = str(entry.get("kind") or "")
            if entry_kind:
                counts[entry_kind] = counts.get(entry_kind, 0) + 1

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

    if removed is not None:
        pkg_id = removed.get("zxpPackage")
        if removed.get("kind") == "zxp":
            # Package row: drop every asset registered from this ZXP, then delete files.
            for pid, entry in list(installed_map.items()):
                if entry.get("zxpPackage") == pkg_id:
                    installed_map.pop(pid, None)
            for path in reversed(removed.get("managedPaths") or []):
                _remove_managed_path(str(path))
        elif pkg_id:
            # Single asset of a ZXP: delete only that file and update the package row.
            _remove_managed_path(str(removed.get("path") or ""))
            pkg_entry = installed_map.get(pkg_id)
            if pkg_entry:
                managed = [p for p in (pkg_entry.get("managedPaths") or []) if p != removed.get("path")]
                pkg_entry["managedPaths"] = managed
                pkg_entry["assetCount"] = max(0, int(pkg_entry.get("assetCount") or 0) - 1)
                if pkg_entry["assetCount"] == 0:
                    installed_map.pop(pkg_id, None)

    # A removed auto-imported Flex asset must not be pulled back in by the next
    # automatic sync. "Sync Flex" in the UI clears this suppression.
    if removed is not None and removed.get("flexAutoImported"):
        try:
            import flex_integration
            flex_integration.ignore_flex_item(removed)
        except Exception:
            pass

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

    if target.is_file() and target.suffix.lower() == ".zxp":
        return install_zxp_package(str(target))

    files: List[Path] = []
    zxp_files: List[Path] = []
    if target.is_file():
        ext = target.suffix.lower()
        if ext not in (".aex", ".ffx", ".csod", ".jsx", ".jsxbin", ".zxp"):
            raise ValueError(
                f"Unsupported plugin extension '{ext}'. Expected .aex, .ffx, .csod, .jsx, .jsxbin, or .zxp"
            )
        files.append(target)
    else:
        for ext in ("*.aex", "*.ffx", "*.csod", "*.jsx", "*.jsxbin", "*.zxp"):
            files.extend(sorted(target.rglob(ext))[:200])

    installed_map = _load_installed_ids()
    imported: List[Dict[str, Any]] = []
    for fpath in files:
        if fpath.suffix.lower() == ".zxp":
            zxp_files.append(fpath)
            continue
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

    for zxp in zxp_files:
        out = install_zxp_package(str(zxp))
        imported.extend(out.get("imported") or [])

    if _CACHE is not None:
        scan_ae_plugins(force=True)
    return {"imported": imported, "count": len(imported), "installed": list(_load_installed_ids().values())}
