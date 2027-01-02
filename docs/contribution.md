# Udonarium Axe — コントリビューション規約

コミットメッセージ・Gitフック・ドキュメントの書き方に関するルール。
コーディング規約は[coding-guidelines.md](coding-guidelines.md)、
アーキテクチャは[architecture.md](architecture.md)を参照。

## 基本方針

- **コミットメッセージは必ず英語**で書く
- **Conventional Commits + lefthook**で運用する
- **複数の論理的変更を1コミットに混ぜない**
  （バージョンバンプ・機能変更・ドキュメント整備は別コミット）

## Conventional Commitsフォーマット

形式: `type(scope): subject`

### type

`feat` / `fix` / `docs` / `chore` / `style` / `refactor` / `test` / `perf` / `build` / `ci`

### scope

変更対象の領域名。よく使うものは次のとおり。

| カテゴリ | scope                                                                                                         |
| -------- | ------------------------------------------------------------------------------------------------------------- |
| 機能     | `chat`, `tabletop`, `character`, `card`, `dice`, `lobby`, `media`, `controller`, `vote`, `inventory`, `alarm` |
| インフラ | `network`, `storage`, `sync`                                                                                  |
| レイヤー | `application`, `ui`, `domain`                                                                                 |
| その他   | `css`, `release`                                                                                              |

### subject

- 英語・命令形（`add` / `fix` / `update`）
- 冒頭小文字・末尾ピリオドなし
- 72文字以内

### body（任意）

- 何より **「なぜ」** を書く
- 箇条書きは`- `で始める

### footer（任意）

- `BREAKING CHANGE:`フッタは現状未使用だが、必要なときは追加する

### 例

```
feat(tabletop): expand table area to 6000px and adjust zoom range
```

```
fix(chat): prevent duplicate logout message and invisible messages from late-timestamp peers

- the chat tab filtered incoming messages locally, so messages that
  arrived over P2P with an older timestamp were never drawn
- filter by aliasName instead of timestamp
```

```
chore(release): bump version to 1.2.2
```

## lefthookフック（迂回は手段を問わず絶対禁止）

`--no-verify` / `LEFTHOOK=0` / `core.hooksPath`の変更 / lefthook設定の一時無効化、
**いずれも禁止**。フックが落ちたら原因を直してから再コミットする。

| フック       | 内容                                                                                                    |
| ------------ | ------------------------------------------------------------------------------------------------------- |
| `commit-msg` | `commitlint`（メッセージ形式検査）                                                                      |
| `pre-commit` | stagedの`src/`に`eslint`（警告が1件でも落ちる）、stagedのファイルに`vitest related`（関係するspecだけ） |
| `pre-push`   | `npm run typecheck`、pushするコミットのファイルに`vitest related`、`npm run build`                      |

`pre-commit`の`vitest related`はstagedファイルからimportを逆にたどって当たるspecだけを回す
（[scripts/vitest-related.mjs](../scripts/vitest-related.mjs)。テンプレートは隣の`.ts`に読み替える）。
たどるのは実行時に残るimportだけで、型にしか使わないimportは数えない。vitestは型を検査しないため、
型だけの変更でspecの結果は変わらない。importはTypeScriptで変換した結果から読み、その結果は
`node_modules/.cache/axe-vitest/`に置いて次の実行で使い回す。

ただし、ランナーの設定（`vitest.config.mts`など）や、テストのセットアップが読み込むファイル
（待たずに読むものと、間接的に読むものも含む）をstagedにしたときは、どのspecにも影響するので全量を回す。
セットアップが`TestBed`を使うspecのためだけに読み込むprovider（[src/app/testing/test-bed-providers.ts](../src/app/testing/test-bed-providers.ts)の先）に
当たったときは、本文に`TestBed`を含むspecをすべて足す。変えたファイルをパスで名指しするspec（ファイルを読んで確かめるもの）は、ファイルの種類にかかわらず回す。`pre-push`は、gitがフックに渡すpushの範囲から、
消したファイルと名前を変えたファイルも含めて変えたファイルを読む（`--pushed`）。あわせて、ファイルをディスクから読むspec（同梱モデルのハッシュ、ソースの並びを見るものなど）を、何を変えても回す（`--disk-specs`）。これらが見るファイルはimportに現れないため。自分では読まず、ヘルパー越しに読むspecも数える（ページのスタイルシートを読むヘルパーなど）。セットアップが全specに読み込ませるヘルパーは起点にしない。並べるspecが多くてコマンドラインに収まらないとき（Windowsは約8000字まで）は、名前を並べずに全量を回す。この2つの決まりは[scripts/vitest-reach.mjs](../scripts/vitest-reach.mjs)にあり、`src/app/testing/vitest-reach.spec.ts`が固定する。

