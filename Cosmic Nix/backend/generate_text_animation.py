#!/usr/bin/env python3
"""
Cosmic Nix — On-Screen Text Animation Generator
Creates animated text overlay with slide-up effect and deep glow.
Generates and executes FFmpeg command to render first 10 seconds with text overlay.
"""
import subprocess
import json
import os
import sys
import time
from pathlib import Path


VIDEO_PATH = "demo_test/VID-20260913-WA0069.mp4"
OUTPUT_DIR = "Cosmic Nix/renders"
OUTPUT_FILE = f"{OUTPUT_DIR}/text_animation_first10s.mp4"
DURATION = 10.0

FONT_FILE = "/c/Windows/Fonts/arial.ttf"

# Important words with unique slide-up timing and glow levels
WORDS = [
    ("COSMIC",  0.5,  0.85, "+40"),
    ("NIX",     1.8,  0.78, "+30"),
    ("CREATE",  3.2,  0.72, "+25"),
    ("VISUALIZE", 4.5, 0.66, "+20"),
    ("TRANSFORM", 5.8, 0.60, "+15"),
    ("INNOVATE", 7.2, 0.54, "+10"),
]


def run_ffmpeg(cmd, timeout=180):
    """Run FFmpeg command and return success."""
    print("Running FFmpeg...")
    print("Command:", " ".join(cmd)[:200] + ("..." if len(" ".join(cmd)) > 200 else ""))
    print()
    try:
        result = subprocess.run(cmd, capture_output=True, text=True, timeout=timeout)
        if result.returncode != 0:
            err = result.stderr[-600:] if result.stderr else "No stderr"
            print(f"✗ FFmpeg failed (exit {result.returncode})")
            print("Error:", err)
            return False
        print(f"✓ Success — output: {OUTPUT_FILE}")
        return True
    except subprocess.TimeoutExpired:
        print("✗ FFmpeg timed out after", timeout, "seconds")
        return False
    except Exception as e:
        print(f"✗ Error: {e}")
        return False


def render_text_animation():
    """
    Render 10 seconds of video with animated slide-up text and deep glow.
    Uses FFmpeg drawtext with per-word slide-up animation and glow/post-processing.
    """
    # Verify video exists
    if not os.path.exists(VIDEO_PATH):
        print(f"✗ Video not found: {VIDEO_PATH}")
        return False

    print(f"Source video: {VIDEO_PATH}")
    print(f"Output: {OUTPUT_FILE}")
    print(f"Duration: {DURATION}s")
    print(f"Words to animate: {len(WORDS)}")
    for w, t, y, g in WORDS:
        print(f"  '{w}' — appears at {t}s, y={y}, glow={g}")
    print()

    # Build drawtext filters — one per word with unique slide-up
    filters = []
    for word, start_time, y_pos, glow_size in WORDS:
        glow_sigma = float(glow_size.replace("+", ""))

        # Slide-up expression: invisible below screen, slides up to target
        # Unique per word: faster slide for later words (more energetic)
        slide_speed = 60 + glow_sigma * 2  # px per second
        slide_expr = (
            f"if(lt(t,{start_time}),h+30,"
            f"if(lt(t,{start_time}+1.0),h+30-(t-{start_time})*{slide_speed},"
            f"max(h-{y_pos}*h,h+30-(t-{start_time})*{slide_speed})))"
        )

        filters.append(
            f"drawtext=text='{word}':fontcolor=white:fontsize=46:"
            f"x=(w-text_w)/2:y='{slide_expr}':"
            f"enable='between(t,{start_time},{start_time}+3)':"
            f"borderw=4:bordercolor=black@0.8:"
            f"shadowx=0:shadowy=0"
        )

    # Glow / deep effect: color enhancement + subtle bloom feel
    # Using curves + colorbalance + slight blur on highlights via format conversion
    glow_filter = (
        "eq=brightness=0.04:contrast=1.1:saturation=1.2,"
        "curves=all='0/0 0.25/0.45 0.6/0.82 1/1',"
        "colorbalance=rs=0.08:gs=0.08:bs=0.15:rm=0.04:gm=0.04:bm=0.08:\
rh=0.0:gh=0.0:bh=0.04"
    )

    full_filter = ",".join(filters) + "," + glow_filter

    cmd = [
        "ffmpeg", "-y",
        "-i", VIDEO_PATH,
        "-vf", full_filter,
        "-t", str(DURATION),
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "17",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        OUTPUT_FILE,
    ]

    return run_ffmpeg(cmd)


