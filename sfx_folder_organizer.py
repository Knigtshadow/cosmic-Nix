#!/usr/bin/env python3
"""
Organize D:/Graphic Design/Assets +\Purchased Assets/SFX/ — 2,405 flat audio files.
Categorize by vibe/intent, rename descriptively, music → mode-based folders.
Move (not copy). Skip sidecar. Descriptive lowercase-hyphenated names.
"""

import os
import re
import shutil
import json
from pathlib import Path
from collections import defaultdict

SRC = Path(r"D:/Graphic Design/Assets +\Purchased Assets/SFX")
AUDIO_EXT = {".wav", ".mp3", ".m4a", ".aac", ".flac", ".aiff", ".mp4", ".ogg"}
MUSIC_EXT = {".wav", ".mp3", ".m4a", ".aac", ".flac", ".aiff", ".mp4", ".ogg"}

MAPPING = {}
MUSIC_DETAILS = {}  # name → {tempo, energy, instruments, mode}

# ── Category rules ──────────────────────────────────────────────

def categorize(filename: str, is_music: bool) -> str:
    name = filename.lower().replace(".", " ").replace("_", " ").replace("-", " ")
    if is_music:
        mood = detect_music_mode(filename, name)
        return f"Music_{mood}"
    # UI / interface
    if any(w in name for w in ["click", "button", "tap", "ui", "interface",
            "menu", "toggle", "switch", "select", "checkbox", "cursor",
            "mouse", "scroll", "type", "keyboard", "key", "enter"]):
        return "UI_Clicks"
    # Notifications
    if any(w in name for w in ["notify", "alert", "message", "incoming",
            "ring", "buzz", "chime", "reminder", "push", "popup",
            "toast", "ding", "notification", "new mail", "email"]):
        return "UI_Notifications"
    # Doors / room tones
    if any(w in name for w in ["door", "room", "ambient", "interior",
            "house", "hallway", "lobby"]):
        return "Doors_Room"
    # Camera / photo
    if any(w in name for w in ["camera", "photo", "flash", "shutter",
            "lens", "take a picture", "snapshot", "selfie"]):
        return "Camera_Photo"
    # Vehicles / transport
    if any(w in name for w in ["car", "vehicle", "engine", "motor",
            "wheel", "traffic", "train", "plane", "flight", "ship",
            "boat", "bus", "scooter", "driving", "race", "mpv"]):
        return "Vehicles_Transport"
    # Transitions / whoosh
    if any(w in name for w in ["whoosh", "swoosh", "swish", "transition",
            "fade", "wipe", "zoom", "blur", "pass", "rush", "fly",
            "scene change", "cut to", "morph", "smooth"]):
        return "Transitions_Whoosh"
    # Impacts / hits
    if any(w in name for w in ["hit", "impact", "punch", "strike", "smash",
            "crash", "boom", "thud", "bump", "knock", "shot", "explosion",
            "blast", "crack", "snap", "bang", "gong", "drum hit"]):
        return "Impacts_Hits"
    # Nature / ambience
    if any(w in name for w in ["nature", "forest", "rain", "wind", "ocean",
            "water", "river", "bird", "animal", "fire", "thunder", "storm",
            "outdoor", "park", "field", "garden", "countryside", "waves",
            "beach", "lake", "stream", "insect", "frog", "cricket"]):
        return "Nature_Ambience"
    # Glitch / sci-fi / tech
    if any(w in name for w in ["glitch", "sci-fi", "sci fi", "cyber",
            "futuristic", "electronic", "digital", "hologram", "laser",
            "alien", "robot", "space", "power", "energy", "modem",
            "static", "interference", "error", "malfunction"]):
        return "Glitch_SciFi"
    # Generic SFX — likely misc
    return "Misc_Arabic"

