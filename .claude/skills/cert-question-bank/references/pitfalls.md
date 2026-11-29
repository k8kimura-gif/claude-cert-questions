# 過去に実際に間違えた箇所

2026 年 11 月の検証で見つかった誤りと、その時点のドキュメントの記述。仕様は変わるので、ここに書いた内容も問題に使う前に本文で確かめる。この一覧は「どこを疑うべきか」の手がかりであって、正解の出典ではない。

## 名前や役割を取り違えたもの

| 話題 | 誤って書いたこと | ドキュメントの記述(2026-11) |
|---|---|---|
| スキルの `allowed-tools` | 使えるツールを制限する | 列挙したツールを事前に許可する。制限は `disallowed-tools` |
| CLI の `--allowedTools` | CI で使えるツールを絞る | 事前に許可するだけ。絞るのは `--tools` や deny ルール |
| サブエージェントを起動するツール | `Task` | `Agent`(以前の名前が `Task`) |
| MCP の接続開始 | `initialize` で始める | 現行の仕様(2026-07-28)はステートレスで `server/discover`。古い仕様が `initialize`。問題では両方に触れる |
| MCP の通知 | サーバーが任意に送る | 購読した対象について届く |
| `strict: true` の条件 | 必須フィールドの指定 | `additionalProperties: false` |

## 一律に言い切ったが、モデルや版によって違うもの

- プロンプトキャッシュの読み出しの倍率は、モデルによって異なる。
- `tool_choice` の `any` / `tool` による強制は、最新のモデルでは受け付けられないものがある。
- `stop_reason` の一覧は増えている(`model_context_window_exceeded` など)。「次の 4 つ」のような閉じた書き方をしない。

## 出典にないことを書いたもの

- 「ツールは 4〜5 個なら安定する」という数字。出典の記事に数字はない。
- 「長い入力の中ほどは抜けやすい」。公式ドキュメントにはない。書くなら広く知られた傾向として書き、公式が勧める配置(長い文書を先頭に、質問を末尾に)を併記する。
- 冪等性の問題に、その話題を扱っていない記事を参照として付けていた。一般的な設計の定石を問うなら、そう明記して無関係な参照を外す。
- 「まとめて 1 つのツールにする」を誤答にしていたが、出典の記事は統合を勧めている場面がある。出典が推奨する手法を誤答にしない。

## ページが動いたもの

- Claude Code のベストプラクティスは `https://code.claude.com/docs/en/best-practices` に移り、内容も書き直された。以前の記事にあった「テストを先に書く」「別のセッションにレビューさせる」は、現在のページでは同じ形で確認できない。関連する問題は残してあるが、裏付けは弱い。

## 作業上のつまずき

- macOS の `grep` は、行の長いファイルに `.{0,N}` を含む正規表現をかけると何も返さないことがある。`scripts/check-claims.mjs` を使う。
- ページのキーを短く指定すると別のページに一致する(`best_practices` が API キーの記事に当たった)。`check-claims.mjs` は複数に一致すると止まるので、キーを長くする。
- 試験の問題数や配点は第三者のサイトが出典で、Architect は未確認の値を含む。`exams/*.json` を変えるときは出典を確かめる。

## Architect – Professional の検証で見つかったもの(2026-11)

- 誤答を伸ばすときに、新しい文を置き換えずに元の文の後ろへ句点なしで連結してしまい、同じ意味の文が二重になった選択肢が 43 個あった。書き換えたら、文末が「。」で終わっているか、同じ内容を繰り返していないかを確かめる。直すと長さの偏りが戻るので、`length-bias.mjs` で測り直す。
- 問題文で「基本策」と言いながら、正解に高度な手法(外部知識の制限)を含めていた。出典が手法をどの区分に置いているかまで合わせる。
- `budget_tokens` を変えたとき、ツールやシステムプロンプトの階層のキャッシュが外れるかは「ブレークポイントの位置」ではなく「モデルが設定をプロンプトのどこに反映するか」で決まる。
- キャッシュ読み出しの倍率は、Opus 5.5 と Sonnet 5.5 が 0.05 倍、Fable 5.2 などが 0.025 倍。倍率を問うときは、標準の 0.1 倍が当てはまるモデルを問題文で指定する。
- 選択肢の `why` が別の選択肢の説明のまま残っていた(arp-dev-006 の c)。選択肢を差し替えたら `why` も合わせて直す。

