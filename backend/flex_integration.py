#!/usr/bin/env python3
"""Flex Product Manager <-> Cosmic Nix integration.

Two directions are supported:

1. Cosmic Nix reads Flex
   Every Flex panel (CEP extension), effect (``.aex``), preset (``.ffx``),
   shader (``.csod``) and script (``.jsx`` / ``.jsxbin``) found on disk is
   registered in ``installed_plugins.json`` as soon as the plugin scanner runs,
   so a Flex Product Manager install appears in the Cosmic Nix plugin library
   without a manual import.

2. Flex Product Manager reads Cosmic Nix
   The patched Flex Product Manager (see ``scripts/install-flex-bridge.ps1``)
   writes an install/remove event to ``%LOCALAPPDATA%\\CosmicNix\\flex_bridge``
   and, when the backend is running, posts it to ``/api/ae/flex/bridge-event``.
   Both paths end up here, so an install made in Flex is applied to Cosmic Nix
   immediately, even when the backend was offline at the time.

The module deliberately does not import ``ae_plugin_scanner`` at import time:
the scanner calls :func:`sync_flex_products` from inside its own scan, and a
top-level import would create a cycle. All scanner helpers are imported lazily.
"""
from __future__ import annotations

import hashlib
import json
import os
import re
import threading
import time
import xml.etree.ElementTree as ET
from pathlib import Path
from typing import Any, Dict, List, Optional, Tuple

# ── Locations ────────────────────────────────────────────────────────────────

FLEX_PM_DIR = Path(os.environ.get("FLEX_PM_DIR", r"C:\Program Files\Flex Product Manager"))
FLEX_PM_EXE = FLEX_PM_DIR / "Flex Product Manager.exe"
APPDATA = Path(os.environ.get("APPDATA") or (Path.home() / "AppData" / "Roaming"))
LOCALAPPDATA = Path(os.environ.get("LOCALAPPDATA") or (Path.home() / "AppData" / "Local"))
FLEX_DATA_DIRS = [
    APPDATA / "Flex",
    APPDATA / "Flex STUDIO",
    APPDATA / "Flex Studio Tracker",
    APPDATA / "FlexCOREPresets",
    APPDATA / "FlexSaveCompLib",
    APPDATA / "FlexSwitcher",
    APPDATA / "FlexWheel",
    LOCALAPPDATA / "Flex",
]
UPDATER_STATE = APPDATA / "flex-zxp-installer" / "autoupdate.json"
BRIDGE_DIR = LOCALAPPDATA / "CosmicNix" / "flex_bridge"
EVENTS_DIR = BRIDGE_DIR / "events"
PROCESSED_DIR = BRIDGE_DIR / "processed"

# A Flex bundle id. The Product Manager uses com.flex*, Captureflex uses
# in.captureflex.* / com.captureflex.*.
FLEX_BUNDLE_RE = re.compile(r"^(?:com\.flex|in\.captureflex\.|com\.captureflex\.)", re.I)
FLEX_NAME_RE = re.compile(r"flex", re.I)

SYNC_TTL_SECONDS = 3.0
MAX_PRESETS = 200
MAX_SCRIPTS = 200

_LOCK = threading.Lock()
_LAST_SYNC = 0.0
_LAST_RESULT: Optional[Dict[str, Any]] = None


# ── Small helpers ────────────────────────────────────────────────────────────

def _scanner():
    import ae_plugin_scanner  # lazy: avoids an import cycle
    return ae_plugin_scanner


def _read_json(path: Path) -> Dict[str, Any]:
    try:
        raw = json.loads(path.read_text(encoding="utf-8"))
        return raw if isinstance(raw, dict) else {}
    except Exception:
        return {}


def _write_json(path: Path, payload: Any) -> None:
    try:
        path.parent.mkdir(parents=True, exist_ok=True)
        tmp = path.with_suffix(path.suffix + ".tmp")
        tmp.write_text(json.dumps(payload, indent=2, ensure_ascii=False), encoding="utf-8")
        tmp.replace(path)
    except OSError:
        pass


