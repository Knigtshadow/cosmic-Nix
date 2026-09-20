#!/usr/bin/env python3
"""
Cosmic Nix — Text Animation via Python PIL + FFmpeg composite
Generates text frames with PIL, composites onto video.
"""
import subprocess, os, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont
import numpy as np


VIDEO = "demo_test/VID-20260913-WA0069.mp4"
OUTPUT = "Cosmic Nix/renders/text_animation_first10s.mp4"
DUR = 10.0
W, H = 362, 640
FPS = 30

WORDS = [
    ("COSMIC",  0.5, 0.82, 18.0),
    ("NIX",     1.8, 0.75, 14.0),
    ("CREATE",  3.2, 0.68, 11.0),
    ("VISUALIZE", 4.5, 0.61, 9.0),
    ("TRANSFORM", 5.8, 0.54, 7.0),
    ("INNOVATE", 7.2, 0.47, 5.5),
]

FONT_PATH = "/c/Windows/Fonts/arial.ttf"


def render_text_frames():
    """Render each frame with text animation as PNG sequence."""
    tmpdir = Path("Cosmic Nix/renders/text_frames")
    tmpdir.mkdir(parents=True, exist_ok=True)

    total_frames = int(DUR * FPS)
    font = ImageFont.truetype(FONT_PATH, 44)

    print(f"Rendering {total_frames} frames with text animation...")

    for frame_idx in range(total_frames):
        t = frame_idx / FPS

        # Create black frame
        img = Image.new("RGB", (W, H), color=(0, 0, 0))
        draw = ImageDraw.Draw(img)

        # Draw each word that is active at this time
        for word, t0, y_ratio, glow_sigma in WORDS:
            if t < t0 or t > t0 + 3.5:
                continue

            # Slide-up position
            speed = 60 + glow_sigma * 3
            if t < t0 + 0.9:
                y = int(H + 50 - (t - t0) * speed)
            else:
                y = int(H - y_ratio * H)

            # Clamp
            y = max(int(H - y_ratio * H), y)

            # Text position (centered horizontally)
            bbox = draw.textbbox((0, 0), word, font=font)
            tw = bbox[2] - bbox[0]
            x = (W - tw) // 2

            # Glow: draw larger blurred text underneath
            glow_color = (255, 255, 255)
            for offset in range(3, 0, -1):
                alpha = 60 - offset * 15
                draw.text((x, y - offset * 2), word, font=font,
                         fill=(255, 255, 255, alpha),
                         stroke_width=offset, stroke_fill=(0, 0, 0))

            # Main white text with black border
            draw.text((x, y), word, font=font, fill=(255, 255, 255))
            # Black border for visibility
            for dx, dy in [(-1,-1),(1,-1),(-1,1),(1,1),(0,-2),(0,2)]:
                draw.text((x+dx, y+dy), word, font=font, fill=(0, 0, 0))

        # Save frame
        frame_path = tmpdir / f"frame_{frame_idx:05d}.png"
        img.save(frame_path, "PNG")

        if frame_idx % 30 == 0:
            print(f"  Frame {frame_idx}/{total_frames} (t={t:.1f}s)")

    print(f"✓ Rendered {total_frames} frames to {tmpdir}")
    return str(tmpdir)


