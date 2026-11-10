#!/usr/bin/env python3
"""
SFX Restore — Uses the original mapping file to restore files to EXACT original paths.
The previous revert used heuristics and got many paths wrong.
"""

import os
import shutil
import json
from pathlib import Path

SFX_DIR = Path(r"D:/Graphic Design/Assets +\Purchased Assets\+500 SFX/SFX")
MAPPING_FILE = Path(r"D:/AI video audit/sfx_rename_mapping.json")
AUDIO_EXT = {".wav", ".mp3", ".m4a", ".aac", ".flac", ".aiff", ".mp4", ".ogg"}


def main():
    print("=" * 60)
    print("SFX Restore — Using original mapping for exact restoration")
    print("=" * 60)
    print()

    # Load the original mapping
    with open(MAPPING_FILE, encoding="utf-8") as f:
        mapping = json.load(f)

    print(f"Loaded {len(mapping)} entries from mapping")
    print()

    # Current files in SFX/ folder
    current_sfx_files = {}
    for f in SFX_DIR.rglob("*"):
        if f.is_file() and f.suffix.lower() in AUDIO_EXT:
            current_sfx_files[str(f)] = f.name

    print(f"Current files in SFX/: {len(current_sfx_files)}")
    print()

    # Restore each file using the EXACT original path from mapping
    restored = 0
    missing_source = 0
    conflicts = 0

    for new_path_str, info in mapping.items():
        orig_path = Path(info["original_path"])
        orig_dir = orig_path.parent
        expected_name = info["original_name"]

        # Find the file in SFX/ that corresponds to this mapping entry
        # The mapping key is the new_path (in SFX/), but files may have been
        # moved by the heuristic revert. Search for matching filename.
        found_source = None

        # First, try the exact new_path from mapping
        new_path = Path(new_path_str)
        if new_path.exists():
            found_source = new_path
        else:
            # Search in SFX/ for a file with matching name
            # The current name might be the "new_name" from mapping
            expected_new = info.get("new_name", "")
            if expected_new:
                for f in SFX_DIR.rglob("*"):
                    if f.is_file() and f.suffix.lower() in AUDIO_EXT:
                        if f.name == expected_new or f.stem == Path(expected_new).stem:
                            found_source = f
                            break

        if found_source is None:
            # Last resort: search by original name
            for f in SFX_DIR.rglob("*"):
                if f.is_file() and f.suffix.lower() in AUDIO_EXT:
                    if f.name == expected_name or f.stem == Path(expected_name).stem:
                        found_source = f
                        break

        if found_source is None:
            # Check if file is already at original path
            if orig_path.exists():
                # Already restored! Verify name matches
                if orig_path.name == expected_name:
                    restored += 1
                    continue
                else:
                    # Wrong name at original path — rename it
                    new_dest = orig_dir / expected_name
                    if not new_dest.exists():
                        orig_path.rename(new_dest)
                        restored += 1
                        continue
                    else:
                        # Conflict — add suffix
                        counter = 1
                        while new_dest.exists():
                            new_dest = orig_dir / f"{Path(expected_name).stem}_{counter}{orig_path.suffix}"
                            counter += 1
                        orig_path.rename(new_dest)
                        restored += 1
                        continue
            else:
                # Check if file exists anywhere with this original name
                for f in Path(r"D:/Graphic Design/Assets +\Purchased Assets\+500 SFX").rglob("*"):
                    if f.is_file() and f.suffix.lower() in AUDIO_EXT:
                        if f.name == expected_name:
                            found_source = f
                            break

        if found_source is None:
            missing_source += 1
            print(f"  MISSING SOURCE: {expected_name} (mapped from {new_path_str})")
            continue

        # Ensure destination directory exists
        orig_dir.mkdir(parents=True, exist_ok=True)

        # Move file to original path
        dest = orig_path

        if dest == found_source:
            # Already at correct location
            restored += 1
            continue

        if dest.exists():
            # Conflict — add suffix
            conflicts += 1
            counter = 1
            stem = dest.stem
            ext = dest.suffix
            while dest.exists():
                dest = orig_dir / f"{stem}_{counter}{ext}"
                counter += 1
            shutil.move(str(found_source), str(dest))
            restored += 1
            print(f"  CONFLICT: {expected_name} → {dest.name} (original taken, used suffix)")
        else:
            shutil.move(str(found_source), str(dest))
            restored += 1

        if restored % 500 == 0:
            print(f"  → {restored} files restored...")

    print(f"\n  ✓ {restored} files restored to exact original paths")
    if missing_source:
        print(f"  ✗ {missing_source} files could not be found")
    if conflicts:
        print(f"  ⚠ {conflicts} naming conflicts resolved with suffixes")
    print()

    # Clean up empty SFX/ subdirectories
    print("Cleaning up empty SFX/ subfolders...")
    removed = 0
    for cat_dir in sorted(SFX_DIR.iterdir()):
        if not cat_dir.is_dir():
            continue
        try:
            has_audio = any(
                f.suffix.lower() in AUDIO_EXT
                for f in cat_dir.rglob("*") if f.is_file()
            )
            if not has_audio and not any(cat_dir.iterdir()):
                cat_dir.rmdir()
                print(f"  Removed empty: {cat_dir.name}")
                removed += 1
        except OSError:
            pass

    if removed == 0:
        print("  (No empty folders)")
    print(f"  ✓ {removed} folders removed")
    print()

    # Remove SFX/ root if empty
    if SFX_DIR.exists():
        remaining = list(SFX_DIR.rglob("*"))
        if not remaining:
            SFX_DIR.rmdir()
            print("  ✓ SFX/ root folder removed")
    print()

    # Final stats
    print("=" * 60)
    print("RESTORE COMPLETE")
    print("=" * 60)

    # Count files at original paths
    restored_count = 0
    for info in mapping.values():
        if Path(info["original_path"]).exists():
            restored_count += 1

    print(f"Files at original paths: {restored_count}/{len(mapping)}")
    print()

    # Show by pack
    from collections import Counter
    packs = Counter()
    for info in mapping.values():
        orig = Path(info["original_path"])
        if orig.exists():
            parts = orig.parts
            if "أضخم" in str(parts):
                packs["أضخم حزمة مؤثرات صوتية"] += 1
            elif "+100 High quality" in str(parts):
                packs["+100 High quality SFX P2"] += 1
            elif "Astra Motion" in str(parts):
                packs["Astra Motion SFX pack"] += 1
            elif "_Mister Horse" in str(parts):
                packs["_Mister Horse Previews"] += 1
            elif "+500 SFX" in str(parts):
                packs["+500 SFX (all subdirs)"] += 1
            else:
                packs["Other"] += 1

    print("Files restored by pack:")
    for pack, count in packs.most_common():
        print(f"  {pack:35s} {count:5d}")
    print(f"  {'TOTAL':35s} {sum(packs.values()):5d}")


if __name__ == "__main__":
    main()
