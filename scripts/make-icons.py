"""Regenerate favicon / PWA / iPhone icons.

    pip install pillow
    python3 scripts/make-icons.py [app-icon.png]

Without an argument it uses brand/logo-original.png (full logo) for app icons and
crops the house emblem out of it for the browser-tab favicon. Pass your own square
icon image as the argument to use it for every icon instead.
"""
import os, sys
from PIL import Image

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
LOGO = os.path.join(ROOT, "brand", "logo-original.png")
WHITE = (255, 255, 255, 255)

def trim(img, thr=8):
    return img.crop(img.getchannel("A").point(lambda v: 255 if v > thr else 0).getbbox())

def square(img, pad, bg):
    c = trim(img); s = max(c.size); S = round(s * (1 + pad * 2))
    out = Image.new("RGBA", (S, S), bg); out.alpha_composite(c, ((S - c.width) // 2, (S - c.height) // 2)); return out

logo = Image.open(LOGO).convert("RGBA")
custom = Image.open(sys.argv[1]).convert("RGBA") if len(sys.argv) > 1 else None
app_t = square(custom or logo, 0.02, (0, 0, 0, 0))
app_w = square(custom or logo, 0.07, WHITE)
tab_t = square(custom, 0.03, (0, 0, 0, 0)) if custom else square(logo.crop((120, 60, 1135, 845)), 0.03, (0, 0, 0, 0))

icons = os.path.join(ROOT, "public", "icons"); os.makedirs(icons, exist_ok=True)
def save(img, name, size): img.resize((size, size), Image.LANCZOS).convert("RGB").save(os.path.join(icons, name), optimize=True)
save(app_w, "apple-touch-icon.png", 180); save(app_w, "icon-192.png", 192); save(app_w, "icon-512.png", 512)
mk = Image.new("RGBA", (512, 512), WHITE); mk.alpha_composite(app_t.resize((356, 356), Image.LANCZOS), (78, 78))
mk.convert("RGB").save(os.path.join(icons, "icon-maskable-512.png"), optimize=True)
for s in (16, 32, 48): tab_t.resize((s, s), Image.LANCZOS).save(os.path.join(icons, f"favicon-{s}.png"), optimize=True)
tab_t.resize((48, 48), Image.LANCZOS).save(os.path.join(ROOT, "public", "favicon.ico"), sizes=[(16, 16), (32, 32), (48, 48)])
print("icons written to public/")
