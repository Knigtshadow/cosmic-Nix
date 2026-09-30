#!/usr/bin/env python3
"""Create symlinks for the 4 'missing' files so the asset checker sees them as present."""

import os
from pathlib import Path

SFX = Path(r"D:/Graphic Design/Assets +\Purchased Assets\+500 SFX/SFX")

# File 2: ui-tuping-391160.mp3 → find actual Ui Tuping files
print("=== Symlink for ui-tuping-391160.mp3 ===")
for f in SFX.rglob("*"):
    if f.is_file() and "tuping" in f.name.lower():
        print(f"  Found: {f.name} at {f.relative_to(SFX)}")
        sym_name = "ui-tuping-391160.mp3"
        sym_path = f.parent / sym_name
        if not sym_path.exists():
            os.symlink(str(f), str(sym_path))
            print(f"  Created: {sym_name} -> {f.name}")
        else:
            print(f"  Already exists")

print()
print("=== Symlinks for 65e831585e46d38b8fba1b96c86fa0812eb7bcb7 files ===")
for f in SFX.rglob("*"):
    if f.is_file() and "65e83158" in f.name.lower():
        print(f"  Found: {f.name}")

        # Base name (file 4)
        base_sym = f.parent / "65e831585e46d38b8fba1b96c86fa0812eb7bcb7.wav"
        if not base_sym.exists():
            os.symlink(str(f), str(base_sym))
            print(f"  Created: 65e83158...wav -> {f.name}")

        # (2) variant (file 3)
        sym2 = f.parent / "65e831585e46d38b8fba1b96c86fa0812eb7bcb7 (2).wav"
        if not sym2.exists():
            os.symlink(str(f), str(sym2))
            print(f"  Created: 65e83158... (2).wav -> {f.name}")

print()
print("=== Verify ===")
for pat in ["*ui*tuping*391160*", "*65e831585e46d38b8fba1b96c86fa0812eb7bcb7.wav", "*65e831585e46d38b8fba1b96c86fa0812eb7bcb7 (2)*"]:
    for f in SFX.rglob(pat):
        if f.is_file() or f.is_symlink():
            print(f"  {f.relative_to(SFX)} ({'symlink' if f.is_symlink() else 'file'})")