def render_with_glow_layers():
    """
    Advanced: render each word as separate glow layer and composite.
    Creates deep glow by rendering text with blur + color, then overlaying.
    """
    if not os.path.exists(VIDEO_PATH):
        print(f"✗ Video not found: {VIDEO_PATH}")
        return False

    os.makedirs(OUTPUT_DIR, exist_ok=True)

    # Build filtergraph for layered glow text
    # Strategy:
    #   [0:v] → drawtext word1 → blur → color enhance → overlay back
    #   then drawtext word2 on result → blur → color enhance → overlay
    #   ... repeat for each word

    fc_parts = []
    current_label = "0:v"

    for i, (word, start_time, y_pos, glow_size) in enumerate(WORDS):
        glow_sigma = float(glow_size.replace("+", ""))

        # Slide-up animation
        slide_speed = 50 + glow_sigma * 1.5
        slide_expr = (
            f"if(lt(t,{start_time}),h+30,"
            f"if(lt(t,{start_time}+1.2),h+30-(t-{start_time})*{slide_speed},"
            f"max(h-{y_pos}*h,h+30-(t-{start_time})*{slide_speed})))"
        )

        # Draw text on current composite
        text_label = f"t{i}"
        fc_parts.append(
            f"[{current_label}]drawtext=text='{word}':fontcolor=white:fontsize=48:"
            f"x=(w-text_w)/2:y='{slide_expr}':"
            f"enable='between(t,{start_time},{start_time}+3)':"
            f"borderw=4:bordercolor=black@0.7:"
            f"shadowx=0:shadowy=0[{text_label}]"
        )

        # Create glow layer from text (blur it)
        glow_label = f"g{i}"
        fc_parts.append(
            f"[{text_label}]gblur=sigma={glow_sigma}:steps=2,format=yuv420p[{glow_label}]"
        )

        # Color the glow (cyan/blue deep glow)
        glow_color_label = f"gc{i}"
        fc_parts.append(
            f"[{glow_label}]colorbalance=rs=-0.1:gs=0.0:bs=0.3:\
rm=-0.05:gm=0.0:bm=0.15:\
rh=-0.05:gh=0.0:bh=0.15:all=0.1[glowc{i}]"
        )

        # Overlay glow onto main composite (screen blend for glow feel)
        overlay_input = f"[glowc{i}]"
        next_label = f"comp{i}"
        if i == 0:
            fc_parts.append(
                f"[{text_label}][{overlay_input}]blend=all_mode=screen:all_opacity=0.6[{next_label}]"
            )
        else:
            fc_parts.append(
                f"[{next_label if i > 0 else text_label}][{overlay_input}]blend=all_mode=screen:all_opacity=0.5[{next_label}]"
            )

        current_label = f"[comp{i}]" if i == 0 else f"[comp{i}]"

    # Final: enhance contrast and color for deep scene feel
    fc_parts.append(
        f"[{current_label}]eq=brightness=0.03:contrast=1.08:saturation=1.15,"
        f"curves=all='0/0 0.3/0.5 0.65/0.85 1/1',"
        f"format=yuv420p[vout]"
    )

    filter_complex = ";".join(fc_parts)

    cmd = [
        "ffmpeg", "-y",
        "-i", VIDEO_PATH,
        "-filter_complex", filter_complex,
        "-map", "[vout]",
        "-t", str(DURATION),
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", "16",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        OUTPUT_FILE,
    ]

    return run_ffmpeg(cmd, timeout=240)


def render_simple_but_deep():
    """
    Focused approach: clean slide-up text + deep glow warmth.
    Each word slides up uniquely, stays on screen, with glow that matches scene mood.
    """
    if not os.path.exists(VIDEO_PATH):
        print(f"✗ Video not found: {VIDEO_PATH}")
        return False

    os.makedirs(OUTPUT_DIR, exist_ok=True)

    # Build per-word drawtext with unique slide-up and fade
    filters = []
    for idx, (word, start_time, y_pos, glow_size) in enumerate(WORDS):
        glow_sigma = float(glow_size.replace("+", ""))
        fade_duration = 0.8  # seconds to slide up

        # Unique slide-up: each word starts at different time and slides to its y position
        # Use ease-in-out feel: accelerate then settle
        y_expr = (
            f"if(lt(t,{start_time}),h+40,"
            f"if(lt(t,{start_time}+{fade_duration}),"
            f"h+40-(t-{start_time})/({fade_duration})*(h+40-(h-{y_pos}*h)),"
            f"h-{y_pos}*h))"
        )

        # Add a subtle scale-up as it slides (words appear larger as they arrive)
        # (simplified: just use fontsize variation per word based on importance)
        fontsize = 42 + idx * 2  # progressively larger

        filters.append(
            f"drawtext=text='{word}':fontcolor=white:fontsize={fontsize}:"
            f"x=(w-text_w)/2:y='{y_expr}':"
            f"enable='between(t,{start_time},{start_time}+4)':"
            f"borderw=5:bordercolor=black@0.85:"
            f"shadowx=0:shadowy=0"
        )

    # Deep glow post-processing: warm color grade + highlight bloom simulation
    # via curves lift in highlights + slight color warmth
    glow_post = (
        "eq=brightness=0.05:contrast=1.12:saturation=1.25,"
        "curves=all='0/0 0.2/0.35 0.5/0.7 0.8/0.92 1/1',"
        "colorbalance=rs=0.12:gs=0.10:bs=0.20:\
rm=0.06:gm=0.05:bm=0.12:\
rh=0.02:gh=0.0:bl=0.04"
    )

    full_vf = ",".join(filters) + "," + glow_post

    cmd = [
        "ffmpeg", "-y",
        "-i", VIDEO_PATH,
        "-vf", full_vf,
        "-t", str(DURATION),
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", "16",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        OUTPUT_FILE,
    ]

    return run_ffmpeg(cmd, timeout=200)


if __name__ == "__main__":
    print("=" * 60)
    print("  COSMIC NIX — On-Screen Text Animation")
    print("  First 10 seconds with slide-up words + deep glow")
    print("=" * 60)
    print()

    # Try the simple but deep approach first (most reliable)
    success = render_simple_but_deep()

    if not success:
        print("\nSimple approach failed, trying layered glow...")
        success = render_with_glow_layers()

    if success:
        fsize = os.path.getsize(OUTPUT_FILE) if os.path.exists(OUTPUT_FILE) else 0
        print(f"\nOutput: {OUTPUT_FILE} ({fsize / 1024 / 1024:.2f} MB)")
    else:
        print("\n✗ All approaches failed.")
        sys.exit(1)
