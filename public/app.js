/* 魔女っ子ミーナの魔法タロット
 * 外部への通信はしません（同梱の data/*.json と画像だけを読み込みます）。
 * 画面は URL の #名前 で切り替えます：
 *   #top #today #love #work #money #three #cards #card-05-u #card-05-r
 *   #history #favorites #h-<履歴ID> #settings #about #notice #privacy */
(() => {
  "use strict";

  /* ---------- 保存キー（占いごとに分ける） ---------- */
  const KEY_TODAY = "miina-tarot:today:v2";       // 今日の運勢（1日1枚）専用
  const KEY_HISTORY = "miina-tarot:history:v1";   // 「履歴に保存」したものだけ
  const KEY_SETTINGS = "miina-tarot:settings:v1";
  const HISTORY_MAX = 100;

  /* ---------- 占いの種類 ---------- */
  const READINGS = {
    today: { label: "今日の運勢", kicker: "1枚引き", count: 1, daily: true,
      intro: "今日のあなたに、一枚のメッセージを届けるね。「今日の私に必要なことは？」って、心の中で問いかけてみて。" },
    love: { label: "恋愛運", kicker: "1枚引き", count: 1, theme: "love", themeHead: "恋のことなら",
      intro: "恋のこと、ミーナとルナに聞かせてね。片思いでも、お付き合い中でも、出会いを待っていても大丈夫。気になっていることを心に思い浮かべてね。" },
    work: { label: "仕事運", kicker: "1枚引き", count: 1, theme: "work", themeHead: "お仕事や勉強のことなら",
      intro: "お仕事や勉強のこと、ひと息つきながら見てみよう。気になっている場面を、ひとつ思い浮かべてね。" },
    money: { label: "金運", kicker: "1枚引き", count: 1, theme: "money", themeHead: "お金のことなら",
      intro: "お金とのつきあい方を、やさしく見直してみよう。気になっていることを心に思い浮かべてね。" },
    three: { label: "過去・現在・未来", kicker: "3枚引き", count: 3,
      intro: "これまで・いま・これからの流れを、3枚のカードで読んでみるね。知りたいことをひとつ、心の中に思い浮かべてみて。",
      roles: [
        { name: "過去", desc: "これまでの流れ" },
        { name: "現在", desc: "いまのあなた" },
        { name: "未来", desc: "これからのヒント" },
      ] },
  };
  const MENU = [
    ["today", "今日の運勢", "1枚引き", "☀"],
    ["love", "恋愛運", "1枚引き", "♡"],
    ["work", "仕事運", "1枚引き", "✎"],
    ["money", "金運", "1枚引き", "✧"],
    ["three", "過去・現在・未来", "3枚引き", "☾"],
    ["cards", "タロット図鑑", "22枚のカード", "✦"],
  ];

  const $ = (id) => document.getElementById(id);
  const esc = (s) => String(s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const views = [...document.querySelectorAll(".view")];

  let cards = [], byId = {}, themes = {};
  let settings = { sound: false, reduceMotion: false };
  const osReduce = window.matchMedia("(prefers-reduced-motion: reduce)");
  const lessMotion = () => settings.reduceMotion || osReduce.matches;

  /* ---------- 保存 ---------- */
  const store = {
    get(k, d) { try { const v = JSON.parse(localStorage.getItem(k)); return v == null ? d : v; } catch (_) { return d; } },
    set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (_) { return false; } },
  };
  function localDate(d = new Date()) {
    const p = (n) => String(n).padStart(2, "0");
    return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
  }
  function validCards(list) {
    return Array.isArray(list) && list.length > 0 && list.every((c) => c && byId[c.id] && typeof c.reversed === "boolean");
  }
  function loadToday() {
    const s = store.get(KEY_TODAY, null);
    return s && s.date === localDate() && validCards(s.cards) ? s : null;
  }
  const loadHistory = () => store.get(KEY_HISTORY, []).filter((h) => h && READINGS[h.type] && validCards(h.cards));
  const saveHistory = (list) => store.set(KEY_HISTORY, list.slice(0, HISTORY_MAX));
  const uid = () => Date.now().toString(36) + "-" + randomInt(0x7fffffff).toString(36);

  /* ---------- 公平な抽選 ---------- */
  function randomInt(n) {
    const max = Math.floor(0x100000000 / n) * n; // 剰余の偏りを避ける棄却法
    const buf = new Uint32Array(1);
    let x;
    do { crypto.getRandomValues(buf); x = buf[0]; } while (x >= max);
    return x % n;
  }
  /** count 枚を重複なしで引く。正位置・逆位置は各50％ */
  function drawCards(count) {
    const pool = cards.map((c) => c.id);
    const out = [];
    for (let i = 0; i < count; i++) {
      out.push({ id: pool.splice(randomInt(pool.length), 1)[0], reversed: randomInt(2) === 1 });
    }
    return out;
  }

  /* ---------- 効果音（端末内で合成。音声ファイルなし） ---------- */
  let audio;
  function chime() {
    if (!settings.sound) return;
    try {
      audio = audio || new (window.AudioContext || window.webkitAudioContext)();
      const t = audio.currentTime;
      [880, 1318.5, 1760].forEach((f, i) => {
        const o = audio.createOscillator(), g = audio.createGain(), s = t + i * 0.09;
        o.type = "sine"; o.frequency.value = f;
        g.gain.setValueAtTime(0, s);
        g.gain.linearRampToValueAtTime(0.12, s + 0.02);
        g.gain.exponentialRampToValueAtTime(0.0001, s + 0.9);
        o.connect(g).connect(audio.destination);
        o.start(s); o.stop(s + 1);
      });
    } catch (_) { /* 音が出せない環境では何もしない */ }
  }

  /* ---------- 共通の表示部品 ---------- */
  function show(id) {
    for (const v of views) {
      const on = v.id === id;
      v.hidden = !on;
      v.classList.toggle("enter", on && !lessMotion());
    }
    $("overlay").hidden = true;
    window.scrollTo(0, 0);
  }
  function toast(msg) {
    const t = $("toast");
    t.textContent = msg; t.hidden = false;
    clearTimeout(toast.t); toast.t = setTimeout(() => (t.hidden = true), 2200);
  }
  function renderMenus() {
    for (const nav of document.querySelectorAll("[data-menu]")) {
      nav.innerHTML = MENU.map(([k, label, sub, icon]) =>
        `<a href="#${k}" data-k="${k}"><span class="ic" aria-hidden="true">${icon}</span><span><b>${esc(label)}</b><small>${esc(sub)}</small></span></a>`
      ).join("");
    }
  }
  const orientLabel = (rev) => (rev ? "逆位置" : "正位置");

  /** 1枚分の読み：カード名・向き → ミーナからのひとこと → キーワード → 今のあなたへ */
  function cardBlock(id, reversed, { role, theme, themeHead, big = true } = {}) {
    const card = byId[id];
    const t = reversed ? card.reversed : card.upright;
    const tt = theme && themes[theme] && themes[theme][card.id];
    const themeText = tt ? tt[reversed ? "r" : "u"] : "";
    return `
      <article class="reading" data-card="${card.id}${reversed ? "r" : "u"}">
        ${role ? `<p class="role"><b>${esc(role.name)}</b><span>${esc(role.desc)}</span></p>` : ""}
        <div class="card-frame${big ? "" : " small"}${reversed ? " reversed" : ""}">
          <img src="${esc(card.image)}" alt="${esc(card.name)}（${esc(card.en)}）のカード${reversed ? "（逆さま）" : ""}" width="560" height="840" decoding="async">
        </div>
        <h3 class="card-title"><span class="r-name">${esc(card.name)}</span><span class="sep">・</span><span class="r-orient">${orientLabel(reversed)}</span></h3>
        <p class="card-en">${Number(card.id)}　${esc(card.en)}</p>
        <section class="block mina"><h4>ミーナからのひとこと</h4><p class="r-mina">${esc(t.mina)}</p></section>
        <section class="block"><h4>キーワード</h4><ul class="keywords">${t.keywords.map((k) => `<li>${esc(k)}</li>`).join("")}</ul></section>
        <section class="block"><h4>今のあなたへ</h4><p class="r-now">${esc(t.now)}</p>${themeText ? `
          <p class="theme-text"><span>${esc(themeHead)}</span>${esc(themeText)}</p>` : ""}
        </section>
      </article>`;
  }

  /** 3枚をつなげたまとめ（同梱の言葉の組み合わせだけで作る） */
  function threeSummary(list) {
    const kw = (c) => (c.reversed ? byId[c.id].reversed : byId[c.id].upright).keywords[0];
    const nm = (c) => `${byId[c.id].name}（${orientLabel(c.reversed)}）`;
    const [a, b, c] = list;
    return `
      <section class="summary">
        <h3>3枚をつなげて</h3>
        <p>過去の${esc(nm(a))}が届けてくれた「${esc(kw(a))}」が、いまの${esc(nm(b))}の「${esc(kw(b))}」につながっています。これからは${esc(nm(c))}の「${esc(kw(c))}」が、あなたのヒントになりそう。</p>
        <p>どのメッセージをどんな順番で受け取るかは、あなたが選べるよ。まずは「いま」のカードのひとことから、できそうなことをひとつ試してみてね。</p>
      </section>`;
  }

  function resultHTML(rec, { revisit = false, again = true } = {}) {
    const r = READINGS[rec.type];
    const d = new Date(rec.at);
    const dateLine = rec.type === "today"
      ? `${d.getMonth() + 1}月${d.getDate()}日のカード`
      : `${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}`;
    const blocks = rec.cards.map((c, i) => cardBlock(c.id, c.reversed, {
      role: r.roles && r.roles[i], theme: r.theme, themeHead: r.themeHead, big: rec.cards.length === 1,
    })).join("");
    return `
      <div class="result" data-type="${rec.type}">
        ${revisit ? `<p class="notice-box">今日のカードはもう引いてあるよ。日付が変わったら、また新しい一枚を引けるよ。</p>` : ""}
        <p class="result-date">${esc(dateLine)}</p>
        <div class="${rec.cards.length > 1 ? "multi" : "single"}">${blocks}</div>
        ${rec.cards.length === 3 ? threeSummary(rec.cards) : ""}
        ${rec.type === "today" ? `<p class="tomorrow">今日のカードは、明日また新しく引けるよ。</p>` : ""}
        ${actionsHTML(rec, again)}
      </div>`;
  }

  function actionsHTML(rec, again) {
    const h = loadHistory().find((x) => x.id === rec.id);
    return `
      <div class="actions">
        <button type="button" class="btn-secondary" data-act="save"${h ? " disabled" : ""}>${h ? "履歴に保存しました" : "占い履歴に保存する"}</button>
        <button type="button" class="btn-ghost" data-act="fav" aria-pressed="${h && h.fav ? "true" : "false"}">${h && h.fav ? "♥ お気に入り登録済み" : "♡ お気に入りに登録"}</button>
        <div class="share">
          <p>結果をシェアする</p>
          <div class="share-row">
            <button type="button" data-act="copy">文章をコピー</button>
            <button type="button" data-act="share">共有する</button>
            <button type="button" data-act="image">シェア画像</button>
          </div>
        </div>
        ${again && !READINGS[rec.type].daily ? `<button type="button" class="btn-ghost" data-act="again">もう一度占う</button>` : ""}
      </div>`;
  }

  /* ---------- 結果の操作（保存・お気に入り・シェア） ---------- */
  let current = null; // 画面に出ている結果
  function upsertHistory(rec, patch) {
    const list = loadHistory();
    let h = list.find((x) => x.id === rec.id);
    if (!h) { h = { id: rec.id, at: rec.at, type: rec.type, cards: rec.cards, fav: false }; list.unshift(h); }
    Object.assign(h, patch);
    if (!saveHistory(list)) { toast("この端末では保存できませんでした"); return null; }
    return h;
  }
  function shareText(rec) {
    const r = READINGS[rec.type];
    const lines = [`【魔女っ子ミーナの魔法タロット｜${r.label}】`];
    rec.cards.forEach((c, i) => {
      const card = byId[c.id], t = c.reversed ? card.reversed : card.upright;
      lines.push(`${r.roles ? r.roles[i].name + "：" : ""}${card.name}・${orientLabel(c.reversed)}`);
      lines.push(`ミーナからのひとこと：${t.mina}`);
    });
    lines.push(location.origin + location.pathname);
    return lines.join("\n");
  }
  async function copyText(text) {
    try { await navigator.clipboard.writeText(text); return true; } catch (_) {
      const ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      let ok = false; try { ok = document.execCommand("copy"); } catch (_) {}
      ta.remove(); return ok;
    }
  }
  function loadImg(src) {
    return new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  }
  async function makeShareImage(rec) {
    const W = 1080, H = 1350, cv = document.createElement("canvas");
    cv.width = W; cv.height = H;
    const g = cv.getContext("2d");
    const bg = g.createLinearGradient(0, 0, 0, H);
    bg.addColorStop(0, "#efe8f8"); bg.addColorStop(1, "#fdf9f0");
    g.fillStyle = bg; g.fillRect(0, 0, W, H);
    g.strokeStyle = "#d6b05c"; g.lineWidth = 6; g.strokeRect(30, 30, W - 60, H - 60);
    g.fillStyle = "#4a2370"; g.textAlign = "center";
    g.font = "bold 44px 'Hiragino Mincho ProN','Yu Mincho',serif";
    g.fillText(`魔女っ子ミーナの魔法タロット｜${READINGS[rec.type].label}`, W / 2, 110);
    const n = rec.cards.length, cw = n === 1 ? 440 : 280, ch = cw * 1.5, gap = 30;
    const x0 = (W - (cw * n + gap * (n - 1))) / 2, y0 = 160;
    for (let i = 0; i < n; i++) {
      const c = rec.cards[i], img = await loadImg(byId[c.id].image);
      const x = x0 + i * (cw + gap);
      g.save();
      if (c.reversed) { g.translate(x + cw / 2, y0 + ch / 2); g.rotate(Math.PI); g.drawImage(img, -cw / 2, -ch / 2, cw, ch); }
      else g.drawImage(img, x, y0, cw, ch);
      g.restore();
      if (n > 1) { g.font = "bold 34px sans-serif"; g.fillStyle = "#4a2370"; g.fillText(READINGS.three.roles[i].name, x + cw / 2, y0 + ch + 50); }
    }
    let y = y0 + ch + (n > 1 ? 120 : 80);
    const main = rec.cards[n === 3 ? 1 : 0], card = byId[main.id], t = main.reversed ? card.reversed : card.upright;
    g.fillStyle = "#33174f"; g.font = "bold 50px 'Hiragino Mincho ProN','Yu Mincho',serif";
    g.fillText(`${n === 3 ? "現在：" : ""}${card.name}・${orientLabel(main.reversed)}`, W / 2, y);
    y += 70; g.font = "36px sans-serif"; g.fillStyle = "#3a2a4a";
    let line = "";
    for (const chr of t.mina) {
      if (g.measureText(line + chr).width > W - 200) { g.fillText(line, W / 2, y); y += 54; line = ""; }
      line += chr;
    }
    if (line) g.fillText(line, W / 2, y);
    return new Promise((res) => cv.toBlob(res, "image/png"));
  }
  let shareBlob = null;
  async function onAction(e) {
    const btn = e.target.closest("[data-act]");
    if (!btn || !current) return;
    const act = btn.dataset.act, rec = current;
    if (act === "save") {
      if (upsertHistory(rec, {})) { btn.textContent = "履歴に保存しました"; btn.disabled = true; toast("占い履歴に保存したよ"); }
    } else if (act === "fav") {
      const was = (loadHistory().find((x) => x.id === rec.id) || {}).fav;
      const h = upsertHistory(rec, { fav: !was });
      if (!h) return;
      btn.textContent = h.fav ? "♥ お気に入り登録済み" : "♡ お気に入りに登録";
      btn.setAttribute("aria-pressed", String(h.fav));
      const sb = btn.parentElement.querySelector('[data-act="save"]');
      sb.textContent = "履歴に保存しました"; sb.disabled = true;
      toast(h.fav ? "お気に入りに登録したよ" : "お気に入りから外したよ");
    } else if (act === "copy") {
      toast((await copyText(shareText(rec))) ? "テキストをコピーしたよ" : "コピーできませんでした");
    } else if (act === "share") {
      if (navigator.share) { try { await navigator.share({ title: "魔女っ子ミーナの魔法タロット", text: shareText(rec) }); } catch (_) {} }
      else toast((await copyText(shareText(rec))) ? "共有の代わりにテキストをコピーしたよ" : "この端末では共有できませんでした");
    } else if (act === "image") {
      btn.disabled = true;
      try {
        shareBlob = await makeShareImage(rec);
        $("share-img").src = URL.createObjectURL(shareBlob);
        const file = new File([shareBlob], "miina-tarot.png", { type: "image/png" });
        $("btn-share-file").hidden = !(navigator.canShare && navigator.canShare({ files: [file] }));
        $("overlay").hidden = false;
      } catch (_) { toast("画像を作れませんでした"); }
      btn.disabled = false;
    } else if (act === "again") {
      startReading(rec.type);
    }
  }

  /* ---------- 占いの流れ：はじめ → シャッフル → カードを選ぶ → めくる → 結果 ---------- */
  let flow = null; // { type, picks, locked, rec, done, timer }
  function setStage(name) {
    for (const s of ["rd-intro", "rd-spread", "rd-reveal", "rd-result"]) $(s).hidden = s !== name;
    $("rd-more").hidden = name === "rd-spread" || name === "rd-reveal";
  }
  function startReading(type) {
    const r = READINGS[type];
    if (flow) clearTimeout(flow.timer);
    flow = { type, picks: [], locked: false, rec: null, done: false };
    $("rd-kicker").textContent = r.kicker;
    $("rd-title").textContent = r.label;
    $("view-reading").dataset.type = type;
    $("rd-intro-text").textContent = r.intro;
    const pv = $("rd-slots-preview");
    pv.hidden = !r.roles;
    pv.innerHTML = r.roles ? r.roles.map((x, i) => `<li><small>${i + 1}枚目</small><b>${esc(x.name)}</b><span>${esc(x.desc)}</span></li>`).join("") : "";
    setStage("rd-intro");
    show("view-reading");
  }
  function guideText() {
    const r = READINGS[flow.type];
    if (r.count === 1) return "心がひかれるカードを、ひとつ選んでね。";
    const left = r.count - flow.picks.length;
    return `心がひかれるカードを、あと${left}枚選んでね（次は「${r.roles[flow.picks.length].name}」）`;
  }
  function onShuffle() {
    const r = READINGS[flow.type];
    const sp = $("spread");
    sp.innerHTML = "";
    sp.classList.remove("dealt");
    for (let i = 0; i < 22; i++) {
      const row = i < 11 ? 0 : 1, k = i % 11, mid = 5;
      const b = document.createElement("button");
      b.type = "button"; b.className = "sc";
      b.style.setProperty("--x", (k / 10).toFixed(3));
      b.style.setProperty("--row", row);
      b.style.setProperty("--rot", `${(k - mid) * 3.2}deg`);
      b.style.setProperty("--dy", `${((k - mid) ** 2) * 0.55}px`);
      b.style.setProperty("--d", `${i * 18}ms`);
      b.setAttribute("aria-label", `${i + 1}番目のカード`);
      b.innerHTML = '<img src="img/back.webp" alt="" draggable="false">';
      b.addEventListener("click", () => onPick(b));
      sp.appendChild(b);
    }
    const slots = $("rd-slots");
    slots.hidden = !r.roles;
    slots.innerHTML = r.roles ? r.roles.map((x) => `<li><span class="slot"></span><b>${esc(x.name)}</b></li>`).join("") : "";
    $("rd-guide").textContent = guideText();
    setStage("rd-spread");
    if (lessMotion()) sp.classList.add("dealt");
    else requestAnimationFrame(() => requestAnimationFrame(() => sp.classList.add("dealt")));
  }
  function onPick(btn) {
    const r = READINGS[flow.type];
    if (flow.locked || btn.disabled) return; // 連打しても結果は変わらない
    btn.disabled = true;
    btn.classList.add("picked");
    btn.setAttribute("aria-label", btn.getAttribute("aria-label") + "（選択済み）");
    flow.picks.push(btn);
    if (r.roles) $("rd-slots").children[flow.picks.length - 1].classList.add("filled");
    if (flow.picks.length < r.count) { $("rd-guide").textContent = guideText(); return; }
    flow.locked = true;
    const rec = { id: uid(), at: new Date().toISOString(), type: flow.type, cards: drawCards(r.count) };
    flow.rec = rec;
    if (r.daily) store.set(KEY_TODAY, { date: localDate(), ...rec }); // めくる前に保存（再読み込みしても同じ）
    const f = flow;
    setTimeout(() => { if (flow === f) reveal(rec); }, lessMotion() ? 0 : 350);
  }
  async function reveal(rec) {
    const box = $("reveal");
    box.className = "reveal n" + rec.cards.length;
    box.innerHTML = rec.cards.map((c, i) => `
      <div class="flip" style="--d:${i * 450}ms">
        ${READINGS[rec.type].roles ? `<b class="flip-role">${esc(READINGS[rec.type].roles[i].name)}</b>` : ""}
        <div class="inner">
          <div class="face back"><img src="img/back.webp" alt=""></div>
          <div class="face front"><img src="${esc(byId[c.id].image)}" alt=""${c.reversed ? ' class="rev"' : ""}></div>
        </div>
      </div>`).join("");
    await Promise.all([...box.querySelectorAll(".front img")].map((im) =>
      Promise.race([im.decode().catch(() => {}), new Promise((r) => setTimeout(r, 1500))])));
    if (!flow || flow.rec !== rec) return;
    if (lessMotion()) return finish(rec);
    setStage("rd-reveal");
    requestAnimationFrame(() => requestAnimationFrame(() => { box.classList.add("open"); chime(); }));
    flow.timer = setTimeout(() => finish(rec), 1900 + (rec.cards.length - 1) * 450);
  }
  function finish(rec) {
    if (!flow || flow.rec !== rec || flow.done) return;
    flow.done = true;
    clearTimeout(flow.timer);
    if (lessMotion()) chime();
    showResult(rec);
  }
  function showResult(rec, opts = {}) {
    current = rec;
    $("rd-result").innerHTML = resultHTML(rec, opts);
    setStage("rd-result");
    document.body.dataset.card = rec.cards.map((c) => c.id + (c.reversed ? "r" : "u")).join(",");
    window.scrollTo(0, 0);
  }

  /* ---------- 図鑑 ---------- */
  function renderDeck() {
    $("deck").innerHTML = cards.map((c) =>
      `<li><a href="#card-${c.id}-u"><img src="img/thumbs/${c.id}.webp" alt="" width="220" height="330" loading="lazy"><small>${Number(c.id)}</small><b>${esc(c.name)}</b></a></li>`).join("");
    show("view-cards");
  }
  function renderCard(id, rev) {
    const i = cards.findIndex((c) => c.id === id);
    current = null;
    $("card-detail").innerHTML = cardBlock(id, rev);
    $("seg-u").href = `#card-${id}-u`; $("seg-r").href = `#card-${id}-r`;
    $("seg-u").classList.toggle("on", !rev); $("seg-r").classList.toggle("on", rev);
    $("seg-u").setAttribute("aria-current", String(!rev)); $("seg-r").setAttribute("aria-current", String(rev));
    $("card-prev").href = `#card-${cards[(i + 21) % 22].id}-u`;
    $("card-next").href = `#card-${cards[(i + 1) % 22].id}-u`;
    document.body.dataset.card = id + (rev ? "r" : "u");
    show("view-card");
  }

  /* ---------- 履歴 ---------- */
  function renderHistory(favOnly) {
    const all = loadHistory();
    const list = all.filter((h) => !favOnly || h.fav);
    $("tab-all").textContent = `すべて（${all.length}）`;
    $("tab-fav").textContent = `お気に入り（${all.filter((h) => h.fav).length}）`;
    $("tab-all").classList.toggle("on", !favOnly); $("tab-fav").classList.toggle("on", favOnly);
    $("tab-all").setAttribute("aria-selected", String(!favOnly)); $("tab-fav").setAttribute("aria-selected", String(favOnly));
    $("hist").innerHTML = list.map((h) => {
      const d = new Date(h.at);
      const names = h.cards.map((c) => `${byId[c.id].name}(${c.reversed ? "逆" : "正"})`).join(" / ");
      const f = h.cards[0], t = f.reversed ? byId[f.id].reversed : byId[f.id].upright;
      return `<li data-id="${esc(h.id)}">
        <a href="#h-${esc(h.id)}" class="hist-main">
          <img src="img/thumbs/${f.id}.webp" alt=""${f.reversed ? ' class="rev"' : ""} width="44" height="66">
          <span><small>${d.getFullYear()}/${d.getMonth() + 1}/${d.getDate()} ${d.getHours()}:${String(d.getMinutes()).padStart(2, "0")}</small>
          <b>${esc(READINGS[h.type].label)}</b><em>${esc(names)}</em><span class="snip">${esc(t.mina)}</span></span>
        </a>
        <span class="hbtns">
          <button type="button" class="hbtn" data-h="fav" aria-pressed="${h.fav}" aria-label="お気に入り">${h.fav ? "♥" : "♡"}</button>
          <button type="button" class="hbtn" data-h="del" aria-label="この履歴を削除">×</button>
        </span>
      </li>`;
    }).join("");
    $("hist-empty").hidden = list.length > 0;
    $("hist-empty").textContent = favOnly
      ? "お気に入りはまだないよ。結果の画面で「お気に入りに登録」を押すと、ここに並ぶよ。"
      : "保存した占いはまだないよ。結果の画面で「占い履歴に保存する」を押すと、ここに並ぶよ。";
    $("btn-clear").hidden = all.length === 0;
    $("btn-clear").textContent = "すべての履歴を削除";
    $("btn-clear").dataset.confirm = "";
    show("view-history");
  }
  function onHistoryClick(e) {
    const b = e.target.closest("[data-h]");
    if (!b) return;
    const id = b.closest("li").dataset.id;
    let list = loadHistory();
    if (b.dataset.h === "fav") list.forEach((h) => { if (h.id === id) h.fav = !h.fav; });
    else list = list.filter((h) => h.id !== id);
    saveHistory(list);
    renderHistory(location.hash === "#favorites");
  }
  function onClear() {
    const b = $("btn-clear");
    if (!b.dataset.confirm) { b.dataset.confirm = "1"; b.textContent = "本当にすべて削除する？（もう一度押すと削除）"; return; }
    saveHistory([]);
    toast("履歴を削除したよ");
    renderHistory(location.hash === "#favorites");
  }

  /* ---------- 設定 ---------- */
  function renderSettings() {
    $("set-sound").checked = settings.sound;
    $("set-motion").checked = settings.reduceMotion;
    show("view-settings");
  }
  function onSettings() {
    settings = { sound: $("set-sound").checked, reduceMotion: $("set-motion").checked };
    store.set(KEY_SETTINGS, settings);
    document.documentElement.classList.toggle("less-motion", settings.reduceMotion);
    if (settings.sound) chime();
  }

  /* ---------- 画面の切り替え ---------- */
  function route() {
    const h = (location.hash || "#top").slice(1);
    let m;
    if (READINGS[h]) {
      startReading(h);
      if (READINGS[h].daily) {
        const s = loadToday();
        if (s) { flow.locked = true; flow.done = true; showResult(s, { revisit: true }); }
      }
      return;
    }
    if (h === "cards") return renderDeck();
    if ((m = h.match(/^card-(\d\d)-([ur])$/)) && byId[m[1]]) return renderCard(m[1], m[2] === "r");
    if (h === "history" || h === "favorites") return renderHistory(h === "favorites");
    if ((m = h.match(/^h-(.+)$/))) {
      const rec = loadHistory().find((x) => x.id === m[1]);
      if (!rec) return location.replace("#history");
      current = rec;
      $("saved-result").innerHTML = resultHTML(rec, { again: false });
      document.body.dataset.card = rec.cards.map((c) => c.id + (c.reversed ? "r" : "u")).join(",");
      return show("view-saved");
    }
    if (h === "settings") return renderSettings();
    if (["about", "notice", "privacy"].includes(h)) return show("view-" + h);
    show("view-top");
  }

  async function init() {
    const [cd, th, assets] = await Promise.all([
      fetch("data/cards.json").then((r) => r.json()),
      fetch("data/themes.json").then((r) => r.json()),
      fetch("data/assets.json").then((r) => r.json()).catch(() => ({ placeholders: [] })),
    ]);
    cards = cd.cards;
    byId = Object.fromEntries(cards.map((c) => [c.id, c]));
    themes = th;
    settings = Object.assign(settings, store.get(KEY_SETTINGS, {}));
    document.documentElement.classList.toggle("less-motion", settings.reduceMotion);
    if (assets.placeholders && assets.placeholders.length) { $("dev-banner").hidden = false; document.body.classList.add("has-dev"); }

    renderMenus();
    $("btn-shuffle").addEventListener("click", onShuffle);
    $("btn-skip").addEventListener("click", () => flow && flow.rec && finish(flow.rec));
    document.addEventListener("click", onAction);
    $("hist").addEventListener("click", onHistoryClick);
    $("btn-clear").addEventListener("click", onClear);
    $("set-sound").addEventListener("change", onSettings);
    $("set-motion").addEventListener("change", onSettings);
    $("btn-overlay-close").addEventListener("click", () => ($("overlay").hidden = true));
    $("btn-share-file").addEventListener("click", async () => {
      try { await navigator.share({ files: [new File([shareBlob], "miina-tarot.png", { type: "image/png" })], title: "魔女っ子ミーナの魔法タロット" }); } catch (_) {}
    });
    window.addEventListener("hashchange", route);
    // 今日の結果を開いたまま日付が変わったら、戻ってきたときに新しく引ける状態にする
    document.addEventListener("visibilitychange", () => {
      if (!document.hidden && location.hash === "#today" && current && current.type === "today" && !$("rd-result").hidden && !loadToday()) route();
    });
    route();
  }

  init();
})();