## Associate – Foundations の作問で見つかったもの(2026-11)

- 出典は主にヘルプセンター(`support.claude.com`)と Privacy Center(`privacy.claude.com`)。HTML から文字を抜き出したページは、ナビゲーションの文字列が混ざるので、照合の正規表現は本文の言い回しに合わせて長めに書く。
- モデル選択画面から外れたモデル(Haiku 4.5 など)を問題文に使っていた。学習データの期限など、モデルごとの事実を問うときは現行のモデルを使い、ページの表で値を確かめる。
- 現行の多くのモデルは、Claude アプリで思考(thinking)をオフにできない。「不要なら拡張思考をオフにする」を前提にした文を書かない。
- UI の設定名を、本文にない日本語訳で書いた(「アカウントのメモリを使う」)。別の問題の表記ともずれた。設定名は本文の英語表記のまま書く。
- 解説の締めに、出典にない一言を足していた(「意図的にできないようになっている」「〜に特化している」「回答は誤りを含みうる」など)。出典にない設計意図や性格づけは書かない。
- 誤答の `why` で「〜は戻らない。出典にもそうした記述はない」のように、断定したあとで出典がないことにも触れ、自己矛盾していた。根拠がないなら「出典に〜という記述はない」とだけ書く。

## トピック付けの試作で見つかったもの(2026-11-20)

- `platform.claude.com/docs/en/agents-and-tools/tool-use/implement-tool-use` は `define-tools` に転送される。結果の返し方は `handle-tool-calls`、並列呼び出しは `parallel-tool-use`、strict は `strict-tool-use` に分かれた。参照先は内容に合うページに付け替える。
- `www.anthropic.com/engineering/writing-tools-for-agents` は `www.anthropic.com/research/writing-tools-for-agents` に移った。
- 並列ツール呼び出しで「アプリケーションは並行して実行する」と書いていた。実行の順番はアプリケーションが選ぶもので、API は決めない。結果を 1 つの user メッセージにまとめて返すことが要点。
- `disable_parallel_tool_use` は `tool_choice` オブジェクトの中に書く。トップレベルのパラメータではない。
- 記憶の Pause memory は「新しい記憶が作られなくなるだけ」ではなく、記憶の利用も止める。
- Define tools は「不透明な内部参照ではなく、意味のある安定した識別子(slug や UUID)」を返すよう勧めている一方、記事 Writing effective tools for agents は uuid のような低水準の識別子を避けるよう勧めている。UUID について書くときは、どちらの出典の主張かを明示する。

## CCAO-F・CCDV-F の全問トピック付けで見つかったもの(2026-11-21)

移転したページ(参照先は移転先に付け替えた。CCAR-F と CCAR-P の問題には古い URL が残っている。転送されるので開けるが、内容が統合されて該当の記述が消えていることがある):

- プロンプトの個別ページ(`prompt-engineering/use-xml-tags`、`multishot-prompting`、`long-context-tips`、`system-prompts`、`be-clear-and-direct`、`chain-of-thought`、`chain-prompts`、`prompt-templates-and-variables`)は `prompt-engineering/claude-prompting-best-practices` に統合された。旧ページにあった言い回し(「各段階に注意を集中できる」など)は新しいページにないことがある。
- `about-claude/models/overview` → `models/overview`。`claude-on-vertex-ai` → `claude-models-on-google-cloud/google-managed`(ドキュメントの呼び名も「Vertex AI」ではなくなった)。
- `www.anthropic.com/engineering/*` の記事はすべて `www.anthropic.com/research/*` に移った。
- `test-and-evaluate/define-success` と `eval-tool` は `develop-tests` に転送される。

現在の仕様と食い違っていたもの(問題文・選択肢を直した):

