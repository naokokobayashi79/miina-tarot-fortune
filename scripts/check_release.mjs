// 本番公開前チェック：仮画像が残っていたら公開を止める
import { readFileSync } from "node:fs";
const a = JSON.parse(readFileSync(new URL("../public/data/assets.json", import.meta.url)));
if (a.placeholders.length) {
  console.error("本番公開できません。仮画像のままの素材:", a.placeholders.join(", "));
  console.error("originals/ に画像を置いて npm run images を実行してください。");
  process.exit(1);
}
console.log("OK: 仮画像はありません");
