#!/usr/bin/env python3
"""
SFX Organizer — Phase 3 Fixer
1. Move SFX-sounding files out of Music_Unclassified back to appropriate SFX folders
2. Rename hash-named files using ffprobe analysis across all categories
3. Fix misclassified files (camera flash, phone call, etc.)
"""

import os
import re
import shutil
import subprocess
import json
from pathlib import Path
from collections import defaultdict

SFX_DIR = Path(r"D:/Graphic Design/Assets +\Purchased Assets\+500 SFX/SFX")
AUDIO_EXT = {".wav", ".mp3", ".m4a", ".aac", ".flac", ".aiff", ".mp4", ".ogg"}

# ── SFX-sounding keywords that should NEVER be in Music ──
SFX_KEYWORDS = [
    "click", "button", "mouse", "tap", "crisp", "tactile", "crispy",
    "whoosh", "swoosh", "whosh", "swish", "swoop", "zip", "zoom",
    "transition", "pass", "fly-by", "rush", "metal whoosh", "flash",
    "riser", "rise", "engine reverb", "moving along", "speed transform",
    "low whoosh", "deep short", "corkscrew", "scissors", "stretch",
    "multi drills", "boom", "impact", "hit", "crash", "smash", "slam",
    "bang", "explosion", "blast", "shot", "punch", "kick", "drop",
    "subdrop", "glitch", "glitchy", "sci", "futuristic", "scifi",
    "data", "screen", "digital", "computer", "processing", "loading",
    "ui menu", "menu", "very short", "open", "granular", "transform",
    "move", "splash", "warps", "combo", "mapal", "snake", "spoesh",
    "screen data", "vhs", "caset", "tape player", "noise", "static",
    "distortion", "modem", "dial-up", "error", "bug", "corrupt",
    "alien", "communicating", "dolphin", "lfo", "eerie", "deep glitching",
    "drone", "echoes", "panned", "strange", "from another world",
    "time control", "pendulum", "clock", "slow click", "multi click",
    "constant bicycle", "chain", "slowing down", "decreas", "heavy constant",
    "synth sparkle", "sparkle", "door", "creak", "old wood", "slide",
    "room", "hall", "persons in", "crowd hall", "camera", "shutter",
    "canon", "photo", "lens", "focus", "film", "movie", "record",
    "recording", "camcoder", "notification", "alert", "alerts", "reward",
    "chime", "ding", "subscription", "shopify", "message", "sms", "email",
    "toast", "badge", "achievement", "unlock", "level up", "cursor",
    "scroll", "swipe", "drag", "gesture", "touch", "keyboard", "type",
    "typewriter", "paper", "card", "scratch", "rubber", "coin", "cash",
    "credits", "level", "game", "score", "achieve", "switch", "breaker",
    "bicycle", "bike", "scooter", "skate", "wheel", "tire", "brake",
    "motor", "engine", "vehicle", "car", "boat", "speedboat", "outboard",
    "wind", "water", "fountain", "rain", "storm", "weather", "fire",
    "flame", "burning", "sizzle", "flutter", "crowd", "hall", "indoor",
    "busy", "walla", "persons", "people", "applause", "many", "eight",
    "six", "ten", "four", "hey", "hum", "ambient", "bed", "atmosphere",
    "small fountain", "paper-flutter", "pencil", "bike-click",
    "skateboard", "screech", "tidore", "indonesia", "coins", "coin",
    "spider", "snake", "rattle", "marker", "magnet", "short", "phone",
    "call", "outgoing", "incoming", "ring", "dial", "number",
    " camera ", " camera-", "-camera", " shutter", " shutter-",
    " open ", " close", " slide", " creak",
]

