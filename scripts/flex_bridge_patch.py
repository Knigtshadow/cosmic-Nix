#!/usr/bin/env python3
"""Create a Cosmic Nix-aware copy of Flex Product Manager.

Flex Product Manager is an Electron app. Its ``app.asar`` is extracted into a
plain ``app/`` directory (Electron loads that when the ``OnlyLoadAppFromAsar``
fuse is off, which it is in the shipped build), then a small bridge is added:

* on install, the panel is reported to Cosmic Nix (HTTP + a queued event file
  when the backend is offline);
* on remove, Cosmic Nix is told to drop the panel;
* the top bar shows whether Cosmic Nix is reachable and how many Flex assets it
  has registered.

The original app is never modified. Everything happens in a portable copy
under ``%LOCALAPPDATA%\\CosmicNix\\FlexProductManager``.

Usage:
    python flex_bridge_patch.py <resources_dir>

The resources directory must already contain ``app.asar`` (and, when present,
``app.asar.unpacked``). The script extracts it to ``app/`` and patches that
copy in place.
"""
from __future__ import annotations

import json
import os
import shutil
import struct
import sys
from pathlib import Path

MARKER = "COSMIC_NIX_BRIDGE"

BRIDGE_JS = r'''
/* ─────────────────────────── COSMIC_NIX_BRIDGE ───────────────────────────
 * Added by Cosmic Nix. Two-way link with the Cosmic Nix plugin library.
 * The original Flex files are kept byte-for-byte; only this block and the
 * calls marked COSMIC_NIX_BRIDGE are new.
 * ──────────────────────────────────────────────────────────────────────── */
const COSMIC_NIX_URL = process.env.COSMIC_NIX_URL || 'http://127.0.0.1:5000';
const COSMIC_BRIDGE_DIR = path.join(process.env.LOCALAPPDATA || os.homedir(), 'CosmicNix', 'flex_bridge');
const COSMIC_EVENTS_DIR = path.join(COSMIC_BRIDGE_DIR, 'events');

async function cosmicRequest(route, method = 'GET', payload = null) {
  try {
    const res = await fetch(new URL(route, COSMIC_NIX_URL), {
      method,
      headers: payload ? { 'Content-Type': 'application/json' } : undefined,
      body: payload ? JSON.stringify(payload) : undefined,
      signal: AbortSignal.timeout(2500),
    });
    const text = await res.text();
    let json = null;
    try { json = JSON.parse(text); } catch { /* not JSON */ }
    return { ok: res.ok, status: res.status, json };
  } catch {
    return { ok: false, status: 0, json: null };
  }
}

function queueCosmicEvent(payload) {
  try {
    fs.mkdirSync(COSMIC_EVENTS_DIR, { recursive: true });
    const stamp = `${Date.now()}-${process.pid}-${Math.random().toString(16).slice(2, 8)}`;
    fs.writeFileSync(
      path.join(COSMIC_EVENTS_DIR, `${stamp}.json`),
      JSON.stringify({ ...payload, queuedAt: new Date().toISOString() }, null, 2),
    );
    return true;
  } catch {
    return false;
  }
}

async function notifyCosmicInstall(target, info) {
  const payload = {
    action: 'install',
    path: target,
    bundleId: info?.bundleId || '',
    name: info?.name || '',
    version: info?.version || '',
    hosts: (info?.hosts || []).map((h) => h.name || h),
    source: 'flex-product-manager',
  };
  const res = await cosmicRequest('/api/ae/flex/bridge-event', 'POST', payload);
  if (res.ok) {
    log(`Cosmic Nix registered ${payload.name || payload.bundleId}.`, 'ok');
  } else if (queueCosmicEvent(payload)) {
    log('Cosmic Nix is not running: the install is queued and applied on the next sync.', 'warn');
  }
}

async function notifyCosmicRemove(target, bundleId, name) {
  const payload = { action: 'remove', path: target, bundleId: bundleId || '', name: name || '' };
  const res = await cosmicRequest('/api/ae/flex/bridge-event', 'POST', payload);
  if (!res.ok) queueCosmicEvent(payload);
}

async function cosmicStatus() {
  const res = await cosmicRequest('/api/ae/flex/bridge');
  return res.ok && res.json ? { ...res.json, reachable: true, url: COSMIC_NIX_URL } : { reachable: false, url: COSMIC_NIX_URL };
}

ipcMain.handle('cosmic:status', () => cosmicStatus());
/* ─────────────────────────── /COSMIC_NIX_BRIDGE ─────────────────────────── */
'''

