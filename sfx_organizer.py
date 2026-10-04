#!/usr/bin/env python3
"""
SFX Organizer — Cosmic Nix
Moves 3,692 audio files from messy packs into a clean categorized tree.
No duplicates. Arabic pack categories merged into English. Music flagged → Music/.
Renames descriptively. No sidecar files.
"""

import os
import re
import shutil
import subprocess
import json
from pathlib import Path
from collections import defaultdict

# ── Config ──────────────────────────────────────────────────────────────
SRC_ROOT = Path(r"D:/Graphic Design/Assets +\Purchased Assets\+500 SFX")
DEST_ROOT = SRC_ROOT  # organize in-place (move, not copy)

AUDIO_EXT = {".wav", ".mp3", ".m4a", ".aac", ".flac", ".aiff", ".mp4", ".ogg"}


# ── Categorization ──────────────────────────────────────────────────────

MUSIC_KEYWORDS = [
    "melody", "music", "song", "track", "beat", "rhythm", "orchestra",
    "jingle", "bgm", "soundtrack", "theme", "ambient", "loop", "background",
    "drum", "percussion", "hymn", "liga", "alan watts", "voyager",
    "minimalsfx", "meme background", "delicate melody", "typewriter",
    "radio", "tape player", "vhs", "pop-up", "charm", "notification",
    "are you sure", "data processing", "loading", "fan pedestal",
    "human blow", "sci fi games", "es_", "epidemic sound", "sfx producer",
    "kikoru", "himno", "release", "stinger", "designed", "ding dong",
    "distort", "mov", "intended", "be yourself", "كشفها بنفسك",
    "استكشفها بنفسك", "تشكيلة متنوعة",
]


def is_music(filename: str, filepath: str) -> bool:
    """Determine if a file is music (not a sound effect)."""
    name_lower = filename.lower()

    if name_lower.startswith("es_") or name_lower.startswith("epidemic"):
        return True
    if "sfx producer" in name_lower or "sfxproducer" in name_lower:
        return True

    for kw in MUSIC_KEYWORDS:
        if kw in name_lower:
            return True

    ext = Path(filepath).suffix.lower()
    if ext in {".mp3", ".m4a", ".aac", ".flac"}:
        if re.match(r"^[a-f0-9]{16,32}$", Path(filename).stem):
            return detect_music_ffprobe(filepath)

    return False


def detect_music_ffprobe(filepath: str) -> bool:
    """Use ffprobe to detect if file is music-like (has melody/harmony)."""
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