specを絞るのは、変更がどのspecに届くかを説明できるときだけにする。判定は[scripts/change-reach.mjs](../scripts/change-reach.mjs)の`kindOfChange`の1か所にあり、単体specを選ぶスクリプトもe2eを選ぶスクリプトもここに聞く。届く先を説明できる種類（ソースとその隣のテンプレート・スタイル、文字のないアセット、e2eの一式、AI連携のブリッジ、文書などテストに届かないもの）だけを名指しし、それ以外のファイルは`unknown`として全量を回す。辞書、ページ全体のスタイルシート、JSONの取り決め、`package.json`や`tsconfig*.json`はこの`unknown`に入る。新しい種類のファイルは、種類を決めるまで全量が回る。`pre-commit`と`pre-push`の`test`はどちらもファイルで絞らず、何が届くかをスクリプトに決めさせる。`pre-commit`は`--told-only`を付け、`unknown`のファイルでは全量を回さずに`pre-push`へ任せる（コミットのたびに全量を回さないため）。全量はCIも見る。

設定: [../lefthook.yml](../lefthook.yml)

## CI（mainへのPull Request）

フックはコミットする人の手元でしか走らない。mainへのPull Requestでは
[GitHub Actions](../.github/workflows/ci.yml)が同じ関門を通したうえで、
フックの外にあるものまで見る。

| ジョブ           | 内容                                    |
| ---------------- | --------------------------------------- |
| `Format`         | `npm run format:check`                  |
| `Lint`           | `npm run lint`（警告が1件でも落ちる）   |
| `Typecheck`      | `npm run typecheck`（アプリとspec）     |
| `Test (ng test)` | `npm test`（Angular builderの設定）     |
| `Test (vitest)`  | `npx vitest run`（`vitest.config.mts`） |
| `Build`          | `npm run build`                         |
| `Website`        | `website/`のVitePressビルド             |

ユニットテストの2経路は別ジョブに分けてある。片方だけ落ちることがあるので、
チェック名で落ちた経路が分かるようにしている。
どちらの経路も、`src/app/domain/`とそれ以外の2つに分けて同時に走らせる。時間はほぼ半分ずつで、
片方はフォルダを名指しし、もう片方は同じフォルダを除くので、どこにspecを置いてもどちらかで走る。

どちらの経路も、テストのビルドでは型を見ない。型は`npm run typecheck`が見る。
型検査を一緒にすると、ビルドの時間の半分以上を使ううえ、全部のspecではNodeの既定のヒープ（4GB前後）に収まらない。
ヒープの上限は上げない。
`npm run typecheck`は`tsc`なので、テンプレートの型は見ない。アプリのテンプレートの型は`npm run build`が見る。
先にアプリを調べて型だけを書き出し、specはその型と照らし合わせる（[scripts/typecheck.mjs](../scripts/typecheck.mjs)）。
アプリのソースを2度調べずに済み、specの側もNodeの既定のヒープに収まる。
書き出した型では、`private`のメンバーの型が`any`になる。specから`service['name']`で触る所は、名前があるかだけが確かめられる。
前回の結果を`node_modules/.cache/axe-typecheck/`に残し、次は変えたファイルとその影響を受ける所だけを見る。
`pre-commit`には入れていない。`tsc`は作業ツリー全体を見るので、書きかけのファイルが残っていると、できた分だけのコミットも止まるため。

E2Eは載せていない。PlaywrightはCIだと5ブラウザぶん走る設定で、Pull Request
1回に何十分もかかる。手元で`npm run e2e`を回す。