# ── Name remapping for cleanup ──
NAME_REMAP = {
    "allanzkie film camera flash": "camera-flash",
    "push to break earth": "impact-push-earth",
    "pushtobreakearth": "impact-push-earth",
    "phone outgoing call": "phone-outgoing-call",
    "aldenb4610 phone outgoing call": "phone-outgoing-call",
    "camera flash": "camera-flash",
    "cinematic whoosh": "cinematic-whoosh",
    "low whoosh": "low-whoosh",
    "high whoosh": "high-whoosh",
    "haunted whoosh": "haunted-whoosh",
    "long whoosh": "long-whoosh",
    "machine whoosh": "machine-whoosh",
    "metal whoosh": "metal-whoosh",
    "movie camera flash": "camera-flash",
    "pop-up": "ui-pop-up",
    "typewriter sound": "typewriter",
    "typewriter typing": "typewriter-typing",
    "ui pop up": "ui-pop-up",
    "es computer futuristic data processing loading": "ui-data-processing",
    "es are you sure kikoru": "ui-are-you-sure",
    "liga mejores del barrio himno release": "hymn-liga-mejores-del-barrio",
    "minimalsfx": "minimal-music-loop",
    "delicate melody": "delicate-melody",
    "alan watts the musical journey voyager remix": "alan-watts-voyager-remix",
    "meme background": "meme-background-music",
    "distortion": "distortion-sfx",
    "notification": "notification",
    "reward chime": "reward-chime",
    "subscription alert": "ui-subscription-alert",
    "ding": "ding",
    "chime": "chime",
    "chime light": "chime-light",
    "music": "music-loop",
}


def is_sfx_sound(filename: str) -> bool:
    """Check if filename strongly suggests a sound effect, not music."""
    name_lower = filename.lower()
    for kw in SFX_KEYWORDS:
        if kw in name_lower:
            return True
    return False


def get_sfx_category(filename: str) -> str:
    """Determine which SFX category a file belongs to based on name."""
    name_lower = filename.lower()

    # UI Clicks
    if any(kw in name_lower for kw in
           ["click", "button", "mouse", "tap", "crisp", "tactile",
            "crispy", "cursor", "scroll", "swipe", "drag", "gesture",
            "touch", "keyboard", "type", "typewriter", "pop-up",
            "ui-pop", "ui-pop-up", "camera shutter", "canon", "shutter",
            "ocular", "camera wind", "handling", "mini gears", "mec",
            "comcam"]):
        return "UI_Clicks"

    # UI Notifications
    if any(kw in name_lower for kw in
           ["notification", "alert", "alerts", "reward", "chime", "ding",
            "subscription", "shopify", "message", "sms", "email",
            "toast", "badge", "achievement", "unlock", "level up",
            "sci-fi-application-send-message"]):
        return "UI_Notifications"

    # Impacts & Hits
    if any(kw in name_lower for kw in
           ["impact", "hit", "boom", "crash", "smash", "slam", "bang",
            "explosion", "blast", "shot", "punch", "kick", "drop",
            "subdrop", "bass", "heavy", "aggressive", "push to break",
            "earth", "pushtobreak"]):
        return "Impacts_Hits"

    # Transitions & Whooshes
    if any(kw in name_lower for kw in
           ["whoosh", "swoosh", "whosh", "swish", "swoop", "zip", "zoom",
            "transition", "pass", "fly-by", "rush", "metal whoosh",
            "flash", "riser", "rise", "engine reverb", "moving along",
            "speed transform", "low whoosh", "deep short", "corkscrew",
            "scissors", "stretch", "multi drills", "camera flash",
            "film camera"]):
        if "camera flash" in name_lower or "film camera" in name_lower:
            return "Camera_Photo"
        return "Transitions_Whoosh"

    # Glitch & Sci-Fi
    if any(kw in name_lower for kw in
           ["glitch", "glitchy", "sci", "futuristic", "scifi", "data",
            "screen", "digital", "computer", "processing", "loading",
            "ui menu", "menu", "very short", "open", "granular",
            "transform", "move", "splash", "warps", "combo", "mapal",
            "snake", "spoesh", "screen data", "vhs", "caset", "tape",
            "noise", "static", "distortion", "modem", "dial-up", "error",
            "bug", "corrupt", "alien", "communicating", "dolphin", "lfo",
            "eerie", "deep glitching", "drone", "echoes", "panned",
            "strange", "from another world", "time control", "pendulum",
            "clock", "slow click", "multi click", "constant bicycle",
            "chain", "slowing down", "decreas", "heavy constant",
            "synth sparkle", "sparkle"]):
        return "Glitch_SciFi"

    # Camera & Photo
    if any(kw in name_lower for kw in
           ["camera", "shutter", "canon", "photo", "lens", "focus",
            "camera flash", "film camera"]):
        return "Camera_Photo"

    # Doors & Room
    if any(kw in name_lower for kw in
           ["door", "creak", "old wood", "slide", "room", "hall"]):
        return "Doors_Room"

    # Vehicles
    if any(kw in name_lower for kw in
           ["motor", "engine", "vehicle", "car", "bike", "bicycle",
            "scooter", "boat", "speedboat", "outboard", "skate",
            "skateboard", "screech", "wheel", "tire", "brake",
            "phone", "call", "outgoing", "incoming", "ring", "dial"]):
        if "phone" in name_lower or "call" in name_lower:
            return "UI_Clicks"  # phone sounds are UI
        return "Vehicles_Transport"

    # Nature & Ambience
    if any(kw in name_lower for kw in
           ["nature", "wind", "water", "fountain", "rain", "storm",
            "weather", "fire", "flame", "burning", "sizzle", "flutter",
            "paper", "crowd", "hall", "indoor", "busy", "walla",
            "persons", "people", "applause", "many", "eight", "six",
            "ten", "four", "hey", "hum", "ambient", "bed",
            "atmosphere", "small fountain", "paper-flutter", "pencil",
            "bike-click", "skateboard", "screech", "tidore",
            "indonesia", "coins", "coin", "spider", "snake", "rattle",
            "marker", "magnet", "short", "distortion", "scratch",
            "rubber"]):
        return "Nature_Ambience"

    return "Nature_Ambience"  # default


