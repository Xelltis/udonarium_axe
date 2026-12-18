# ダンジョン探索

## ダンジョン探索

ボタン1つで作ったダンジョンに冒険者のコマで入り、SRDのルールで敵と戦う機能（`features/dungeon-run`）。メニューの「ゲームリソース」と、GMのツールバーの準備の面から、パネル（`DungeonRunPanelComponent`）を開く。GMのいる部屋ではGMが始め、GMのいない部屋では盤面を変えられる席が始める（`AdventureRunService`）。ルールの計算は`domain/rules5e`、探索の記録と決まりは`domain/adventure`、探索の進め方は`application/adventure`に置く。

- **使うときに読む** — `DungeonRunEventHandlerService`は、部屋に最初の`DungeonRun`が現れたときに、探索を動かす`AdventureDeskService`と曲の`AdventureMusicService`を動的importで読む。戦闘開始を卓に出す`FightCallService`は、戦闘の始まりを決める処理と分けてあり、画面がこれを使っても探索の処理は読まない。モンスターと呪文のデータは、`RulesLibraryService`が初めて頼まれたときに版ごとに1度読み、読めなかった版は次に頼まれたときに読み直す。探索をしない部屋は、どれも読まない
- **取り消しに混ぜない** — 探索が自分で書く変更は、`GameObject.unwatched`で[操作の取り消し](tabletop.md#操作の取り消し)の外に置く。始めることと終えることも取り消さない

## 探索の記録

部屋の探索は、同期オブジェクト`DungeonRun`（`dungeon-run`、`domain/adventure/dungeon-run`）1つに書く。2つ以上あれば、`startedAt`の早いほうを使う（`DungeonRun.current()`）。

- **欄** — 階を敷いた卓（`tableIdentifier`・`tableName`）、戻る卓（`homeIdentifier`・`homeName`）、区域・階・種・版・難しさ（`zone`・`floor`・`seed`・`edition`・`grade`）、細かい設定（`options`）、始めた人と時刻（`startedBy`・`startedAt`）、進める席（`claim`）、一時停止（`paused`）、冒険者（`heroes`）、連れてきたキャラクターの前の姿（`brought`）、経験点（`xp`）、敵の一団（`bands`）、戦った者の記録（`fighters`）、いまの戦闘（`fight`）、宝箱などの物（`things`）、罠（`snares`）、持ち物（`pouch`）、戦績（`tally`）、遊んだ時間を最後に書いた時刻（`clock`）、物語の時間（`storyTime`）、終わり方（`over`）、始めた形（`began`）、始める前の部屋の設定（`before`）
- **一覧は文字で持つ** — 一覧の欄はJSONの文字で書き、`run-records`と`run-text`の読み手で読む。ない値・読めない値・形の違う値は、何もないものとして読む
- **コマは目印で指す** — コマの識別子は保存で変わるので、記録はコマをシーンと同じ目印（`GameCharacter.sceneKey`、`markForScenes`）で指す。卓は識別子と名前の両方を持ち、識別子で見つからなければ名前で探す（`DungeonRun.table`・`home`）
- **細かい設定** — `options`は`readRunOptions`で読み、読めない欄は既定値（`DEFAULT_RUN_OPTIONS`）にする。GMも探索する（既定は入り）、1階の部屋数（16、5〜20）、罠の数（4、0〜8）、宝の多さ（`RUN_TREASURES`）、敵の動きを見せる速さ（`RUN_PACES`）、敵のコマの絵（`FOE_LOOKS`。既定は1体ずつの絵）、仲間が一緒に歩く（入り）、気づかれたマスで止める（入り）、不意打ち（入り）、倒れた人を敵が狙う（切り）、通った階を残す（切り）
- **書くのは進める席だけ** — 自動で起きることは、進める席だけが書く。ほかの席は、探索中の行動を`callPartyOrder`で、手番の行動を`callHandOrder`で、進める席へ頼む（宛先は`seatToAsk`。進める席が自分なら、同じ処理を手元で呼ぶ）。頼んでから2.5秒（`HEARD_MS`）たっても進める席が行動を済ませなければ、手番の帯で知らせる

## 進める席

敵の手番・気づき・見回り・宝の中身のように自動で起きることを1回だけ起こすため、進める席を1つ決める（`AdventureSeatService`）。

- **選び方** — `runSeatOf`（`domain/adventure/run-seat`）は、どの席でも同じ答えを出す。いま進めている席がいればその席、いなければGMの席、次に始めた人（`startedBy`のuserId）の席、残りは識別子の順で最初の席。数えるのは、盤面を変えられる役（`canRoleEdit`）で、探索を知っている版の席（`PeerCursor.adventureProtocol`が`1`）だけ
- **名乗り** — 選ばれた席は`claim`に自分の席と名乗った回数を書き、0.7秒（`CLAIM_MS`）待ってもまだ自分の名前なら進め始める（`runs`）。進めていた席が抜けると、次に選ばれる席が名乗って続きから進める。続きに要るものは記録とコマとシートにすべてあるので、どの時点で替わってもよい。`claim`は保存に書かない（`DungeonRun.toAttributes`）

## 始める・終える

`AdventureBeginService`。

- **始める** — `begin`は、版のデータと絵を読み、階を作ってから`DungeonRun`を作る。階を作っているあいだに別の席が探索を始めたら、作った階を捨ててその探索に乗る。冒険者と敵の2つのパーティ（`Party`）を作り、冒険者のコマを置く。見本の冒険者は戦士・僧侶・盗賊・魔術師で、連れてきたキャラクターと合わせて6人まで（`MOST_HEROES`）
- **連れてきたキャラクター** — 部屋のキャラクターを連れていくときは、前の位置などを`brought`に残す（`takeDownPiece`）。終えると元の場所へ、探索を出たときのHPで戻す。シートのどの項目をAC・HP・イニシアチブ・セーヴ・速さとして読むかと、攻撃（チャットパレットの行か、書いた武器を3つまで）は、コマの`rulesOwn`に書く（`OwnHeroesService`・`OwnHeroFormComponent`）
- **卓の物を片付ける** — コマ・カード・ダイス・メモはどの卓にも立つので、探索のあいだは、どの卓にも描かない場所（`AWAY_LOCATION`、`domain/adventure/away-things`）に移し、終えると元の場所に戻す。共有インベントリからは、片付けたコマも連れて来られる
- **部屋の設定** — インベントリの並び順、表示する欄、行動順の方式、ゲーム内時間を探索用に変え、前の値を`before`に残す。終えると`giveRoomBack`で戻す
- **終える** — `end`は、敵と見本の冒険者とパーティを消し、連れてきたキャラクターを戻し、全員の画面を元の卓に切り替える。通った階を残す設定でなければ、階の卓も消す。勝ちも全滅もしないうちにやめたときは、戦績をチャットに出す
- **やり直す** — 終わったあとのパネル（`RunAgainComponent`）から、`beginAgain`が同じ顔ぶれ・区域・階で、同じ種か新しい種の探索を始める。連れてきたキャラクターは全快にする

## 階

`AdventureFloorService`が、区域に合うマップ生成の雰囲気で新しい卓に階を作り、冒険者をそこへ連れていく。最初の階も、その下の階も同じ処理で作る。

- **区域** — `domain/adventure/adventure-zone`の4つ。大聖堂（1〜4階）、地下墓地（5〜8階、雰囲気は納骨堂）、溶岩の洞窟（9〜12階、雰囲気は溶岩の坑道）、奈落の城（13〜16階）。区域ごとに、マップ生成の雰囲気、霧の色、出てくる種別、種別の外から入れるモンスターの名前やタグ（`also`）を持つ。間取りの作り方は、マップ生成の[大聖堂](map-generator.md#大聖堂)・[納骨堂](map-generator.md#納骨堂)・[溶岩の坑道](map-generator.md#溶岩の坑道)・[奈落の城](map-generator.md#奈落の城)の節に書く
- **敵の一団** — `planBands`（`domain/adventure/adventure-bands`）が、1部屋に1つの一団を置く。一団を置くのは部屋の4割までで、ほかの一団から通れる道で60フィート（`APART_FEET`）以上離し、50フィート（`UNSEEN_FEET`）の内で互いに見えない部屋に限る。いちばん奥の部屋に階の主（ボス）を置き、1つの一団を難しさの1段上にする。一団の強さは、冒険者のレベルと難しさから出す遭遇の予算（`budgetOf`・`pickEncounter`、`domain/rules5e/encounter`）で決める。同じ種なら同じ一団になる
- **一団の様子** — 眠っている・部屋を守っている・見回っているのどれか（`BAND_MOODS`）。見回りの一団は、進める席で10秒ごと（`ROUND_EVERY_MS`）に25フィート（`ROUND_FEET`）ずつ歩き、置かれた所から40フィート（`BEAT_FEET`）の内にとどまる（`AdventurePatrolService`）
- **次の階** — 立っている冒険者が全員階段のそばにいれば、冒険者を動かす人が降りられる。率いる人（GM、GMがいなければ探索を始められる人）はいつでも降ろせる（`AdventureDescentService`）。HPなどはそのまま持っていく。降りる前に戦闘が始まったときと、階を作れなかったときは、降りずに残る

## 探索中

戦闘がないあいだの動き。コマの動かし方は、`MoveWardenService`に探索の決まり（`AdventureWardenService`）を差し込んで変える。

- **歩く** — 手で置いたコマも経路に沿って歩かせたコマも、それまでに見えた床の上を歩ける所まで進む。敵に気づかれたマスで止まり、閉じた扉の前でも止まって扉を開ける（`AdventureLookoutService`）。動かしたコマ以外の冒険者は後ろをついて歩く（`AdventureMarchService`）。戦闘中は手番のコマだけが、残りの移動の分だけ動ける。GMも探索する設定を切ったGMは、何でも動かせる
- **気づく** — 変更のあと0.15秒（`LOOK_MS`）でまとめて盤面を見直し、敵が冒険者に気づいたかを進める席が決める（`makesOut`、`domain/adventure/lookout`）。起きている敵は、明るさか暗視で見える範囲の40フィート（`NOTICED_FEET`）まで、戦闘中なら25フィート（`NOTICED_IN_FIGHT_FEET`）までで気づく。眠っている敵は近くを通った者で起きる。隠れて進む者は、敵の受動知覚が隠密の出目より高いときだけ見つかる（`findsOut`）。眠っている敵の受動知覚は5低く数える。戦いの音は扉を回る道で60フィートまで届き、聞いた敵も加わる（`hearsFight`）
- **罠** — 階の罠（`snares`）は、受動知覚が罠の見つけやすさに届く冒険者が見える所から見つけ、そばに来た冒険者は地面を調べる出目でも見つける（`noticesSnare`、`domain/rules5e/snares`）。見つけた罠は床に印を出し、手で解除できる。踏むと作動する（`AdventureSnareService`）
- **開ける物** — 宝箱・棺・樽・書架・荷車などは、隣に立って押すと開く（`ThingPressService`・`AdventureLootService`）。中身は開けたときに初めて決め、種と物から毎回同じになる。中身は金貨・回復の薬・SRDの魔法の品で、4階ごとに珍しい品の出やすさが上がる（`domain/adventure/run-loot`）。棺には死者が、宝箱にはミミックが潜むことがあり、鍵に毒針が仕込まれていることもある（`AdventureSurpriseService`、`domain/adventure/run-surprise`）。潜んでいた敵が出てくると、そのまま戦闘になる
- **一度だけの物** — 清めの泉は一度だけ近くの冒険者を回復し、祠は祈ると加護か呪いを1つ与える（`AdventureWonderService`、`domain/rules5e/wonders`）。レバーは階のどこかの扉の鍵を開けて開く（`AdventureLeverService`）。敵のそばの火薬の樽には火をつけられる。冒険者も巻き込む樽は、誰を巻き込むかを出す探索の帯からだけ火をつけられる
- **探索の帯** — 戦闘がないあいだ、卓の下端に「いまの場所でできること」を絵で並べる（`ExploreBandComponent`・`AtHandService`）。気づいていない敵を不意に打つ、樽に火をつける、罠を解除する、開ける、階段を降りる、休憩する。戦闘が始まると消える
- **持ち物** — 持ち物（`pouch`）は冒険者全員で分け合う。戦闘の外で、薬を飲ませる、魔法の品を身につける・外す（`AdventurePouchService`・`RunPouchComponent`）

## 戦闘

- **始まり** — 敵が冒険者に気づくと、その一団と、気づかれた冒険者の部屋にいる者が戦闘に入る（`AdventureFightService`）。イニシアチブは、冒険者は1人ずつ、敵は同じ種類ごとに1回振る（`rollInitiative`、`domain/rules5e/initiative`）。振った値は行動順の項目に書き、部屋の行動順がそのまま手番を回す。戦闘の外で冒険者が敵の一団を傷つけると、1.2秒後（`HARM_SEEN_MS`）にその一団との戦闘が不意打ちで始まる。不意打ちでは、5.2.1なら敵がイニシアチブを不利で振り、5.1なら敵が最初の手番を失う（不意打ちの設定を切ると、どちらもしない）。途中で別の一団が気づけば、その場で振って加わる
- **戦闘開始の知らせ** — `FightCallService`が、戦闘の始まりを見た席の卓に、冒険者と敵を左右に分けた絵（`FightCallComponent`）を2.1秒（`FIGHT_TOLD_MS`）出してから最初の手番に入る。出ているあいだは、卓の自動で動く絵を描かない
- **敵の手番** — 進める席の`AdventureTurnService`が、自分で動く者の手番を最後まで進める。行動ごとに盤面から読み直すので、手で動かしたコマや回復したHPもそのまま扱い、行動のあいだで進める席が替わってもよい。何をするかは`domain/rules5e`の`choose`・`blows`が決め、1手番の行動は40回まで（`MOST_STEPS`）。自分で動く者だけの戦闘で10ラウンド誰も傷つかなければ、戦闘を止めてチャットに知らせる（`STILL_ROUNDS`）
- **自分で動くか** — コマの`autoPlay`が`1`なら自分で動き、`0`なら手で動かす。空のときは、敵は自分で動き、冒険者は手で動かす（`domain/adventure/turn-hand`）。「おまかせ」は冒険者の`autoPlay`を`1`にする
- **手で動かす手番** — 手番のコマを動かせる席に、卓の下端の帯（`TurnHandBandComponent`・`HandTurnService`）を出す。行動の絵を押してから相手を押すと、進める席に頼む。届く範囲と狙える相手は卓に描く（`HandMarksService`・`HandPressService`）。タッチでは1回目の押下で結果の見込みを出し、同じ所を2回目に押すと行う
- **見せ方** — 進める席の`AdventureStageService`が、歩く・扉が開く・ダイス・エフェクト・HPの増減・倒れた者が墓場へ行く、を順に部屋へ書き、チャットにも1行ずつ残す。速さは見せる速さの設定で、ふつう・はやい・すぐ（`RUN_PACES`）。誰も見ていないページでは待たない。卓の下端の帯（`FightPaceBandComponent`）に誰の手番かを出し、率いる人には速さと一時停止を出す
- **ダイス** — 進める席が振ったダイスを、`callRollsShown`で全員の画面に3Dで投げる（`RollShowService`・`RollShowComponent`）。色は振る側の色（冒険者は青、敵は赤）で、自分が動かすコマの振りは自分のダイスの色にする。冒険者が知らない敵の振りは誰のものとも言わず、知らない者どうしの振りは出さない。届いた知らせは残さないので、振っている途中に入った席には出ない
- **狙いの線** — 誰が誰を狙っているかを`callAimTaken`で全員の床に矢印で出す（`AimMarksService`）。敵からは赤、冒険者からは青。その席が知らない側の端は、矢印ごと出さない

## 成長と結果

- **経験点** — 戦闘に勝つと、倒した敵の経験点を、倒れている者も含めた冒険者で等分する（`xpEach`）。`AdventureGrowthService`が見本の冒険者のレベルを上げてシートを書き換え、連れてきたキャラクターのレベルは上げない。レベルは5まで（`MOST_LEVEL`）
- **倒れる** — HPが0になると倒れ、死亡セーヴは自分の手番に自動で振る
- **終わり** — 最後の階（16階）の主を倒すと勝ち、冒険者が全員倒れると全滅（`RUN_ENDS`）。`AdventureTallyService`が、倒した数・倒したボス・降りた階・遊んだ時間を戦績（`tally`）に数え、終わったときに結果をチャットに出す。遊んだ時間は1分ごと（`BEAT_MS`）に書く。全滅のあとは何も起きないが、勝ったあとも階を歩き回れる

## 休憩と物語の時間

- **物語の時間** — `storyTime`は、1日目の0時からの秒で持つ（`domain/adventure/run-time`）。始まりは1日目の8時。歩く（ふつう1分300フィート、隠れて進むと200フィート）、戦闘の1ラウンド（6秒）、罠の解除と開ける（各1分）、休憩の分だけ進める（`AdventureClockService`）。進める席だけが書く
- **部屋の時計** — 探索のあいだ、部屋のゲーム内時間を時刻で数える方式にして物語の時間を出し、終えると探索の前の時計に戻す（`before.gameClock`）
- **休憩** — `AdventureRestService`。短い休憩は1時間、長い休憩は8時間で、長い休憩は前の長い休憩からルールの間隔をあけるまで取れない。取れないときは、取れるまで待つことができる。戦闘中と、敵が見えているあいだは休めない。倒れている者は休憩で回復しない
- **さまよう一団** — 長い休憩を始めるときにd6（`WANDER_DIE`）を振り、1なら、まだ戦っていない一番近い一団が、d8（`WANDER_HOUR_DIE`）時間目に冒険者の見える所へ来て、休憩はそこで切れる。この表はSRDにないので、探索の決まりとして置く
- **目覚め** — 倒れて安定した者は、d4（`WAKE_DIE`）時間でHP1になって起きる

## 曲

探索のあいだ、階・戦闘・階の主に合わせた曲を流す（`AdventureMusicService`）。

- **選び方** — `runTuneOf`（`domain/adventure/run-music`）が記録から1曲を選ぶ。探索中は階の曲（`assets/sounds/dungeon/floor-01`〜`16`）、戦闘中は区域の戦闘曲、階の主の一団が戦闘にいれば区域のボス曲で、16階は`final-boss`。全滅したら止める
- **各席が決める** — 曲は各席が記録から自分で選ぶので、同期する欄はない。ジュークボックスの一覧にも載せない
- **鳴らし方** — `RunMusicDeck`（`infrastructure/media/run-music-deck`）が、音楽の経路（`VolumeType.MASTER`）でループして鳴らし、入りは1.5秒、出は1秒でフェードする。階の曲は止めた位置を覚えて、次はそこから続ける。戦闘曲は毎回頭から鳴らす。個人の音楽の音量と消音、部屋の効果とダッキングが効く
- **ジュークボックスに譲る** — ジュークボックスが鳴っているあいだ（ジングルを含む）は止め、止んだら戻す
- **音量をそろえる** — 部屋が音量をそろえる設定（`roomMix().autoLevel`）なら、曲ごとに測ったLUFSから、ジュークボックスの曲と同じ-16LUFSに下げる（`runTuneLevel`）
- **自動再生を止められたとき** — 最初のクリックかキーで鳴らし直す（`onFirstUserInteraction`）

## ルールのデータ

- **データ** — `assets/rules/srd-5.2.1/`と`srd-5.1/`の`monsters.json`・`spells.json`。公式のPDFから、モンスターと呪文を1つずつの項目に読み分け、数値を欄に書き出したもの。日本語の名前は`assets/rules/names.ja.json`に置く。帰属の表記は`assets/copyright.txt`・パネル・利用ガイドに出す
- **版** — 部屋で版を選ぶ（`RulesEdition`、既定は5.2.1）。遭遇の予算は5.1でも5.2.1の表を使う
- **計算** — `domain/rules5e`は純関数で、乱数は`Draw`として渡す（`rules-dice`）。specは自分の乱数を渡す。命中・ダメージ・セーヴ・15の状態・抵抗と免疫・再チャージ・呪文・伝説的抵抗などを扱う。戦闘のダイスは進める席の`Math.random`で、階の形・敵・中身は種で決める
- **シートに書く** — 敵と見本の冒険者の数値は、キャラクターシートの普通の項目に書く（`adventure-sheet`）。敵の「そのほか」の先頭には、作った席の言語で種別を書く。探索をやめても、普通のコマとして使える。ルールが読み書きする項目は`RULES_FIELDS`（HP・AC・イニシアチブ・速さ・行動順）
- **コマの欄** — `GameCharacter.rulesKey`はルールでの正体（版とモンスターか、見本の冒険者とレベル。`readRulesKey`）、`rulesOwn`は連れてきたキャラクターの読み方、`autoPlay`は自分で動くか。どれも空なら探索に関わらないコマ
- **絵** — 敵の絵は`assets/images/foes/`（330枚）、行動の絵は`assets/images/deeds/`、罠の印は`assets/images/snares/`、区域の絵は`assets/images/adventure/`。階の置き物は`assets/models/dungeon/`
- **種別のコイン** — 14の種別ごとのコインは`assets/images/creatures/`。起動時に、画像の一覧へ種別の英語の識別子を名前にして「種別のコイン」のタグで入れる（`registerBuiltinMaterials`、`domain/media/creature-coins`）。部屋で削除したコインは入れ直さず、タグを付け替えたコインはそのままにする
- **敵のコマの絵** — 細かい設定の`foeLook`が種別のコインなら、敵のコマの絵を種別のコインにし、3Dモデルを外す（`foeLookOf`）。設定を変えると、進める席が探索の敵をすぐに着せ替える（`AdventureFoeLookService`）。着せ替えるのは、絵とモデルがどちらかの姿のままの敵だけで、絵やモデルを手で替えた敵には触らない（`rewornOf`）

## 保存と互換

- **保存** — `DungeonRun`は部屋の保存に入る（`Room`）。識別子を保ったまま書き、読み戻す（`toAttributesKeepingIdentifier`）。保存から戻すと、その探索の続きができる
- **足した欄** — `DungeonRun`のほかに、`PeerCursor.adventureProtocol`と`carrying`（手で運んでいるコマ）、`GameCharacter`の`rulesKey`・`rulesOwn`・`autoPlay`、地形の`wallLook`を足した。どれも空なら、これまでどおりに読む
- **前の版の席** — 探索を知らない版の席（`adventureProtocol`が空）は、コマが動くのを見るだけで、進める席にならない
- **部屋のサーバー** — サーバーは決まった欄のほかは同期データを読まずに保存して配り、知らせも種類を選ばずに中継するので、探索のためのサーバーの変更はない
- **AI連携** — AIは`begin_dungeon`で探索を始められる（[AI連携の道具](ai-link.md#道具)）。`dungeon-run`の欄は汎用の道具で読み書きせず、卓・コマ・シートはそれぞれの種類の道具で扱う（`AGENT_KIND_COVERAGE`）