def categorize_file(filename: str, rel_path: str) -> str:
    """Assign a category folder name based on filename analysis."""
    name_lower = filename.lower()
    pack = rel_path.lower()

    # ── Arabic pack: respect its own subfolder categories ──
    if "أضخم حزمة مؤثرات صوتية" in pack:
        arabic_map = {
            "fire": "Fire_Effects",
            "hits": "Hits_Arabic",
            "misc": "Misc_Arabic",
            "nature": "Nature_Sounds",
            "tech": "Tech_Sounds",
            "transitions": "Transitions_Arabic",
            "ui": "UI_Sounds_Arabic",
        }
        for sub, cat in arabic_map.items():
            if sub in pack:
                return cat
        # Root-level Arabic files — guess from name
        if any(kw in name_lower for kw in ["fire", "flame", "burn"]):
            return "Fire_Effects"
        if any(kw in name_lower for kw in ["nature", "water", "wind", "rain"]):
            return "Nature_Sounds"
        if any(kw in name_lower for kw in ["tech", "digital", "computer", "sci"]):
            return "Tech_Sounds"
        if is_music(filename, str(SRC_ROOT / rel_path)):
            return "Music"
        return "Misc_Arabic"

    # ── Astra Motion pack: use prefix-based categorization ──
    if "astra motion" in pack:
        if "uiglitch" in name_lower or "glitch" in name_lower:
            return "Glitch_SciFi"
        if "ambsci" in name_lower or "alien" in name_lower or "sci" in name_lower:
            return "Glitch_SciFi"
        if "clockmech" in name_lower or "clock" in name_lower:
            return "Glitch_SciFi"
        if "comcam" in name_lower or "camera" in name_lower:
            return "Camera_Photo"
        if "mecgear" in name_lower or "gear" in name_lower:
            return "Glitch_SciFi"
        if "toolhand" in name_lower or "toolpowr" in name_lower:
            return "Impacts_Hits"
        if "vehbike" in name_lower or "bike" in name_lower:
            return "Vehicles_Transport"
        if "riser" in name_lower or "engine" in name_lower:
            return "Transitions_Whoosh"
        if "synth" in name_lower or "sparkle" in name_lower:
            return "Glitch_SciFi"
        if "wind gusts" in name_lower:
            return "Nature_Ambience"
        if is_music(filename, str(SRC_ROOT / rel_path)):
            return "Music"
        return "Glitch_SciFi"

    # ── Top-level +100 High quality SFX P2 ──
    if "+100 High quality SFX P2" in pack:
        if is_music(filename, str(SRC_ROOT / rel_path)):
            return "Music"
        if any(kw in name_lower for kw in ["click", "button", "mouse",
                                              "crisp", "tactile"]):
            return "UI_Clicks"
        if any(kw in name_lower for kw in ["notification", "alert", "reward",
                                              "chime", "ding"]):
            return "UI_Notifications"
        if any(kw in name_lower for kw in ["impact", "boom", "hit", "crash",
                                              "slam"]):
            return "Impacts_Hits"
        if any(kw in name_lower for kw in ["whoosh", "swoosh", "transition",
                                              "riser", "flc"]):
            return "Transitions_Whoosh"
        if any(kw in name_lower for kw in ["glitch", "sci", "futuristic",
                                              "data", "screen"]):
            return "Glitch_SciFi"
        if any(kw in name_lower for kw in ["crowd", "hall", "persons",
                                              "applause", "people"]):
            return "Nature_Ambience"
        if any(kw in name_lower for kw in ["door", "room", "creak"]):
            return "Doors_Room"
        if any(kw in name_lower for kw in ["camera", "shutter", "canon"]):
            return "Camera_Photo"
        if any(kw in name_lower for kw in ["countdown", "spin", "numbers",
                                              "timer"]):
            return "UI_Clicks"
        if any(kw in name_lower for kw in ["paper", "pencil", "typewriter",
                                              "flutter"]):
            return "Nature_Ambience"
        if any(kw in name_lower for kw in ["motor", "engine", "bike",
                                              "scooter", "skate"]):
            return "Vehicles_Transport"
        if any(kw in name_lower for kw in ["water", "fountain", "rain", "wind",
                                              "storm"]):
            return "Nature_Ambience"
        if any(kw in name_lower for kw in ["magnet", "snake", "mapal",
                                              "spoesh", "short"]):
            return "Glitch_SciFi"
        if "granular" in name_lower or "transform" in name_lower:
            return "Glitch_SciFi"
        return "Nature_Ambience"

    # ── +500 SFX subfolders ──
    folder = Path(rel_path).name.lower()

    folder_map = {
        "camera": "Camera_Photo",
        "cinema": "Cinematic",
        "cinematic": "Cinematic",
        "glitch": "Glitch_SciFi",
        "impact": "Impacts_Hits",
        "loading": "UI_Notifications",
        "money": "UI_Notifications",
        "nature": "Nature_Ambience",
        "notification": "UI_Notifications",
        "papers": "Nature_Ambience",
        "paper": "Nature_Ambience",
        "pop": "UI_Clicks",
        "risers": "Transitions_Whoosh",
        "typing": "UI_Clicks",
        "ui": "UI_Clicks",
        "wooshes": "Transitions_Whoosh",
        "whoosh": "Transitions_Whoosh",
        "randoms": "Nature_Ambience",
        "temporary": "Nature_Ambience",
        "vibes": "Nature_Ambience",
        "alarm": "UI_Notifications",
        "all tings": "Nature_Ambience",
        "ambience": "Nature_Ambience",
        "level switch": "UI_Clicks",
        "plan": "Nature_Ambience",
        "pepsi": "Nature_Ambience",
    }

    if folder in folder_map:
        if folder in ("randoms", "temporary", "vibes", "all tings") \
           and is_music(filename, str(SRC_ROOT / rel_path)):
            return "Music"
        return folder_map[folder]

    # ── Fallback ──
    if is_music(filename, str(SRC_ROOT / rel_path)):
        return "Music"
    return "Nature_Ambience"


