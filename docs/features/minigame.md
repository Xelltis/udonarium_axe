# ミニゲーム

## ミニゲームのパネル

待ちの間などに部屋の全員で遊ぶ賭け事をまとめたパネル（`features/minigame`）。丁半（[丁半](chohan.md)）と大小（[大小](sicbo.md)）を上のタブで切り替える。どのゲームもチャットに何も流さず、部屋の保存とリプレイにも入れない。

- **見せるゲーム** — `MinigameViewService`（`application/minigame/minigame-view.service`）が持ち、最後に見たゲームと、場面を広げたゲームをlocalStorage（`axe.minigame`・`axe.minigame.enlarged`）に残す。メニューからパネルを開くと、自分の張りを待つ場のあるゲーム、場が立っているゲーム、最後に見たゲームの順で選ぶ（`showFitting`）
- **起動時に読むもの** — `MinigameViewService`は各ゲームの場と、自分の席の張りの欄から回の識別子だけを読む（`betRoundOf`）。ゲームのサービスは読まないので、遊ぶまで初期の読み込みにゲームのコードが入らない。メニューとタブの点（`awaitsBet`）もここから出す。勝負の出た回に自分の張りがあるとき（`holdsBetOnThrow`）だけ、各ゲームのevent-handlerがゲームのサービスを読んで精算する
- **パネルの大きさ** — 既定は幅600・高さ820、最小は340×520（`features/panels/room-panel.service`）。大小を見ているあいだは、パネルに`SICBO_PANEL_WIDTH`（1000）以上の幅を頼み（`widenRequest$`）、丁半に戻すと広げる前の幅に戻す
- **前の丁半のパネル** — 前の版のメニューとウィンドウの配置に残った`chohan`のパネルは、ミニゲームのパネルの丁半で開く（`domain/ui/room-panel`）

## 回の進め方

どのゲームも同じ流れで回を進め、出目と配当だけをゲームごとに持つ。

- **場は同期オブジェクト** — ゲームごとに`MinigameTable`（`domain/minigame/minigame-table`）を継いだ場を起動時に1つ作る（`ChohanTable`・`SicboTable`）。回の識別子・段階（`idle`・`open`・`shown`）・胴元のpeerId・出目・出目の流れ（新しい順に10回）を持ち、振るサイコロの数は各ゲームの場が決める
- **回の動き** — 各ゲームのサービスが、自分の場と張りで`MinigameRound`（`application/minigame/minigame-round`）を1つ持つ。振ると新しい回の識別子で`open`にし、押した席が胴元になる。勝負を押した画面が`crypto.getRandomValues`で出目を決めて`shown`にするので、勝負の前はどの画面にも出目がない。勝負と流すは胴元が押せ、胴元が部屋にいないか見学になったときは誰でも押せる。見学の席は何もできない
- **張りは席に持つ** — 各席が自分の`PeerCursor`の欄（丁半は`chohanBet`、大小は`sicboBets`）にJSONで書く。どのゲームの張りも`MinigameBet`（`domain/minigame/minigame-bet`）の回・張るもの・精算の前と後・無効の印を持つ。今の回の張りだけを場の張りとして読む（`isBetOn`）
- **精算は張った人の画面で** — 自分の張りの回が`shown`になると、`MinigameStakeService`（`application/minigame/minigame-stake.service`）が持ち点か項目を動かし、精算した回を覚えて二度精算しない。パネルを閉じていても精算する。勝負の前にコマか項目がなくなった張りは無効にする
- **持ち点** — ブラウザごとにlocalStorageに持ち（`MinigamePurseService`）、どのゲームでも同じ点を使う
- **張れるもの** — 数が入った項目のうち、計算・チェック・選択・立ち絵の位置・コマ画像の番号を除いたもの（`domain/minigame/minigame-stake`）。自分が持ち主のコマの項目、GMはすべてのコマの項目。部屋設定`Config.minigameItemStakes`を切ると持ち点だけ
- **装い** — 8つの装い（`domain/minigame/minigame-look`）。自分で選んだ装いはlocalStorage（`MinigameLookService`）、選んでいなければ部屋設定`Config.minigameLook`（GMが決める、既定は和の賭場）で見る。`Config`の同期の欄の名前は前の版の`_chohanLook`・`_chohanItemStakes`のままで、前の版の保存と席から同じ設定を読む
- **記録に入れない** — リプレイは場（`chohan-table`・`sicbo-table`）の変更と、カーソルの張りの欄（`chohanBet`・`sicboBets`）を記録しない（`domain/replay/replay-unrecorded`）

