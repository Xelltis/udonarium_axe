# 丁半

## 丁半

待ちの間などに部屋の全員で遊ぶ丁半（`features/chohan`）。ミニゲームのパネル（`features/minigame`）の1つとして開く。2つのサイコロの目の和が偶数なら丁、奇数なら半で、持ち点かキャラクターの値を張る。チャットに何も流さず、部屋の保存とリプレイにも入れない。

- **場は同期オブジェクト1つ** — 起動時に作る`ChohanTable`（識別子`ChohanTable`、`domain/chohan/chohan-table`）が、回の識別子`round`・段階`phase`（空・`open`・`shown`）・壺振りのpeerId・出目・出目の流れ（新しい順に10回）・`changedAt`を持つ。壺を振ると新しい`round`で`open`にし、勝負で出目を入れて`shown`にする。出目は勝負を押した画面が`crypto.getRandomValues`で決める（`diceFromBytes`）ので、勝負の前はどの画面にも出目がない
- **張りは席に持つ** — 張りは各席の`PeerCursor.chohanBet`にJSONで書く（`domain/chohan/chohan-bet`。回・側・点・張るもの・精算の結果）。今の回の張りだけを場の張りとして読む（`isBetOn`）。席がいなくなれば張りも消える
- **精算は張った人の画面で** — `ChohanEventHandlerService`が場の変更を聞き、自分の張りの回が`shown`になったら`ChohanService.settleMine()`で精算する。パネルを閉じていても精算する。持ち点はブラウザごとにlocalStorageに持ち（`MinigamePurseService`、ミニゲームで共通）、精算した回を覚えて二度精算しない。キャラクターの値は張った人の画面が項目を書き換え、前と後の値を張りに残す。勝負の前にコマか項目がなくなった張りは`voided`にする
- **張れるもの** — 数が入った項目のうち、計算・チェック・選択・立ち絵の位置・コマ画像の番号を除いたもの（`domain/minigame/minigame-stake`、ミニゲームで共通）。自分が持ち主のコマの項目、GMはすべてのコマの項目。部屋設定`Config.minigameItemStakes`を切ると持ち点だけ
- **装いは見る人ごと** — 8つの装い（`domain/minigame/minigame-look`、ミニゲームで共通）。自分で選んだ装いはlocalStorage（`MinigameLookService`）、選んでいなければ部屋設定`Config.minigameLook`（GMが決める、既定は和の賭場）で見る
- **メニューの点** — 場が`open`で自分が張っていなければ、メニューのミニゲームと丁半の項目と、それを含むボタンの角、ミニゲームのパネルの丁半のタブに点を付ける（`MinigameViewService.awaitsBet`、`ui`の`command-mark`の`notice`）。見学の人と、ミニゲームのパネルを開いている人にはメニューの点を付けない

## 3Dの場面

パネルの上半分は、選んだ装いの部屋と卓を描くthree.jsの場面（`infrastructure/chohan-3d/chohan-scene`）。three.jsを含むので、`CHOHAN_SCENE_LOADER`（`application/chohan/chohan-scene-loader`）がパネルを開いたときに初めて読む。specはこのトークンに代役を渡す。