# ── Renaming ────────────────────────────────────────────────────────────

NAME_REMAP = {
    "applause of four people": "applause-four-people",
    "applause of four people in room": "applause-four-people-room",
    "eight persons in room": "crowd-eight-people-room",
    "many people in hall": "crowd-many-people-hall",
    "six persons": "crowd-six-people",
    "ten persons": "crowd-ten-people",
    "ten persons in hall": "crowd-ten-people-hall",
    "crowd hey": "crowd-hey",
    "crowd hall indoor busy walla": "crowd-busy-indoor-hall",
    "door creak": "door-creak",
    "door old wood close": "door-wood-close",
    "door open": "door-open",
    "door open close": "door-open-close",
    "door slide": "door-slide",
    "bike click": "bike-click",
    "button press": "button-press",
    "breaker switch": "breaker-switch",
    "canon camera shutter": "canon-camera-shutter",
    "cinematic boom": "cinematic-boom",
    "cinematic whoosh": "cinematic-whoosh",
    "classic game action negative": "game-action-negative",
    "countdown spin numbers": "countdown-spin-numbers",
    "crispy click": "crispy-click",
    "es are you sure": "ui-are-you-sure",
    "es computer futuristic data processing": "ui-data-processing",
    "es fan pedestal head adjust click": "ui-fan-pedestal-click",
    "es human blow candle": "human-blow-candle",
    "es sci fi games ui menu": "ui-sci-fi-menu",
    "flash whoosh swoosh": "flash-whoosh-swoosh",
    "glitchy": "glitch",
    "granular combo": "granular-combo",
    "granular transform move splash": "granular-transform-splash",
    "high shot": "high-shot",
    "hit": "hit",
    "impact engine turn off": "impact-engine-shutdown",
    "impact slowdown crushed": "impact-slowdown-crushed",
    "low whoosh": "low-whoosh",
    "metal whoosh": "metal-whoosh",
    "micro air swoosh": "micro-air-swoosh",
    "minimalsfx": "minimal-music-loop",
    "mouse click": "mouse-click",
    "moving along": "moving-along",
    "notification": "notification",
    "occer kicking a football": "football-kick",
    "paper flutter": "paper-flutter",
    "pencil": "pencil-writing",
    "pop up": "ui-pop-up",
    "radio": "radio-static",
    "reward chime": "reward-chime",
    "riser engine reverb": "riser-engine-reverb",
    "riser": "riser",
    "scooter": "scooter",
    "screen data": "screen-data",
    "shopify charm sound": "ui-shopify-charm",
    "short": "short-sfx",
    "skate board screech": "skateboard-screech",
    "small fountain": "small-fountain",
    "snake": "snake-rattle",
    "speed transform": "speed-transform",
    "speedboat outboard motors": "speedboat-outboard",
    "spoesh": "spoesh-sfx",
    "stormy": "stormy-weather",
    "subdrop low": "subdrop-low",
    "subscription alert": "ui-subscription-alert",
    "synth sparkle tone high pitch": "synth-sparkle-high-pitch",
    "tactile click": "tactile-click",
    "tape player": "tape-player",
    "typewriter sound effect": "typewriter",
    "ui pop up": "ui-pop-up",
    "ui tuping": "ui-typing",
    "vehbike heavy constant bicycle chain": "bike-chain-heavy",
    "vhs caset": "vhs-tape",
    "whoosh big": "whoosh-big",
    "whoosh fast": "whoosh-fast",
    "whoosh deep short": "whoosh-deep-short",
    "wind gusts": "wind-gusts",
    "marker": "marker",
    "mapal": "mapal-sfx",
    "magnet": "magnet",
    "motor": "motor",
    "crack": "crack",
    "snake": "snake",
    "spoesh": "spoesh",
    "short": "short",
    "stormy": "stormy",
}