def _path_key(raw: Any) -> str:
    try:
        return str(Path(str(raw)).resolve()).lower()
    except OSError:
        return str(raw).lower()


def _state_file() -> Path:
    return Path(_scanner().STATE_FILE).resolve().parent / "flex_state.json"


def _load_state() -> Dict[str, Any]:
    state = _read_json(_state_file())
    state.setdefault("ignored", {})
    state.setdefault("lastSync", 0)
    return state


def _save_state(state: Dict[str, Any]) -> None:
    _write_json(_state_file(), state)


def _manifest_info(manifest_path: Path) -> Tuple[str, str, str, List[Dict[str, str]]]:
    """Return (bundleId, name, version, hosts) from a CSXS manifest."""
    bundle_id = ""
    name = ""
    version = ""
    hosts: List[Dict[str, str]] = []
    try:
        root = ET.parse(str(manifest_path)).getroot()
        bundle_id = root.attrib.get("ExtensionBundleId", "") or ""
        name = root.attrib.get("ExtensionBundleName", "") or ""
        version = root.attrib.get("ExtensionBundleVersion", "") or ""
        seen = set()
        for host in root.iter("Host"):
            host_name = host.attrib.get("Name", "")
            host_version = host.attrib.get("Version", "")
            key = (host_name, host_version)
            if host_name and key not in seen:
                seen.add(key)
                hosts.append({"name": host_name, "version": host_version})
    except Exception:
        pass
    return bundle_id, name, version, hosts


def _slim_path(path: Path, base: Path) -> str:
    try:
        return str(path.relative_to(base)).replace("\\", "/")
    except ValueError:
        return path.name


def _is_ignored(state: Dict[str, Any], path: Path) -> bool:
    rec = state.get("ignored", {}).get(_path_key(path))
    if not isinstance(rec, dict):
        return False
    try:
        st = path.stat()
        return int(rec.get("size") or -1) == int(st.st_size) and int(rec.get("mtime") or -1) == int(st.st_mtime)
    except OSError:
        return bool(rec)


def _remember_ignored(state: Dict[str, Any], path: Path) -> None:
    try:
        st = path.stat()
        state.setdefault("ignored", {})[_path_key(path)] = {
            "size": int(st.st_size),
            "mtime": int(st.st_mtime),
        }
    except OSError:
        state.setdefault("ignored", {})[_path_key(path)] = {}


# ── Detection ────────────────────────────────────────────────────────────────

def detect_flex_manager() -> Dict[str, Any]:
    """Describe the Flex Product Manager install, if there is one."""
    auto = _read_json(UPDATER_STATE)
    installed = auto.get("installed") or {}
    rec = installed.get("flex-product-manager") if isinstance(installed, dict) else None
    version = str((rec or {}).get("version") or "")
    unsigned = auto.get("unsigned") if isinstance(auto.get("unsigned"), dict) else {}

    panels: List[Dict[str, Any]] = []
    for bundle_id, info in unsigned.items():
        if isinstance(info, dict) and FLEX_BUNDLE_RE.match(str(bundle_id)):
            panels.append({
                "bundleId": str(bundle_id),
                "version": str(info.get("version") or ""),
                "signed": False,
                "reason": str(info.get("reason") or ""),
            })

    return {
        "installed": FLEX_PM_EXE.is_file(),
        "installPath": str(FLEX_PM_DIR) if FLEX_PM_DIR.exists() else "",
        "version": version,
        "displayVersion": version,
        "autoUpdate": bool(auto.get("enabled", False)),
        "lastCheck": auto.get("lastCheck"),
        "announcedPanels": panels,
        "bridgeDir": str(BRIDGE_DIR),
        "dataDir": str(APPDATA / "Flex") if (APPDATA / "Flex").is_dir() else "",
    }