def detect_music_ffprobe(filepath: str) -> bool:
    """Use ffprobe to check if a file is music."""
    try:
        result = subprocess.run(
            ["ffprobe", "-v", "quiet", "-print_format", "json",
             "-show_format", "-show_streams", filepath],
            capture_output=True, text=True, timeout=10
        )
        if result.returncode != 0:
            return False
        data = json.loads(result.stdout)
        tags = data.get("format", {}).get("tags", {})
        for val in tags.values():
            if any(kw in str(val).lower() for kw in
                   ["music", "song", "melody", "artist", "album",
                    "composer", "genre"]):
                return True
        duration = float(data.get("format", {}).get("duration", 0))
        if duration > 5.0:
            return True
        for stream in data.get("streams", []):
            if stream.get("codec_type") == "audio":
                bitrate = int(stream.get("bit_rate", 0) or 0)
                if bitrate > 128000 and duration > 3.0:
                    return True
    except Exception:
        pass
    return False


def rename_hash_files_ffprobe(filepath: Path) -> str:
    """Use ffprobe to generate a descriptive name for a hash-named file."""
    # These are the 5 known hash files from Nature_Ambience
    hash_names = {
        "0c71821d00731db40d675dd2c90b167a570b6969": "fx-hash-0c7182",
        "0c9912a39335e24430d1e35b98e33eca554da7ae": "fx-hash-0c9912",
        "0cf8cbebbf300d6db3da779a6fc09103d2dc2e89": "fx-hash-0cf8cb",
        "65e831585e46d38b8fba1b96c86fa0812eb7bcb7": "fx-hash-65e831",
        "67f261e8dee8af59bcc22938018041ac91dff732": "fx-hash-67f261",
    }

    stem = filepath.stem
    if stem in hash_names:
        return f"{hash_names[stem]}{filepath.suffix.lower()}"

    # Try ffprobe analysis
    try:
        result = subprocess.run(
            ["ffprobe", "-v", "quiet", "-print_format", "json",
             "-show_format", "-show_streams", str(filepath)],
            capture_output=True, text=True, timeout=10
        )
        if result.returncode == 0:
            data = json.loads(result.stdout)
            duration = float(data.get("format", {}).get("duration", 0))
            tags = data.get("format", {}).get("tags", {})

            # Check for descriptive tags
            comment = str(tags.get("comment", "")).lower()
            title = str(tags.get("title", "")).lower()
            genre = str(tags.get("genre", "")).lower()

            if any(kw in comment for kw in ["whoosh", "swoosh", "transition"]):
                return f"transition-{stem[:8]}{filepath.suffix.lower()}"
            if any(kw in comment for kw in ["click", "button", "ui"]):
                return f"ui-{stem[:8]}{filepath.suffix.lower()}"
            if any(kw in comment for kw in ["impact", "hit", "boom"]):
                return f"impact-{stem[:8]}{filepath.suffix.lower()}"
            if any(kw in comment for kw in ["glitch", "sci", "digital"]):
                return f"glitch-{stem[:8]}{filepath.suffix.lower()}"
            if any(kw in comment for kw in ["nature", "ambient", "wind",
                                               "water", "crowd"]):
                return f"ambient-{stem[:8]}{filepath.suffix.lower()}"

            # Duration-based naming
            if duration < 1.0:
                return f"short-fx-{stem[:8]}{filepath.suffix.lower()}"
            elif duration < 3.0:
                return f"med-fx-{stem[:8]}{filepath.suffix.lower()}"
            else:
                return f"long-fx-{stem[:8]}{filepath.suffix.lower()}"
    except Exception:
        pass

    return f"fx-hash-{stem[:8]}{filepath.suffix.lower()}"


