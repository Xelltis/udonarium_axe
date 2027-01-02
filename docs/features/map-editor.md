# マップエディター

地図（`MapScene`、`domain/map-editor/scene`）を作り、卓へ出す道具です。
地図は、床と絵のレイヤー・**置いた物**・**はたらきの塗り**（[機能塗り](#機能塗りマップエディター)）・上の階を持ちます。
計算は`domain/map-editor`に純関数で置き、`features/map-editor/editor`のサービスが手の動きと履歴を受け持ちます。

## 置いた物

- **1つの物が卓の地形1つになる** — `SceneThing`（`domain/map-editor/scene-things`）は、場所・大きさ・向き・見た目（`ThingLook`、`Terrain`の属性一式）を**マスの単位**で持つ。1マスのpxが違う卓へ出しても場所がずれない。回した物は回した角度のまま持ち、矩形へまとめない
- **触っていない物は卓で作り直さない** — 地図は「どの物をどの地形として出したか」（`LaidThings`）を覚える。`planThings`は、最後に読むか出すかした時から変わった物だけを足す・直す・消す。卓で開けた扉は、地図で触らないかぎり開いたまま残る。別の識別子になった卓（読み直した部屋）では、`laidFoundAgain`が場所と見た目で結び直す
- **棚** — `SHELF_THINGS`（`thing-shelves`）が、同梱のモデル・扉・壁の箱・灯りを1つの一覧にする。1つの棚は4〜40点で、`thing-shelves.spec`が固定する。言葉の言い換え（「いす」で「椅子」）は翻訳の`feature.mapEditor.shelf.words`に持つ。同じ形で色や姿の違う物は棚に並べず、`thing-variants`の組として**色と姿**で替える
- **同じ棚が卓の横にも出る** — 「置く」ドックの「地形」で開く`features/map-editor/table-shelf`は、`table-as-map`が卓を地図として読んだ物へ、エディターと同じ手の動きで置く。扉を壁へ掛ける処理も同じ`withSetDown`を通る
- **落ち着く場所は1か所で決める** — `settled`（`thing-hands`）が、マスへの寄せ・壁付け・机の上への乗り方を決める。2Dの押下・3Dの押下・卓の棚は、どれもここを通る

## 2Dと3D

- **3Dは卓と同じ組み立てを使う** — `map-editor-scene-3d`は、地図を`scene-world`で卓の地形・地面・水に直し、卓と同じ`infrastructure/table-3d`で描く。エディターだけの描き方を持たない
- **作業中の部屋の手前の壁だけを低くする** — `scene-low-walls`が、見ている向きと作業中の部屋から決める。地図の値は変えない
- **手が触れた物だけを作り直す** — 引いている間は、動いた物の節だけを替える。床の絵とほかのモデルは使い回す

## 部屋

- **部屋は持たず、読み取る** — 地図が持つのは壁と扉の物だけで、部屋という入れ物はない。`roomAt`（`rooms`）が、床のマスから、建っている物を通らずに着けるマスを集めて部屋とする。卓から取り込んだ壁でも、手で並べた壁でも、囲まれていれば部屋として選べる
- **様式（`RoomStyle`、`room-styles`）** — 壁のモデル・床・扉・家具の並べ方・窓・外に出る物・床の高さを1件に書く。生成のダンジョンと同じ`FurnishingPlan`を使い、`roomFitted`（`room-fitting`）が並べる。様式を足すときは、`room-fitting.spec`が全部の様式を3種のマス目で飾って、通り道と壁際を確かめる
- **窓** — `Openings`が、どの壁に何を開けるかを持つ。`isAllRound`は、外に面した全部の壁に等間隔で開ける。隣に部屋ができて内壁になった所は、`windowsClosedUp`が壁へ戻す
- **床の高い家** — 床の高さはレイヤーの`raised`（`raised-floor`）に持つ。壁の足元は`restoodAfter`・`stoodOnFeet`（`room-rise`）が、両側の床から決め直す。高い床と土間の間の壁は、高い方の縁に立つ
- **外に出る物** — `StreetSide`（`street-side`）が、庇・玄関の柱・店先の台・壁の外に茂る物を持つ。通りに面した1辺だけに置き、扉の前と隣の店の前を空ける
- **荒れた姿** — `ruinOf`で元の様式と結び、`room-ruins`が壁と床と家具を同じ場所で入れ替える。古びた家具は`worn-things`の対応表で引く

## 扉

- **掛け方は1か所** — `doorAcross`（`doors`）が、壁の向き・厚み・開く側から扉の向きを決める。部屋の帯・棚から引いた扉・卓の棚・様式の張り替えは、どれもここを通る。厚みは`DOORS_THICK`（`furnishing-models`）に持ち、モデルの実寸と合わせる
- **替えても、した事は残る** — 鍵・開け閉め・蝶番の側は`doneWith`が写す
- **部屋にある家具で決まる扉** — `RoomStyle.doorsBy`は、置かれた家具から扉を選ぶ。無影灯のある部屋には両開きの扉が掛かる
- **扉の無い戸口** — `DOORS_LEAFLESS`の戸口は`passage: 'open'`で出すので、いつも通れて、向こうが見える

## 階

- **上の階は`scene.upper`に持つ** — 1階ごとに、床までの高さ・置いた物・床の塗りを持つ。卓では、地形の`storey`（`domain/tabletop/storeys/storey-tag`）に、どの階の何かを書く。床は、下の階の壁の内側を覆う板として出す（`slabsOf`）
- **階段の上は自動で開く** — `stairwells`が、上がってくる階段の幅と長さから、床の切り抜きを凸多角形で出す。切り抜きはマスの境に縛られないので、ヘクスでも階段と床が離れない。同じ所が、上の階の家具の置けない所（`clearForStairs`）にもなる
- **見ている階より上は隠す** — 卓では`StoreyViewService`が、見ているコマの立つ床から決める。移動・射程・視線は`floor-between`が床を挟んだかどうかを見る

## 段のある地面

- **地面の高さは細かい升に持つ** — 段・崖・階段は、1マスを`GROUND_TREADS_PER_CELL`で割った升ごとの高さと、崖の面の素材で持つ（`ground-treads`）。四角でもヘクスでも同じ升を使うので、どのマス目でも縁がまっすぐになる
- **橋は地面ではなく物** — 橋（`bridges`）は地形として置き、下の地面を掘っても高さが変わらない。コマは上も下も通れる

## 引くだけで建つ道具

庭・船・塔・下水道・ピラミッドは、どれも引いた線から**物・床・地面・階**を作って、ほかの道具と同じ所へ書くだけの純関数です。
専用の種類の物を作らないので、できた後は部屋や物と同じ道具で直せます。

| 道具       | 計算                           | 決まっていること                                                                                                                                                                  |
| ---------- | ------------------------------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 庭・密林   | `garden-making`                | 作ったときの注文（種類・向き・種・矩形）を物の`group`に書く。開き直した地図でも、同じ注文から並べ直せる。家のマスは避ける。手直しした庭は、動かすときに並べ直さず今の姿のまま運ぶ |
| 船         | `ship-hull`・`ship-making`     | 船体の形は引いた長さから決まる。甲板の下を作るときは、甲板が2階になる                                                                                                             |
| 塔         | `tower-hull`・`tower-making`   | 四角の盤では円に近い形、ヘクスの盤では六角形。螺旋階段が全部の階の同じ所を通る                                                                                                    |
| 下水道     | `sewer-making`・`sewer-laying` | 溝を掘り、通路を石の床にする。前の下水道の水に届いたら、そこで止めてつなぐ。通路の縁の面は`footing`                                                                               |
| ピラミッド | `pyramid-making`               | 段は地面の升に彫る。石段は段ごとの高さの階段1本で、コマが歩いて登れる高さにする。頂の神室は様式`templeGallery`の部屋                                                              |

船・塔は`layBuilding`（`building-laying`）で階ごとに置き、建つ所にあった物を片づけます。
地面と階をいじる道具は1階だけで使えます（`GROUND_TOOLS`、`editor-tool`）。

## 2Dの地図として出す

- **画像に置いた物も描く** — `exportScene`（`infrastructure/map-editor/export-image`）は、書き出しに`asSeen`があると、地面の陰影と水（`render-ground-seen`）・置いた物の真上からの絵・影を、床に重ねて描く。物の絵は`thing-pictures`が、モデルを真上から撮った1枚で返す
- **見えない物は描かない** — `asPlayersSee`（`flat-map`）が、隠し扉を壁として描く。罠は物ではなく機能のレイヤーにあるので、絵には入らない
- **マップ生成の2D** — `MapSettings.isFlat`で作った地図は、同じ書き出しを通して1枚の床にし、地形を1つも置かない（[マップ生成](map-generator.md)）

## 作りかけを残す

- **卓ごとに端末へ残す** — `map-editor-drafts.service`が、卓の識別子ごとにIndexedDBへ書く。地図と、卓が最後に持っていた姿（`SceneOnTable`）をいっしょに残すので、開き直しても「卓に出していない変更」の数が合う
- **ファイルの形** — `serialize`は、読めない欄を捨てて残りを読む。新しい欄は省ける形で足すので、古い`map.zip`・`map.json`がそのまま開く。上の階・段のある地面・置いた物を知らない古い版は、その欄を捨てて1階の床だけを読む

## 機能塗り（マップエディター）

画面では**罠・通行**と呼ぶ道具です。

- **壁と3Dオブジェクトは手で塗らない** — 役割`terrain`と`object`は筆に出さず（`PAINTED_BY_HAND`、`domain/map-editor/function-layer`）、壁や木は**置いた物**として持つ。この2つの役割で塗ってある前の版の地図は、開いたときに`paintedAsThings()`（`domain/map-editor/painted-things`）が、塗りが置くはずだった所の物へ直す。下の「地形塗り」「3Dオブジェクト塗り」「重なった地形レイヤー」は、その直しに使う計算の決まり
- **地形塗りは地形と同等** — `TerrainPaintSpec`（`domain/tabletop/function-paint`）が名前・高さ・見せ方(`TerrainViewState`)・6面＋wall/floor＋コマ自身のテクスチャ・高度と高度表示・視線/光の遮り・タイル/グリッド/影/陰影・3Dモデル（`model` / `modelScale` / `modelTurn`）を持ち、`Terrain`にそのまま載る。マスク側の`MaskPaintSpec`も同様に、色・濃さ・所有者・ロック表示に加えて**削った跡と削りかけの跡**（`scratchedGrids` / `scratchingGrids`）まで持つ。テクスチャ未指定の地形は**透明な壁**になる（`Terrain.hasFaceImage`がfalse）。視線と光は遮ったまま、隠れた物を見られる席（`RolePermissionService.canSeeHidden`、GM）にだけ淡い青の半透明の面（`0xcfe6ff`、不透明度0.25）で描き、ほかの席には描かない（`application/tabletop/table-3d.service`、`infrastructure/table-3d/face-materials`）。描かない席は、押す・範囲で選ぶ・重なりの一覧・扉の開け閉めでも触れない（`TablePiecesService.isBlockShown`）。動きを止めることと物を載せることは今までどおり。判定は**解決した画像ではなく識別子の有無**で行う（未同期の画像で壁が消えるのを防ぐ）。置いたあとに透明化する導線は右クリックの「テクスチャを外して透明にする」（`terrainToGlass`）＝`Terrain.clearFaceImages()`で、`TERRAIN_IMAGE_SLOTS`を空文字で埋める（**要素はdestroyしない**。識別子が`面名_親ID`なので消すと二度と着せ替えられなくなる）
- **塗りは最大矩形にまとめる** — `domain/tabletop/cell-rectangles`の`largestRectangles()`が左上から貪欲に最大矩形を取る。**決定的**であることが要件（揺れると反映のたびに壁が建て直される）。矩形の起点はオブジェクトの`location`、実寸は自身のwidth/depthが持つ
- **既存オブジェクトを例外なく取り込む** — 卓上の`Terrain`/`GameTableMask`はすべて`TableSnapshot`に入り、以後エディター管理。回転・非整数位置・扉・スロープ・光も対象で、`TerrainPaintSpec`が**そのオブジェクトの全属性**を持つ（`domain/tabletop/painted-block-footprint`の`paintedBlockFootprintOf()`がセル矩形＋`BlockPlacement`（実座標・実寸・回転）を返し、マス目に揃っているものだけplacementがnull）。触られていないブロックは差分に出ないので作り直されず、identifierも保たれる。ブロックは各々specを持ち、`sceneFromTable`が**見た目ごとに別レイヤー**へ分ける（1枚に混ぜると次の反映で片方の見た目に揃ってしまう）
- **面の着せ替えはテクスチャが主** — 面を押すと開くのは画像ライブラリではなくパレットで、`WALL_TEXTURE_IDS` / `TEXTURE_IDS`（`domain/media/texture-catalog`）＋`TEXTURE_IMAGE_TAG`の付いた自前テクスチャ＋追加タイル、の順に並ぶ。同梱テクスチャは`DungeonBuildService.registerAsset()`がURL単位で`ImageStorage`に一度だけ登録してidentifierを返す（ランダムダンジョンと同じ経路なので画像が二重にならない）。追加は`TextureIntakeService.takeIn()`（切り抜き→保存→タグ付け）で、塗りつぶしツールのテクスチャピッカーと同じ入口を共有する。タグ付けは`tagImageUnlessKept`（`domain/media/image-tagging`）で、別のタグは`TEXTURE_IMAGE_TAG`に付け替えるが、鍵のかかったタグ（`ImageTagLock.isLocked`、誰の鍵でも）の画像は付け替えない。付け替えると自分専用の画像が全員の一覧に出るため。画像はそのまま返して塗りに使わせ、スナックバーで知らせる（`feature.mapEditor.props.textureKeptPrivate`）。スタンプの取り込み（`MAP_STAMP_TAG`）も同じ関数を使う。画像ライブラリ全体はパレット末尾の導線に残す
- **機能ツールは1つ** — ツールレールの`functionPaint`が`covers: ['functionErase']`で消しゴムぶんも兼ね、プロパティ側の先頭で機能ペン／機能消しゴムを切り替える。`ToolDef.label` / `covers`はこのためだけの仕組みで、レールの点灯判定は`isToolInHand()`
- **重なった地形レイヤーは積み上がる** — `domain/map-editor/table-apply`の`terrainBlocksOf()`が地形レイヤーを下から歩き、そのマスに立っているものの高さぶんだけ次のレイヤーを持ち上げる（`altitude + level * cellPx`。posZはpx、`height`はマス数なので卓の`gridSize`＝`TableSnapshot.cellPx`で換算する）。下の高さがマスごとに違うレイヤーは高さごとに切り分けてから矩形化する。取り込みは逆向きで、`table-import`の`terrainLayers()`が`terrainStackLevels()`（domain）で段を数え、**その段ぶんを引いた高さ**をレイヤーに持たせる。これがないと取り込み→反映のたびに壁が1段ずつせり上がる（`table-import.spec`の「a table that already has walls upon walls」が固定）。レイヤーは段の昇順で並べるので、両端の段の数え方が一致する
- **ブラシとレイヤーの関係** — 機能レイヤーを選ぶと`setActiveLayer()`がその役割とspecをブラシへ載せる。選んでいる間の`setFunctionSpec()`はそのレイヤーのspecも書き換える（＝見た目を変える）。塗り先は`lookKey()`が一致するレイヤーで、一致するものが無ければ新しいレイヤーを立てる。**塗りがレイヤーのspecを上書きすることはない**（以前はしていて、取り込んだ壁が1筆で全部塗り替わっていた）。機能消しは役割が同じレイヤーを分け隔てなく走査する（取り込み後は1役割に複数レイヤーが並ぶため）。レイヤー欄の「＋」からは役割を選んで空のレイヤーを足せる
- **見た目ではなく卓のはたらきを塗る** — `FunctionLayer`（`domain/map-editor/scene`）の役割は、`MapFunctionRole`（`domain/tabletop/function-paint`）の6つ（`moveCost`「移動コスト」/ `hazard`「危険地帯」/ `terrain`「地形（壁）」/ `object`「3Dオブジェクト」/ `mask`「マップマスク」/ `trigger`「イベント」）。セル集合＋役割ごとのspecを持ち、**書き出す画像には入らない**（`renderScene`の`drawFunctionLayers`が既定false。忘れると網掛けが床に焼き付くので、安全側を既定にしてある）。役割を1つ足せば「入ったらダメージ」のような塗りが増やせる形
- **取り込み** — `domain/map-editor/table-import`の`sceneFromTable()`が`TableSnapshot`（`domain/tabletop/table-snapshot`）からsceneを組む。床は焼かれたラスタなので**ロックした画像レイヤー**として入れる（図形へは戻せない）。画像は中心座標で置く（`drawImageItem`が`-w/2`で描くため、原点に置くと3/4が地図の外に出る）
- **書き戻し** — `table-apply`の`planFunctionPaint()`が**卓を触らずに差分だけ返す**のでspecが書ける。適用は`application/tabletop/functional-paint.service`。マス数・グリッド種別が食い違うsceneは拒否する（cellPxの差は無害＝配置は卓の`gridSize`を使う）。差分は**セル矩形の一致**で当てるので、塗り直されていないブロックは`remove`に出ず、作り直されないままidentifierを保つ
- **床に触らない反映** — 「機能だけ反映」と「テーブル背景に設定」の2つ。前者は床画像を焼き直さないので、既存マップへの塗り足しで画質と画像の同一性を失わない
- **立入禁止は霧の外だけ見える** — `table-move-block-overlay`は役割を見ずに描くが、GM以外の席では、まだ見ていない霧に隠れたマスを切って描く（`VisionService.shownCells`）。塗るのはマップエディターで、地形や覆いと同じブラシで塗る。`MoveBlockService`は表示用の読み出しだけを持つ
- **見せる相手（`SHOWN_TO`）** — `master` / `sight` / `room`（`domain/tabletop/shown-to`）。`TableTrigger.shownTo`と`TableAmbience.shownTo`が持ち、空欄は前者が`open`から・後者は`room`から読む（`once`→`repeat`と同じ後方互換の手）。`sight`の判定は`groundInSight()`（`domain/tabletop/ground-in-sight`、**1マスでも見えていれば全体を描く**）＋`VisionService.overlayVision()?.visible`。**暗闇も霧も無い卓では`visible`がundefined＝何も隠れていない**ので`sight`は`room`と同じに落ちる。アンビエンスの絞り込みは`TableAmbienceService`（`TabletopService`に`VisionService`を持ち込まないため別サービス）。トリガーは`room`でも、まだ見ていない霧に全部隠れた範囲をGM以外の席には描かない（`TableTriggerService.shown`）
- **塗りの上に書く名前と効果** — `triggerEffectLine()`（`domain/tabletop/table-trigger`）が`HP -2d6  毒  →`の1行を組む。**飛ばす先の座標は出さない**（見つけた罠に行き先まで書いてあるのはやりすぎ）。描画は`table-trigger-overlay`の`write()`で、縁取り（`strokeText` → `fillText`）つき
- **踏んだら起きること** — 起きることは`TableTrigger`の欄で決める（リソース・`say`・`check`/`checkTarget`・`ailment`・`effect`・`sound`/`cutIn`・`warps`）。`TriggerSpringService.spring()`が**リソース → 状態異常 → 演出 → チャット**の順に行い、そのあとで`TriggerFireService.fire()`が**ワープを`ending`のときだけ**行う（歩いている途中で飛ばすと移動計画が「もう居ない場所」から残りを歩く。この規則は飛び先の罠の無限連鎖も同時に防ぐ）。演出・チャットは`try/catch`で包むが、リソースと状態異常は包まない（どちらも卓の変化そのもの）。エフェクト・効果音・カットインは**識別子でなく名前**で引く（`NamedCueService`。マップを別部屋へ持っていくと識別子は意味を失う）。効果音とカットインは**同名が2つあるものは引かない**（`findByReference`と同じ考え方）。エフェクトは同名のうち最初の1つを使う。`silent`は`sendSecretSystemMessageToMainTab(text)`を`from`無しで送る（`from`を入れると`isSendFromSelf`で**踏んだ本人に読めてしまう**）
- **起きたあとの処理の読み込み** — 床を探して運ぶ`TriggerFireService`はアプリと一緒に読み込む。起きたあとの処理（条件・判定・増減・文・結果）を持つ`TriggerSpringService`は、卓が立ったあとで先に読み込む（`fetchSpringAhead`）。届く前に起きる床を踏んだ一歩と手番は、届いてから来た順に起こし、一歩の知らせ（`pieceStepped$`）もそのあとに出す。起きる床がなく待っている物もない一歩は、その場で知らせる
- **いつ・何回起きるか** — `TRIGGER_MOMENTS`に`turnStart` / `turnEnd`を追加。`TurnOrderService`の`takeTurn` / `closeCurrentPiece` / `next`から`TriggerFireService.standingOn(piece, moment)`を呼ぶ（**ラウンド数は`TurnState`を直接読む**。turn → tabletop → turnの循環参照を避けるため）。歩きの2つと手番の2つは**互いに発火しない**。`TRIGGER_REPEATS`は`always` / `once` / `oncePerPiece` / `oncePerRound`。`TableTrigger.repeats`が「新しい答えが空なら古い`once`を読む」形で、`spend()`は**両方**書く（旧ピアが`spent`を読めるように）。`spentBy`はスペース区切りのソート済み識別子（`FogMemory.found`と同じ書き方）。押したとき（`press`）に動く塗りは[スイッチ](board-switch.md)が扱う
- **地面が自分で判定を振る** — `TableTrigger.checkRoll`に式、`checkTarget`に目標値を置くと`TriggerSpringService.throwFor()`が`rollTriggerAmount()`で振り、成功なら`triggerPassTake(passAmount, 振った量)`（空欄＝0、`half`＝半分切り捨て、それ以外は自前の式）を、失敗なら`amount`を引く。**bcdiceは通さない**ので発火経路は同期のまま。目標値が空なら振らず、これまでどおり`ask()`がチャットに促す行を出す
- **シートの値を式に書く** — `amount`・`checkRoll`・`checkTarget`・`passAmount`の`{名前}`は、振る前に`fillTriggerFormula`（`domain/tabletop/trigger-formula`）で踏んだコマのシートの値に置き換える（`switchSheetValueOf`）。シートにない名前は0と読み、GMだけに秘密の行で知らせる（`missingValue`）。目標値は数か数の和（`readTriggerTarget`）
- **ダイスボットで振る判定** — `check`がラテン文字か数字を含む（`mayBeTriggerBotRoll`）と、`spring()`はリソースを変えずに残りを済ませ、`rollThenChange()`がコマとして振る。振るのは`TriggerRollService`で、スイッチの判定と同じく`CharacterMacroService.gameSystemFor`・`DiceBot.rollsUnder`・`RollAnswerService.sendAndHear`を通す。`TriggerFireService`は手番から呼ばれ、マクロのサービスは手番のコマンドを通じて手番に届くので、振るサービスは`Injector.get`で使うときに取り出す（起動時の循環を作らない）。答えが出たら`history.recordApart`の中で、成功なら`passAmount`、それ以外は`amount`で変え、増減の文と結果を出す。30秒答えがなければ失敗として扱い、GMだけに知らせる（`unanswered`）。ダイスボットが振らない文（`unrolled`）は、言葉として促し、`amount`で変える。答えの前にコマが部屋から消えたら何もしない。言葉だけの`check`（「敏捷」）は今までどおり同期で促し、すぐに変える
- **軽減する値** — `TableTrigger.rules`の`reduce`。数か、シートの値の名前（`triggerReduceFormula`が`{名前}`の式にする）。`change()`がダメージ（成否で決まった量が正）からだけ引き、0で止める（`Math.max(0, …)`）。回復には効かない。引いた値は`TriggerFiring.reduced`に持ち、既定の文の`{{cut}}`（`reducedBy`）と増減の文の`{軽減}`に出す。シートにない名前は0として引き、GMに`missingValue`で知らせる。量の式の`{名前}`は0で止めない
- **起きる条件** — `TableTrigger.rules`の`conditions`（4つまで）と`unmetSay`。`TriggerFireService.fire()`が`spring()`の前に`TriggerSpringService.meets()`の`triggerConditionsMet`（`domain/tabletop/trigger-conditions`）で見て、満たさなければ`spring()`を呼ばない。回数（`spend`）も使わず、`unmetSay`だけを出す。種類はシートの値（`switchSheetValueOf`）・状態異常とバフ（`piece.buffs.find`）・移動のしかた（`asMoveMode(piece.moveMode)`）・部屋のフラグ（`SwitchFlagService.valueOf`）。`not`で「当てはまれば起きない」に反す。シートにない値は当てはまらない。名前のない条件は何も聞かない。この版の知らない種類は`not`によらず起こさない（スイッチの知らない条件が鍵を開けないのと同じ）
- **増減の文と結果** — 増減した行は、既定の文の`{{after}}`に増減のあとの値を入れる（`leftOf`は最大つき、最大のないリソースは`leftOnly`）。古いログの行は`after`を持たないので空で埋まる。`TableTrigger.tookSay`を書くと既定の文の代わりに出し、`{コマ}`などの言葉は`fillTriggerLine`（`domain/tabletop/trigger-line`）の1か所で置き換える。知らない言葉は書いたまま残す。結果は`TableTrigger.rules`（JSON）の`results`で、読み書きは`parseTriggerRules` / `encodeTriggerRules`（`domain/tabletop/trigger-rules`）。比べ方はスイッチと同じ`passesSwitchCompare`、シートの値は`switchSheetValueOf`で読む。上から見て最初に当てはまった1つだけを行う（`triggerResultFor`）。比べる物のない結果（何も増減しなかったときの残り、最大のない割合、この版が知らない比べる値）は当てはまらない。知らない欄は`extra`に持って書き戻す
- **別のテーブルへ落とす** — `TableTrigger.warpTable`に卓の識別子。`carry()`が飛び先の卓のグリッドで着地セルを出し（マス目の大きさが違っていてよい）、最後に`TableSelecter.viewTableIdentifier`を書き換える。**コマは全部の卓に同時に立っている**ので、1体を落とすことは部屋ごと落とすことになる。この部屋に無い識別子は今の卓として読む（他の部屋で塗ったシーンを開いたとき）。着く高さは`TableTrigger.warpHeight`で、空なら着いたマスに立つ物の上（[スイッチの着く高さ](board-switch.md)と同じ規則）
- **手で運んだ道を推測する** — `RoomRules.handTracesWay`（既定は切）。`putDown()`が持ち上げたセルと置いたセルの間を`cheapestPath()`で結び、`walked()`に通す。壁だけを見て、停止条件や敵のheldは見ない（手は歩いていない）。切ってあるのは、GMが敵をまとめて並べるたびに間の罠が全部鳴るため
- **状態異常がシートを動かす** — `StatusAilment`に`stat` / `op` / `amount`。`StatusAilmentService.plant()`が`parseBuffModifierRequest` → `buffs.applyModifier`を通す（チャットの`&!`と同じ経路）。外すときの戻しは`BuffManager.delete`が既に持っている。**移動計算には一切手を入れていない**。移動範囲はシートの「移動」を読むので、組み込みの麻痺・睡眠・石化に`移動 = 0`を入れるだけで足が止まる。鈍足（半分）は`=`/`+`/`-`では書けないので覚え書きのまま。注意: `StatusAilmentService`には**公開の`move(name, delta)`（カタログの並べ替え）が先にある**ので、privateを`move`にすると気づかないうちに覆う
- **危険地帯は3つに振り分ける** — `hazard`ロールの1 spec（`kind`と`element`）が`hazardBlocksOf()`（`table-apply`）で`TableAmbience` / `TableMoveCost` / `TableTrigger`の3方向へ散る。**新しい卓オブジェクトは作らない**ので保存互換が動かない。プリセット表は`domain/tabletop/hazard-presets`。**取り込みでは畳まない**（どの3つが一組かを推測すると、手で組んだものがおかしくなる）。`ambience`の`BlockChange`は`sceneCarriesFunctions(scene, 'hazard')`で必ずゲートする（しないとhazardレイヤーの無いシーンが卓の環境エフェクトを全消しする）
- **通りにくさは1本の筆** — 「通れない」と「渡るのに余分にかかる」は同じ軸の両端なので、役割は`moveCost` 1つ。`MoveCostPaintSpec.blocks`が立っていれば通れない。**探索側は何も変えていない**。`reachableCells` / `cheapestPath`は`costOf`が有限でない値を返したらそのマスを捨てるので、通れない＝コスト∞ として既に載る。**卓側の表現は2本立てのまま**で、`planFunctionPaint`が`blocks`で`MoveBlockMap`（ビット地図1枚）と`TableMoveCost`（矩形オブジェクト）へ振り分ける。こうすると既存の部屋・古いピア・保存済みZIP・`MoveBlockService` / `table-move-block-overlay`が無傷で残る。旧シーンの`role: "moveBlock"`は`sanitizeFunctionLayerLook()`が読み替える（**役割とspecを別々に読むと既定の+1になってしまう**ので、2つをまとめて読む関数にしてある）。エディターの色は`functionInkOf(role, spec)`が値で分ける
- **道（半分で進める）** — `TableMoveCost.halves`。移動は**半マス単位**の歩数で数える（`domain/tabletop/move/move-steps`の`STEPS_PER_CELL = 2`と`stepsFor()`）。探索エンジン（`reachableCells` / `cheapestPath`）は半マスを知らず、`Math.max(1, Math.ceil(ground))`の下限1が半マスとして読まれるだけ。マスから歩数へ直す境は、`buildReach()`（`domain/tabletop/move/reach-build`）の`costOf`（セル単位の値段を最後に`stepsFor()`）と`terms.walk`、`MovePlanService.legRoom()`の`jumpCells`。**`costOf`は省けない**（エンジン既定の1は半マスなので、素の地面にも`PLAIN_GOING = () => STEPS_PER_CELL`を渡す）。`moveCostCells()`は高いほう勝ちの後に道を上書きする2パス（沼を貫く街道が作れないと道の意味がない）。`MovePlan.budget` / `spent`は歩数単位で、読み手に出る数値はどこにも無い。移動範囲の組み立ては[移動範囲](movement.md#移動範囲)にある
- **移動コスト塗り** — `TableMoveCost`（`domain/tabletop/table-move-cost`、卓の子。`TableTrigger`と同じ矩形オブジェクト方式で、`spent`にあたる状態を持たないぶん素直）。`extraCost`は1〜9に丸め、`moveCostCells()`（`domain/tabletop/move/move-cost-cells`）がセルごとのコスト表にする。**重なりはmaxで、加算しない**（塗り重ねるたびに値段が上がると卓で数えられない）。**GMだけに見せる旗は持たせない**。リーチのへこみで場所が割れるので、立入禁止と同じく全員に見せる。ただしGM以外の席には、まだ見ていない霧に全部隠れた塗りは描かない（`VisionService.isGroundShown`）。描画は`table-move-cost-overlay`（値が高いほど濃く）
- **3Dオブジェクト塗り** — 役割`object`は塗ったマスに3Dモデルを並べる。筆の`ObjectPaintSpec`（`domain/tabletop/function-paint`）は、モデル・名前・並べ方（`scatter`「散らす」/ `cell`「1マスに1つ」）・密度・大きさ・高さ・大きさの揺らぎ・向き・向きをばらばらにするか・通れないか・視線を遮るか・`seed`を持つ。既定はオーク（`tree_oak`）を散らし、密度0.5・大きさの揺らぎ0.2・向きはばらばら・通れない・視線を遮る。並びは`objectPlacementsOf()`（`domain/map-editor/object-placements`）が`seed`とマスの列・行から引く乱数で決める。そのため同じマスを同じ筆で塗れば同じに並び、塗り足しても前からあった物は動かない。散らすときは、各マスが密度の割合で1つを受け、マスの中心から最大1/4マスずれ、大きさが揺らぎの割合だけ上下する
- **3Dオブジェクトの置き方** — 1つずつを固定した`Terrain`として置き（`objectBlocksOf()`）、面には絵を付けずにモデルで描き、`paintedObject`を`'1'`にする。通れない物は登れない地形で、視線を遮る設定なら光も遮る。通れる物は床として置き、視線を遮らない（畑の作物と同じ）。通れる物に「床の高さで通り抜ける」を入れると、通り抜けを「通れる」にして置き、コマは上に乗らずに中を通る（`ObjectPaintSpec.passesThrough`）。`terrain`の役割を塗っていないシーンの反映は、この筆が置いた地形だけを入れ替え、卓の壁や生成した森・砦の地形を残す（`terrainChangeOf`、`domain/map-editor/table-apply`）。選べるモデルは同梱の`PLACEABLE_MODELS`（`domain/tabletop/placeable-models`、「自然」「家具」「村・砦」「町」「戦場」）と「部屋のモデル」で、同梱の物は自分の縦横比で立ち、部屋のモデルは指定の高さで立つ。「機能だけ反映」は先に同梱モデルを部屋のモデルへ取り込み（`BundledModelIntakeService`）、1つでも取り込めなければ何も置かない（[3Dモデル](models.md#同梱のモデル)）