- Cowork のクラウドのセッションが PC の接続済みフォルダを読み書きできるのは、デスクトップアプリが開いていて、かつセッションをデスクトップで始めたか予定タスクの場合だけ。「スマートフォンから始めたタスクでも、アプリが開いていれば使える」は誤り(asc-prod-025)。
- Managed Agents の実行環境は、既定は Anthropic のクラウドのサンドボックスだが、セルフホストのサンドボックスも選べる。「両方を Anthropic が運用する」と言い切らない(dev-agent-026)。
- 手動の chain-of-thought(`<thinking>` タグに推論を書かせる)は、思考がオフのときの代替。Fable 5.x、Opus 5.5、Opus 5、Sonnet 5.5 では思考に任せるよう勧められ、推論をタグで書かせるプロンプトは `reasoning_extraction` で断られることがある(dev-prompt-009)。
- Messages API の文書に「最初のメッセージは user でなければならない」という規則はない。書かれているのは、user と assistant が交互に並ぶターンで訓練されていることと、連続する同じロールは 1 ターンに結合されること(dev-app-019)。
- Claude Code の `-p` は、ドキュメントでは「非対話モード(non-interactive mode)」と呼ぶ。「ヘッドレスモード」は URL に残っているだけ(dev-cc-002)。
- アーティファクトの共有で「閲覧者はチャットの添付ファイルにもアクセスできる」という注意は、旧来のアーティファクト(「Share & copy link」)の節にある(asc-eval-041)。
- `temperature` などのサンプリング引数は、Claude 4.7 以降のモデルでは既定以外の値で 400 になり、API バージョン 2026-10-21 で削除された。
- プロンプトキャッシュの読み出しの倍率はモデルで異なる(多くは 0.1 倍、Opus 5.5 と Sonnet 5.5 は 0.05 倍、Fable 5.2 などは 0.025 倍)。

並行作業でつまずいたもの:

- 担当ごとに作ったトピックの ID が 27 件衝突し、ID は違うが同じ話題のものもできた(`claude-code-memory` と `claude-md` など)。`apply-topics.mjs` は同じ ID を黙って置き換えるので、統合してから適用する。
- 統合の差分を担当ごとの差分より先に適用すると、統合版が上書きされて消える。
- 照合ファイルのページのキーが複数のファイルに一致して止まることが多かった(MCP の仕様のページなど)。キーを長くする。

裏付けが弱いまま残したもの(正解は変えていない。次に見直すときの候補):

- dev-app-028: モデル ID の綴り誤りで 404 が返るという個別の記述がない。
- dev-app-062: 冪等性は公式ドキュメントにない。解説では一般的な設計の定石と明記した。
- dev-sec-009、dev-sec-011: 一般的な安全対策として解説した。
- dev-agent-015、025、027: 出典の記述との対応が弱い。
- dev-app-039 の d、dev-app-046 の b: 誤答として弱い。
- asc-eval-027: Sonnet 4.6 がまだモデル選択の画面にあるかは確かめていない。
- Team プランのページは 200K のコンテキストと書いており、コンテキストウィンドウの記事と食い違う。どちらかを問う問題を作るときは両方のページを確かめる。

## CCAR-F の全問トピック付けで見つかったもの(2026-11-21)

担当を直列に回し、前の担当の `topics/architect.json` を次の担当が読んでから作業した。直列にすると ID の衝突は起きず、統合の工程が要らなかった。ただし developer と同じ ID のトピックを CCAR-F 向けに作り直したもの(`compaction`、`multi-agent-systems`、`claude-code-subagents`、`claude-code-hooks`、`claude-md` など)は、developer 版をコピーして上書きしないよう、指示書で毎回伝えた。

現在の仕様と食い違っていたもの(問題文・選択肢を直した):

- 「長いプロンプトの中ほどが見落とされやすい」は公式資料にない。公式の長文の配置は、長い資料を上部に、質問と指示を末尾に置く(テストで最大 30% 改善)、複数の文書は `<document>` で囲み `<source>` などのサブタグを付ける(arch-ctx-009、arch-ctx-023)。
- few-shot の例の数の目安は、Prompting best practices で 3〜5 件(arch-prompt-002)。
- Edit の置換で `old_string` が一意でないときは、前後を含めて一意にするか `replace_all: true`。部分的な変更に Write を使わない(arch-tool-020)。
- 個人用・実験的な MCP サーバーは、既定の local スコープが勧められる。user スコープは複数のプロジェクトで使うもの向け(arch-tool-023)。
- Claude Code と Agent SDK では tool search が既定で有効で、開始時に読み込むのはツール名とサーバーの指示だけ(arch-tool-026)。
- Message Batches の 1 件の中でも、サーバーツール(web search など)のループは回る。往復が要るのはクライアントツール(arch-tool-035)。

あとから直したもの(2026-11-21):