def generate_new_name(filename: str, category: str, dest_dir: Path) -> str:
    """Generate a descriptive new filename based on the original."""
    name = Path(filename).stem
    ext = Path(filename).suffix.lower()
    clean = name.lower().strip()

    # Remove numeric suffixes like " (2)", " (1)"
    clean = re.sub(r'\s*\(\d+\)\s*$', '', clean)

    # Remove trailing ID numbers (e.g. button-press-382713)
    clean = re.sub(r'[-_]\d{5,}$', '', clean)

    # Remove source/domain tags
    clean = re.sub(r'[-_]?\s*(sfx|sound|snd|effect|soundfx|audio)\s*[-_]?$',
                   '', clean)
    clean = re.sub(r'[-_]?\s*(mp3|wav|ogg|flac)\s*[-_]?$', '', clean)

    # Handle Arabic naming: "something (123)" → "something"
    arabic_match = re.search(r'(.+?)\s*\(\d+\)\s*$', name)
    if arabic_match:
        clean = arabic_match.group(1).strip().lower()

    # If name is a hash, generate generic name
    if re.match(r'^[a-f0-9]{16,32}$', clean):
        count = len(list(dest_dir.glob("*.wav")) +
                    list(dest_dir.glob("*.mp3")))
        return f"{category.replace('_', '-')}_{count + 1:03d}{ext}"

    # Apply name remapping
    for key, replacement in NAME_REMAP.items():
        if key in clean:
            clean = replacement
            break

    # Normalize: lowercase, hyphens, remove special chars
    clean = re.sub(r'\s+', '-', clean.strip())
    clean = re.sub(r'-+', '-', clean)
    clean = re.sub(r'[^a-z0-9\-]', '', clean)
    clean = clean.strip('-')

    if not clean:
        clean = category.replace('_', '-')

    # Deduplicate in destination
    base = f"{clean}{ext}"
    counter = 1
    while (dest_dir / base).exists():
        base = f"{clean}-{counter:02d}{ext}"
        counter += 1

    return base


# ── Music mood categorization ──────────────────────────────────────────

def get_music_subcategory(filename: str, filepath: str) -> str:
    """Determine music subfolder based on mood/mode hints."""
    name_lower = filename.lower()

    if any(kw in name_lower for kw in [
            "happy", "uplift", "bright", "major", "cheer", "joy",
            "celebration", "triumphant", "positive", "charm"]):
        return "Music_Major_Uplifting"

    if any(kw in name_lower for kw in [
            "dark", "sad", "minor", "tense", "ominous", "melancholy",
            "sinister", "threatening", "dramatic", "suspense",
            "horror", "scary", "negative", "aggressive"]):
        return "Music_Minor_Dark"

    if any(kw in name_lower for kw in [
            "ambient", "drone", "background", "atmosphere", "bed",
            "meditation", "calm", "relax", "peaceful", "space",
            "stellar", "cosmic", "deep", "ethereal"]):
        return "Music_Ambient_Drone"

    if any(kw in name_lower for kw in [
            "beat", "rhythm", "percussion", "drum", "loop",
            "groove", "dance", "electronic", "synth", "bass",
            "punk", "rock", "metal", "hiphop"]):
        return "Music_Rhythmic_Percussive"

    if any(kw in name_lower for kw in [
            "stinger", "cinematic", "hit", "impact", "boom",
            "dramatic", "trailer", "short", "ding", "chime",
            "notification", "ui menu", "very short", "open"]):
        return "Music_Cinematic_Stingers"

    return "Music_Unclassified"