- **モデルは装いごとに1つ** — `assets/models/chohan/<装い>.glb`（meshoptで圧縮）。ノードのextrasの`part`で`room`・`table`・`props`・`cup`・`die`・`chip`・`lamp`を見分ける。`lamp`は`[r, g, b, 強さ, 届く距離]`の点光源にし、`chip`のextrasの`height`で札を積む。布の上面がy = 0、布はxが±2.15・zが±1.3、壺の原点は口、サイコロは1辺1の立方体で1の目が+y。一覧の絵は`assets/images/chohan/<装い>.webp`
- **描き方** — 卓と同じ`createCanvasRenderer`（WebGPU、使えなければWebGL2）。光は装いごとの`CHOHAN_LIGHTING`（`chohan-lighting`）で、半球光・影を落とすスポットライト・霧・RoomEnvironmentから焼いた映り込みを使う。光る素材の放射色だけをMRTに分けてにじませる（`BloomNode`）。描画を軽くする設定（`RenderLiteService`）か、GPUなしで描くブラウザでは、影・にじみ・半透明をやめる。何かが動いているあいだだけrAFで描き、止まれば描かない
- **動きは純関数** — 壺を振る（入れる・返す・振る・伏せる・衝撃）、張りが滑り込む、勝負（壺を上げて横に寝かせる・判・墨・負けた札を壺振りの前へ寄せる・勝った札を積み増す）の位置とカメラを、`chohan-motion`が経過時間から出す。判・出目の読み上げ・札の名札は`chohan-pictures`がcanvasに描く
- **前の状態との差で再生する** — 場面は`show(state)`で渡された状態を前の状態と比べ、新しい回の`open`で振る動き、同じ回の`open`から`shown`で勝負の動き、`open`のあいだに増えた張りで滑り込みを再生する。アニメーションを止めている画面（`MotionService`）は動きを再生せず、各段階の止まった姿を描く
- **平らな絵** — 場面が描き終わるまでと、場面を作れないブラウザでは、`ChohanStageComponent`の平らな絵（装いごとの色の`chohan-look-palette`）を出す
- **場面を押す** — `pointAt`は壺に当たれば壺、当たらなければ布の上面との交点から丁か半の側を返す。側を押すたびに張る点を1回分ずつ積み（`features/chohan/chohan-stack`）、壺を押すと場を立てるか勝負する。押し方の決まりと場面を広げる仕組みは大小と共通（→ [場面を押して遊ぶ](minigame.md#場面を押して遊ぶ)）

## 音

場面が動きの節目に来るたびに`cue`で知らせ、`ChohanSoundService`がその画面だけで鳴らす。音はファイルを使わず、手番の音と同じWeb Audioの合成（`core/audio/turn-chime`の`playChime`）で作る（`chohan-sound-presets`）。

- **節目** — 振る動きのサイコロを入れる・振る・伏せる、張りの滑り込み、勝負の壺を上げる・判・精算。動きを止めている画面では、伏せるときと判と精算だけを、その状態になったときに知らせる。場面を作れない画面では、`ChohanStageComponent`が段階の変わり目で同じ3つを知らせる
- **二度鳴らさない** — パネルと卓の上の場面が同じ回を描くと、同じ節目が2回届く。節目の種類と回（滑り込みは回と席）が同じものは、3秒のあいだ鳴らさない
- **音の種類** — 壺・サイコロ・札は操作音（`VolumeType.HANDLING`）、判と勝ち負けの音は演出の効果音（`VolumeType.EFFECT`）。判の音は装いの判の描き方（筆・金属・光）で変える。精算の節目では、自分の張りが勝てば勝ちの音、負ければ負けの音も鳴らす

## 卓の上の場面

部屋設定の`Config.diceStage`が卓か両方（`showsOnTable`）なら、勝負の場面を卓の真ん中にも出す。

- **出すとき** — `ChohanEventHandlerService`は場の段階を覚えておき、同じ回が`open`から`shown`に変わるのを見たときだけ`ChohanTableShowService.show(round)`を呼ぶ。入室したときすでに`shown`だった回は出さない
- **出し方** — `ChohanTableShowComponent`をテーブルの層（`#app-table-layer`）の中に`@defer`で置く。テーブルの層は独立した重なりなので、どのパネルよりも下に出る。マウスは受けない。同じ`ChohanStageComponent`を`overlay`で使い、場面は部屋を出さず、背景を透かし、卓全体が入るカメラ（`OVERLAY_VIEW`）で、描き終わったときに勝負の動きを再生する。描き終わってから4秒で薄れて消える。出してから9秒たつと、描き終わっていなくても消す
- **データは共通** — パネルと卓の上の場面は、回・出目・張りの名札・出目の読み上げを`ChohanSceneFeedService`から読む