- arch-prompt-032: Structured outputs は文字列の `format`(`date` など)と `pattern` に対応するので、「スキーマをさらに厳密にする」は誤答として成り立たなかった。表記に効かない変更(required に加える)に差し替えた。`format: "date"` で出力の表記がどう強制されるかはページに書かれていない。
- arch-agent-026: Agent SDK の `allowedTools` は事前承認で、使えるツールを絞らない。Agent は確認なしで動くツール。
- arch-cc-013: 読み込まれた CLAUDE.md やルールの確認は `/context`(`/context all`)。`/memory` は場所の一覧と編集用。
- arch-cc-037: プロジェクトの `.claude/settings.json` の `permissions.allow` は workspace trust を受け入れた後にだけ使われ、`claude -p` と SDK は trust のダイアログを出さない。信頼していないフォルダでは deny と ask だけが効く。正解は `--settings`(GitHub Actions では `settings` 入力)にした。`--settings` の allow が trust を経ずに効くという直接の記述はなく、GitHub Actions のページの記述に基づく。
- arch-cc-026: Best practices の「What you can stop doing」は「CLAUDE.md に構成とファイル配置を書く」を古い助言とする。一方 Memory のページは project layout を書く例に残しており、2 ページが食い違う。

ほかに覚えておくこと:

- Claude Code の Best practices の「What you can stop doing」には、もう不要とされた助言が並ぶ(コンテキストを守るためにサブエージェントを使う、など)。古い助言を正解の根拠にしない。
- `slash-commands` のページは転送されるだけなので、refs から外す。
- 強制のツール指定(`tool_choice` の `any` と `tool`)は、Opus 5.5、Sonnet 5.5、Fable 5.2 などで 400 エラーになる。
- 記事の本文は空白が連続するので、照合の正規表現は語の間を `\s+` でつなぐ。

## CCAR-F の見直し候補の対応で見つかったもの(2026-11-22)

全問のトピック付けで「要修正ではないが見直しの候補」とされた問題を、3 人の担当者に直列で直させた(文面の修正 24 問、裏付けの探し直し 12 問。正解の記号はどれも変えていない)。

- 正解の記号は変えずに、正解の内容を変えた問題がある(arch-tool-032 は旧正解の「tool で強制」が誤答 d に、arch-agent-008 は設計判断から記事の記述を問う形に、arch-agent-050・arch-cc-030・arch-agent-019・arch-cc-042 も正解の文を変えた)。学習記録の正誤は記号で残るので、旧版で覚えた内容とは違って見える。
- 強制のツール指定を問うときは、対応するモデルを問題文に書く。Define tools の表では、Claude Opus 5 と Claude Haiku 5.5 は強制を受け付け、Opus 5.5・Sonnet 5.5・Fable 5.2 などは 400 エラー。手動の拡張思考ではどのモデルでも使えない。
- サブエージェントは既定でバックグラウンドで起動する(Agent ツールの結果は `async_launched`)。「並列に起動する」を問うときは、報告を待つかどうかで並列か逐次かが決まる形にする。
- `claude -p` は、承認が要るツールの呼び出しを待たずに拒否する(Choose a permission mode の「Tool calls denied in `claude -p` and Agent SDK runs」)。「止まる/待つ」と書かない。
- MCP の url と headers では、一部の認証情報の変数名が空として読まれる。例の変数名は `${GITHUB_MCP_TOKEN}` のような自分で名付けた名前にする(ドキュメントも、自分で名付けた変数に写すよう案内している)。
- バッチ処理は「24 時間以内に終わらなければ期限切れ」で、「最長 24 時間かかる」ではない。
- Agent SDK のフックは、コールバックが例外で失敗すると既定で呼び出しが進む。止めたいときは `onFailure: "block"`(Python は `on_failure="block"`)。
- Claude Academy(academy.claude.com)の講座を refs に使った(arch-ctx-007、arch-ctx-029、arch-cc-019)。Anthropic の公式の学習サイトだが、ドキュメントより講座の改訂は追いにくい。同じ講座の別の回(AI-native SDLC playbook の「plan mode as the default starting point」)のように、文脈によっては誤答を支持すると読める記述もあるので、問題文の条件で区別できるかを確かめる。
- 公式資料に直接の記述が見つからず、当てはめのまま残した問題: arch-ctx-028(自己申告の信頼度の較正)、arch-prompt-016(関係し合う問題を 1 つのメッセージでまとめて伝える)、arch-agent-017(明示的に人を求めたらすぐ引き継ぐ)、arch-agent-037(再エクスポートを洗い出してから検索する)。試験ガイドの論点と思われる。