def _panel_items(state: Dict[str, Any]) -> List[Dict[str, Any]]:
    s = _scanner()
    items: List[Dict[str, Any]] = []
    seen_bundles = set()
    for cep_root in s.CEP_EXTENSION_DIRS:
        if not cep_root.is_dir():
            continue
        try:
            dirs = sorted(cep_root.iterdir())
        except OSError:
            continue
        for ext_dir in dirs:
            if not ext_dir.is_dir():
                continue
            manifest = ext_dir / "CSXS" / "manifest.xml"
            if not manifest.is_file():
                continue
            bundle_id, name, version, hosts = _manifest_info(manifest)
            if not FLEX_BUNDLE_RE.match(bundle_id or ext_dir.name):
                continue
            key = (bundle_id or ext_dir.name).lower()
            if key in seen_bundles:
                continue  # a user + system copy of the same panel: keep the first
            seen_bundles.add(key)
            if _is_ignored(state, ext_dir):
                continue
            display = name or ext_dir.name
            meta = s._infer_category_and_engine(display, ("CEP", ext_dir.name), "cep")
            items.append({
                "id": s._slug_id("cep", str(ext_dir)),
                "name": f"{display} v{version}".strip() if version else display,
                "filename": ext_dir.name,
                "kind": "cep",
                "bundleId": bundle_id or ext_dir.name,
                "version": version,
                "hosts": hosts,
                "path": str(ext_dir),
                "relativePath": ext_dir.name,
                "sizeKB": 0.0,
                "installed": True,
                "nixCompatible": False,
                "aeOnly": True,
                "source": "flex-product-manager",
                "flexAutoImported": True,
                "flexProduct": {"bundleId": bundle_id or ext_dir.name, "name": display, "version": version},
                **meta,
                "vendor": "Flex Studio",
            })
    return items


def _file_items(
    state: Dict[str, Any],
    kind: str,
    bases: List[Path],
    pattern: str,
    limit: int,
    name_filter: bool = True,
    rel_base: Optional[Path] = None,
) -> List[Dict[str, Any]]:
    s = _scanner()
    items: List[Dict[str, Any]] = []
    seen = set()
    for base in bases:
        if not base.is_dir():
            continue
        try:
            found = sorted(base.rglob(pattern))
        except OSError:
            continue
        for path in found:
            if len(items) >= limit:
                return items
            if not path.is_file():
                continue
            if name_filter and not FLEX_NAME_RE.search(str(path)) and not FLEX_NAME_RE.search(base.name):
                continue
            if _is_ignored(state, path):
                continue
            key = _path_key(path)
            if key in seen:
                continue
            seen.add(key)
            rel = _slim_path(path, rel_base or base)
            meta = s._infer_category_and_engine(path.stem, (path.parent.name, path.name), kind)
            entry = {
                "id": s._slug_id(kind, str(path)),
                "name": s._clean_display_name(path.stem),
                "filename": path.name,
                "kind": kind,
                "path": str(path),
                "relativePath": rel,
                "sizeKB": round(path.stat().st_size / 1024.0, 1),
                "installed": True,
                "source": "flex-product-manager",
                "flexAutoImported": True,
                "flexProduct": {"name": path.stem},
                **meta,
                # Every asset this module finds belongs to Flex, whatever the
                # generic inferrer guessed from the file name.
                "vendor": "Flex Studio",
            }
            if kind == "jsx":
                entry["nixCompatible"] = True
            elif kind == "jsxbin":
                entry["nixCompatible"] = False
                entry["aeOnly"] = True
            items.append(entry)
    return items


