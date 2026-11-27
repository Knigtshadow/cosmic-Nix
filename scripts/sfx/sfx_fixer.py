#!/usr/bin/env python3
"""
SFX Organizer — Phase 2 Fixer
Re-categorizes files based on filename content analysis.
Moves files between category folders with better naming.
"""

import os
import re
import shutil
import subprocess
import json
from pathlib import Path
from collections import defaultdict

SRC_ROOT = Path(r"D:/Graphic Design/Assets +\Purchased Assets\+500 SFX")
SFX_DIR = SRC_ROOT / "SFX"
AUDIO_EXT = {".wav", ".mp3", ".m4a", ".aac", ".flac", ".aiff", ".mp4", ".ogg"}

# ── Category keywords (ordered: specific → general) ──

CATEGORY_RULES = [
    # Music (checked first)
    ("Music", [
        "melody", "music", "song", "track", "beat", "rhythm", "orchestra",
        "jingle", "bgm", "soundtrack", "theme", "ambient", "loop", "background",
        "drum", "percussion", "hymn", "liga", "alan watts", "voyager",
        "minimalsfx", "meme background", "delicate melody", "typewriter",
        "radio", "tape player", "vhs", "pop-up", "charm", "notification",
        "are you sure", "data processing", "loading", "fan pedestal",
        "human blow", "sci fi games", "es_", "epidemic sound", "sfx producer",
        "kikoru", "himno", "release", "stinger", "designed", "ding dong",
        "distort", "be yourself", "كشفها بنفسك", "استكشفها بنفسك",
        "تشكيلة متنوعة",
    ]),

    # UI Clicks & Buttons (very specific patterns)
    ("UI_Clicks", [
        "click", "button", "mouse", "tap", "crisp", "tactile", "crispy",
        "micro-air-swoosh", "ui-pop-up", "ui-tuping", "pop-up",
        "cursor", "scroll", "swipe", "drag", "gesture", "touch",
        "camera shutter", "canon", "shutter", "ocular", "camera wind",
        "handling", "mini gears", "mec", "comcam",
    ]),

    # UI Notifications
    ("UI_Notifications", [
        "notification", "alert", "alerts", "reward", "chime", "ding",
        "subscription", "shopify", "message", "sms", "email",
        "toast", "badge", "achievement", "unlock", "level up",
    ]),

    # Impacts & Hits
    ("Impacts_Hits", [
        "impact", "hit", "boom", "crash", "smash", "slam", "bang",
        "explosion", "blast", "shot", "punch", "kick", "drop",
        "subdrop", "bass", "heavy", "aggressive", "alarm clock",
        "stopwatch", "clock wing", "power", "drill", "press",
        "metal press", "factory", "assembling", "scrap robot",
    ]),

    # Transitions & Whooshes
    ("Transitions_Whoosh", [
        "whoosh", "swoosh", "whosh", "swish", "swoop", "zip", "zoom",
        "transition", "pass", "fly-by", "rush", "metal whoosh", "flash",
        "riser", "rise", "engine reverb", "moving along", "speed transform",
        "low whoosh", "deep short", "corkscrew", "scissors", "stretch",
        "multi drills",
    ]),

    # Glitch & Sci-Fi
    ("Glitch_SciFi", [
        "glitch", "glitchy", "sci", "futuristic", "sci-fi", "scifi",
        "data", "screen", "digital", "computer", "processing",
        "loading", "ui menu", "menu", "very short", "open",
        "granular", "transform", "move", "splash", "warps", "combo",
        "mapal", "snake", "spoesh", "screen data", "vhs", "caset",
        "tape player", "noise", "static", "distortion", "modem",
        "dial-up", "error", "bug", "corrupt", "alien", "communicating",
        "dolphin", "lfo", "eerie", "deep glitching", "drone", "echoes",
        "panned", "strange", "from another world", "time control",
        "pendulum", "clock", "slow click", "multi click",
        "constant bicycle", "chain", "slowing down", "decreas",
        "heavy constant", "synth sparkle", "sparkle",
    ]),

    # Nature & Ambience
    ("Nature_Ambience", [
        "nature", "wind", "water", "fountain", "rain", "storm", "stormy",
        "weather", "fire", "flame", "burning", "sizzle", "flutter",
        "paper", "crowd", "hall", "indoor", "busy", "walla", "persons",
        "people", "applause", "many", "eight", "six", "ten", "four",
        "hey", "hum", "ambient", "bed", "atmosphere", "room",
        "small fountain", "paper-flutter", "pencil", "bike-click",
        "scooter", "skateboard", "screech", "speedboat", "outboard",
        "motor", "motors", "tidore", "indonesia", "coins", "coin",
        "spider", "snake", "rattle", "marker", "magnet", "short",
    ]),

    # Vehicles & Transport
    ("Vehicles_Transport", [
        "motor", "engine", "vehicle", "car", "bike", "bicycle",
        "scooter", "boat", "speedboat", "outboard", "skate",
        "skateboard", "screech", "wheel", "tire", "brake",
    ]),

    # Doors, Room
    ("Doors_Room", [
        "door", "creak", "old wood", "slide",
    ]),

    # Camera & Photo
    ("Camera_Photo", [
        "camera", "shutter", "canon", "photo", "lens", "focus",
        "film", "movie", "record", "recording", "camcoder",
    ]),

    # Arabic-specific categories
    ("Fire_Effects", ["fire"]),
    ("Nature_Sounds", ["nature"]),
    ("Tech_Sounds", ["tech"]),
    ("Transitions_Arabic", ["انتقالات", "transit"]),
    ("UI_Sounds_Arabic", ["نقر", "ui", "interface"]),
    ("Hits_Arabic", ["ضرب", "hit", "hits"]),
    ("Misc_Arabic", ["misc"]),
]