## CCAR-P の全問トピック付けで見つかったもの(2026-11-23)

現在の仕様と食い違っていた・紛らわしかったもの(問題文・選択肢を直した):

- Structured outputs の「プロンプトと出力は保存されず、JSON スキーマだけが最後の使用から最大 24 時間キャッシュされる」は、Data handling の表の Zero data retention の欄の記述。ZDR を前提にしない問題文で一般論として書かない(arp-int-010)。
- Claude Platform on AWS は Claude API と「同じ形の API」だが、ベース URL、認証、anthropic-workspace-id ヘッダーが違う。「同じエンドポイント」と書かない(arp-int-029)。
- 4.6 世代より前のモデルには、最新の日付つきスナップショットを指すエイリアス(`claude-sonnet-4-5` など)がある。「日付なしの ID はエイリアス」を誤答にするときは、現行の世代の ID に限定する(arp-stk-008)。
- Choosing the right model は、Haiku 5.5 から始める効率優先の進め方(Option 1)と、Opus 5.5 から始める進め方(Option 2)の両方を挙げている。「安いモデルから始める」だけを誤答にしない。Option 1 も、十分にテストして評価してから必要なときだけ上げる手順である(arp-stk-009)。

既存のトピックを流用するときに見つかったもの:

- developer の `workspaces` の「組織あたり最大 100 個」と「開発・ステージング・本番に分ける例」、`api-pricing` の「思考のトークンは出力トークンとして課金される」、`token-counting` の「POST」は、それぞれの出典のページで確認できなかった。流用するときは points だけでなく summary も本文と照合する。
- points が 8 個を超えていたトピックがあった(architect の `context-engineering`、`building-effective-agents`、`batch-processing`、`claude-code-permissions`、developer の `model-migration`、`rate-limits`)。`validate.mjs` は points の数を検査しないので、流用するときに数える。
- Usage and Cost Analytics API(新)と旧来の Usage and Cost API は、データの鮮度が違う(新: 通常 4 時間以内、最大 24 時間。旧: 通常 5 分以内)。
- Haiku 5.5 は Troubleshooting thinking の表で「Adaptive only」とされているが、effort が high 以下なら `thinking: {"type": "disabled"}` を受け付ける(脚注)。Opus 5.5 と Fable 5.x はオフにできず、Sonnet 5.5 は disabled の代わりに between_tools を使う。
- Files API の期限(`expires_in_seconds`)の後も、メタデータは最大 30 日読める。「期限で完全に消える」と書かない。
- Managed Agents の環境を API で作るときに networking を省くと `unrestricted` になる(Console の画面は Limited から始まる)。`agent_with_overrides` は設定とマージされず、丸ごと置き換わる。
- Building effective agents(2024-12 の記事)のルーティングの例のモデル名は古い。モデル名を問う問題の出典にしない。

作業上のつまずき:

- 記事(`www.anthropic.com/research/*`)や MCP のページから抜き出した本文は、単語の間に空白が 2 つ以上入ることがある。照合の正規表現では、語の間を `\s+` でつなぐ。
- `server_tools` のような短いキーは、Claude のドキュメントと MCP の仕様の両方のページに一致する。`2026_07_28_server_tools` のように長くする。

## CCDV-P の作問で見つかったもの(2026-11-29)

