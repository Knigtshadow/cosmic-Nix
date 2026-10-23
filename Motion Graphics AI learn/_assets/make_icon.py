"""
Generate a distinctive folder icon (.ico) for the 'Motion Graphics AI learn' folder.
Design: cosmic purple gradient rounded square, play-triangle (video) + film-strip
motif, spark of three glowing nodes (AE diamond, Pr triangle, Resolve fusion circle).
Multi-resolution ICO: 16/32/48/64/128/256 px.
"""
from PIL import Image, ImageDraw, ImageFilter
import os

S = 1024  # supersampled canvas, downscaled at the end


def lerp(a, b, t):
    return tuple(int(a[i] + (b[i] - a[i]) * t) for i in range(3))


def rounded_rect(draw, box, radius, fill=None, outline=None, width=1):
    draw.rounded_rectangle(box, radius=radius, fill=fill,
                           outline=outline, width=width)


def make_icon():
    img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(img)

    # --- outer glow ---
    glow = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(glow)
    rounded_rect(gd, (96, 96, S - 96, S - 96), 210, (139, 92, 246, 255))
    glow = glow.filter(ImageFilter.GaussianBlur(70))
    img = Image.alpha_composite(img, glow)
    d = ImageDraw.Draw(img)

    # --- base squircle with cosmic gradient (deep violet -> indigo -> cyan hint) ---
    grad = Image.new("RGBA", (S, S), (0, 0, 0, 0))
    gd = ImageDraw.Draw(grad)
    top = (76, 29, 149)       # violet-900
    mid = (124, 58, 237)      # violet-600
    bot = (30, 64, 175)       # blue-800
    for y in range(160, S - 160):
        t = y / (S - 160)
        col = lerp(top, mid, t) if t < 0.55 else lerp(mid, bot, (t - 0.55) / 0.45)
        gd.line([(160, y), (S - 160, y)], fill=col + (255,))
    mask = Image.new("L", (S, S), 0)
    md = ImageDraw.Draw(mask)
    rounded_rect(md, (160, 160, S - 160, S - 160), 190, 255)
    img.paste(grad, (0, 0), mask)
    d = ImageDraw.Draw(img)

    # subtle inner highlight stroke
    rounded_rect(d, (160, 160, S - 160, S - 160), 190,
                 outline=(196, 181, 253, 120), width=10)

    # --- film perforation strip (top & bottom) ---
    perf = (15, 10, 40, 160)
    strip_y = [(190, 258), (S - 258, S - 190)]
    for y0, y1 in strip_y:
        rounded_rect(d, (160, y0, S - 160, y1), 30, fill=perf)
        n = 9
        margin = 60
        pw = (S - 320 - margin * 2) / n
        for i in range(n):
            x0 = 160 + margin + i * pw + pw * 0.22
            x1 = x0 + pw * 0.56
            rounded_rect(d, (x0, y0 + 14, x1, y1 - 14), 8,
                         fill=(88, 28, 135, 200))

    # --- three orbit nodes: AE (diamond), Premiere (triangle), Resolve (circle) ---
    cy = S // 2
    r = 300
    nodes = [
        (cy - 120, (251, 191, 36), "diamond"),    # amber — AE
        (cy + 150, (56, 189, 248), "triangle"),   # cyan  — Premiere
        (cy - 10, (248, 113, 113), "circle"),     # red   — Resolve
    ]
    for cx, color, shape in nodes:
        rr = 62
        if shape == "diamond":
            d.polygon([(cx, cy - 90), (cx + 90, cy), (cx, cy + 90), (cx - 90, cy)],
                      fill=color, outline=(255, 255, 255, 200))
        elif shape == "triangle":
            d.polygon([(cx, cy - 82), (cx + 82, cy + 58), (cx - 82, cy + 58)],
                      fill=color, outline=(255, 255, 255, 200))
        else:
            d.ellipse((cx - 84, cy - 84, cx + 84, cy + 84),
                      fill=color, outline=(255, 255, 255, 200))

    # orbit ring
    d.ellipse((cy - r - 60, cy - r - 60, cy + r + 60, cy + r + 60),
              outline=(216, 180, 254, 150), width=8)

    # --- central play button ---
    d.ellipse((cy - 150, cy - 150, cy + 150, cy + 150),
              fill=(17, 12, 41, 235), outline=(233, 213, 255, 255), width=12)
    d.polygon([(cy - 62, cy - 88), (cy - 62, cy + 88), (cy + 92, cy)],
              fill=(233, 213, 255, 255))

    # downscale & save multi-res ico
    out_dir = os.path.dirname(os.path.abspath(__file__))
    sizes = [(16, 16), (32, 32), (48, 48), (64, 64), (128, 128), (256, 256)]
    img.resize((256, 256), Image.LANCZOS).save(
        os.path.join(out_dir, "icon.png")
    )
    img.resize((256, 256), Image.LANCZOS).save(
        os.path.join(out_dir, "folder-icon.ico"),
        format="ICO", sizes=sizes,
    )
    print("icon written OK")


make_icon()
