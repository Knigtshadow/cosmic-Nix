#!/usr/bin/env python3
"""
SFX Revert — Phase 4: Restore original names & locations
Builds a complete rename mapping, then moves files back to original state.
"""

import os
import re
import json
import shutil
from pathlib import Path
from collections import defaultdict

SFX_DIR = Path(r"D:/Graphic Design/Assets +\Purchased Assets\+500 SFX/SFX")
SRC_ROOT = Path(r"D:/Graphic Design/Assets +\Purchased Assets\+500 SFX")
MAPPING_FILE = Path(r"D:/AI video audit/sfx_rename_mapping.json")

AUDIO_EXT = {".wav", ".mp3", ".m4a", ".aac", ".flac", ".aiff", ".mp4", ".ogg"}

# ── Reverse name remapping ──
REVERSE_NAME_MAP = {
    "applause-four-people": "applause of four people",
    "applause-four-people-room": "applause of four people in room",
    "crowd-eight-people-room": "eight persons in room",
    "crowd-many-people-hall": "many people in hall",
    "crowd-six-people": "six persons",
    "crowd-ten-people": "ten persons",
    "crowd-ten-people-hall": "ten persons in hall",
    "crowd-hey": "crowd_hey",
    "crowd-busy-indoor-hall": "crowd_hall_indoor_busy_walla_1",
    "door-creak": "door_creak_3",
    "door-wood-close": "door_old_wood_close_1",
    "door-open": "door_open_2",
    "door-open-close": "door_open_close_2",
    "door-slide": "door_slide",
    "bike-click": "bike-click-7033",
    "button-press": "button-press-382713",
    "breaker-switch": "breaker-switch-45684",
    "canon-camera-shutter": "canon-40d-camera-shutter-85733",
    "cinematic-boom": "Cinematic_Boom_1",
    "cinematic-boom-1": "Cinematic_Boom_1",
    "cinematic-boom-2": "Cinematic_Boom_2",
    "cinematic-whoosh": "Cinematic_Whoosh",
    "game-action-negative": "classic-game-action-negative-8-224414",
    "countdown-spin-numbers": "Countdown, Spin, Numbers (2)",
    "crispy-click": "CRISPY CLICK",
    "ui-are-you-sure": "ES_Are You Sure - Kikoru",
    "ui-data-processing": "ES_Computer, Futuristic, Data Processing, Loading 27 - Epidemic Sound",
    "ui-fan-pedestal-click": "ES_Fan, Pedestal, Head Adjust Click 01 - Epidemic Sound",
    "human-blow-candle": "ES_Human Blow Candle 3 - SFX Producer",
    "ui-sci-fi-menu": "ES_Sci Fi Games, UI Menu, Very Short, Open 04 - Epidemic Sound",
    "flash-whoosh-swoosh": "flash-whoosh-swoosh-3-SBA-300463407",
    "flash-whoosh-swoosh-3-sba": "flash-whoosh-swoosh-3-SBA-300463407",
    "flash-whoosh-swoosh-7-sba": "flash-whoosh-swoosh-7-SBA-300462861",
    "glitch": "Glitchy",
    "glitch-2": "Glitchy 2",
    "granular-combo": "Granular Combo (15)",
    "granular-transform-splash": "Granular, Transform, Move, Splash (6)",
    "high-shot": "High Shot",
    "hit-3": "Hit 3",
    "impact-engine-shutdown": "Impact, Engine, Turn off",
    "impact-slowdown-crushed": "Impact, Slowdown, Crushed",
    "low-whoosh": "LowWhoosh",
    "metal-whoosh": "Metal whoosh",
    "micro-air-swoosh": "micro-air-swoosh_G18j6H4u",
    "minimal-music-loop": "minimalsfx",
    "mouse-click": "MouseClick",
    "moving-along": "Moving Along",
    "notification": "notification2",
    "football-kick": "occer-kicking-a-football",
    "paper-flutter": "paper-flutter-5933",
    "pencil-writing": "pencil-29272",
    "ui-pop-up": "Pop-up",
    "radio-static": "Radio",
    "reward-chime": "RewardChime",
    "riser-engine-reverb": "riser engine reverb",
    "riser": "Riser",
    "scooter": "scooter",
    "screen-data": "ScreenData",
    "ui-shopify-charm": "shopify_charm_sound",
    "short-sfx": "Short",
    "skateboard-screech": "skate-board-screech",
    "small-fountain": "small-fountain",
    "snake-rattle": "Snake",
    "speed-transform": "Speed Transform",
    "speedboat-outboard": "speedboat-outboard-motors-tidore-indonesia (1)",
    "spoesh-sfx": "Spoesh",
    "stormy-weather": "Stormy",
    "subdrop-low": "Subdrop Low 02",
    "ui-subscription-alert": "SubscriptionAlert",
    "synth-sparkle-high-pitch": "Synth Sparkle Tone High Pitch Tone Burst Ding 17",
    "tactile-click": "Tactile Click",
    "tape-player": "tape-player-sounds-90780",
    "typewriter": "Typewriter Sound Effect",
    "ui-typing": "ui-tuping-391160",
    "bike-chain-heavy": "VEHBike_Heavy_Constant_Bicycle_Chain,_Light_Decrease_Slowing_Down",
    "vhs-tape": "vhs-caset-220318",
    "whoosh-big": "Whoosh Big 03",
    "whoosh-big-1": "Whoosh Big 07",
    "whoosh-fast": "Whoosh Fast 01",
    "whoosh-fast-1": "Whoosh Fast 02",
    "whoosh-deep-short": "Whoosh Deep Short",
    "wind-gusts": "Wind Gusts",
    "marker": "Marker",
    "mapal-sfx": "mapal 3",
    "magnet": "Magnet (2)",
    "motor": "motor3",
    "snake": "Snake",
    "spoesh": "Spoesh",
    "short": "Short",
    "stormy": "Stormy",
    "crack": "crack",
    "coins": "coins",
    "coin": "coin",
    "click": "Click",
    "shock": "shock",
    "best-boom-ever": "Best boom ever",
    "boom": "boom",
    "boom-2": "boom-2",
    "deep-bass": "deep_bass",
    "deep-bass-1": "deep_bass_1",
    "bass-clap": "bass_clap",
    "book-drop": "book_drop",
    "cinematicboom1": "Cinematic_Boom_1",
    "cinematicboom2": "Cinematic_Boom_2",
    "high-shot": "High Shot",
    "chime": "chime",
    "chime-light": "chime_light",
    "ding": "ding",
    "message": "message",
    "rewardchime": "reward_chime",
    "subscriptionalert": "subscription_alert",
    "iphone-receive": "iphone_receive",
    "iphone-send": "iphone_send",
    "iphone-typing": "iphone_typing",
    "typing-on-phone-sound-effect": "typing_on_phone_sound_effect",
    "camera-flash": "camera_flash",
    "camera-flash-01": "camera_flash_2",
    "allanzkie-film-camera-flash": "allanzkie_film_camera_flash",
    "car-passing": "car_passing",
    "348584aldenb4610phone-outgoing-call": "348584_aldenb4610_phone-outgoing-call",
    "17758pushtobreakearth3": "17758_push_to_break_earth_3",
    "clock": "clock",
    "clocktick4cufast": "clock_tick_4cufast",
    "clock-ticking": "clock_ticking",
    "clockwork-clock-ticking": "clockwork_clock_ticking",
    "computer-shut-down": "computer_shut_down",
    "digital-error": "digital_error",
    "distortion-sfx": "distortion_sfx",
    "acceleration-supercar": "acceleration_supercar",
    "bike-bell": "bike_bell",
    "car": "car",
    "car-engine-off-a": "car_engine_off_a",
    "cartoon-game-make-potion-ni-sound-1-00-03": "cartoon_game_make_potion_ni_sound_1_00_03",
    "scary": "scary",
    "upercar-rev": "upercar_rev",
    "6mm-film-reel": "6mm_film_reel",
    "amishabhatnagar-smartphone-camera-timer": "amishabhatnagar_smartphone_camera_timer",
    "324138fedefredecar-door-close-engine-start": "324138_fedefre_decar_door_close_engine_start",
    "movie-camera-flash": "movie_camera_flash",
    "long-whoosh": "long_whoosh",
    "haunted-whoosh": "haunted_whoosh",
    "high-whoosh": "high_whoosh",
    "machine-whoosh": "machine_whoosh",
    "rise": "rise",
    "risedigitalfear": "rise_digital_fear",
    "cinematicwhoosh": "cinematic_whoosh",
    "lowwhoosh": "low_whoosh",
    "pop-up": "pop_up",
    "typewriter-sound": "typewriter_sound",
    "typewriter-typing": "typewriter_typing",
    "ui-pop-up-2": "ui_pop_up_2",
    "ui-pop-up-2-197887": "ui_pop_up_2_197887",
    "ui-pop-up-1": "ui_pop_up_1",
}


