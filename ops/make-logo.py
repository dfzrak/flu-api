from PIL import Image, ImageDraw, ImageFilter, ImageFont
import math, os, shutil

S = 1024
SS = 2  # supersample
W = S * SS

def lerp(a, b, t):
    return int(a + (b - a) * t)

def bezier(points, steps=80):
    # de Casteljau for arbitrary degree
    pts = []
    n = len(points)
    for i in range(steps + 1):
        t = i / steps
        layer = [tuple(p) for p in points]
        while len(layer) > 1:
            layer = [
                (layer[j][0] * (1 - t) + layer[j + 1][0] * t,
                 layer[j][1] * (1 - t) + layer[j + 1][1] * t)
                for j in range(len(layer) - 1)
            ]
        pts.append(layer[0])
    return pts

img = Image.new('RGBA', (W, W), (0, 0, 0, 0))
px = img.load()

# Deep aurora gradient background
for y in range(W):
    for x in range(W):
        u = x / (W - 1)
        v = y / (W - 1)
        # radial glow top-left + bottom-right
        d1 = math.sqrt((u - 0.18) ** 2 + (v - 0.12) ** 2)
        d2 = math.sqrt((u - 0.88) ** 2 + (v - 0.92) ** 2)
        g1 = max(0.0, 1.0 - d1 / 0.9)
        g2 = max(0.0, 1.0 - d2 / 0.9)
        r = 5 + int(24 * g1 + 40 * g2)
        g = 8 + int(38 * g1 + 24 * g2)
        b = 20 + int(64 * g1 + 86 * g2)
        px[x, y] = (min(255, r), min(255, g), min(255, b), 255)

# Rounded-square mask
mask = Image.new('L', (W, W), 0)
md = ImageDraw.Draw(mask)
md.rounded_rectangle([38 * SS, 38 * SS, (S - 38) * SS, (S - 38) * SS], radius=190 * SS, fill=255)
img.putalpha(mask)
d = ImageDraw.Draw(img, 'RGBA')

# Soft ring accent
for r, a in [(360, 34), (362, 16)]:
    d.ellipse([(512 - r) * SS, (512 - r) * SS, (512 + r) * SS, (512 + r) * SS],
              outline=(125, 211, 252, a), width=2 * SS)

# Face (minimal, no likeness): soft ceramic oval
face_box = [322 * SS, 310 * SS, 702 * SS, 745 * SS]
d.ellipse(face_box, fill=(236, 241, 250, 255))
# Face shading gradient-like lower shadow
d.arc([330 * SS, 360 * SS, 694 * SS, 790 * SS], 20, 160, fill=(148, 163, 184, 110), width=10 * SS)

# Neck / shoulder hint
d.rounded_rectangle([425 * SS, 700 * SS, 599 * SS, 810 * SS], radius=52 * SS, fill=(226, 232, 240, 255))
d.rounded_rectangle([300 * SS, 790 * SS, 724 * SS, 980 * SS], radius=130 * SS, fill=(12, 20, 42, 255))
d.arc([300 * SS, 790 * SS, 724 * SS, 980 * SS], 200, 340, fill=(125, 211, 252, 90), width=3 * SS)

# Hair: center-parted (中分头) silhouette, two swooping lobes
left_hair = [
    (512, 250), (468, 240), (390, 246), (332, 294),
    (282, 340), (262, 430), (276, 505),
    (300, 455), (340, 408), (396, 382),
    (452, 358), (492, 342), (512, 330),
    (512, 250),
]
right_hair = [(1024 - x, y) for (x, y) in left_hair]

def poly(points, fill):
    d.polygon([(x * SS, y * SS) for x, y in points], fill=fill)

# subtle outer glow behind hair
glow = Image.new('RGBA', (W, W), (0, 0, 0, 0))
gd = ImageDraw.Draw(glow)
gd.polygon([(x * SS, (y + 6) * SS) for x, y in left_hair], fill=(125, 211, 252, 160))
gd.polygon([(x * SS, (y + 6) * SS) for x, y in right_hair], fill=(196, 181, 253, 160))
glow = glow.filter(ImageFilter.GaussianBlur(26 * SS))
img.alpha_composite(glow)
d = ImageDraw.Draw(img, 'RGBA')

poly(left_hair, (8, 13, 27, 255))
poly(right_hair, (8, 13, 27, 255))

# Hair highlights: left cyan, right violet
left_hi = bezier([(500, 272), (422, 276), (354, 318), (318, 392)], 40)
right_hi = [(1024 - x, y) for (x, y) in left_hi]
d.line([(x * SS, y * SS) for x, y in left_hi], fill=(125, 211, 252, 225), width=9 * SS, joint='curve')
d.line([(x * SS, y * SS) for x, y in right_hi], fill=(196, 181, 253, 225), width=9 * SS, joint='curve')

# Side hair falling down
left_side = [(290, 462), (300, 520), (318, 566), (342, 600), (336, 548), (332, 506)]
right_side = [(1024 - x, y) for (x, y) in left_side]
poly(left_side, (8, 13, 27, 255))
poly(right_side, (8, 13, 27, 255))

# Center part (thin light gap) and forehead hairline
part = bezier([(512, 246), (512, 268), (514, 294), (512, 328)], 24)
d.line([(x * SS, y * SS) for x, y in part], fill=(248, 250, 252, 240), width=7 * SS, joint='curve')

# Minimal eyes (two short arcs) to keep it an icon, not a portrait
d.arc([398 * SS, 480 * SS, 480 * SS, 530 * SS], 200, 340, fill=(15, 23, 42, 230), width=7 * SS)
d.arc([544 * SS, 480 * SS, 626 * SS, 530 * SS], 200, 340, fill=(15, 23, 42, 230), width=7 * SS)
# Small mouth
d.arc([466 * SS, 560 * SS, 558 * SS, 630 * SS], 20, 160, fill=(51, 65, 85, 200), width=5 * SS)

# Wordmark
font_path = r'C:\Windows\Fonts\segoeuib.ttf'
try:
    font = ImageFont.truetype(font_path, 112 * SS)
    font_small = ImageFont.truetype(font_path, 34 * SS)
except Exception:
    font = ImageFont.load_default()
    font_small = ImageFont.load_default()

def center_text(text, y, font, fill, spacing=0):
    bbox = d.textbbox((0, 0), text, font=font)
    tw = bbox[2] - bbox[0]
    d.text(((W - tw) / 2, y * SS - bbox[1] * SS), text, font=font, fill=fill)

center_text('ik API', 824, font, (248, 250, 252, 255))
center_text('AI MODEL GATEWAY', 946, font_small, (125, 211, 252, 230))

# Rounded border highlight
d.rounded_rectangle([38 * SS, 38 * SS, (S - 38) * SS, (S - 38) * SS], radius=190 * SS,
                    outline=(255, 255, 255, 52), width=3 * SS)

img = img.resize((S, S), Image.LANCZOS)
desktop = os.path.join(os.path.expanduser('~'), 'Desktop')
paths = [
    os.path.join(desktop, 'ik-api-logo.png'),
    os.path.join(desktop, 'ik-api-logo-512.png'),
]
img.save(paths[0])
img.resize((512, 512), Image.LANCZOS).save(paths[1])
public = r'D:\dsh\ai-platform\web\public\logo.png'
os.makedirs(os.path.dirname(public), exist_ok=True)
img.save(public)
print(paths[0])
print(paths[1])
print(public)