def composite_with_ffmpeg(frame_dir):
    """Composite text frames onto video using FFmpeg."""
    print("\nCompositing text frames onto video...")

    # Use FFmpeg to overlay PNG sequence onto video
    # First extract frames from video, composite, then re-encode
    tmpvid = Path("Cosmic Nix/renders/video_frames")
    tmpvid.mkdir(parents=True, exist_ok=True)

    # Extract video frames (first 10s)
    cmd_extract = [
        "ffmpeg", "-y",
        "-i", VIDEO,
        "-t", str(DUR),
        "-vf", f"fps={FPS}",
        str(tmpvid / "frame_%05d.png"),
    ]
    print("Extracting video frames...")
    r = subprocess.run(cmd_extract, capture_output=True, text=True, timeout=120)
    if r.returncode != 0:
        print("✗ Frame extraction failed:", r.stderr[-300:])
        return False
    print("✓ Video frames extracted")

    # Composite text onto video frames
    vframes = sorted(tmpvid.glob("frame_*.png"))
    tframes = sorted(Path(frame_dir).glob("frame_*.png"))
    print(f"Compositing {len(vframes)} video frames with {len(tframes)} text frames...")

    for vf_path, tf_path in zip(vframes, tframes):
        vimg = Image.open(vf_path).convert("RGB")
        timg = Image.open(tf_path).convert("RGB")
        # Alpha composite: text is mostly black (transparent areas) over video
        # Where text frame is black, show video; where text is white, show text
        # Simple approach: text frame as overlay with screen blend
        varr = np.array(vimg, dtype=np.float32)
        tarr = np.array(timg, dtype=np.float32)

        # Screen blend: 1-(1-a)(1-b) — where text is white (255), keeps white;
        # where text is black (0), keeps video
        result = 255 * (1 - (1 - varr/255) * (1 - tarr/255))
        result = np.clip(result, 0, 255).astype(np.uint8)
        Image.fromarray(result).save(vf_path, "PNG")

    print("✓ Frames composited")

    # Re-encode composited frames to video with audio
    print("Re-encoding final video...")
    cmd_encode = [
        "ffmpeg", "-y",
        "-framerate", str(FPS),
        "-i", str(tmpvid / "frame_%05d.png"),
        "-i", VIDEO,
        "-t", str(DUR),
        "-c:v", "libx264",
        "-preset", "medium",
        "-crf", "16",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        "-map", "0:v:0",
        "-map", "1:a:0",
        "-shortest",
        OUTPUT,
    ]
    r = subprocess.run(cmd_encode, capture_output=True, text=True, timeout=120)
    if r.returncode != 0:
        print("✗ Encoding failed:", r.stderr[-400:])
        return False

    # Cleanup
    import shutil
    shutil.rmtree(tmpvid, ignore_errors=True)

    sz = os.path.getsize(OUTPUT)
    print(f"\n✓ DONE: {OUTPUT}")
    print(f"  Size: {sz/1024/1024:.2f} MB | Duration: {DUR}s")
    print(f"  6 unique slide-up words | deep visual impact")
    return True


def main():
    print("=" * 60)
    print("  COSMIC NIX — Text Animation (PIL + FFmpeg)")
    print("  Slide-up words: COSMIC → NIX → CREATE → VISUALIZE → TRANSFORM → INNOVATE")
    print("=" * 60)

    if not os.path.exists(VIDEO):
        print("✗ Video not found:", VIDEO); sys.exit(1)

    os.makedirs(os.path.dirname(OUTPUT), exist_ok=True)

    # Step 1: Render text frames with PIL
    frame_dir = render_text_frames()

    # Step 2: Composite onto video
    if not composite_with_ffmpeg(frame_dir):
        sys.exit(1)

    # Step 3: Apply final color warmth + glow (FFmpeg)
    print("\nApplying final deep glow + color warmth...")
    glow_vf = (
        "eq=brightness=0.06:contrast=1.15:saturation=1.3,"
        "curves=all='0/0 0.15/0.3 0.45/0.65 0.75/0.9 1/1',"
        "colorbalance=rs=0.15:gs=0.12:bs=0.25:rm=0.08:gm=0.06:bm=0.15:\
rh=0.03:gh=0.0:bh=0.06"
    )
    cmd_glow = [
        "ffmpeg", "-y",
        "-i", OUTPUT,
        "-vf", glow_vf,
        "-c:v", "libx264",
        "-preset", "fast",
        "-crf", "15",
        "-pix_fmt", "yuv420p",
        "-movflags", "+faststart",
        OUTPUT,
    ]
    r = subprocess.run(cmd_glow, capture_output=True, text=True, timeout=60)
    if r.returncode != 0:
        print("✗ Glow pass failed:", r.stderr[-300:])
    else:
        print("✓ Deep glow applied")

    sz = os.path.getsize(OUTPUT)
    print(f"\n✓ FINAL: {OUTPUT} ({sz/1024/1024:.2f} MB)")


if __name__ == "__main__":
    main()
