"""originals/ の画像から public/img/ に配信用の軽量画像を作る。
- originals/cards/NN_名前.(png|webp|jpg)  → public/img/cards/NN.webp (560x840) と img/thumbs/NN.webp (220x330)
- originals/トップ画像.png（なければ 22_カバー.png） → public/img/cover.webp
- originals/タロットカード裏面.png（なければ card_back.png） → public/img/back.webp
見つからないものは開発用の仮画像を作り、public/data/assets.json の placeholders に記録する。"""
import json, pathlib
from PIL import Image, ImageDraw, ImageFont
root = pathlib.Path(__file__).resolve().parent.parent
orig, out = root / "originals", root / "public/img"
(out / "cards").mkdir(parents=True, exist_ok=True)
(out / "thumbs").mkdir(parents=True, exist_ok=True)
FONT = "/usr/share/fonts/opentype/ipafont-gothic/ipag.ttf"
NAMES = json.loads((root / "public/data/cards.json").read_text(encoding="utf-8"))["cards"]
placeholders = []

def find(dirpath, stems):
    for stem in stems:
        for ext in (".png", ".webp", ".jpg", ".jpeg"):
            for p in dirpath.glob(stem + ext):
                return p
    return None

def save(im, dest, size, q=80):
    im = im.convert("RGB")
    im.thumbnail(size, Image.LANCZOS)
    im.save(dest, "WEBP", quality=q, method=6)

def placeholder(dest, size, lines):
    w, h = size
    im = Image.new("RGB", size, (88, 40, 120))
    d = ImageDraw.Draw(im)
    d.rectangle([12, 12, w - 13, h - 13], outline=(214, 176, 92), width=6)
    f = ImageFont.truetype(FONT, int(w / 11))
    y = h // 2 - len(lines) * w // 18
    for t in lines:
        tw = d.textlength(t, font=f)
        d.text(((w - tw) / 2, y), t, fill=(255, 248, 230), font=f)
        y += int(w / 8)
    im.save(dest, "WEBP", quality=70)

for c in NAMES:
    src = find(orig / "cards", [f"{c['id']}_*"])
    dest = out / "cards" / f"{c['id']}.webp"
    if src:
        save(Image.open(src), dest, (560, 840), 76)
    else:
        placeholder(dest, (560, 840), ["開発用の仮表示", f"{int(c['id'])} {c['name']}", "画像未着"])
        placeholders.append(c["id"])
    # 図鑑の一覧用サムネイル
    save(Image.open(dest), out / "thumbs" / f"{c['id']}.webp", (220, 330), 72)

src = find(orig, ["トップ画像", "22_カバー"])
if src:
    save(Image.open(src), out / "cover.webp", (900, 1350), 82)
else:
    placeholder(out / "cover.webp", (800, 1200), ["開発用の仮表示", "表紙画像未着", "トップ画像.png", "または 22_カバー.png"])
    placeholders.append("cover")

src = find(orig, ["タロットカード裏面", "card_back"])
if src:
    save(Image.open(src), out / "back.webp", (480, 720))
else:
    # 紫地に金の太陽と星（開発用）
    w, h = 480, 720
    im = Image.new("RGB", (w, h), (74, 32, 110)); d = ImageDraw.Draw(im)
    d.rounded_rectangle([10, 10, w - 11, h - 11], 24, outline=(214, 176, 92), width=6)
    d.rounded_rectangle([28, 28, w - 29, h - 29], 16, outline=(214, 176, 92), width=2)
    cx, cy = w // 2, h // 2
    import math
    for k in range(16):
        a = k * math.pi / 8
        d.line([cx + 70 * math.cos(a), cy + 70 * math.sin(a), cx + 120 * math.cos(a), cy + 120 * math.sin(a)], fill=(232, 196, 104), width=5)
    d.ellipse([cx - 58, cy - 58, cx + 58, cy + 58], fill=(232, 196, 104))
    for (x, y) in [(90, 110), (390, 110), (90, 610), (390, 610), (240, 90), (240, 630)]:
        d.regular_polygon((x, y, 14), 4, rotation=45, fill=(245, 222, 150))
    f = ImageFont.truetype(FONT, 26)
    d.text((cx - d.textlength("開発用の仮裏面", font=f) / 2, h - 90), "開発用の仮裏面", fill=(255, 248, 230), font=f)
    im.save(out / "back.webp", "WEBP", quality=80)
    placeholders.append("back")

(root / "public/data/assets.json").write_text(json.dumps({"placeholders": placeholders}, ensure_ascii=False) + "\n", encoding="utf-8")
print("placeholders:", placeholders)