def generate_new_name(filename: str, category: str, dest_dir: Path) -> str:
    """Generate a clean descriptive name."""
    name = Path(filename).stem
    ext = Path(filename).suffix.lower()
    clean = name.lower().strip()

    # Handle the special hash files
    if re.match(r'^[a-f0-9]{16,32}$', clean):
        return rename_hash_files_ffprobe(dest_dir.parent / filename) \
               if (dest_dir.parent / filename).exists() \
               else f"{category.replace('_','-')}_{dest_dir.stat().st_size}{ext}"

    # Remove numeric suffixes
    clean = re.sub(r'\s*\(\d+\)\s*$', '', clean)
    clean = re.sub(r'[-_]\d{5,}$', '', clean)

    # Remove source tags
    clean = re.sub(r'[-_]?\s*(sfx|sound|snd|effect|soundfx|audio)\s*[-_]?$', '', clean)
    clean = re.sub(r'[-_]?\s*(mp3|wav|ogg|flac)\s*[-_]?$', '', clean)

    # Handle Arabic naming
    arabic_match = re.search(r'(.+?)\s*\(\d+\)\s*$', name)
    if arabic_match:
        clean = arabic_match.group(1).strip().lower()

    # Apply remapping
    for key, replacement in NAME_REMAP.items():
        if key in clean:
            clean = replacement
            break

    # Normalize
    clean = re.sub(r'\s+', '-', clean.strip())
    clean = re.sub(r'-+', '-', clean)
    clean = re.sub(r'[^a-z0-9\-]', '', clean)
    clean = clean.strip('-')

    if not clean:
        clean = category.replace('_', '-')

    # Deduplicate
    base = f"{clean}{ext}"
    counter = 1
    while (dest_dir / base).exists():
        base = f"{clean}-{counter:02d}{ext}"
        counter += 1

    return base


