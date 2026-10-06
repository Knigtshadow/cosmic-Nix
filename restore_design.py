#!/usr/bin/env python3
"""
restore_design.py — restore a previous Cosmic Nix design from the rollback archive.

Restoring backs up the current files first, so the restore is itself reversible.

Usage:
    python restore_design.py --list
    python restore_design.py --restore "Project Design/Rollback/Cosmic_Nix_V1__AE_Motion_Suite.html"
    python restore_design.py --restore <file> --cdn      # also rewrite assets to CDN
    python restore_design.py --verify                    # check all roots match

Options:
    --cdn   Rewrite the six /vite/vendor/... references back to the public CDN
            originals, producing a file that renders standalone from any location.
"""

import argparse
import hashlib
import re
import shutil
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent
ARCHIVE = ROOT / "Project Design" / "Rollback"

# Every frontend root that must hold the same design.
ROOTS = [
    ROOT / "Cosmic Nix.html",
    ROOT / "backend" / "Cosmic Nix.html",
    ROOT / "backend" / "static" / "index.html",
    ROOT / "backend" / "static" / "vite" / "index.html",
    ROOT / ".worktrees" / "bug-fixes" / "Cosmic Nix.html",
    ROOT / ".worktrees" / "frontend-update" / "Cosmic Nix.html",
]

# Files that must NEVER be overwritten by restore operations.
# backend/static/vite/index.html is the Vite build artifact (React app).
# Overwriting it with static design HTML would destroy the production frontend.
# This matches the protection pattern in sync_design.py and cosmic_nix_updater.py.
SKIP = [
    ROOT / "backend" / "static" / "vite" / "index.html",
]

# local vendor -> public CDN (reverse of the deploy transform)
#
# SRI note: the local /vite/vendor/* files are served from our own Flask
# origin, so they need no integrity attribute. The CDN targets below are only
# used when the operator explicitly passes --cdn to produce a standalone copy
# (e.g. to open the file off disk). Those public CDNs do not publish stable
# SRI digests for these rolling URLs (cdn.tailwindcss.com is unpinned by
# design), so no integrity attribute can be added without pinning a version —
# which would change behaviour. The default path (--restore without --cdn)
# touches no external origin at all.
CDN_MAP = [
    (r'<script src="/vite/vendor/react\.production\.min\.js"></script>',
     '<script crossorigin src="https://unpkg.com/react@18/umd/react.development.js"></script>'),
    (r'<script src="/vite/vendor/react-dom\.production\.min\.js"></script>',
     '<script crossorigin src="https://unpkg.com/react-dom@18/umd/react-dom.development.js"></script>'),
    (r'<script src="/vite/vendor/babel\.min\.js"></script>',
     '<script crossorigin src="https://unpkg.com/@babel/standalone/babel.min.js"></script>'),
    (r'<script src="/vite/vendor/tailwind\.min\.js"></script>',
     '<script src="https://cdn.tailwindcss.com"></script>'),
    (r'<script src="/vite/vendor/three\.min\.js"></script>',
     '<script src="https://cdnjs.cloudflare.com/ajax/libs/three.js/r128/three.min.js"></script>'),
    (r'<link rel="stylesheet" href="/vite/vendor/fontawesome/css/all\.min\.css">',
     '<link rel="stylesheet" href="https://cdnjs.cloudflare.com/ajax/libs/font-awesome/6.4.0/css/all.min.css">'),
]


def sha(path: Path) -> str:
    return hashlib.sha256(path.read_bytes()).hexdigest()


def title_of(path: Path) -> str:
    text = path.read_text(encoding="utf-8", errors="replace")
    m = re.search(r"<title>(.*?)</title>", text, re.S)
    return m.group(1).strip() if m else "(no title)"


def to_cdn(text: str) -> tuple[str, int]:
    out, n = text, 0
    for pat, rep in CDN_MAP:
        out, k = re.subn(pat, rep, out)
        n += k
    return out, n


def cmd_list() -> int:
    if not ARCHIVE.is_dir():
        print(f"No rollback archive at: {ARCHIVE}")
        return 1
    print(f"Rollback archive: {ARCHIVE}\n")
    files = sorted(ARCHIVE.glob("*.html"))
    if not files:
        print("  (empty)")
        return 1
    for f in files:
        print(f"  {f.stat().st_size:>8}  {f.name}")
        print(f"            title: {title_of(f)}")
        print(f"            sha256: {sha(f)[:16]}")
    print(f"\n  {len(files)} archived design(s)")
    return 0


def cmd_verify() -> int:
    present = [p for p in ROOTS if p.exists()]
    if not present:
        print("No frontend roots found.")
        return 1
    hashes = {sha(p) for p in present}
    print("Frontend roots:\n")
    for p in ROOTS:
        if p.exists():
            print(f"  {p.stat().st_size:>8}  sha {sha(p)[:16]}  {p.relative_to(ROOT)}")
        else:
            print(f"  {'ABSENT':>8}  {'':<20}  {p.relative_to(ROOT)}")
    same = len(hashes) == 1
    print(f"\nAll roots identical: {same}")
    if same:
        print(f"Design title: {title_of(present[0])}")
    return 0 if same else 2


def cmd_restore(src_arg: str, use_cdn: bool) -> int:
    src = Path(src_arg)
    if not src.is_absolute():
        src = (ROOT / src).resolve()
    if not src.exists():
        print(f"Source not found: {src}")
        return 1

    payload = src.read_bytes()
    stamp = time.strftime("%Y%m%d-%H%M%S")
    print(f"Restoring: {src.name}")
    print(f"  title: {title_of(src)}")
    print(f"  size : {len(payload)} bytes  sha {hashlib.sha256(payload).hexdigest()[:16]}")

    if use_cdn:
        text, n = to_cdn(payload.decode("utf-8", errors="replace"))
        payload = text.encode("utf-8")
        print(f"  --cdn: rewrote {n} asset reference(s) to public CDN")

    restored = []
    for dst in ROOTS:
        if dst in SKIP:
            print(f"  SKIP (protected): {dst.relative_to(ROOT)}")
            continue
        if not dst.exists():
            print(f"  SKIP (absent): {dst.relative_to(ROOT)}")
            continue
        bak = dst.with_name(dst.name + f".pre-restore-{stamp}")
        shutil.copy2(dst, bak)
        dst.write_bytes(payload)
        ok = sha(dst) == hashlib.sha256(payload).hexdigest()
        print(f"  {'OK ' if ok else 'BAD'} {dst.relative_to(ROOT)}")
        print(f"        backed up -> {bak.name}")
        restored.append(dst)

    print(f"\nRestored {len(restored)} file(s). Reload http://localhost:5000/ to see it.")
    return 0


def main() -> int:
    ap = argparse.ArgumentParser(description="Restore a Cosmic Nix design from the rollback archive.")
    g = ap.add_mutually_exclusive_group(required=True)
    g.add_argument("--list", action="store_true", help="list archived designs")
    g.add_argument("--verify", action="store_true", help="check all frontend roots match")
    g.add_argument("--restore", metavar="FILE", help="restore FILE to every frontend root")
    ap.add_argument("--cdn", action="store_true", help="with --restore: rewrite assets to public CDN")
    args = ap.parse_args()

    if args.list:
        return cmd_list()
    if args.verify:
        return cmd_verify()
    return cmd_restore(args.restore, args.cdn)


if __name__ == "__main__":
    sys.exit(main())