# ── Main ────────────────────────────────────────────────────────────────

def main():
    print(f"Source: {SRC_ROOT}")
    print(f"Destination: {DEST_ROOT}")
    print()

    # Collect all audio files (skip .thumbs)
    audio_files = []
    for ext in AUDIO_EXT:
        for f in SRC_ROOT.rglob(f"*{ext}"):
            if f.is_file():
                rel = f.relative_to(SRC_ROOT)
                if ".thumbs" in str(rel):
                    continue
                audio_files.append((f, rel))

    print(f"Found {len(audio_files)} audio files")
    print()

    # Group by category
    dest_groups = defaultdict(list)
    music_files = []

    for filepath, rel_path in audio_files:
        filename = filepath.name
        category = categorize_file(filename, str(rel_path))
        if category == "Music":
            music_files.append((filepath, rel_path, filename))
        else:
            dest_groups[category].append((filepath, rel_path, filename))

    # Create destination directories
    dest_sfx = DEST_ROOT / "SFX"
    dest_sfx.mkdir(exist_ok=True)

    print("Creating SFX category folders...")
    for cat in sorted(dest_groups.keys()):
        (dest_sfx / cat).mkdir(exist_ok=True)
        print(f"  ✓ {cat}/")

    music_dir = dest_sfx / "Music"
    music_dir.mkdir(exist_ok=True)
    for sub in ["Music_Major_Uplifting", "Music_Minor_Dark",
                "Music_Ambient_Drone", "Music_Rhythmic_Percussive",
                "Music_Cinematic_Stingers", "Music_Unclassified"]:
        (music_dir / sub).mkdir(exist_ok=True)
    print(f"  ✓ Music/ (6 mood subfolders)")
    print()

    # Move SFX files
    print("Moving SFX files...")
    moved = 0
    for category, files in dest_groups.items():
        cat_dir = dest_sfx / category
        for filepath, rel_path, filename in files:
            new_name = generate_new_name(filename, category, cat_dir)
            dest = cat_dir / new_name
            shutil.move(str(filepath), str(dest))
            moved += 1
            if moved % 500 == 0:
                print(f"  → {moved} files moved...")
    print(f"  ✓ {moved} SFX files organized")
    print()

    # Move music files
    print("Moving music files...")
    music_moved = 0
    for filepath, rel_path, filename in music_files:
        subcat = get_music_subcategory(filename, str(filepath))
        sub_dir = music_dir / subcat
        new_name = generate_new_name(filename, "Music", sub_dir)
        dest = sub_dir / new_name
        shutil.move(str(filepath), str(dest))
        music_moved += 1
        if music_moved % 200 == 0:
            print(f"  → {music_moved} music files moved...")
    print(f"  ✓ {music_moved} music files organized")
    print()

    # Stats
    print("=" * 60)
    print("FINAL STATS")
    print("=" * 60)
    total = moved + music_moved
    print(f"Total files organized: {total}")
    print()
    for cat_dir in sorted(dest_sfx.iterdir()):
        if cat_dir.is_dir():
            count = sum(1 for _ in cat_dir.rglob("*") if _.is_file() and
                        _.suffix.lower() in AUDIO_EXT)
            print(f"  {cat_dir.name:30s} {count:5d} files")
    print()

    # Clean up emptied source folders
    print("Cleaning up emptied source folders...")
    for dirpath, dirnames, filenames in os.walk(str(SRC_ROOT),
                                                 topdown=False):
        dp = Path(dirpath)
        if dp == SRC_ROOT or dp == dest_sfx:
            continue
        audio_left = any(
            f.suffix.lower() in AUDIO_EXT
            for f in dp.iterdir() if f.is_file()
        )
        if not audio_left and not any(dp.iterdir()):
            try:
                dp.rmdir()
                print(f"  Removed empty: {dp.name}")
            except OSError:
                pass
    print()
    print(f"DONE! All SFX organized in: {dest_sfx}/")


if __name__ == "__main__":
    main()
