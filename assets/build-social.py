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

# Social preview, drawn at 2x: the name on the left, every box on the right in pane order, down each column
# (live card and to-do, files, agents; then connectors, plugins, skills, commands, graphify)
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
# The left column is a little wider so both columns end level
WL, WR = 450 * Z, 360 * Z
fit = lambda im, w: im.resize((w, round(im.height * w / im.width)), Image.LANCZOS)
# The demo chat ran no slash command, so its empty line is replaced by one command row, drawn like a skill row
icon = low.crop((52, 1120, 88, 1154)).resize((24, 23), Image.LANCZOS)
ld = ImageDraw.Draw(low)
ld.rectangle([30, 1158, 960, 1212], fill=low.getpixel((600, 1180)))
ld.rectangle([840, 1120, 912, 1152], fill=low.getpixel((600, 1136)))
ld.text((881, 1124), "1", font=bold(22), fill="#8b86b0")
low.alpha_composite(icon, (53, 1171))
ld.text((92, 1167), "/", font=reg(23), fill="#8b86b0")
x = 92 + reg(23).getlength("/")
ld.text((x, 1167), "compact", font=reg(23), fill="#e6e4e0")
ld.text((x + reg(23).getlength("compact  "), 1167), "built in", font=reg(23), fill="#8f8d84")
ld.text((931, 1167), "1x", font=reg(23), fill="#96948e", anchor="ra")
# The skill is shown by its short name
ld.rectangle([90, 1018, 600, 1052], fill=low.getpixel((600, 1035)))
ld.text((92, 1035), "/", font=reg(23), fill="#e06c9f", anchor="lm")
ld.text((92 + reg(23).getlength("/"), 1035), "caveman", font=reg(23), fill="#e6e4e0", anchor="lm")
# The demo chat predates the Hooks box: it is drawn like the Commands box, with the Claude app's Code icon
TEAL = "#3a9d9a"
def code_icon(size, color):
    # the Code icon on its 20-unit grid: two chevrons and a slash
    k = size * 4 / 16
    im = Image.new("RGBA", (size * 4, size * 4), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    w = round(1.5 * k)
    for pts in ([(6.5, 6.5), (3, 10), (6.5, 13.5)], [(13.5, 6.5), (17, 10), (13.5, 13.5)], [(9, 16.4), (11, 3.6)]):
        q = [((x - 10) * k + size * 2, (y - 10) * k + size * 2) for x, y in pts]
        d.line(q, fill=color, width=w, joint="curve")
        for x, y in q:
            d.ellipse([x - w / 2, y - w / 2, x + w / 2, y + w / 2], fill=color)
    return im.resize((size, size), Image.LANCZOS)

panel = low.getpixel((600, 1180))
hooks = Image.new("RGBA", (945, 176), low.getpixel((12, 1150)))
hd = ImageDraw.Draw(hooks)
hd.rounded_rectangle([1, 1, 943, 174], 20, fill=panel, outline=TEAL, width=1)
hooks.alpha_composite(code_icon(36, TEAL), (26, 22))
hd.text((68, 41), "Hooks", font=bold(22), fill=TEAL, anchor="lm")
hd.polygon([(790, 34), (812, 34), (801, 50)], fill="#e6e4e0")
hd.text((861, 41), "2", font=bold(22), fill=TEAL, anchor="lm")
for i, (name, event, n) in enumerate((("load-context", "SessionStart", "1x"), ("notify-done", "Stop", "1x"))):
    y = 93 + 43 * i
    hooks.alpha_composite(code_icon(24, TEAL), (26, y - 12))
    hd.text((67, y), name, font=reg(23), fill="#e6e4e0", anchor="lm")
    hd.text((67 + hd.textlength(name + "  ", font=reg(23)), y), event, font=reg(23), fill="#96948e", anchor="lm")
    hd.text((906, y), n, font=reg(23), fill="#96948e", anchor="rm")

# Nine counters go three across on the live card
chips = [(48, 302), (203, 302), (48, 358), (203, 358), (48, 415), (203, 415), (48, 471), (203, 471)]
old = [top.crop((x, y, x + 147, y + 49)) for x, y in chips]
back = top.getpixel((40, 440))
td = ImageDraw.Draw(top)
td.rectangle([40, 296, 360, 528], fill=back)
order = [0, 1, 2, 3, 4, 5, 6, None, 7]
colors = ["#d77757", "#6c9bd2", "#c98a0c", "#7d8c5c", "#d1453b", "#e06c9f", "#8b86b0", TEAL, "#2e9e68"]
values = ["5/5", "5", "3", "1", "2", "1", "1", "2", "461"]
for i, src in enumerate(order):
    x, y = 48 + i % 3 * 102, 329 + i // 3 * 57
    tint = tuple(round(c * 0.2 + b * 0.8) for c, b in zip(Image.new("RGB", (1, 1), colors[i]).getpixel((0, 0)), back[:3]))
    edge = tuple(round(c * 0.45 + b * 0.55) for c, b in zip(Image.new("RGB", (1, 1), colors[i]).getpixel((0, 0)), back[:3]))
    td.rounded_rectangle([x, y, x + 96, y + 48], 16, fill=tint, outline=edge, width=2)
    if src is None:
        top.alpha_composite(code_icon(28, TEAL), (x + 9, y + 10))
    else:
        icon_crop = old[src].crop((12, 10, 44, 40))
        fill = icon_crop.getpixel((0, 0))
        mask = Image.new("L", icon_crop.size, 0)
        mask.putdata([255 if sum(abs(a - b) for a, b in zip(p[:3], fill[:3])) > 40 else 0 for p in icon_crop.getdata()])
        top.paste(icon_crop, (x + 7, y + 9), mask)
    td.text((x + 88, y + 25), values[i], font=bold(21 if i == 8 else 24), fill=colors[i], anchor="rm")
# Each crop is one box (the first holds the live card and the to-do list), without the scrollbar.
box = lambda im, y0, y1, w: fit(im.crop((25, y0, 970, y1)), w)
left = [box(top, 11, 553, WL), box(top, 569, 831, WL), box(low, 11, 373, WL)]
right = [box(low, y0, y1, WR) for y0, y1 in ((387, 621), (636, 926), (940, 1072), (1087, 1219))]
right.append(fit(hooks, WR))
right.append(fit(gif.convert("RGBA").crop((19, 7, 728, 379)), WR))
PAD = 12 * Z
high = max(sum(b.height for b in col) + 8 * Z * (len(col) - 1) for col in (left, right))
x0, y0 = W - 22 * Z - WL - WR - 3 * PAD, (H - high) // 2 - PAD
d.rounded_rectangle([x0, y0, W - 22 * Z, y0 + high + 2 * PAD], 18 * Z, fill="#191919", outline="#3a2a24", width=2 * Z)
for n, boxes in enumerate((left, right)):
    gap = (high - sum(b.height for b in boxes)) / (len(boxes) - 1)
    y = y0 + PAD
    for b in boxes:
        c.alpha_composite(b, (x0 + PAD + n * (WL + PAD), round(y)))
        y += b.height + gap
c.convert("RGB").save(sys.argv[2], optimize=True)

# Icon: Clawd on a dark rounded square
ic = Image.new("RGBA", (1024, 1024), (0, 0, 0, 0))
ImageDraw.Draw(ic).rounded_rectangle([0, 0, 1023, 1023], 180, fill="#1c1715")
p = pet("idle", 0, 38)
ic.alpha_composite(p, ((1024 - p.width) // 2, (1024 - p.height) // 2 + 20))
ic.save(sys.argv[3], optimize=True)
print("ok", c.size, ic.size)