- 資格 ID が別の資格 ID を含むと(`developer` と `developer-pro`、`architect` と `architect-pro`)、`length-bias.mjs` などの `path.includes(cert)` が両方に一致していた。`startsWith(`questions/${cert}/`)` に直した。それまでの CCAR-F の長さの集計には CCAR-P の問題が混ざっていた(直した後の CCAR-F は 1 位 22%)。
- `rate-limits` トピックのランプ制限の点は「Message Batches API は対象外」とだけ書いていて、何の対象外かが読み取りにくかった。CCDV-P への流用時の手直しで「対象外外」という誤字も入った。両方の資格で「ランプ制限の対象外」と明記し、入力と出力を別に数えること、開始量、fast mode の別枠も Rate limits のページに合わせて足した(2026-11-29)。
- 書いた直後の CCDV-P は、単一選択の 89% で正解が最長だった。解説の根拠を正解の文に書き込みがちなので、誤答にも条件や理由を足して長さをそろえる。
- Rate limits のページには「OTPM は max_tokens に影響されない」とあるが、「ITPM が max_tokens から見積もられる」という記述はない。誤答の why で出典にない仕組みを書かない。
- 本文の「256 MB」の間はノーブレークスペースで、正規表現の空白に一致しない。`\s` か `.` でつなぐ。
- Claude Approvals の `mode: observe` は、AI のレビューを「シャドーモード」で入れる手段として使える(試験ガイドの Verification and AI Code Review Operations)。observe でもレビューと分類器は課金される。
- CCDV-P の 20 問の追加(2026-11-29): 書いた直後は、単一選択 18 問のうち 17 問で正解が最長だった。誤答に条件や理由を書き足して 1 位を 6 問に減らした。目測で足した字数は足りないことが多いので、1 回で直そうとせず、測り直してもう一度直す前提で進める。
- Claude in Amazon Bedrock(bedrock-mantle)と Claude Models on Google Cloud (Google managed)は、サーバー側のフォールバック(fallbacks パラメータ)、Message Batches、Claude Managed Agents にも対応しない。「Messages API と同じ形」という説明を、機能も同じと読まない。
- 「10 percent」「20 MB」も、間がノーブレークスペースのことがある。照合の正規表現は `.` でつなぐ。
- CCDV-P の 60 問の追加(2026-11-29、80 → 140 問): 3 回に分けて書いたが、どの回も書いた直後は単一選択の 7〜9 割で正解が最長だった。誤答の書き足しは、目測ではなく `[...text].length` で字数を測って決める。1 位を減らすと今度は 2 位に偏るので、一部の問題では誤答を 2 つ伸ばして 3 位以下にする。
- API バージョン 2026-10-21 で temperature、top_p、top_k が削除され、送ると既定の値でも 400 になった。SDK の新しいメジャーバージョンはこのバージョンを送り、API キーを X-Api-Key ではなく Authorization: Bearer で送る。サンプリングのパラメータを前提にした選択肢や解説を書かない。
- MCP 仕様 2026-07-28 版では、Streamable HTTP のセッション(Mcp-Session-Id)、initialize のハンドシェイク、Last-Event-ID による再開が削除された。それより前の版を前提にした「セッションを保つ」設計を正解にしない。
- CCAR-P の `api-data-retention` トピックの要約は「取り決めは ZDR と HIPAA readiness の 2 つ」と書いているが、現在のページは Legacy ZDR、HIPAA readiness、Enterprise Frontier Safeguards(EFS ZDR、ベータ)の 3 つとしている。CCDV-P に流用したものは直した。CCAR-P の版は未修正(2026-11-29)。
- Claude Code のサブエージェントは、2026-11-29 のドキュメントでは既定でメインの会話から 3 層下まで入れ子で起動できる(CLAUDE_CODE_MAX_SUBAGENT_SPAWN_DEPTH)。「サブエージェントはほかのサブエージェントを起動できない」を正解にしない。
- LLM による採点のこつ(develop-tests)は、2026-11-29 のドキュメントでは「採点のモデルの thinking を有効にして点数の前に考えさせる」と書いている。
- CCDV-P の 60 問の追加(2026-11-29、140 → 200 問): 「モデルを替えたら入力トークンが速く増えた」という問題で、原因を前の thinking ブロックの保持に絞ったつもりが、Claude 4.7 以降のモデルの新しいトークナイザー(同じ文章で約 30% 多い。料金のページ)も実際の原因になりうるため、誤答の「トークナイザーが違う」が正しくなっていた。問題文で原因を限定し、誤答を差し替えた。誤答を作るときは、別のページに書かれた事実で正しくなってしまわないかも確かめる。
- Claude Opus 5.5、Sonnet 5.5、Fable 5.2 などは強制的なツールの使用(tool_choice の any と tool)を受け付けず 400 になる(Define tools)。tool_choice の強制を前提にする問題では、モデルを特定しないか、対応するモデルにする。
- Managed Agents の budget の amount は US セントの整数の文字列("125" は 1.25 ドル)。scheduled deployment の budget は実行ごとにかかり、累計の上限ではない。
- Agent SDK の結果メッセージの usage はサブエージェントを含まず、total_cost_usd と modelUsage は含む。メッセージの output_tokens は message_start 時点の仮の値。