def detect_music_mode(filename: str, name: str) -> str:
    """Detect music mode/mood for subfolder naming."""
    # Known Epidemic Sound / SFX Producer tags
    es_match = re.search(r'ES_(.+?)(?:\s*-\s*.+)?$', filename)
    sp_match = re.search(r'SFX Producer\s+(.+?)(?:\s*-\s*.+)?$', filename)
    if es_match:
        desc = es_match.group(1).lower()
    elif sp_match:
        desc = sp_match.group(1).lower()
    else:
        desc = name

    # Mode detection from keywords
    if any(w in desc for w in ["uplift", "happy", "bright", "cheerful",
            "positive", "energetic", "motivational", "triumphant",
            "celebration", "party", "dance", "major", "optimistic",
            "inspirational", "adventure", "fun", "playful", "joy"]):
        return "Major_Uplifting"
    if any(w in desc for w in ["dark", "sad", "melancholy", "minor",
            "dramatic", "tense", "suspense", "ominous", "scary", "horror",
            "emotional", "somber", "gloomy", "moody", "intense",
            "aggressive", "epic", "war", "battle", "loss"]):
        return "Minor_Dark"
    if any(w in desc for w in ["ambient", "drone", "atmospheric", "spacey",
            "meditative", "calm", "peaceful", "ethereal", "hazy",
            "floating", "ambient pad", "texture", "slow", "minimal",
            "soundscape", "environment", "background", "bed"]):
        return "Ambient_Drone"
    if any(w in desc for w in ["rhythmic", "beat", "percussion", "drum",
            "groove", "loop", "dance", "electronic beat", "pulse",
            "driving", "steady", "tempo", "bounce"]):
        return "Rhythmic_Percussive"
    if any(w in desc for w in ["cinematic", "stinger", "tense", "swell",
            "orchestral", "score", "dramatic cue", "hit point",
            " Dramatic", " action", " trailer"]):
        return "Cinematic_Stingers"
    # Epidemic Sound-specific mode hints
    if "sound" in desc and "track" not in desc:
        return "Cinematic_Stingers"
    return "Unclassified"

def clean_name(filename: str) -> str:
    """Produce a descriptive lowercase-hyphenated name from a filename."""
    base = Path(filename).stem
    ext = Path(filename).suffix.lower()
    # Strip Epidemic Sound / SFX Producer source tags
    base = re.sub(r'^\s*ES_\s*', '', base)
    base = re.sub(r'\s*-\s*Epidemic Sound\s*$', '', base)
    base = re.sub(r'\s*-\s*SFX Producer\s*$', '', base)
    base = re.sub(r'\s*-\s*Audiojungle\s*$', '', base)
    # Normalize whitespace and special chars
    base = base.replace("_", " ").replace("-", " ")
    base = re.sub(r'\s+', ' ', base).strip()
    # Title-case then lowercase-hyphenate
    words = base.split()
    cleaned = "-".join(w.lower() for w in words if w.lower() not in
                       {"the", "a", "an", "of", "and", "or", "in", "on",
                        "to", "for", "with", "by", "from", "is", "it"})
    if not cleaned:
        cleaned = base.lower().replace(" ", "-")
    # Remove trailing numbers like "01", "02" if redundant, keep meaningful
    cleaned = re.sub(r'[-_]\d{2,}$', '', cleaned)
    return cleaned[:120] if cleaned else None

def generate_unique(dest_dir: Path, name: str, ext: str) -> Path:
    """Return a unique path in dest_dir, adding numeric suffix if needed."""
    stem = name
    counter = 1
    candidate = dest_dir / f"{stem}{ext}"
    while candidate.exists():
        candidate = dest_dir / f"{stem}-{counter:02d}{ext}"
        counter += 1
    return candidate

# ── Main ─────────────────────────────────────────────────────────

