#!/usr/bin/env python3
"""
Generate official multi-resolution Cosmic Nix brand `.ico` and `.png` assets
matching AppLogo.tsx (twin neon-violet chevrons on dark Noir obsidian badge).
"""
from __future__ import annotations

from pathlib import Path
from PIL import Image, ImageDraw, ImageFilter

ROOT = Path(__file__).resolve().parent.parent


def render_brand_master(size: int = 1024) -> Image.Image:
    base = Image.new("RGBA", (size, size), (0, 0, 0, 0))

    # 1. Obsidian Noir squircle background
    bg = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    bdraw = ImageDraw.Draw(bg)
    margin = int(size * 0.05)
    radius = int(size * 0.22)
    bdraw.rounded_rectangle(
        [margin, margin, size - margin, size - margin],
        radius=radius,
        fill=(12, 13, 21, 255),
        outline=(168, 85, 247, 130),
        width=max(2, int(size * 0.022)),
    )
    base = Image.alpha_composite(base, bg)

    # Subtle radial violet aura behind chevrons
    aura = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    adraw = ImageDraw.Draw(aura)
    adraw.ellipse(
        [int(size * 0.18), int(size * 0.14), int(size * 0.82), int(size * 0.86)],
        fill=(168, 85, 247, 56),
    )
    aura = aura.filter(ImageFilter.GaussianBlur(radius=size * 0.09))
    base = Image.alpha_composite(base, aura)

    # 2. Gradient fill texture for chevrons (#F0ABFC -> #A855F7 -> #7C3AED)
    grad = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    gdraw = ImageDraw.Draw(grad)
    for y in range(size):
        t = y / max(1, size - 1)
        if t < 0.55:
            u = t / 0.55
            r = int(240 + (168 - 240) * u)
            g = int(171 + (85 - 171) * u)
            b = int(252 + (247 - 252) * u)
        else:
            u = (t - 0.55) / 0.45
            r = int(168 + (124 - 168) * u)
            g = int(85 + (58 - 85) * u)
            b = int(247 + (237 - 247) * u)
        gdraw.line([(0, y), (size, y)], fill=(r, g, b, 255))

    # 3. Mask matching AppLogo.tsx paths:
    #    outer chevron: (3,5) -> (12,20) -> (21,5)
    #    inner chevron: (8,5) -> (12,12) -> (16,5)
    def map_pt(vx: float, vy: float) -> tuple[float, float]:
        pad = size * 0.18
        span = size - 2 * pad
        return (pad + (vx / 24.0) * span, pad + (vy / 24.0) * span)

    def stroke_chevron(draw: ImageDraw.ImageDraw, pts: list[tuple[float, float]], width: int, fill):
        draw.line(pts, fill=fill, width=width, joint="curve")
        r = width * 0.5
        for px, py in pts:
            draw.ellipse([px - r, py - r, px + r, py + r], fill=fill)

    mask = Image.new("L", (size, size), 0)
    mdraw = ImageDraw.Draw(mask)
    outer_pts = [map_pt(3.0, 5.2), map_pt(12.0, 20.0), map_pt(21.0, 5.2)]
    inner_pts = [map_pt(8.0, 5.2), map_pt(12.0, 12.0), map_pt(16.0, 5.2)]
    stroke_chevron(mdraw, outer_pts, max(4, int(size * 0.088)), 255)
    stroke_chevron(mdraw, inner_pts, max(3, int(size * 0.068)), 255)

    # Outer glow around chevrons
    glow_mask = mask.filter(ImageFilter.GaussianBlur(radius=size * 0.032))
    glow_layer = Image.new("RGBA", (size, size), (192, 132, 252, 0))
    glow_layer.putalpha(glow_mask.point(lambda a: int(a * 0.45)))
    base = Image.alpha_composite(base, glow_layer)

    chevron_layer = Image.new("RGBA", (size, size), (0, 0, 0, 0))
    chevron_layer.paste(grad, (0, 0), mask)
    return Image.alpha_composite(base, chevron_layer)


def main() -> None:
    master = render_brand_master(1024)
    sizes = [(16, 16), (24, 24), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]

    out_icos = [
        ROOT / "frontend" / "electron" / "icon.ico",
        ROOT / "frontend" / "public" / "favicon.ico",
        ROOT / "CosmicNix.ico",
    ]
    for path in out_icos:
        path.parent.mkdir(parents=True, exist_ok=True)
        master.save(path, format="ICO", sizes=sizes)
        print("WROTE_ICO", path)

    png_out = ROOT / "frontend" / "public" / "logo-256.png"
    master.resize((256, 256), Image.Resampling.LANCZOS).save(png_out, format="PNG")
    print("WROTE_PNG", png_out)


if __name__ == "__main__":
    main()