def discover_flex_products() -> Dict[str, Any]:
    """Find every Flex plugin asset on this machine. Cheap: shallow, targeted paths."""
    s = _scanner()
    state = _load_state()
    root = Path(s.DEFAULT_AE_SUPPORT)
    mediacore = Path(s.MEDIACORE_DIR)

    panels = _panel_items(state)

    effect_bases = [root / "Plug-ins", mediacore]
    effects = _file_items(state, "aex", effect_bases, "*.aex", 200, name_filter=True)

    # Only Flex-owned preset folders, never the whole 6 GB %APPDATA%\\Flex tree.
    preset_bases = [
        root / "Presets",
        *(cep for cep in s.CEP_EXTENSION_DIRS if cep.is_dir()),
        APPDATA / "Flex" / "library",
        APPDATA / "FlexCOREPresets",
        APPDATA / "FlexSaveCompLib",
    ]
    presets = _file_items(state, "ffx", preset_bases, "*.ffx", MAX_PRESETS, name_filter=True)

    shader_bases = [root / "PTX", root / "HLSL", mediacore]
    shaders = _file_items(state, "csod", shader_bases, "*.csod", 100, name_filter=True)

    script_bases = [
        APPDATA / "Flex" / "MapRigs" / "scripts",
        APPDATA / "Flex" / "library",
        APPDATA / "FlexSaveCompLib",
    ]
    scripts = _file_items(state, "jsx", script_bases, "*.jsx", MAX_SCRIPTS, name_filter=False)
    scripts += _file_items(state, "jsxbin", script_bases, "*.jsxbin", MAX_SCRIPTS, name_filter=False)

    items = [*panels, *effects, *presets, *shaders, *scripts]
    return {
        "manager": detect_flex_manager(),
        "items": items,
        "counts": {
            "panels": len(panels),
            "effects": len(effects),
            "presets": len(presets),
            "shaders": len(shaders),
            "scripts": len(scripts),
            "total": len(items),
        },
    }


def get_flex_status() -> Dict[str, Any]:
    info = discover_flex_products()
    installed = _scanner()._load_installed_ids()
    synced = {
        str(v.get("path")): v
        for v in installed.values()
        if isinstance(v, dict) and v.get("flexAutoImported")
    }
    pending = len(list(EVENTS_DIR.glob("*.json"))) if EVENTS_DIR.is_dir() else 0
    state = _load_state()
    return {
        "manager": info["manager"],
        "counts": info["counts"],
        "products": info["items"],
        "syncedCount": len(synced),
        "lastSync": state.get("lastSync") or 0,
        "lastBridgePing": state.get("lastBridgePing") or 0,
        "ignoredCount": len(state.get("ignored") or {}),
        "bridgePendingEvents": pending,
        "bridgeDir": str(BRIDGE_DIR),
    }


def record_bridge_ping() -> None:
    """Remember that the patched Flex Product Manager just talked to us."""
    with _LOCK:
        state = _load_state()
        state["lastBridgePing"] = time.time()
        _save_state(state)


# ── Registration ─────────────────────────────────────────────────────────────

def _normalize_entry(raw: Dict[str, Any], default_source: str = "flex-product-manager") -> Dict[str, Any]:
    entry = dict(raw)
    entry["installed"] = True
    entry.setdefault("source", default_source)
    entry["flexAutoImported"] = True
    # Everything in this module is a Flex asset, whatever the generic inferrer
    # guessed from the file name.
    entry["vendor"] = "Flex Studio"
    entry.setdefault("category", "Flex Products")
    entry.setdefault("cosmicEngine", "ae-mfr")
    entry.setdefault("gpuAccelerated", False)
    entry.setdefault("matchName", "")
    return entry


def _entry_for_path(path: Path, payload: Optional[Dict[str, Any]] = None) -> Optional[Dict[str, Any]]:
    s = _scanner()
    payload = payload or {}
    if not path.exists():
        return None
    if path.is_dir():
        manifest = path / "CSXS" / "manifest.xml"
        if not manifest.is_file():
            return None
        bundle_id, name, version, hosts = _manifest_info(manifest)
        display = str(payload.get("name") or name or path.name)
        meta = s._infer_category_and_engine(display, ("CEP", path.name), "cep")
        return _normalize_entry({
            "id": s._slug_id("cep", str(path)),
            "name": f"{display} v{version}".strip() if version else display,
            "filename": path.name,
            "kind": "cep",
            "bundleId": str(payload.get("bundleId") or bundle_id or path.name),
            "version": str(payload.get("version") or version),
            "hosts": payload.get("hosts") or hosts,
            "path": str(path),
            "relativePath": path.name,
            "sizeKB": 0.0,
            "nixCompatible": False,
            "aeOnly": True,
            "flexProduct": {"bundleId": bundle_id or path.name, "name": display, "version": version},
            **meta,
        })
    kind = str(payload.get("kind") or path.suffix.lower().lstrip("."))
    if kind not in ("aex", "ffx", "csod", "jsx", "jsxbin"):
        return None
    meta = s._infer_category_and_engine(path.stem, (path.parent.name, path.name), kind)
    entry = _normalize_entry({
        "id": s._slug_id(kind, str(path)),
        "name": s._clean_display_name(path.stem),
        "filename": path.name,
        "kind": kind,
        "path": str(path),
        "relativePath": path.name,
        "sizeKB": round(path.stat().st_size / 1024.0, 1),
        "flexProduct": {"name": path.stem},
        **meta,
    })
    if kind == "jsx":
        entry["nixCompatible"] = True
    elif kind == "jsxbin":
        entry["nixCompatible"] = False
        entry["aeOnly"] = True
    return entry