変えた所に届くspecだけを回すなら`npm run e2e:related`を使う（[scripts/e2e-related.mjs](../scripts/e2e-related.mjs)）。
specはアプリをimportしないので、テストごとに読み込んだ遅延チャンクの名前を`node_modules/.cache/axe-e2e/`へ残し、
ソースのimportと突き合わせて選ぶ。対象はまだpushしていない変更で、`--since <コミット>`かファイル名で変えられる。
specを外すのは、変更が届かないと言い切れるときだけにする。起動時に読み込むソース、e2eの共有ヘルパー、importから読み込まれ方が分からないソース、新しく足したか名前を変えた遅延チャンクのどれかを変えたときは全部を回す。ビルドが差し替えるファイル（`environment.prod.ts`）は差し替え元として読む。記録の無いテストが1つでもあるspecは回す。足したテスト、名前を変えたテスト、途中で止めた実行で流れなかったテストがこれにあたる。決まりは[scripts/e2e-reach.mjs](../scripts/e2e-reach.mjs)にあり、`src/app/testing/e2e-reach.spec.ts`が固定する。
Web Workerは起動する側のファイルと一緒に読み込まれるものとして数え、AI連携のブリッジのソース（`tools/axe-mcp`と`src/app/core/agent`）はブリッジを起動するspecに届くものとする。
記録は`npm run e2e`を1回流すとできる。記録は実行のたびに足していき、途中で落ちた実行が短い記録で上書きしないようにしてある。記録を信じるのは、そのテストが最後まで通り、アプリの入口（`main`）を読んだときだけにする。通った印は[e2e/loads-reporter.ts](../e2e/loads-reporter.ts)が付けるので、`--reporter`を指定して流した記録には付かない。印のない記録しかないテストのspecは、変更がどこでも回す。演出の比較も含めるなら`npm run e2e:related -- --visual`とし、2つの描き方は1つずつ順に回る。

演出の見た目は`e2e/visual/`のスクリーンショット比較で守る。
`npx playwright test --project=visual-webgl2`と`--project=visual-webgpu`が、卓をWebGL2とWebGPUで描いて
`e2e/visual/__screenshots__/webgl2/`と`webgpu/`の基準画像と比べる。2つは順に1つずつ流す。パネルやツールバーのようにページだけを撮る場面は、卓の描き方で絵が変わらないのでWebGL2側でだけ撮る。時計を止め、アニメーションを終端まで送ってから撮るので、同じ機械なら同じ絵になる。
撮る前に描き上がったかを確かめるときは、canvasを直接読まず、写しから読む`canvasPrint`（`e2e/visual/fixtures.ts`）を使う。Chromeは何度も読み出された2Dのcanvasを以後CPUで描くので、直接読むと、待った長さしだいで文字や縁の描かれ方が変わる。
基準画像は手元のChromiumで作ってコミットし、CIでは回さない。
見た目を変えるつもりの変更で差分が出たら`--update-snapshots`で撮り直し、何がどう変わったかを
コミット本文に書く。差分の理由が言えないなら、それは退行として直す。

## リリース

- `package.json`の`version`がリリース番号
- 更新は`chore(release): bump version to X.Y.Z`で1コミットに切り出す
- 機能変更・バージョンバンプ・ドキュメント整備を同じコミットに混ぜない

### 安定版

設置する人に勧める版を月に1つ選ぶ。番号の置き場所は[website/stable.json](../website/stable.json)だけで、サイトの`<StableVersion />`と[release.yml](../.github/workflows/release.yml)がここを読む。

選ぶとき

1. 出て7日以上たった版のうち、重い不具合（卓が開かない・保存が壊れる・部屋に入れない・隠した物が見える）の報告が残っていない、いちばん新しい版を候補にする。候補の版よりあとに入った`fix`も見て、直す前の不具合を抱えたままになる版を避ける
2. `website/stable.json`に、`version`（`1.97.0`のように`v`なし）・`server`（組にする部屋のサーバーの版。同じ`PROTOCOL_VERSION`で話すもの）・`chosen`（`2027年1月5日`のような日付）を書いてmainに入れる。`release.yml`がGitHubの「Latest」をその版に付け直す
3. 前の安定版からの変更点を、リリースノートの1ページにまとめる

直しを足すとき

1. 安定版のタグから`1.97.x`の形の名前で枝を切り、mainで直したコミットを`git cherry-pick -x`で移す。入れるのは重い不具合の`fix`だけ。`feat`を入れると番号がmainとぶつかり、semantic-releaseが止まる
2. 枝へのPRをマージすると`v1.97.1`が出る。配信先への反映は走らない
3. mainの`website/stable.json`を新しい番号にする。リリースノートのページもmainに足す

## ドキュメントの日本語