TOP_BAR_JS = r'''
  // COSMIC_NIX_BRIDGE: show whether Cosmic Nix is reachable.
  try {
    const cx = await window.flex.cosmicStatus();
    const badge = $('cosmic-status');
    if (badge) {
      if (cx && cx.reachable) {
        badge.textContent = `Cosmic Nix · ${cx.syncedCount ?? 0} Flex`;
        badge.style.color = '#00ff66';
        badge.title = `Connected to Cosmic Nix at ${cx.url || 'http://127.0.0.1:5000'}`;
        writeLog(`Cosmic Nix is reachable: ${cx.syncedCount ?? 0} Flex assets registered.`, 'text-ok');
      } else {
        badge.textContent = 'Cosmic Nix · offline';
        badge.style.color = '#ff9f43';
        badge.title = 'Cosmic Nix is not running; Flex installs are queued until it starts.';
        writeLog('Cosmic Nix is not running; Flex installs will be queued and applied on the next sync.', 'text-dim');
      }
    }
  } catch { /* the badge stays at its default text */ }
'''


def _read_asar(path: Path) -> tuple[dict, bytes, int]:
    raw = path.read_bytes()
    if len(raw) < 8:
        raise ValueError("app.asar is too small")
    header_size = struct.unpack_from("<I", raw, 4)[0]
    header = raw[8:8 + header_size]
    if len(header) < 8:
        raise ValueError("app.asar header is truncated")
    json_size = struct.unpack_from("<I", header, 4)[0]
    header_json = json.loads(header[8:8 + json_size].decode("utf-8"))
    data_start = 8 + header_size
    return header_json, raw, data_start


def extract_asar(asar_path: Path, out_dir: Path, unpacked_dir: Path | None = None) -> int:
    header, raw, data_start = _read_asar(asar_path)
    out_dir.mkdir(parents=True, exist_ok=True)
    count = 0

    def walk(node: dict, rel: Path) -> None:
        nonlocal count
        for name, entry in (node.get("files") or {}).items():
            target = rel / name
            if not isinstance(entry, dict):
                continue
            if entry.get("files") is not None:
                walk(entry, target)
                continue
            if entry.get("link"):
                continue  # links are not used by Flex; nothing to materialise
            dest = out_dir / target
            dest.parent.mkdir(parents=True, exist_ok=True)
            if entry.get("unpacked"):
                source = (unpacked_dir / target) if unpacked_dir else None
                if source and source.is_file():
                    shutil.copy2(source, dest)
                    count += 1
                continue
            offset = int(entry.get("offset") or 0)
            size = int(entry.get("size") or 0)
            blob = raw[data_start + offset:data_start + offset + size]
            dest.write_bytes(blob)
            count += 1

    walk(header, Path(""))
    return count


def _patch(path: Path, replacements: list[tuple[str, str]], *, marker: str = MARKER) -> bool:
    text = path.read_text(encoding="utf-8")
    if marker in text and "Cosmic Nix" in text:
        return False
    changed = False
    for old, new in replacements:
        if old in text:
            text = text.replace(old, new, 1)
            changed = True
    if changed:
        path.write_text(text, encoding="utf-8")
    return changed