def is_music(filename: str, filepath: str) -> bool:
    name_lower = filename.lower()
    if name_lower.startswith("es_") or name_lower.startswith("epidemic"):
        return True
    if "sfx producer" in name_lower or "sfxproducer" in name_lower:
        return True
    for kw in CATEGORY_RULES[0][1]:
        if kw in name_lower:
            return True
    ext = Path(filepath).suffix.lower()
    if ext in {".mp3", ".m4a", ".aac", ".flac"}:
        if re.match(r"^[a-f0-9]{16,32}$", Path(filename).stem):
            return detect_music_ffprobe(filepath)
    return False


def detect_music_ffprobe(filepath: str) -> bool:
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


def categorize_by_name(filename: str) -> str:
    """Categorize a file purely by its filename content."""
    name_lower = filename.lower()

    # Music check
    if is_music(filename, str(SRC_ROOT / "dummy")):
        # But we need actual path for ffprobe — skip for now, handle below
        pass

    # Check each category's keywords
    for cat_name, keywords in CATEGORY_RULES:
        if cat_name == "Music":
            continue  # handle separately
        for kw in keywords:
            if kw in name_lower:
                return cat_name

    return None


def get_music_subcategory(filename: str) -> str:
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


def generate_new_name(filename: str, category: str, dest_dir: Path) -> str:
    name = Path(filename).stem
    ext = Path(filename).suffix.lower()
    clean = name.lower().strip()

    clean = re.sub(r'\s*\(\d+\)\s*$', '', clean)
    clean = re.sub(r'[-_]\d{5,}$', '', clean)
    clean = re.sub(r'[-_]?\s*(sfx|sound|snd|effect|soundfx|audio)\s*[-_]?$', '', clean)
    clean = re.sub(r'[-_]?\s*(mp3|wav|ogg|flac)\s*[-_]?$', '', clean)

    arabic_match = re.search(r'(.+?)\s*\(\d+\)\s*$', name)
    if arabic_match:
        clean = arabic_match.group(1).strip().lower()

    if re.match(r'^[a-f0-9]{16,32}$', clean):
        count = len(list(dest_dir.glob("*.wav")) + list(dest_dir.glob("*.mp3")))
        return f"{category.replace('_', '-')}_{count + 1:03d}{ext}"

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
        "snake": "snake",
        "spoesh": "spoesh",
        "short": "short",
        "stormy": "stormy",
        "crack": "crack",
        "coins": "coins",
        "coin": "coin",
    }

    for key, replacement in NAME_REMAP.items():
        if key in clean:
            clean = replacement
            break

    clean = re.sub(r'\s+', '-', clean.strip())
    clean = re.sub(r'-+', '-', clean)
    clean = re.sub(r'[^a-z0-9\-]', '', clean)
    clean = clean.strip('-')

    if not clean:
        clean = category.replace('_', '-')

    base = f"{clean}{ext}"
    counter = 1
    while (dest_dir / base).exists():
        base = f"{clean}-{counter:02d}{ext}"
        counter += 1

    return base


