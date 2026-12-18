// 動作確認：node tests/e2e.mjs [URL]   （既定は http://localhost:8787/）
// スクリーンショットは tests/out/ に保存されます。
import { createRequire } from "node:module";
import { mkdirSync, readFileSync } from "node:fs";
const { chromium } = createRequire(import.meta.url)("playwright");

const BASE = (process.argv[2] || "http://localhost:8787/").replace(/#.*$/, "");
const OUT = new URL("./out/", import.meta.url).pathname;
mkdirSync(OUT, { recursive: true });
const cards = JSON.parse(readFileSync(new URL("../public/data/cards.json", import.meta.url))).cards;
const themes = JSON.parse(readFileSync(new URL("../public/data/themes.json", import.meta.url)));
const origin = new URL(BASE).origin;

let fails = 0;
const ok = (cond, msg) => { console.log(`${cond ? "✔" : "✘"} ${msg}`); if (!cond) fails++; };
const snap = async (page, name, full = false) => { await page.waitForTimeout(700); await page.screenshot({ path: `${OUT}${name}.png`, fullPage: full }); };

const browser = await chromium.launch();
const foreign = new Set();
function watch(page) {
  page.on("request", (r) => { const u = r.url(); if (!u.startsWith(origin) && !u.startsWith("data:") && !u.startsWith("blob:")) foreign.add(u); });
  page.on("pageerror", (e) => ok(false, "JSエラー: " + e.message));
}
const newPage = async (w, h, extra = {}) => {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, ...extra });
  const page = await ctx.newPage(); watch(page);
  return { ctx, page };
};
const readCard = (page) => page.evaluate(() => document.body.dataset.card);

/* 1. 初期表示（表紙の四隅とボタン下端がスクロールなしで見える／横にはみ出さない） */
for (const [w, h] of [[320, 568], [375, 667], [390, 844], [430, 932], [1280, 800]]) {
  const { ctx, page } = await newPage(w, h, { deviceScaleFactor: w < 900 ? 2 : 1 });
  await page.goto(BASE);
  await page.waitForFunction(() => { const c = document.getElementById("cover"); return c.complete && !document.getElementById("view-top").hidden; });
  const m = await page.evaluate(() => {
    const c = document.getElementById("cover").getBoundingClientRect();
    const b = document.getElementById("btn-today").getBoundingClientRect();
    return { c, b, vh: innerHeight, vw: innerWidth, sw: document.documentElement.scrollWidth };
  });
  ok(m.c.top >= 0 && m.c.left >= 0 && m.c.right <= m.vw && m.c.bottom <= m.vh, `${w}x${h} 表紙の四隅が画面内`);
  ok(m.b.bottom <= m.vh && m.b.top >= m.c.bottom, `${w}x${h} ボタン下端が画面内（${Math.round(m.b.bottom)} <= ${m.vh}）`);
  ok(m.b.height >= 48, `${w}x${h} ボタン高さ ${Math.round(m.b.height)}px >= 48`);
  ok(m.sw <= m.vw, `${w}x${h} 横はみ出しなし`);
  await snap(page, `top_${w}x${h}`);
  if (w === 390) await snap(page, "top_full_390", true);
  await ctx.close();
}

