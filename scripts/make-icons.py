"""Generates toolbar icons (icons/) and the 300x300 store logo (store/logo-300.png).
Usage: python3 scripts/make-icons.py   (needs Pillow)"""
from pathlib import Path
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
BG = (28, 28, 34, 255)


def draw(size: int) -> Image.Image:
    s = size * 4  # supersample, then downscale for clean edges
    im = Image.new('RGBA', (s, s), (0, 0, 0, 0))
    d = ImageDraw.Draw(im)
    d.rounded_rectangle([s * .12, s * .04, s * .88, s * .96], radius=s * .1, fill=BG,
                        outline=(138, 180, 248, 255), width=max(4, s // 20))
    cx, cy, r = s * .5, s * .52, s * .24
    d.ellipse([cx - r, cy - r, cx + r, cy + r], fill=(230, 230, 236, 255))
    o = r * .55
    d.ellipse([cx - r + o, cy - r - o * .5, cx + r + o, cy + r - o * .5], fill=BG)
    return im.resize((size, size), Image.LANCZOS)


(ROOT / 'icons').mkdir(exist_ok=True)
for n in (16, 32, 48, 128):
    draw(n).save(ROOT / 'icons' / f'icon{n}.png')
(ROOT / 'store').mkdir(exist_ok=True)
draw(300).save(ROOT / 'store' / 'logo-300.png')
print('icons/ and store/logo-300.png written')