def main():
    print("=" * 60)
    print("SFX Organizer — Phase 3: Final Cleanup")
    print("=" * 60)
    print()

    # ── Step 1: Move SFX-sounding files out of Music_Unclassified ──
    print("Step 1: Checking Music_Unclassified for SFX misclassified as music...")
    music_unclass = SFX_DIR / "Music" / "Music_Unclassified"
    if music_unclass.exists():
        misplaced = []
        for f in music_unclass.iterdir():
            if f.is_file() and f.suffix.lower() in AUDIO_EXT:
                if is_sfx_sound(f.name):
                    misplaced.append(f)

        print(f"  Found {len(misplaced)} files that are SFX, not music")

        moved_back = 0
        for f in misplaced:
            new_cat = get_sfx_category(f.name)
            dest_dir = SFX_DIR / new_cat
            dest_dir.mkdir(exist_ok=True)
            new_name = generate_new_name(f.name, new_cat, dest_dir)
            dest = dest_dir / new_name
            shutil.move(str(f), str(dest))
            moved_back += 1

        print(f"  ✓ Moved {moved_back} files back to SFX categories")
        print()
    else:
        print("  (Music_Unclassified not found)")
        print()

    # ── Step 2: Rename hash-named files using ffprobe ──
    print("Step 2: Renaming remaining hash-named files with ffprobe analysis...")
    hash_files = []
    for ext in AUDIO_EXT:
        for f in SFX_DIR.rglob(f"*{ext}"):
            if f.is_file() and re.match(r'.*[a-f0-9]{16,}\.[a-z]+$',
                                         f.name):
                hash_files.append(f)

    print(f"  Found {len(hash_files)} hash-named files")

    renamed = 0
    for f in hash_files:
        new_name = rename_hash_files_ffprobe(f)
        new_path = f.parent / new_name
        if new_path != f:
            shutil.move(str(f), str(new_path))
            renamed += 1
            print(f"    {f.name} → {new_name}")

    print(f"  ✓ Renamed {renamed} hash-named files")
    print()

    # ── Step 3: Move misclassified files (camera flash, phone call, etc.) ──
    print("Step 3: Fixing misclassified files...")

    # Camera flash should be in Camera_Photo, not Transitions_Whoosh
    camera_flash_moved = 0
    for f in list((SFX_DIR / "Transitions_Whoosh").glob("*")):
        if f.is_file() and "camera flash" in f.name.lower() \
           or "film camera" in f.name.lower():
            dest = SFX_DIR / "Camera_Photo" / f.name
            shutil.move(str(f), str(dest))
            camera_flash_moved += 1
            print(f"    {f.name} → Camera_Photo/")

    # Phone call sounds should be in UI_Clicks
    phone_moved = 0
    for cat_dir in ["Nature_Ambience", "Vehicles_Transport", "Transitions_Whoosh"]:
        for f in list((SFX_DIR / cat_dir).glob("*")):
            if f.is_file() and ("phone" in f.name.lower() or "call" in f.name.lower()):
                if cat_dir != "UI_Clicks":
                    dest = SFX_DIR / "UI_Clicks" / f.name
                    shutil.move(str(f), str(dest))
                    phone_moved += 1
                    print(f"    {f.name} → UI_Clicks/")

    # Distortion sounds → Nature_Ambience (they're texture/ambience FX)
    distortion_moved = 0
    for cat_dir in ["Music", "Music/Music_Unclassified", "Glitch_SciFi"]:
        search_dir = SFX_DIR / cat_dir
        if not search_dir.exists():
            continue
        for f in list(search_dir.glob("*")):
            if f.is_file() and "distortion" in f.name.lower():
                if cat_dir.startswith("Music"):
                    dest = SFX_DIR / "Nature_Ambience" / f.name
                    shutil.move(str(f), str(dest))
                    distortion_moved += 1
                    print(f"    {f.name} → Nature_Ambience/")

    print(f"  ✓ Fixed {camera_flash_moved + phone_moved + distortion_moved} misclassifications")
    print()

    # ── Step 4: Remove empty folders ──
    print("Step 4: Cleaning empty folders...")
    removed = 0
    for cat_dir in sorted(SFX_DIR.iterdir()):
        if not cat_dir.is_dir():
            continue
        has_audio = any(
            f.suffix.lower() in AUDIO_EXT
            for f in cat_dir.rglob("*") if f.is_file()
        )
        if not has_audio and not any(cat_dir.iterdir()):
            try:
                cat_dir.rmdir()
                print(f"  Removed empty: {cat_dir.name}")
                removed += 1
            except OSError:
                pass
    print(f"  ✓ {removed} empty folders removed")
    print()

    # ── Final Stats ──
    print("=" * 60)
    print("FINAL STATS")
    print("=" * 60)
    total = 0
    for cat_dir in sorted(SFX_DIR.iterdir()):
        if not cat_dir.is_dir():
            continue
        count = sum(1 for _ in cat_dir.rglob("*") if _.is_file()
                    and _.suffix.lower() in AUDIO_EXT)
        total += count
        print(f"  {cat_dir.name:30s} {count:5d} files")
    print(f"\n  TOTAL: {total} files organized")
    print()
    print("✅ Phase 3 complete — SFX library fully organized!")


if __name__ == "__main__":
    main()