/* 2. 図鑑で22枚×正逆 = 44通りを指定表示 */
{
  const { ctx, page } = await newPage(390, 844);
  await page.goto(BASE);
  for (const c of cards) {
    for (const rev of [false, true]) {
      const key = `${c.id}${rev ? "r" : "u"}`;
      await page.goto(`${BASE}#card-${c.id}-${rev ? "r" : "u"}`);
      await page.waitForFunction((k) => document.body.dataset.card === k && !document.getElementById("view-card").hidden, key);
      await page.waitForFunction(() => { const i = document.querySelector("#card-detail img"); return i.complete && i.naturalWidth > 0; });
      const r = await page.evaluate(() => {
        const q = (s) => document.querySelector("#card-detail " + s);
        return {
          name: q(".r-name").textContent, orient: q(".r-orient").textContent,
          mina: q(".r-mina").textContent, now: q(".r-now").textContent,
          kw: [...document.querySelectorAll("#card-detail .keywords li")].map((l) => l.textContent),
          src: q("img").getAttribute("src"), en: q(".card-en").textContent,
          imgTf: getComputedStyle(q("img")).transform, titleTf: getComputedStyle(q(".card-title")).transform,
          bodyTf: getComputedStyle(q(".r-mina")).transform,
          sw: document.documentElement.scrollWidth, vw: innerWidth,
          order: [...document.querySelectorAll("#card-detail h3, #card-detail h4")].map((e) => e.textContent.replace(/\s/g, "")),
        };
      });
      const t = rev ? c.reversed : c.upright;
      const good = r.name === c.name && r.orient === (rev ? "逆位置" : "正位置") && r.mina === t.mina && r.now === t.now &&
        r.kw.join("・") === t.keywords.join("・") && r.src === `img/cards/${c.id}.webp` && r.en.startsWith(String(Number(c.id))) &&
        (rev ? r.imgTf !== "none" : r.imgTf === "none") && r.titleTf === "none" && r.bodyTf === "none" && r.sw <= r.vw;
      ok(good, `${c.id} ${c.name} ${rev ? "逆" : "正"}：画像・番号・向き・文面`);
      if (c.id === "00" && !rev) ok(r.order.join(">") === `${c.name}・正位置>ミーナからのひとこと>キーワード>今のあなたへ`, "結果の読み順（名前・向き→ひとこと→キーワード→今のあなたへ）");
      if (["05", "06", "12"].includes(c.id)) await snap(page, `card_${key}`, true);
    }
  }
  await page.goto(BASE + "#cards");
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  await page.waitForFunction(() => [...document.querySelectorAll("#deck img")].every((i) => i.complete));
  await page.evaluate(() => scrollTo(0, 0));
  ok((await page.locator("#deck li").count()) === 22, "図鑑に22枚");
  await snap(page, "cards_390", true);
  await ctx.close();
}