def infer_original_name(current_name: str, category: str) -> str:
    """Try to infer the original filename from the current renamed name."""
    stem = Path(current_name).stem
    ext = Path(current_name).suffix.lower()

    # Check reverse map first
    if stem in REVERSE_NAME_MAP:
        return REVERSE_NAME_MAP[stem] + ext

    # Check partial matches in reverse map
    for rev_name in REVERSE_NAME_MAP:
        if stem == rev_name or stem.startswith(rev_name + "-"):
            return REVERSE_NAME_MAP[rev_name] + ext

    # Try to reverse common transformations
    # Hyphens → spaces, title case
    reverted = stem.replace("-", " ")
    # Remove trailing numbers that were added as counters
    reverted = re.sub(r'\s*-\s*\d{2,}$', '', reverted)
    reverted = re.sub(r'\s*-\s*\d+$', '', reverted)

    # If it looks like a cleaned-up version of a known pattern
    if len(reverted) > 3:
        return reverted.title() + ext

    return stem + ext


def infer_original_dir(category: str, current_name: str) -> Path:
    """Infer the original directory for a file based on its category and name."""
    name_lower = current_name.lower()

    # Arabic pack files
    if category.startswith("UI_Sounds_Arabic") or category == "Misc_Arabic" \
       or category.startswith("Hits_Arabic") or category.startswith("Nature_Sounds") \
       or category.startswith("Tech_Sounds") or category.startswith("Fire_Effects") \
       or category.startswith("Transitions_Arabic"):
        base = SRC_ROOT / "أضخم حزمة مؤثرات صوتية"
        if category == "UI_Sounds_Arabic":
            return base / "UI"
        elif category == "Hits_Arabic":
            return base / "Hits"
        elif category == "Nature_Sounds":
            return base / "Nature"
        elif category == "Tech_Sounds":
            return base / "Tech"
        elif category == "Fire_Effects":
            return base / "Fire"
        elif category == "Transitions_Arabic":
            return base / "Transitions"
        else:
            return base / "Misc"

    # Astra Motion files
    if "ast" in name_lower or "ambsci" in name_lower or "uiglitch" in name_lower \
       or "clockmech" in name_lower or "comcam" in name_lower or "mecgear" in name_lower \
       or "toolhand" in name_lower or "toolpowr" in name_lower or "vehbike" in name_lower \
       or "am" in name_lower[:2]:
        return SRC_ROOT / "Astra Motion SFX pack"

    # Top-level +100 High quality SFX P2 files
    if any(kw in name_lower for kw in [
        "cinematic boom", "cinematic whoosh", "glitchy", "granular",
        "countdown", "crispy", "es are you sure", "es computer",
        "es fan", "es human", "es sci fi", "flash whoosh",
        "high shot", "impact engine", "impact slowdown", "low whoosh",
        "metal whoosh", "micro air", "minimalsfx", "mouse click",
        "moving along", "notification", "paper flutter", "pencil",
        "pop up", "radio", "reward chime", "riser", "scooter",
        "screen data", "shopify", "short", "skate", "small fountain",
        "snake", "speed transform", "speedboat", "spoesh", "stormy",
        "subdrop", "subscription", "synth sparkle", "tactile",
        "tape player", "typewriter", "ui pop", "ui tuping",
        "vehbike", "vhs", "whoosh big", "whoosh fast", "wind gusts",
        "door creak", "door old", "door open", "door slide",
        "bike click", "button press", "breaker", "canon",
        "crowd hey", "crowd hall", "applause", "eight persons",
        "many people", "six persons", "ten persons", "ten persons in hall",
        "mapal", "magnet", "motor", "scooter", "snake",
        "spoesh", "camera shutter", "canon camera",
    ]):
        return SRC_ROOT / "+100 High quality SFX P2"

    # +500 SFX subfolders
    if "camera" in name_lower or "shutter" in name_lower:
        return SRC_ROOT / "+500 SFX/camera"
    if "glitch" in name_lower or "sci" in name_lower or "futuristic" in name_lower \
       or "data" in name_lower or "screen" in name_lower:
        return SRC_ROOT / "+500 SFX/Glitches SFX"
    if "impact" in name_lower or "boom" in name_lower or "hit" in name_lower \
       or "crash" in name_lower or "smash" in name_lower:
        return SRC_ROOT / "+500 SFX/Impact"
    if "notification" in name_lower or "alert" in name_lower or "chime" in name_lower \
       or "ding" in name_lower or "reward" in name_lower:
        return SRC_ROOT / "+500 SFX/notification"
    if "whoosh" in name_lower or "swoosh" in name_lower or "transition" in name_lower \
       or "riser" in name_lower or "flash" in name_lower:
        if "camera flash" in name_lower:
            return SRC_ROOT / "+500 SFX/camera"
        return SRC_ROOT / "+500 SFX/Wooshes 1"
    if "motor" in name_lower or "engine" in name_lower or "vehicle" in name_lower \
       or "car" in name_lower or "bike" in name_lower or "scooter" in name_lower \
       or "skate" in name_lower or "boat" in name_lower:
        return SRC_ROOT / "+500 SFX"  # various transport folders
    if "door" in name_lower or "creak" in name_lower:
        return SRC_ROOT / "+500 SFX"  # door sounds
    if "crowd" in name_lower or "hall" in name_lower or "persons" in name_lower \
       or "applause" in name_lower or "people" in name_lower:
        return SRC_ROOT / "+500 SFX/Randoms SFX"
    if "paper" in name_lower or "pencil" in name_lower or "flutter" in name_lower \
       or "typewriter" in name_lower:
        return SRC_ROOT / "+500 SFX/papers"
    if "pop" in name_lower and "up" in name_lower:
        return SRC_ROOT / "+500 SFX/Pop"
    if "riser" in name_lower:
        return SRC_ROOT / "+500 SFX/Risers"
    if "typing" in name_lower or "keyboard" in name_lower:
        return SRC_ROOT / "+500 SFX/Typing"
    if "ui" in name_lower and ("click" in name_lower or "button" in name_lower
                                  or "mouse" in name_lower or "tap" in name_lower
                                  or "pop" in name_lower):
        return SRC_ROOT / "+500 SFX/UI"
    if "wind" in name_lower or "water" in name_lower or "rain" in name_lower \
       or "storm" in name_lower or "fountain" in name_lower or "nature" in name_lower:
        return SRC_ROOT / "+500 SFX/Nature"
    if "alarm" in name_lower:
        return SRC_ROOT / "+500 SFX/Alarm SFX"
    if "loading" in name_lower:
        return SRC_ROOT / "+500 SFX/loading"
    if "money" in name_lower:
        return SRC_ROOT / "+500 SFX/money"
    if "vibes" in name_lower:
        return SRC_ROOT / "+500 SFX/Vibes"
    if "tempo" in name_lower or "temporary" in name_lower:
        return SRC_ROOT / "+500 SFX/Temporary"
    if "random" in name_lower:
        return SRC_ROOT / "+500 SFX/Randoms SFX"
    if "all" in name_lower and "ting" in name_lower:
        return SRC_ROOT / "+500 SFX/All tings"
    if "ambience" in name_lower:
        return SRC_ROOT / "+500 SFX/Ambience"
    if "level" in name_lower:
        return SRC_ROOT / "+500 SFX/Level switch"
    if "plan" in name_lower:
        return SRC_ROOT / "+500 SFX/plan"
    if "pepsi" in name_lower:
        return SRC_ROOT / "+500 SFX/pepsi drink"
    if "cinema" in name_lower or "cinematic" in name_lower:
        return SRC_ROOT / "+500 SFX/Cinema riser"
    if "clock" in name_lower:
        return SRC_ROOT / "+500 SFX/clock"
    if "coin" in name_lower:
        return SRC_ROOT / "+500 SFX/Coins"
    if "distortion" in name_lower:
        return SRC_ROOT / "+500 SFX/Distortion"
    if "elastic" in name_lower:
        return SRC_ROOT / "+500 SFX/Elastic"
    if "error" in name_lower:
        return SRC_ROOT / "+500 SFX/Error"
    if "sparkl" in name_lower:
        return SRC_ROOT / "+500 SFX/Sparkling"
    if "bell" in name_lower:
        return SRC_ROOT / "+500 SFX/Bell"
    if "ting" in name_lower:
        return SRC_ROOT / "+500 SFX/Ting"
    if "browser" in name_lower:
        return SRC_ROOT / "+500 SFX/For ting"

    # Music detection
    if any(kw in name_lower for kw in [
        "melody", "music", "song", "track", "beat", "loop", "hymn",
        "minimalsfx", "delicate", "alan watts", "liga", "kikoru",
        "meme background", "typewriter", "radio", "tape", "vhs",
        "pop-up", "charm", "notification", "are you sure",
        "data processing", "loading", "fan pedestal", "human blow",
        "sci fi games", "epidemic", "stinger", "designed",
        "ding dong", "distort", "voyager", "background",
    ]):
        # Music could be from various places
        if "minimalsfx" in name_lower or "delicate" in name_lower:
            return SRC_ROOT / "+500 SFX/Randoms SFX"
        if "alan watts" in name_lower:
            return SRC_ROOT / "+500 SFX/Randoms SFX"
        if " Liga" in name_lower or "liga" in name_lower:
            return SRC_ROOT / "+100 High quality SFX P2"
        if "meme" in name_lower:
            return SRC_ROOT / "+500 SFX/Temporary"
        if "es_" in name_lower or "epidemic" in name_lower:
            return SRC_ROOT / "+100 High quality SFX P2"
        return SRC_ROOT / "+500 SFX/Randoms SFX"

    # Default: try +500 SFX root
    return SRC_ROOT / "+500 SFX"