まとまった日本語（[README.md](../README.md)・`docs/`・`website/`の本文）は、`yomiyasu`スキルを通して書く。
プラグインは[.claude/settings.json](../.claude/settings.json)の`enabledPlugins`で有効にしてあり、
配布元は[nanaism/yomiyasu](https://github.com/nanaism/yomiyasu)。
ほかの日本語校正スキル（以前使っていた`natural-japanese`など）と同時に有効にすると指示が干渉するので、併用しない。

| 頼み方                                             | 用途                                                      |
| -------------------------------------------------- | --------------------------------------------------------- |
| `/yomiyasu:yomiyasu <対象>`                        | 新規執筆・書き直し                                        |
| 依頼に「技術記事向けに」「業務仕様向けに」と添える | 文書の種類の指定（省略すると本文から判定する）            |
| 依頼に「チームの運用ルールとして」と添える         | `docs/`の規約のように、決まりを伝える文書で文末をそろえる |

- 和文と英数字の間に半角空白を入れない。インラインコードの前後も詰める。
  このリポジトリの決まりで、yomiyasuは空白を原文のまま残すので、書き手が詰める。
  空けてある既存の文書は書き直すときにそろえる
- リンター（`yomiyasu_lint.py`）と、書き直し前後の差分などをまとめて点検する`yomiyasu_check.py`はスキルが走らせる。
  Python 3の標準ライブラリだけで動くので、追加で入れるものはない
- 指摘は疑いの提示であって修正指示ではないので、直すか残すかは文脈で決める。
  規約集のように箇条書きと太字が本体の文書では、「箇条書きの比率」「太字の頻度」の警告は残してよい
- 既存文書の書き直しでは、同じ直し方を全項目へ一律に当てない。
  元の濃淡が潰れると、かえって機械が書いたような文章になる
- 一覧表・コマンド表・API表など、圧縮された情報が本体の箇所は無理に地の文へ戻さない
- **対象外**: コミットメッセージ（英語で書く）、[CHANGELOG.md](../CHANGELOG.md)（semantic-releaseが
  Conventional Commitsから生成する）、コード内のコメントと識別子

## websiteの書き方

`website/`は、遊ぶ人・調べる人・設置する人に向けたサイトで、[udonarium_axe_backend](https://github.com/Xelltis/udonarium_axe_backend)の文書（`docs/`と`development/docs.md`）と同じ書き方にそろえる。

### 読む人と読む順でセクションを分ける

上のナビは、はじめての人が読む順に並べる。
各セクションのサイドバーには、そのセクションのページだけを置く（ほかのセクションへの行き来は上のナビに任せる）。

| セクション        | 読む人                         | 置くもの                                                                        |
| ----------------- | ------------------------------ | ------------------------------------------------------------------------------- |
| `/start/`         | はじめてAxeを使う人（誰でも）  | Axeとは、できること、試しかた、招待リンクでの参加、はじめてのセッション、用語集 |
| `/manual/`        | 遊びながら調べる人（PL・GM）   | 機能ごとの操作と設定。群は、必要になる順に並べる                                |
| `/help/`          | うまく動かない人               | 症状から読むところを引く表と、よくある困りごと                                  |
| `/guide/`         | 自分で設置する人               | 方式の選びかた、置く手順、設定、更新、設置で困ったとき                          |
| `/release-notes/` | 更新で何が変わったか知りたい人 | 版ごとの変更（CHANGELOGとは別に、遊ぶ人向けに書く）                             |

- 同じ名前の入口（「はじめに」など）を、ほかのセクションの中に作らない。設置ガイドの最初のページは「設置の流れ」とする
- ページを別のセクションへ動かしたら、元のURLに転送用のページ（`<MovedPage>`）を残す。外のサイトやバックエンドの文書からのリンクが切れないようにするため

### ページの決まり

- 冒頭の2〜4文で、何のページか、誰が使えるか（ロール）、いつ読むかを書く。設置の手順なら、かかる時間も書く
- 見出しは、その節が何を扱うかを表す短い言葉にする（例: 「部屋が消えるとき」「単位の換算」）。「部屋がなくてもテーブルは動く」のような主張の文や、宣伝文句にしない。FAQの問いの形はそのままでよい
- ナビ・サイドバー・カードの文言は、行き先が分かる名詞にする（例: 「設置ガイド」「関連ページ」）。「遊ぶほうへ」「そのあと」のような、どこへ行くのか分からない言葉は使わない
- 手順は番号付きにする。設置の手順は「## 0. 用意するもの」から始め、見出しを「## N. 動詞句」にする（番号の印で描かれる）
- 画面の文言は太字で書き、`src/assets/i18n/ja.json`の文言と一致させる。確かめられないときは、ボタンの名前ではなく働きで書く
- 設定や項目は「項目・既定値・内容」の表にし、既定値はコードで確かめる
- 失敗しうる操作には「うまくいかないとき」の節を置き、「見えるもの」と「原因と直しかた」を表にする
- 注記は`:::`の容器にそろえ、題に中身を書く（例: `::: warning 保存し忘れると消えます`）。`>`の引用は注記に使わない
- 用語は[用語集](../website/start/glossary.md)に従う。コマ（駒とは書かない）、テーブル（地図）と卓（セッション）、部屋（ルーム）
- 1つの事実は1ページにだけ書き、ほかのページからはリンクする。バックエンドの置きかたはバックエンドの文書へリンクし、書き写さない
- 作品名や製品固有の用語は書かない。汎用の機能として説明する
- 実在の鍵やトークンは、例でも書かない
- スクリーンショットは`Shot`の部品で載せる。手元の本番ビルドを1440×900で撮り、ロビーは撮らない

### 見出しとリンク

- 見出しのidはサイトの`slugify`（`website/.vitepress/slugify.mjs`）で決まる。長い見出しや変わりやすい見出しには`{#id}`でidを付ける
- 見出しを変えたら、`website/`で`npm run check`を流す。見出しへのリンクがどれも見出しに届くかを確かめ、届かないものを並べる。CIでも流れる
- ページを足したら、`website/.vitepress/config.ts`のサイドバーにも足す

## 依存の更新

- 範囲内の更新は`npm update`。範囲を跨ぐものは[dependabot.yml](../.github/dependabot.yml)の方針に従う
  （`typescript` / `@types/node` / `conventional-changelog-conventionalcommits`のメジャーは意図的に無視）
- **`typescript`はAngularのpeerに縛られる**（22.1系は`>=6.0 <6.1`）
- **`conventional-changelog-conventionalcommits`は9系に留める**。10系にすると
  `@semantic-release/release-notes-generator`が節を1つも出さず、リリースノートが見出しだけになる
  （おかしくなるのはリリース時だけなので、上げる前にcommit-analyzer / release-notes-generatorを直接叩いて確かめる）
- **`bcdice`を上げたら`node scripts/generate-bcdice-importers.mjs`を実行する**。ゲームシステムと翻訳は
  生成される`src/app/domain/dice/bcdice/bcdice-importers.generated.ts`の一覧から読み込む。システムは継承の系統ごとに
  約300KBずつ`groups/`のチャンクにまとめ、翻訳はその手前の別チャンクに分ける（ビルドを1,000ファイル未満に保つため）。
  新しいシステムが一覧に無いと、そのシステムを選んでもDiceBotで振られる
- **キャラクターシートの取り込み先のシステムを足したときと、取り込み元のサイトが入力欄を変えたときは**、`import-systems.ts`の一覧を直して
  `node scripts/generate-sheet-layouts.mjs archive`（キャラクター保管所。`warehouse`はキャラクターシート倉庫、`ytsheet`はゆとシート）を
  リポジトリのルートで実行する。各サイトの入力ページの表を読んで`src/app/domain/character/import/layouts/`の`*-layouts.generated.ts`を書き直すので、差分を確かめてコミットする。
  `--from <フォルダ>`を付けると、取ったページをそこに置き、次からはサイトに取りに行かない

## 依存の脆弱性（`npm audit`）

- **`npm audit`は0件を保つ**（`website/`も同じ）
- 直せるものは`overrides`に固定版を書いて上げる（`npm audit fix`に任せると別の依存まで動く）
- **`npm`は`tools/npm-stub`に差し替えてある**。`@semantic-release/npm`が同梱するnpm CLIの
  `bundleDependencies`（`tar` / `glob` / `minimatch`など）は`overrides`が届かず、
  修正済みの同梱物を持つnpmもまだ出ていないため。差し替えの書き方、差し替えても動く理由と戻し方は
  [tools/npm-stub/README.md](../tools/npm-stub/README.md)を参照
- **`semantic-release`をdevDependenciesから外さないこと**。`npx semantic-release`はローカルの解決を
  使うので、外すと`overrides`の`undici`が効かなくなり、リリース時のzipアップロードが落ちる
