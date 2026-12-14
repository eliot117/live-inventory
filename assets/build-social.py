"""Draws .claude-plugin/icon.png (1024x1024) and docs/media/social-preview.png (2560x1280) from the pet frames.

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

# Social preview, drawn at 2x: the name on the left, every box of the pane on the right in two columns
Z = 2
W, H = 1280 * Z, 640 * Z
c = Image.new("RGBA", (W, H), BG)
d = ImageDraw.Draw(c)
p = pet("idle", 0, 10 * Z)
c.alpha_composite(p, (34 * Z, 60 * Z))
d.text((36 * Z, 222 * Z), "Live", font=bold(70 * Z), fill="#f4ece6")
d.text((36 * Z, 294 * Z), "Inventory", font=bold(70 * Z), fill="#f4ece6")
for i, line in enumerate(("See everything your", "Claude Code chat used,", "with a pixel pet acting out", "what Claude is doing.")):
    d.text((38 * Z, (400 + 31 * i) * Z), line, font=reg(23 * Z), fill="#c8c2bd")
d.text((38 * Z, 546 * Z), "MIT  ·  eliot117/live-inventory", font=bold(19 * Z), fill=ACCENT)

media = f"{repo}/docs/media/"
top = Image.open(media + "pane-top.png").convert("RGBA")
low = Image.open(media + "pane-bottom.png").convert("RGBA")
gif = Image.open(media + "graphify.gif")
gif.seek(gif.n_frames // 2)
COL = 410 * Z
fit = lambda im: im.resize((COL, round(im.height * COL / im.width)), Image.LANCZOS)
# Each crop is one box (the first holds the live card and the to-do list), without the scrollbar.
left = [fit(top.crop((25, y0, 970, y1))) for y0, y1 in ((11, 553), (569, 831))]
left.append(fit(gif.convert("RGBA").crop((19, 7, 728, 379))))
right = [fit(low.crop((25, y0, 970, y1))) for y0, y1 in ((11, 373), (387, 621), (636, 926), (940, 1072), (1087, 1219))]
PAD = 12 * Z
high = sum(b.height for b in left) + 8 * Z * (len(left) - 1)
x0, y0 = W - 22 * Z - 2 * COL - 3 * PAD, (H - high) // 2 - PAD
d.rounded_rectangle([x0, y0, W - 22 * Z, y0 + high + 2 * PAD], 18 * Z, fill="#191919", outline="#3a2a24", width=2 * Z)
for n, boxes in enumerate((left, right)):
    gap = (high - sum(b.height for b in boxes)) / (len(boxes) - 1)
    y = y0 + PAD
    for b in boxes:
        c.alpha_composite(b, (x0 + PAD + n * (COL + PAD), round(y)))
        y += b.height + gap
c.convert("RGB").save(sys.argv[2], optimize=True)

# Icon: Clawd on a dark rounded square
ic = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
ImageDraw.Draw(ic).rounded_rectangle([0, 0, 1023, 1023], 180, fill="#1c1715")
p = pet("idle", 0, 38)
ic.alpha_composite(p, ((1024 - p.width) // 2, (1024 - p.height) // 2 + 20))
ic.save(sys.argv[3], optimize=True)
print("ok", c.size, ic.size)
