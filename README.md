# Claude 資格対策

Claude の認定資格 Developer – Foundations (CCDV-F)、Developer – Professional (CCDV-P)、Architect – Foundations (CCAR-F)、Architect – Professional (CCAR-P)、Associate – Foundations (CCAO-F) の学習用アプリと問題バンク。

アプリ: https://k8kimura-gif.github.io/claude-cert-questions/

iPhone では Safari で開き、共有メニューから「ホーム画面に追加」する。

## できること

- 資格の切り替え(問題、成績、模試履歴は資格ごとに別管理)
- 今日の問題: 試験日までに全問を一巡できる量を毎日出題する。直近の確信あり正答の割合で量を増減する
- ひたすら解く: 「確信あり」か「迷った」で回答すると、すぐに解説が出る。ドメインで絞り込める
- 復習: 間違えた問題、迷って正解した問題、復習の期限が来た問題。確信して間違えた問題を最初に出す
- 模擬試験: 本番と同じ問題数、制限時間、ドメイン比率。終了まで正誤は出ない
- 成績: ドメイン別の正答率、確信度の内訳(迷って正解、確信ありで不正解)、日別の記録、模試の履歴

## 構成

| パス | 内容 |
|---|---|
| `index.html` `app.js` `styles.css` `sw.js` | アプリ本体。ビルド不要の静的ファイル |
| `exams/*.json` | 試験定義(ドメイン、配点、問題数、制限時間、試験日の初期値) |
| `questions/<資格>/<ドメイン>.json` | 問題バンク |
| `topics/<資格>.json` | 問題が扱う話題ごとの、公式資料の概要。問題の `topics` から参照する |
| `scripts/apply-topics.mjs` | トピックの追加と、解説の書き換えをまとめて適用する |
| `scripts/validate.mjs` | 問題バンクの検証 |
| `scripts/build-review.mjs` | 試験直前の要点まとめ `docs/review/<資格>.html` を生成する(トピックの要点を分野別に並べ、学習記録から弱点に印を付ける) |
| `learn/<資格>.json` | 体系学習ページの材料。公式試験ガイドの分野とタスク、各タスクに割り当てたトピック(現在は CCAR-F のみ) |
| `scripts/build-learn.mjs` | 問題を解く前に試験範囲を学ぶページ `docs/learn/<資格>.html` を生成する(分野とタスクの順にトピックの要点を並べる)。アプリのホームから開ける |
| `docs/design.md` | 設計 |
| `docs/quiz-prompt.md` | AI アシスタントに出題させるときの手順書 |
| `docs/muse-setup.md` | Meta Muse の定期出題の設定手順 |

## 開発

```bash
python3 -m http.server 8765
```

```bash
node scripts/validate.mjs
```

選択肢の長さから正解を推測できないかは、次で測れる。

```bash
node scripts/length-bias.mjs
```

main に push すると、検証を通ったものが GitHub Pages に公開される。

## 問題について

問題は公式の試験ガイドのドメインと公式ドキュメントをもとに自作したもので、実際の試験問題ではない。Anthropic の公認教材でもない。仕様の変更で内容が古くなることがあるため、各問題の参照先で最新の内容を確認すること。