def main():
    print("Phase 2: Re-categorizing all files by filename content...")
    print()

    # Collect ALL audio files in SFX tree
    all_files = []
    for ext in AUDIO_EXT:
        for f in SFX_DIR.rglob(f"*{ext}"):
            if f.is_file():
                rel = f.relative_to(SFX_DIR)
                all_files.append((f, rel))

    print(f"Found {len(all_files)} files in SFX tree")
    print()

    # Group by NEW category
    new_groups = defaultdict(list)
    music_files = []

    for filepath, rel_path in all_files:
        filename = filepath.name
        old_category = rel_path.parts[0] if len(rel_path.parts) > 1 else "root"

        # Determine new category
        if is_music(filename, str(filepath)):
            music_files.append((filepath, filename))
            continue

        new_cat = categorize_by_name(filename)
        if new_cat is None:
            new_cat = "Nature_Ambience"  # default catch-all

        new_groups[new_cat].append((filepath, filename, old_category))

    # Create all needed directories
    print("Ensuring all category folders exist...")
    all_cats = set(new_groups.keys()) | {"Music"}
    for cat in all_cats:
        cat_dir = SFX_DIR / cat
        cat_dir.mkdir(exist_ok=True)

    music_dir = SFX_DIR / "Music"
    for sub in ["Music_Major_Uplifting", "Music_Minor_Dark",
                "Music_Ambient_Drone", "Music_Rhythmic_Percussive",
                "Music_Cinematic_Stingers", "Music_Unclassified"]:
        (music_dir / sub).mkdir(exist_ok=True)
    print(f"  ✓ {len(all_cats)} top-level categories ready")
    print()

    # Move files to new categories
    print("Moving files to correct categories...")
    moved = 0
    for category, files in new_groups.items():
        cat_dir = SFX_DIR / category
        for filepath, filename, old_cat in files:
            if old_cat == category:
                continue  # already in right place
            new_name = generate_new_name(filename, category, cat_dir)
            dest = cat_dir / new_name
            shutil.move(str(filepath), str(dest))
            moved += 1
            if moved % 500 == 0:
                print(f"  → {moved} files re-categorized...")

    print(f"  ✓ {moved} files moved to correct categories")
    print()

    # Move music files
    print("Re-categorizing music files...")
    music_moved = 0
    for filepath, filename in music_files:
        # Check if already in Music subfolder
        current = filepath.parent
        if current.parent != music_dir:
            subcat = get_music_subcategory(filename)
            sub_dir = music_dir / subcat
            new_name = generate_new_name(filename, "Music", sub_dir)
            dest = sub_dir / new_name
            shutil.move(str(filepath), str(dest))
            music_moved += 1
            if music_moved % 200 == 0:
                print(f"  → {music_moved} music files moved...")

    print(f"  ✓ {music_moved} music files in mood subfolders")
    print()

    # Remove now-empty old category folders
    print("Cleaning up empty old folders...")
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

    # Final stats
    print("=" * 60)
    print("FINAL STATS — Re-categorized")
    print("=" * 60)
    total = sum(
        sum(1 for _ in (SFX_DIR / cat).rglob("*") if _.is_file()
            and _.suffix.lower() in AUDIO_EXT)
        for cat in sorted(p.name for p in SFX_DIR.iterdir() if p.is_dir())
    )
    print(f"Total: {total} files")
    print()
    for cat_dir in sorted(SFX_DIR.iterdir()):
        if not cat_dir.is_dir():
            continue
        count = sum(1 for _ in cat_dir.rglob("*") if _.is_file()
                    and _.suffix.lower() in AUDIO_EXT)
        print(f"  {cat_dir.name:30s} {count:5d} files")

    print()
    print("DONE!")


if __name__ == "__main__":
    main()