## 共通の部品

- **場面** — `infrastructure/minigame-3d`に、装いごとの光（`MINIGAME_LIGHTING`）、カメラと動きの共通の計算（`minigame-motion`）、判と名札の絵（`minigame-pictures`）、モデルの点光源の読み方と絵の板（`minigame-scene-kit`）を置く
- **画面** — `ui/minigame`に、装いの一覧（`MinigameLookPickerComponent`）、張るものの選択、点の書き方、音の鳴らし方、場面の押し方（`MinigameScenePointer`）、場面を広げるボタン、卓の上の場面の薄れ方（`MinigameTableFade`）を置く
- **卓の上の場面** — 部屋設定の`Config.diceStage`が卓か両方なら、勝負の場面を卓の真ん中に出す。`MinigameTableShowService`（`application/minigame`）が一度に1つのゲームだけを出し（`game()`）、`AppComponent`がゲームごとの部品を`@defer`で置く。描き終わってから4秒で薄れ、出してから9秒たつと描き終わっていなくても消す

## 場面を押して遊ぶ

パネルの3Dの場面を押して、張る・振る・勝負ができる。

- **押し方の決まり** — `MinigameScenePointer`（`ui/minigame/minigame-scene-pointer`）が1か所で持つ。マウスとペンは乗った物を光らせ（`lit`）、押すと何が起きるかを札（`tip`）に出す。押した物と離した物が同じで、動きが8px以内のときだけ押したと見る。右クリックは戻す。指はタップで押し、500ms置くと戻す。指には光らせる代わりに、タップした所に札を1.5秒出す。指を離したときのpointerleaveでは札を消さない
- **押せる物** — 場面が`pointAt(x, y)`で点に当たる物を返す（丁半は側と壺、大小は区画と器）。舞台（`ChohanStageComponent`・`SicboStageComponent`）は`describe`で押すと何が起きるかを尋ね、言葉が返る物だけを光らせる。言葉はパネルの`describePoint`が権限と段階を見て返し、パネルは`pressed`・`lifted`を受けたときにもう一度確かめてから動く
- **勝負の動きのあいだ** — 同じ回が`open`から`shown`に変わるのを見た舞台は、場面の`settle`の合図が来るまで押させない。勝負を2回押して、2回目で次の場が立つのを防ぐ
- **下書き** — 大小は置いたチップ（`drafts`）、丁半は積んだ点（`draft`）を場面に渡し、場面は透けた札に「下書き」の名札を付けて描く。**張る**を押すまで同期しない
- **丁半の積み** — `features/chohan/chohan-stack`の純関数。1回分は最初に押したときの張る点の欄の値で、同じ側を押すたびに1回分ずつ積む。反対の側を押すとその側で1回分から、欄を手で書き換えるとその値から数え直す。戻すと1回分ずつ減らし、1回分より下で下書きを消す。張るものの値を超える積みは断る（`overHeld`）
- **場面を広げる** — 舞台は`enlarged`を受けると比を保たずに入れ物の高さまで広がり、場面がカメラを合わせ直す。大小は盤と器が幅に収まる寄り（`boardView`、仰角70°）を`fitView`でカメラの距離を二分探索して出す。広げているあいだ、パネルは大小の2Dの盤と出目の流れを隠し、場の様子と持ち点を場面に重ね、張る操作を場面の下の帯に畳む
