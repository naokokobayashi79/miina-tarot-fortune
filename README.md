# 魔女っ子ミーナの魔法タロット

スマホ向けの静的Webアプリです。生成AIのAPIもAPIキーも使いません。抽選は端末上で行い、相談内容を外部に送りません。

## フォルダ構成

| 場所 | 中身 |
|---|---|
| `public/` | 配信するファイル一式（そのまま公開できます） |
| `public/data/cards.json` | **カード原稿**。カード番号（`id`）と向き（`upright`=正位置、`reversed`=逆位置）ごとに `keywords`（キーワード）、`now`（今のあなたへ）、`mina`（ミーナからのひとこと）を編集できます |
| `public/data/themes.json` | 恋愛運・仕事運・金運で「今のあなたへ」の下に出すテーマ別の一文。原稿をもとに制作時に書き分けたものです。`love` / `work` / `money` → カード番号 → `u`（正位置）/ `r`（逆位置） |
| `public/app.js` の `READINGS` | 各占いの名前・案内文・枚数、3枚引きの位置（過去・現在・未来）の説明 |
| `public/index.html` | 「このアプリについて」「利用上の注意事項」「プライバシーポリシー」の文章 |
| `public/data/assets.json` | 仮画像の一覧。`npm run images` が自動で書きます |
| `public/img/` | 配信用に軽量化した画像（`cards/` 結果用、`thumbs/` 図鑑・履歴用。自動生成なので直接編集しないでください） |
| `originals/` | **元画像**の置き場所（軽量化前のまま保存） |
| `scripts/optimize_images.py` | 元画像から配信用画像を作ります |
| `scripts/build_cards_json.py` | 制作依頼書の原稿から cards.json を初回生成したスクリプト（再実行すると手で直した内容が上書きされます） |
| `tests/e2e.mjs` | 動作確認（5つの画面サイズ、図鑑で22枚×正逆の44通り、各占いの流れ、日付変更、戻る操作、履歴、外部通信なし など） |
| `wrangler.jsonc` | Cloudflare Workers の静的アセット設定 |

## 画像の置き方

- カード：`originals/cards/NN_名前.png`（例 `20_審判.png`、`21_世界.png`）。番号でカードと結びつけます。拡張子は png / webp / jpg のどれでも大丈夫です。
- 表紙：`originals/トップ画像.png`。なければ `originals/22_カバー.png` を使います。
- 裏面：`originals/タロットカード裏面.png`。なければ `originals/card_back.png` を使います。

画像を置いたら次のコマンドを実行します。

```bash
npm run images
```

まだ届いていない画像は開発用の仮画像になり、画面上部に赤いバナーが出ます。仮画像が残っている間は `npm run deploy` が止まり、本番には公開されません。

## 動作確認

```bash
npm run serve
```

```bash
npm test
```

## 画面とURL

| URL | 画面 |
|---|---|
| `#top`（または何もなし） | トップ |
| `#today` `#love` `#work` `#money` `#three` | 今日の運勢・恋愛運・仕事運・金運・過去現在未来 |
| `#cards` / `#card-05-r` | タロット図鑑 / 05番の逆位置（正位置は `u`） |
| `#history` `#favorites` | 占い履歴・お気に入り |
| `#settings` `#about` `#notice` `#privacy` | 設定・このアプリについて・利用上の注意事項・プライバシーポリシー |

占いの流れ：はじめの画面 → 「カードをシャッフルする」 → 22枚から選ぶ（3枚引きは3回） → めくる（「演出をスキップ」あり） → 結果

## 公開（Cloudflare Workers）

初回だけ Cloudflare にログインします。

```bash
npx wrangler login
```

```bash
npm run deploy
```

公開URLは `https://miina-tarot.<アカウントのサブドメイン>.workers.dev` です。名前は `wrangler.jsonc` の `name` で変えられます。

## 公開（Vercel を使う場合）

`vercel.json` で `public/` をそのまま公開する設定にしてあります（ビルドなし）。

```bash
npx vercel login
```

```bash
npx vercel --prod
```

GitHub から取り込む場合は、Vercel の「Add New → Project」でリポジトリを選び、Framework Preset は「Other」のまま「Deploy」を押します。切り戻しは Vercel の Deployments 画面で前の公開を選び「Promote to Production」（Instant Rollback）です。

## 更新と再公開

1. 文章を直すときは `public/data/cards.json`、画像を差し替えるときは `originals/` を編集し、`npm run images` を実行します。
2. `npm test` を実行します。
3. `npm run deploy` を実行します。

## 切り戻し

```bash
npx wrangler deployments list
```

```bash
npx wrangler rollback
```

`rollback` は直前のバージョンに戻します。特定のバージョンに戻すときは、`deployments list` に表示されたバージョンIDを `npx wrangler rollback <バージョンID>` のように付けます。

## 仕様メモ

- 今日の運勢：その端末の現地日付で1日1枚。同じ日に開き直すと「もう引いてあるよ」の案内と一緒に同じカードと向きを表示します。翌日になるとまた引けます（保存キー `miina-tarot:today:v2`）。
- 恋愛運・仕事運・金運・過去現在未来：何度でも占えます（「もう一度占う」）。自動では保存しません。
- 占い履歴：結果の「占い履歴に保存する」「お気に入りに登録」で保存（キー `miina-tarot:history:v1`、最大100件）。今日の運勢の保存とは別のキーです。
- 設定：効果音（最初はオフ。端末内で合成した音で、音声ファイルはありません）と「アニメーションを減らす」（キー `miina-tarot:settings:v1`）。
- 抽選：`crypto.getRandomValues` を使い、偏りが出ないよう棄却法で22枚から選びます。正位置と逆位置はそれぞれ50％です。3枚引きでは同じカードを重複させません。
- 逆位置のときは絵だけを180度回転し、文字は読みやすい向きのままにします。
- 「動きを減らす」設定のときは、めくる動きと光る演出を省きます。