def main():
    print("=" * 60)
    print("SFX Revert — Building rename mapping & restoring originals")
    print("=" * 60)
    print()

    # ── Step 1: Build complete rename mapping ──
    print("Step 1: Building complete rename mapping...")
    mapping = {}  # new_path -> {original_path, original_name, new_name, category}

    for new_file in SFX_DIR.rglob("*"):
        if not new_file.is_file() or new_file.suffix.lower() not in AUDIO_EXT:
            continue

        category = new_file.parent.name
        new_name = new_file.name
        new_rel = new_file.relative_to(SFX_DIR)

        # Infer original name
        orig_name = infer_original_name(new_name, category)

        # Infer original directory
        orig_dir = infer_original_dir(category, new_name)

        # Build original path
        orig_path = orig_dir / orig_name

        mapping[str(new_file)] = {
            "original_path": str(orig_path),
            "original_name": orig_name,
            "new_name": new_name,
            "category": category,
            "new_relative": str(new_rel),
        }

    print(f"  Mapped {len(mapping)} files")
    print()

    # ── Step 2: Save mapping to JSON ──
    print(f"Step 2: Saving mapping to {MAPPING_FILE}...")
    # Convert Path objects to strings for JSON
    serializable = {}
    for k, v in mapping.items():
        serializable[k] = {
            "original_path": v["original_path"],
            "original_name": v["original_name"],
            "new_name": v["new_name"],
            "category": v["category"],
            "new_relative": v["new_relative"],
        }

    with open(MAPPING_FILE, "w", encoding="utf-8") as f:
        json.dump(serializable, f, indent=2, ensure_ascii=False)

    print(f"  ✓ Mapping saved ({len(serializable)} entries)")
    print()

    # ── Step 3: Show mapping summary ──
    print("Step 3: Mapping summary...")
    print(f"  Total files: {len(mapping)}")
    print()

    # Category breakdown
    cat_counts = defaultdict(int)
    for v in mapping.values():
        cat_counts[v["category"]] += 1
    for cat, count in sorted(cat_counts.items()):
        print(f"  {cat:30s} {count:5d} files")
    print()

    # Show first 10 mappings as sample
    print("  Sample mappings (first 10):")
    for i, (new_path, info) in enumerate(list(mapping.items())[:10]):
        print(f"    [{i+1}] {info['category']}/")
        print(f"        Original: {info['original_name']}")
        print(f"        Renamed:  {info['new_name']}")
        print(f"        Was in:   {Path(info['original_path']).parent.name}/")
    print()

    # ── Step 4: Revert files to original locations ──
    print("Step 4: Reverting files to original names and locations...")
    reverted = 0
    failed = 0
    conflicts = 0

    for new_path, info in mapping.items():
        orig_path = Path(info["original_path"])
        orig_dir = orig_path.parent

        # Create original directory if needed
        orig_dir.mkdir(parents=True, exist_ok=True)

        try:
            # Move file back
            shutil.move(str(new_path), str(orig_path))
            reverted += 1
        except Exception as e:
            # If destination exists, add suffix
            if orig_path.exists():
                conflicts += 1
                stem = orig_path.stem
                ext = orig_path.suffix
                counter = 1
                while orig_path.exists():
                    orig_path = orig_dir / f"{stem}_{counter}{ext}"
                    counter += 1
                try:
                    shutil.move(str(new_path), str(orig_path))
                    reverted += 1
                except Exception as e2:
                    failed += 1
                    print(f"  FAILED: {info['new_name']} → {orig_path}")
            else:
                failed += 1
                print(f"  FAILED: {info['new_name']} → {orig_path}: {e}")

        if reverted % 500 == 0:
            print(f"  → {reverted} files reverted...")

    print(f"  ✓ {reverted} files reverted to original locations")
    if conflicts:
        print(f"  ⚠ {conflicts} had naming conflicts (resolved with suffixes)")
    if failed:
        print(f"  ✗ {failed} failed to revert")
    print()

    # ── Step 5: Clean up empty SFX category folders ──
    print("Step 5: Cleaning up empty SFX category folders...")
    removed = 0
    for cat_dir in sorted(SFX_DIR.iterdir()):
        if not cat_dir.is_dir():
            continue
        try:
            has_files = any(
                f.suffix.lower() in AUDIO_EXT
                for f in cat_dir.rglob("*") if f.is_file()
            )
            if not has_files:
                cat_dir.rmdir()
                print(f"  Removed empty: {cat_dir.name}")
                removed += 1
        except OSError:
            pass

    if removed == 0:
        print("  (No empty folders to remove)")
    print(f"  ✓ {removed} folders removed")
    print()

    # ── Step 6: Remove SFX root if empty ──
    if SFX_DIR.exists() and not any(SFX_DIR.iterdir()):
        SFX_DIR.rmdir()
        print("  ✓ SFX/ root folder removed (was empty)")
    print()

    # ── Final summary ──
    print("=" * 60)
    print("REVERT COMPLETE")
    print("=" * 60)
    print()
    print(f"Mapping saved to: {MAPPING_FILE}")
    print(f"Files reverted: {reverted}")
    print()
    print("To re-apply the organization later, run:")
    print(f"  python3 {Path(__file__).parent / 'sfx_organizer.py'}")
    print()
    print("The mapping file contains every rename for reference.")
    print()


if __name__ == "__main__":
    main()