/* 3. 今日の運勢：トップ → シャッフル → 選ぶ → めくる → 結果 → 再読み込み → 戻る → 翌日 */
{
  const { ctx, page } = await newPage(390, 844, { deviceScaleFactor: 2 });
  await page.clock.install({ time: new Date("2026-12-18T09:00:00") });
  await page.goto(BASE);
  await page.click("#btn-today");
  await page.waitForSelector("#rd-intro:not([hidden])");
  ok((await page.textContent("#rd-intro .mina-says")) === "深呼吸をひとつ。心がひかれるカードを選んでね。", "最初のひとこと");
  await snap(page, "today_intro_390");
  await page.click("#btn-shuffle");
  await page.waitForTimeout(1200);
  ok((await page.locator(".sc").count()) === 22, "裏向きのカードが22枚並ぶ");
  const spreadOk = await page.evaluate(() => [...document.querySelectorAll(".sc")].every((b) => { const r = b.getBoundingClientRect(); return r.left >= -1 && r.right <= innerWidth + 1; }));
  ok(spreadOk, "22枚が画面幅に収まる");
  await snap(page, "today_spread_390");
  const sc = page.locator(".sc");
  await sc.nth(7).click({ position: { x: 12, y: 50 } });
  for (let i = 0; i < 6; i++) await sc.nth(i).click({ force: true, timeout: 300, position: { x: 12, y: 50 } }).catch(() => {});
  const saved1 = await page.evaluate(() => localStorage.getItem("miina-tarot:today:v2"));
  ok((await page.locator(".sc.picked").count()) === 1, "連打しても選ばれるのは1枚");
  await page.clock.runFor(500);
  await page.waitForSelector("#rd-reveal:not([hidden])");
  await page.waitForTimeout(1100);
  await page.screenshot({ path: `${OUT}today_flip_390.png` });
  await page.clock.runFor(2500);
  await page.waitForSelector("#rd-result:not([hidden])");
  const saved2 = await page.evaluate(() => localStorage.getItem("miina-tarot:today:v2"));
  const s = JSON.parse(saved1);
  ok(saved1 === saved2 && s.date === "2026-12-18", "連打で結果が変わらない・現地日付で保存");
  const shown = await readCard(page);
  ok(shown === `${s.cards[0].id}${s.cards[0].reversed ? "r" : "u"}`, `結果画面に保存したカード（${shown}）`);
  ok(await page.locator("#rd-result [data-act=again]").count() === 0, "今日の運勢には「もう一度占う」がない");
  await snap(page, "today_result_390", true);

  await page.reload();
  await page.waitForSelector("#rd-result:not([hidden])");
  ok((await readCard(page)) === shown, "再読み込みで同じカード・向き");
  ok(await page.locator(".notice-box").isVisible(), "再訪時に「もう引いてあるよ」の案内");
  await page.goBack();
  await page.waitForSelector("#view-top:not([hidden])");
  ok(true, "戻る操作でトップへ");
  await page.click("#btn-today");
  await page.waitForSelector("#rd-result:not([hidden])");
  ok((await readCard(page)) === shown, "同じ日にもう一度開くと同じ一枚");
  await page.locator("#rd-more .btn-primary").click();
  await page.waitForSelector("#view-top:not([hidden])");
  ok(true, "結果の最後のボタンでトップへ戻る");

  // 保存と履歴
  await page.goto(BASE + "#today");
  await page.waitForSelector("#rd-result:not([hidden])");
  await page.click("#rd-result [data-act=save]");
  await page.click("#rd-result [data-act=fav]");
  await page.goto(BASE + "#favorites");
  await page.waitForSelector("#view-history:not([hidden])");
  ok((await page.locator("#hist li").count()) === 1, "お気に入りに1件");
  await snap(page, "history_390");
  await page.click("#hist .hist-main");
  await page.waitForSelector("#view-saved:not([hidden])");
  ok((await readCard(page)) === shown, "履歴から同じ結果を開ける");

  await page.clock.setSystemTime(new Date("2026-12-19T00:00:05"));
  await page.goto(BASE + "#top");
  await page.reload();
  await page.click("#btn-today");
  await page.waitForSelector("#rd-intro:not([hidden])");
  ok(true, "翌日はまた引ける");
  ok(JSON.parse(await page.evaluate(() => localStorage.getItem("miina-tarot:history:v1"))).length === 1, "今日の運勢の保存と履歴が混ざらない");
  await ctx.close();
}

/* 4. テーマ別（恋愛・仕事・金運）と3枚引き */
{
  const { ctx, page } = await newPage(390, 844, { reducedMotion: "reduce" });
  for (const theme of ["love", "work", "money"]) {
    await page.goto(BASE + "#" + theme);
    await page.click("#btn-shuffle");
    await page.locator(".sc").nth(3).click({ position: { x: 12, y: 50 } });
    await page.waitForSelector("#rd-result:not([hidden])");
    const k = await readCard(page);
    const tt = await page.textContent("#rd-result .theme-text");
    ok(tt.includes(themes[theme][k.slice(0, 2)][k[2]]), `${theme}：テーマ別の一文（${k}）`);
    ok(await page.locator("#rd-result [data-act=again]").count() === 1, `${theme}：もう一度占える`);
    ok((await page.evaluate(() => localStorage.getItem("miina-tarot:today:v2"))) === null, `${theme}：今日の運勢の保存に混ざらない`);
    if (theme === "love") await snap(page, "love_result_390", true);
  }
  await page.goto(BASE + "#three");
  await page.click("#btn-shuffle");
  for (const n of [2, 9, 16]) await page.locator(".sc").nth(n).click({ position: { x: 12, y: 50 } });
  await page.waitForSelector("#rd-result:not([hidden])");
  const k3 = (await readCard(page)).split(",");
  ok(k3.length === 3 && new Set(k3.map((x) => x.slice(0, 2))).size === 3, `3枚引き：重複なし（${k3.join(" ")}）`);
  const roles = await page.$$eval("#rd-result .role b", (e) => e.map((x) => x.textContent));
  ok(roles.join() === "過去,現在,未来", "3枚引き：位置の役割を明記");
  ok(await page.locator(".summary").isVisible(), "3枚引き：つなげたまとめ");
  await snap(page, "three_result_390", true);
  await ctx.close();
}

