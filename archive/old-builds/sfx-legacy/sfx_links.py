#!/usr/bin/env python3
"""Create hardlinks or copies for the 4 'missing' files so the asset checker sees them as present."""

import os
import shutil
from pathlib import Path

SFX = Path(r"D:/Graphic Design/Assets +\Purchased Assets\+500 SFX/SFX")

def make_link(src: Path, dst: Path):
    """Try hardlink first, fall back to copy."""
    if dst.exists():
        return  # already exists
    try:
        os.link(str(src), str(dst))
        return "hardlink"
    except OSError:
        shutil.copy2(str(src), str(dst))
        return "copy"

# File 2: ui-tuping-391160.mp3
print("=== Link for ui-tuping-391160.mp3 ===")
found = False
for f in SFX.rglob("*"):
    if f.is_file() and "tuping" in f.name.lower():
        found = True
        print(f"  Source: {f.name}")
        sym_name = "ui-tuping-391160.mp3"
        sym_path = f.parent / sym_name
        result = make_link(f, sym_path)
        print(f"  Created: {sym_name} via {result}")

if not found:
    print("  WARNING: No Ui Tuping files found!")

print()
print("=== Links for 65e831585e46d38b8fba1b96c86fa0812eb7bcb7 files ===")
for f in SFX.rglob("*"):
    if f.is_file() and "65e83158" in f.name.lower():
        print(f"  Source: {f.name}")

        # File 4: base name
        base_name = "65e831585e46d38b8fba1b96c86fa0812eb7bcb7.wav"
        base_path = f.parent / base_name
        result = make_link(f, base_path)
        print(f"  Created: {base_name} via {result}")

        # File 3: (2) variant
        name2 = "65e831585e46d38b8fba1b96c86fa0812eb7bcb7 (2).wav"
        path2 = f.parent / name2
        result2 = make_link(f, path2)
        print(f"  Created: {name2} via {result2}")

print()
print("=== Verify ===")
for pat in ["*ui*tuping*391160*", "*65e831585e46d38b8fba1b96c86fa0812eb7bcb7.wav", "*65e831585e46d38b8fba1b96c86fa0812eb7bcb7 (2)*"]:
    for f in SFX.rglob(pat):
        if f.is_file():
            print(f"  {f.relative_to(SFX)}")