def apply_patch(resources_dir: Path) -> dict:
    app_dir = resources_dir / "app"
    main_js = app_dir / "app" / "main.js"
    preload = app_dir / "app" / "preload.cjs"
    index_html = app_dir / "app" / "renderer" / "index.html"
    boot_js = app_dir / "app" / "renderer" / "ui" / "boot.js"

    for required in (main_js, preload, index_html, boot_js):
        if not required.is_file():
            raise FileNotFoundError(f"Extracted Flex app is missing {required}")

    changes: dict[str, bool] = {}
    changes["main"] = _patch(main_js, [
        (
            "import { RELEASE_KEYS } from '../src/releasekeys.js';",
            "import { RELEASE_KEYS } from '../src/releasekeys.js';\n" + BRIDGE_JS,
        ),
        (
            "    progress('Done', 100);\n"
            "    log(`${info.name} ${info.version} is installed. Restart ${info.hosts[0]?.name || 'the host app'} and open it from Window ▸ Extensions.`, 'ok');\n"
            "    return { ok: true, target, info };",
            "    progress('Done', 100);\n"
            "    log(`${info.name} ${info.version} is installed. Restart ${info.hosts[0]?.name || 'the host app'} and open it from Window ▸ Extensions.`, 'ok');\n"
            "    await notifyCosmicInstall(target, info); // COSMIC_NIX_BRIDGE\n"
            "    return { ok: true, target, info };",
        ),
        (
            "    log(`Removed ${entry.name} from ${scope === 'user' ? 'your' : 'the shared'} extensions folder.`, 'ok');\n"
            "    return { ok: true };",
            "    log(`Removed ${entry.name} from ${scope === 'user' ? 'your' : 'the shared'} extensions folder.`, 'ok');\n"
            "    await notifyCosmicRemove(entry.dir, entry.bundleId, entry.name); // COSMIC_NIX_BRIDGE\n"
            "    return { ok: true };",
        ),
        (
            "    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) showWindow(); });\n"
            "    startAutoUpdates();",
            "    app.on('activate', () => { if (BrowserWindow.getAllWindows().length === 0) showWindow(); });\n"
            "    startAutoUpdates();\n"
            "    // COSMIC_NIX_BRIDGE: greet the backend and report the link in the log.\n"
            "    cosmicRequest('/api/ae/flex/bridge').then((res) => {\n"
            "      if (res.ok && res.json) log(`Cosmic Nix is reachable (${res.json.syncedCount ?? 0} Flex assets registered).`, 'ok');\n"
            "      else log('Cosmic Nix is not running: installs are queued for the next sync.', 'warn');\n"
            "    });",
        ),
    ])

    changes["preload"] = _patch(preload, [
        (
            "  info: () => ipcRenderer.invoke('app:info'),",
            "  info: () => ipcRenderer.invoke('app:info'),\n"
            "  cosmicStatus: () => ipcRenderer.invoke('cosmic:status'), // COSMIC_NIX_BRIDGE",
        ),
    ])

    changes["index"] = _patch(index_html, [
        (
            '<span class="name">Flex Product Manager</span><span class="ver" id="app-version"></span>',
            '<span class="name">Flex Product Manager</span><span class="ver" id="app-version"></span>'
            '<span class="ver" id="cosmic-status" style="color:#8b9bb4;margin-left:8px">Cosmic Nix · checking…</span>',
        ),
    ])

    changes["boot"] = _patch(boot_js, [
        (
            "  $('app-version').textContent = `v${state.displayVersion}`;",
            "  $('app-version').textContent = `v${state.displayVersion}`;\n" + TOP_BAR_JS,
        ),
    ])

    return changes


def prepare(resources_dir: Path) -> dict:
    """Extract app.asar into app/ and patch it. Idempotent."""
    asar = resources_dir / "app.asar"
    original = resources_dir / "app.asar.original"
    app_dir = resources_dir / "app"

    # A previous run left a plain app/ directory. Rebuild it from the original asar.
    if app_dir.is_dir():
        shutil.rmtree(app_dir)
    if not asar.is_file() and original.is_file():
        shutil.copy2(original, asar)
    if not asar.is_file():
        raise FileNotFoundError(f"Flex Product Manager resources not found: {asar}")

    unpacked = resources_dir / "app.asar.unpacked"
    files = extract_asar(asar, app_dir, unpacked if unpacked.is_dir() else None)
    if files == 0:
        raise ValueError("app.asar contained no files")

    # Electron loads the plain app/ directory when app.asar is absent and the
    # OnlyLoadAppFromAsar fuse is off (the shipped Flex build has it off).
    if not original.is_file():
        asar.replace(original)
    else:
        asar.unlink()

    changes = apply_patch(resources_dir)
    return {"files": files, "changes": changes, "appDir": str(app_dir)}


def main(argv: list[str]) -> int:
    if len(argv) != 2:
        print(__doc__)
        return 2
    resources = Path(argv[1]).resolve()
    result = prepare(resources)
    print(json.dumps(result, indent=2))
    return 0


if __name__ == "__main__":
    raise SystemExit(main(sys.argv))