/* 5. 動きを減らす設定・文字拡大・3枚引きの選択中表示 */
{
  const { ctx, page } = await newPage(375, 667);
  await page.goto(BASE + "#settings");
  await page.check("#set-motion");
  await page.goto(BASE + "#today");
  await page.click("#btn-shuffle");
  await page.locator(".sc").first().click({ position: { x: 12, y: 50 } });
  await page.waitForSelector("#rd-result:not([hidden])", { timeout: 1500 });
  ok(true, "アプリの「アニメーションを減らす」で、すぐ結果へ");
  await page.addStyleTag({ content: "html{font-size:200%} .block p,.mina-says,.card-title,.btn-primary,.share-row button{font-size:2em !important}" });
  await page.evaluate(() => scrollTo(0, document.body.scrollHeight));
  const b = await page.evaluate(() => { const r = document.querySelector("#rd-more .btn-primary").getBoundingClientRect(); return r.bottom <= innerHeight + 1 && document.documentElement.scrollWidth <= innerWidth; });
  ok(b, "文字拡大時もスクロールで最後のボタンまで届く・横はみ出しなし");
  await ctx.close();

  const p2 = await newPage(320, 568, { deviceScaleFactor: 2 });
  await p2.page.goto(BASE + "#three");
  await p2.page.click("#btn-shuffle");
  await p2.page.waitForTimeout(1000);
  await p2.page.locator(".sc").nth(4).click({ position: { x: 12, y: 50 } });
  const sw = await p2.page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
  ok(sw, "320幅：3枚引きの選択画面が横にはみ出さない");
  await snap(p2.page, "three_spread_320");
  await p2.ctx.close();
}

/* 6. 抽選の偏り（今日の運勢を200回） */
{
  const { ctx, page } = await newPage(390, 844, { reducedMotion: "reduce" });
  const seen = new Set(); let revs = 0; const N = 200;
  await page.goto(BASE);
  for (let i = 0; i < N; i++) {
    await page.evaluate(() => { localStorage.removeItem("miina-tarot:today:v2"); location.hash = "#top"; });
    await page.waitForSelector("#view-top:not([hidden])");
    await page.evaluate(() => { location.hash = "#today"; });
    await page.click("#btn-shuffle");
    await page.locator(".sc").first().click({ position: { x: 12, y: 50 } });
    await page.waitForSelector("#rd-result:not([hidden])");
    const s = JSON.parse(await page.evaluate(() => localStorage.getItem("miina-tarot:today:v2")));
    seen.add(s.cards[0].id); if (s.cards[0].reversed) revs++;
  }
  ok(seen.size === 22, `200回で出たカード ${seen.size}/22 種類`);
  ok(revs > 60 && revs < 140, `逆位置 ${revs}/200 回`);
  await ctx.close();
}

/* 7. 除外したページが残っていない */
{
  const src = ["index.html", "app.js", "styles.css"].map((f) => readFileSync(new URL("../public/" + f, import.meta.url), "utf8")).join("\n");
  ok(!/過去生|自由質問|pastlife|question|特別な占い|風ちゃん|凪/.test(src), "過去生・自由質問・特別な占いの入口や文言が残っていない");
  ok(!/https?:\/\/(?!localhost)/.test(src.replace(/<!--[\s\S]*?-->/g, "")), "ソースに外部URLがない");
}

ok(foreign.size === 0, `外部への通信なし${foreign.size ? "：" + [...foreign].join(", ") : ""}`);
await browser.close();
console.log(fails ? `\n${fails} 件失敗` : "\nすべて合格");
process.exit(fails ? 1 : 0);
