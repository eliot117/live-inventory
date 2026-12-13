"""Draws .claude-plugin/icon.png (1024x1024) and docs/media/social-preview.png (1280x640) from the pet frames.

Usage, from the repo root: python assets/build-social.py . docs/media/social-preview.png .claude-plugin/icon.png
Needs Pillow and the Segoe UI fonts (Windows)."""
import json, re, sys
from PIL import Image, ImageDraw, ImageFont

repo = sys.argv[1]
src = open(f"{repo}/hooks/pet-clawd.ts", encoding="utf-8").read()
sheet = json.loads(re.search(r"export const CLAWD: PetSheet = (\{.*\})\s*$", src, re.S).group(1))
pal = sheet["palette"]


def pet(anim="idle", frame=0, scale=10):
    rows = sheet["animations"][anim]["frames"][frame]["px"]
    w, h = sheet["w"], sheet["h"]
    im = Image.new("RGBA", (w * scale, h * scale), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    for y, row in enumerate(rows):
        for x, ch in enumerate(row):
            if ch in pal:
                d.rectangle([x * scale, y * scale, (x + 1) * scale - 1, (y + 1) * scale - 1], fill=pal[ch])
    return im


def rounded(im, r):
    mask = Image.new("L", im.size, 0)
    ImageDraw.Draw(mask).rounded_rectangle([0, 0, im.size[0] - 1, im.size[1] - 1], r, fill=255)
    out = im.convert("RGBA")
    out.putalpha(mask)
    return out


BG = "#161616"
ACCENT = "#d77757"
F = "C:/Windows/Fonts/"
bold = lambda s: ImageFont.truetype(F + "segoeuib.ttf", s)
reg = lambda s: ImageFont.truetype(F + "segoeui.ttf", s)

# Social preview
c = Image.new("RGBA", (1280, 640), BG)
d = ImageDraw.Draw(c)
p = pet("idle", 0, 13)
c.alpha_composite(p, (80, 92))
d.text((80, 285), "Live Inventory", font=bold(74), fill="#f4ece6")
d.text((82, 392), "See everything your Claude Code chat used,", font=reg(27), fill="#c8c2bd")
d.text((82, 432), "with a pixel pet acting out what Claude is doing.", font=reg(27), fill="#c8c2bd")
d.text((82, 528), "MIT  ·  github.com/eliot117/live-inventory", font=bold(22), fill=ACCENT)
shot = Image.open(f"{repo}/docs/media/pane-top.png").convert("RGBA")
sw = 460
shot = shot.resize((sw, round(shot.height * sw / shot.width)), Image.LANCZOS)
shot = rounded(shot, 18)
frame = Image.new("RGBA", (shot.width + 4, shot.height + 4), (0, 0, 0, 0))
ImageDraw.Draw(frame).rounded_rectangle([0, 0, frame.width - 1, frame.height - 1], 20, fill="#3a2a24")
frame.alpha_composite(shot, (2, 2))
c.alpha_composite(frame, (1280 - 60 - frame.width, (640 - frame.height) // 2))
c.convert("RGB").save(sys.argv[2], optimize=True)

# Icon: Clawd on a dark rounded square
ic = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
ImageDraw.Draw(ic).rounded_rectangle([0, 0, 1023, 1023], 180, fill="#1c1715")
p = pet("idle", 0, 38)
ic.alpha_composite(p, ((1024 - p.width) // 2, (1024 - p.height) // 2 + 20))
ic.save(sys.argv[3], optimize=True)
print("ok", c.size, ic.size)