def _upsert(installed: Dict[str, Any], entry: Dict[str, Any]) -> str:
    key = entry["id"]
    old = installed.get(key)
    installed[key] = entry
    if old is None:
        return "added"
    return "updated" if old != entry else "unchanged"


def apply_bridge_event(payload: Dict[str, Any]) -> Dict[str, Any]:
    """Apply one install/remove event coming from the patched Flex Product Manager."""
    # Serialise with sync_flex_products: both rewrite installed_plugins.json.
    with _LOCK:
        return _apply_bridge_event_unlocked(payload)


def _apply_bridge_event_unlocked(payload: Dict[str, Any]) -> Dict[str, Any]:
    action = str(payload.get("action") or "install").lower()
    raw_path = str(payload.get("path") or "").strip()
    bundle_id = str(payload.get("bundleId") or "").strip()
    s = _scanner()
    installed = s._load_installed_ids()
    removed: List[str] = []

    if action in ("remove", "uninstall"):
        for pid, entry in list(installed.items()):
            if not isinstance(entry, dict):
                continue
            matches = False
            if raw_path and _path_key(entry.get("path")) == _path_key(raw_path):
                matches = True
            elif bundle_id and str(entry.get("bundleId") or "").lower() == bundle_id.lower():
                matches = True
            if matches and entry.get("flexAutoImported"):
                installed.pop(pid, None)
                removed.append(pid)
        s._save_installed_map(installed)
        return {"action": "remove", "removed": removed, "path": raw_path}

    entry = _entry_for_path(Path(raw_path), payload) if raw_path else None
    if entry is None:
        return {"action": "install", "ok": False, "error": "Not a recognised Flex panel or plugin", "path": raw_path}

    # A panel moved by an update: drop the old auto-imported row for this bundle.
    if entry.get("kind") == "cep" and entry.get("bundleId"):
        for pid, old in list(installed.items()):
            if (
                pid != entry["id"]
                and isinstance(old, dict)
                and old.get("flexAutoImported")
                and str(old.get("bundleId") or "").lower() == entry["bundleId"].lower()
            ):
                installed.pop(pid, None)
                removed.append(pid)

    outcome = _upsert(installed, entry)
    s._save_installed_map(installed)
    return {"action": "install", "ok": True, "outcome": outcome, "entry": entry, "removed": removed}


def _drain_events(installed: Dict[str, Any]) -> Dict[str, Any]:
    """Process event files left by Flex while the backend was offline."""
    result = {"processed": 0, "added": 0, "updated": 0, "removed": 0, "errors": []}
    if not EVENTS_DIR.is_dir():
        return result
    files = sorted(EVENTS_DIR.glob("*.json"))
    if not files:
        return result
    state = _load_state()
    state.setdefault("ignored", {})
    changed = False
    for event_file in files:
        payload = _read_json(event_file)
        if not payload:
            continue
        try:
            action = str(payload.get("action") or "install").lower()
            raw_path = str(payload.get("path") or "").strip()
            if action in ("remove", "uninstall"):
                for pid, entry in list(installed.items()):
                    if not isinstance(entry, dict) or not entry.get("flexAutoImported"):
                        continue
                    if raw_path and _path_key(entry.get("path")) == _path_key(raw_path):
                        installed.pop(pid, None)
                        result["removed"] += 1
                        changed = True
                    elif payload.get("bundleId") and str(entry.get("bundleId") or "").lower() == str(payload["bundleId"]).lower():
                        installed.pop(pid, None)
                        result["removed"] += 1
                        changed = True
            else:
                entry = _entry_for_path(Path(raw_path), payload) if raw_path else None
                if entry:
                    outcome = _upsert(installed, entry)
                    if outcome in ("added", "updated"):
                        result[outcome] += 1
                        changed = True
                else:
                    result["errors"].append(f"Unrecognised path: {raw_path}")
        except Exception as exc:  # a broken event must never stop a scan
            result["errors"].append(str(exc))
        finally:
            PROCESSED_DIR.mkdir(parents=True, exist_ok=True)
            try:
                event_file.replace(PROCESSED_DIR / event_file.name)
            except OSError:
                try:
                    event_file.unlink()
                except OSError:
                    pass
            result["processed"] += 1
    if changed:
        _scanner()._save_installed_map(installed)
        _save_state(state)
    return result