def main():
    if not SRC.exists():
        print(f"Source not found: {SRC}")
        return

    audio_files = []
    for f in SRC.rglob("*"):
        if f.is_file() and f.suffix.lower() in AUDIO_EXT:
            audio_files.append(f)

    print(f"Found {len(audio_files)} audio files to organize.")

    if not audio_files:
        return

    # Create destination (inside SRC)
    dest_root = SRC / "Organized_SFX"
    if dest_root.exists():
        shutil.rmtree(dest_root)
    dest_root.mkdir()

    # Track renames
    rename_log = []

    for src in audio_files:
        filename = src.name
        name_lower = filename.lower()
        is_music = False

        # Music detection
        if any(tag in name_lower for tag in ["epidemic sound", "sfx producer",
                "audiojungle"]) or any(kw in name_lower for kw in
                ["melody", "music", "song", "track", "beat", "rhythm",
                "orchestra", "jingle", "bgm", "soundtrack", "theme",
                "ambient music", "background music", "drum loop",
                "percussion loop", "hymn", "choir", "vocal",
                "instruments", "piano", "guitar", "synth", "drums",
                "alan watts", "voyager", "minimalsfx", "crystalline",
                "delicate melody"]):
            is_music = True
        # Secondary: hash-named files > 5s or > 128kbps
        elif re.match(r'^[a-f0-9]{16,}\.mp3$', filename, re.I):
            try:
                import subprocess
                info = subprocess.run(
                    ["ffprobe", "-v", "quiet", "-print_format", "json",
                     "-show_format", str(src)],
                    capture_output=True, text=True, timeout=10
                )
                if info.returncode == 0:
                    import json as j
                    fmt = j.loads(info.stdout).get("format", {})
                    dur = float(fmt.get("duration", 0))
                    br = int(fmt.get("bit_rate", 0))
                    if dur > 5 or br > 128000:
                        is_music = True
            except Exception:
                pass

        category = categorize(filename, is_music)
        ext = src.suffix.lower()
        cleaned = clean_name(filename)

        if not cleaned:
            cleaned = filename.replace(ext, "").lower().replace(" ", "-")

        new_name = generate_unique_name(dest_root / category, cleaned, ext)

        dest_dir = dest_root / category
        dest_dir.mkdir(exist_ok=True)

        dest = dest_dir / new_name
        shutil.move(str(src), str(dest))

        rel = dest.relative_to(SRC)
        rename_log.append({
            "original": filename,
            "original_path": str(src),
            "new_name": new_name,
            "category": category,
            "destination": str(dest),
            "relative": str(rel),
            "is_music": is_music
        })

    # Write mapping
    mapping_file = SRC.parent / "sfx_2_mapping.json"
    with open(mapping_file, "w", encoding="utf-8") as f:
        json.dump(rename_log, f, indent=2, ensure_ascii=False)

    # Remove empty source dirs
    for d in sorted(SRC.rglob("*"), reverse=True):
        if d.is_dir() and not any(d.iterdir()):
            d.rmdir()

    # Report
    cats = defaultdict(int)
    music_cats = defaultdict(int)
    for entry in rename_log:
        cats[entry["category"]] += 1
        if entry["is_music"]:
            music_cats[entry["category"]] += 1

    print(f"\nOrganized {len(rename_log)} files into {len(cats)} categories:")
    for cat, count in sorted(cats.items()):
        music_tag = f"  [{music_cats[cat]} music]" if cat.startswith("Music_") else ""
        print(f"  {cat}/  {count} files{music_tag}")

    print(f"\nMapping saved: {mapping_file}")

def generate_unique_name(dest_dir: Path, stem: str, ext: str) -> str:
    """Return a unique filename in dest_dir."""
    candidate = dest_dir / f"{stem}{ext}"
    if not candidate.exists():
        return f"{stem}{ext}"
    counter = 1
    while True:
        candidate = dest_dir / f"{stem}-{counter:02d}{ext}"
        if not candidate.exists():
            return f"{stem}-{counter:02d}{ext}"
        counter += 1

if __name__ == "__main__":
    main()
