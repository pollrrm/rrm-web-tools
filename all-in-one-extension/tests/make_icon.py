# Draws the RRM All-in-One icon: purple rounded tile holding three white
# tool tiles in a 2x2 grid (video play, guide page, training "T") + a plus.
import sys
from PIL import Image, ImageDraw

out_dir = sys.argv[1]
S = 512
img = Image.new("RGBA", (S, S), (0, 0, 0, 0))
d = ImageDraw.Draw(img)
d.rounded_rectangle([0, 0, S - 1, S - 1], radius=110, fill=(139, 92, 246))  # #8b5cf6

pad, gap = 76, 36
cell = (S - 2 * pad - gap) // 2
def box(col, row):
    x = pad + col * (cell + gap); y = pad + row * (cell + gap)
    return x, y, x + cell, y + cell

tile = (255, 255, 255)
ink = (76, 29, 149)  # deep purple

# Video: tile + play triangle
x0, y0, x1, y1 = box(0, 0)
d.rounded_rectangle([x0, y0, x1, y1], radius=34, fill=tile)
cx, cy, r = (x0 + x1) / 2 + 8, (y0 + y1) / 2, cell * 0.24
d.polygon([(cx - r, cy - r * 1.15), (cx - r, cy + r * 1.15), (cx + r * 1.2, cy)], fill=ink)

# Guide: tile + page lines
x0, y0, x1, y1 = box(1, 0)
d.rounded_rectangle([x0, y0, x1, y1], radius=34, fill=tile)
for i in range(3):
    ly = y0 + cell * (0.30 + i * 0.2)
    d.rounded_rectangle([x0 + cell * 0.22, ly, x1 - cell * (0.22 if i < 2 else 0.4), ly + cell * 0.1], radius=8, fill=ink)

# Training: tile + "T"
x0, y0, x1, y1 = box(0, 1)
d.rounded_rectangle([x0, y0, x1, y1], radius=34, fill=tile)
d.rectangle([x0 + cell * 0.22, y0 + cell * 0.24, x1 - cell * 0.22, y0 + cell * 0.38], fill=ink)
d.rectangle([x0 + cell * 0.43, y0 + cell * 0.24, x1 - cell * 0.43, y1 - cell * 0.22], fill=ink)

# Fourth cell: white "+" (all in one)
x0, y0, x1, y1 = box(1, 1)
cx, cy, t = (x0 + x1) / 2, (y0 + y1) / 2, cell * 0.11
d.rounded_rectangle([cx - cell * 0.36, cy - t, cx + cell * 0.36, cy + t], radius=10, fill=tile)
d.rounded_rectangle([cx - t, cy - cell * 0.36, cx + t, cy + cell * 0.36], radius=10, fill=tile)

for n in (16, 32, 48, 128):
    img.resize((n, n), Image.LANCZOS).save(f"{out_dir}/icon-{n}.png")
img.resize((256, 256), Image.LANCZOS).save(f"{out_dir}/preview-256.png")
