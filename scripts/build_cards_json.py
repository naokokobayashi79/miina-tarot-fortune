"""制作依頼書の「みーなさんのカード原稿」から public/data/cards.json を作る（初回生成用）。
以後は cards.json を直接編集してください。"""
import json, re, sys, pathlib
root = pathlib.Path(__file__).resolve().parent.parent
src = (root / "docs/制作依頼書.md").read_text(encoding="utf-8")
DISPLAY = {"05": "教皇", "06": "恋人"}
cards = []
for m in re.finditer(r"^### (\d\d) (.+?)（(.+?)）\n\n- 正位置｜(.+)\n- 逆位置｜(.+)$", src, re.M):
    num, jp, en, up, rv = m.groups()
    def parse(line):
        kw, now, mina = line.split("｜")
        return {"keywords": kw.split("・"), "now": now, "mina": mina}
    cards.append({
        "id": num,
        "name": DISPLAY.get(num, jp.split("／")[0]),
        "nameAlt": jp if "／" in jp else None,
        "en": en,
        "image": f"img/cards/{num}.webp",
        "upright": parse(up),
        "reversed": parse(rv),
    })
assert len(cards) == 22, len(cards)
out = root / "public/data/cards.json"
out.write_text(json.dumps({"cards": cards}, ensure_ascii=False, indent=2) + "\n", encoding="utf-8")
print("wrote", out, len(cards))