def sync_flex_products(force: bool = False, clear_ignored: bool = False) -> Dict[str, Any]:
    """Register every Flex asset in ``installed_plugins.json``.

    Called from the scanner (throttled), at backend start and from the
    ``/api/ae/flex/sync`` route. ``force`` bypasses the throttle; the explicit
    Sync Flex action also clears uninstall suppressions so a removed plugin can
    be pulled back in.
    """
    global _LAST_SYNC, _LAST_RESULT

    now = time.monotonic()
    if not force and _LAST_RESULT is not None and now - _LAST_SYNC < SYNC_TTL_SECONDS:
        return _LAST_RESULT

    with _LOCK:
        now = time.monotonic()
        if not force and _LAST_RESULT is not None and now - _LAST_SYNC < SYNC_TTL_SECONDS:
            return _LAST_RESULT

        s = _scanner()
        installed = s._load_installed_ids()
        state = _load_state()
        if clear_ignored:
            state["ignored"] = {}
            _save_state(state)

        result: Dict[str, Any] = {
            "added": 0,
            "updated": 0,
            "removed": 0,
            "unchanged": 0,
            "errors": [],
            "events": {"processed": 0},
        }

        try:
            result["events"] = _drain_events(installed)
        except Exception as exc:
            result["errors"].append(f"Bridge events: {exc}")

        try:
            info = discover_flex_products()
        except Exception as exc:
            result["errors"].append(f"Discovery: {exc}")
            info = {"manager": detect_flex_manager(), "items": [], "counts": {}}

        discovered = {item["id"]: item for item in info["items"]}
        for pid, item in discovered.items():
            outcome = _upsert(installed, item)
            result[outcome] = result.get(outcome, 0) + 1

        # Auto-imported rows whose source disappeared are pruned. User imports and
        # ZXP packages are never touched.
        for pid, entry in list(installed.items()):
            if not isinstance(entry, dict) or not entry.get("flexAutoImported"):
                continue
            if pid in discovered:
                continue
            path = Path(str(entry.get("path") or ""))
            if path.exists():
                continue
            installed.pop(pid, None)
            result["removed"] += 1

        state["lastSync"] = time.time()
        s._save_installed_map(installed)
        _save_state(state)

        result["discovered"] = info["counts"]
        result["manager"] = info["manager"]
        result["syncedCount"] = sum(
            1 for v in installed.values() if isinstance(v, dict) and v.get("flexAutoImported")
        )
        _LAST_SYNC = time.monotonic()
        _LAST_RESULT = result
        return result


def ignore_flex_item(entry: Dict[str, Any]) -> None:
    """Remember that the user removed an auto-imported Flex item.

    Automatic scans respect this; the explicit Sync Flex action clears it.
    """
    path = str(entry.get("path") or "")
    if not path:
        return
    with _LOCK:
        state = _load_state()
        _remember_ignored(state, Path(path))
        _save_state(state)


__all__ = [
    "detect_flex_manager",
    "discover_flex_products",
    "get_flex_status",
    "sync_flex_products",
    "apply_bridge_event",
    "ignore_flex_item",
    "record_bridge_ping",
    "BRIDGE_DIR",
    "EVENTS_DIR",
]
