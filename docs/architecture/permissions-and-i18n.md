# 役割・公開範囲・言語

新しい機能で「誰が見えて、誰が変えられるか」と「画面の文や同期する文をどの言語で出すか」を決めるための仕組みと決まりを書く。
物が席から席へ届く仕組みは[同期と通信](sync-and-network.md)に、機能ごとの公開範囲（ステルスや名前を隠すなど）は`docs/features/`の各ファイルにある。

## 役割

役割は`gm`（ゲームマスター）・`pl`（プレイヤー）・`guest`（見学）の3つで、各席の`PeerCursor.role`（SyncVar）が持つ（`domain/peer/peer-role`の`PeerRole`）。
知らない値は`pl`と読み（`normalizePeerRole`）、自分の`PeerCursor`ができるまでの`PeerCursor.myRole`も`pl`である。

できることは役割を次の3つの関数に渡して決める。画面とサービスは`application/permission/role-permission.service`の`RolePermissionService`から読む。
このサービスは`ObjectChangeService.trackMyCursor()`を読むので、`computed`やテンプレートで読めば役割の変更に追従する。
signalの外の判断は、`PeerCursor.myRole`をdomainの関数に渡す（`DisclosureService`など）。

| domainの関数        | `RolePermissionService` | 真になる役割 | 決めること                            |
| ------------------- | ----------------------- | ------------ | ------------------------------------- |
| `canRoleEdit`       | `canEditTabletop()`     | `gm`・`pl`   | 卓の物と遊びのルールを変える          |
| `canRoleSeeHidden`  | `canSeeHidden()`        | `gm`         | プレイヤーから伏せた物を見る          |
| `canRoleEditShared` | `canEditShared()`       | `gm`         | 1つの画面から全員の画面の設定を変える |

たとえばジュークボックスで曲を流すのは`canEditTabletop`、部屋のシャッフルとリピートは`canEditShared`で決める（`JukeboxPlaybackService`）。
部屋設定は、設定ごとの書ける人（遊びのルールの`'table'`と、全員の画面に出る物の`'shared'`）と読み書きの変換を、`ROOM_SETTINGS`（`application/tabletop/room-settings`）の1か所に持つ。パネル（`RoomSettingsAccessService.setting`）とAIの部屋設定の欄はどちらもこれを読み、`'table'`を`canEditTabletop`で、`'shared'`を`canEditShared`で通す。1つの画面だけに効く設定には誰の許しも要らない。

### 役割の決まり方

SkyWayの部屋では、役割もほかのSyncVarと同じく書いた席の値がそのまま届き、受けた席は確かめない。
部屋を作った席はGMになり（`features/lobby/room-setting`）、招待リンクで初めて入る席はリンクの役割を自分のカーソルに書く（`features/lobby/invite-join`）。
GMだった部屋でないのにGMのまま入る席は、PLにして入れる（`features/lobby/room-join.service`）。
席は自分でPLと見学を選べるが、GMを選べるのはいまGMの席か、GMがつながっていない部屋の席だけである（`PeerMenuComponent.isRoleSelfAssignable`）。
ほかの席の役割は、GMが相手のカーソルに書く（`PeerMenuComponent.reassignRole`）。
部屋の外で1人で遊ぶときは、見学の席もPLに戻す（`features/lobby/network-event-handler.service`の`playAlone`）。

部屋のサーバーでは、サーバーが役割を決めて`PeerCursor`を上書きし、席は役割の変更をサーバーに頼む。
仕組みは[サーバーに頼む要求](sync-and-network.md#サーバーに頼む要求)に、誰がどの役割になるかは[部屋のサーバー](../features/lobby-network.md#部屋のサーバーサーバー版ベータ)にある。

### 見学の席

見学の席が卓に書いた物を、部屋のサーバーは取り消すが、SkyWayの席どうしでは止めるものがない（`PeerCursor.isMyselfKeptOffTable`）。
そこでAxeの側で、見学の書き込みを次のように止める。

- 書き換えの判断は、どの画面から操作しても通るapplicationのサービスに置く（`TurnOrderService.canTakeTurns`・`StealthService.mayToggle`）。
  coreの部品にはcompositionから判断を渡す（`composition/app-initialization.service`が`FileArchiver.mayLoadDrops`に`canEditTabletop`を渡す）
- 画面ではボタンを`@if`で描かないか、`[disabled]`にする。サービスだけで止めると、押しても何も起きないボタンが残る
- 右クリックメニューは見学には開かない（`ContextMenuService`）。項目ごとに役割を見るメニュー（チャットの行のメニュー）だけが、`forGuests: true`で開く
- 卓に書くパネルはコンストラクタで`closeWhenOffTheTable()`（`application/ui/close-when-off-the-table`）を呼び、席が見学になったら閉じる。
  specは`expectClosesForAGuest`（`testing/closes-for-a-guest`）で書く
- チャットの発言から起きる操作は、同じ操作のボタンと同じ判断で止める。見学の発言は、リソースとバフの操作・立ち絵の切り替え（`ChatMessageService.sendMessage`）、卓のダイスへの反映（`DiceChatEventHandlerService`）、エフェクトの`《名前》`と戦闘カットインの`《vs》`（各featureの`*-chat-event-handler.service`）、ラウンドのコマンド（`TurnOrderService.canTakeTurns`）を起こさない。発言そのものは流れる。カットインは、SkyWayの見学がボタンでも流せるので、発言からも流せる

### 部屋設定で絞る操作

GMは部屋設定で、PLと見学にできることを次の4つの点で変えられる。
値は`Config`の4つの属性に持ち、`1`のときを入、空・属性なし・知らない値を切と読む。
どれも既定は切で、属性に初期値を持たせないので、一度も設定していない部屋の保存には書かれない。
欄は`ROOM_SETTINGS`に`'shared'`で置き、書けるのはGMである。上の3つは部屋設定の**プレイヤーの操作**のタブ（`RoomPlayerLimitsSettingsComponent`）に、見学のリアクションはスタンプのタブに出す。AIの部屋設定（`config`の種類）にも4つとも同じ表から出し、書けるのはGMの席のAIだけである。

| 属性               | 入のときの決まり                                                         |
| ------------------ | ------------------------------------------------------------------------ |
| `_plOwnPiecesOnly` | PLが動かす・書き換える・話者にするのは、自分のコマとみんなのコマだけ     |
| `_boardByMaster`   | 盤面を変えるのはGMだけ                                                   |
| `_plMakesNothing`  | PLは物を作らない。自分のキャラクターを持ち込むことと射程を置くことは除く |
| `_guestReactions`  | 見学も発言にリアクションを付けられる                                     |

判断はdomainの純関数（`domain/peer/play-limits`）に置き、画面とサービスは`RolePermissionService`の次の問いから読む。
問いは`versionOf('Config')`と自分のカーソルを読むので、`computed`やテンプレートで読めば、設定と役割の変更に追従する。
`Config`は`Config.playLimitsInRoom()`で読み、部屋の設定がまだ無いときに作らない。`computed`の中で作るとNG0600になるためである。

| 問い                                   | 決めること                                                                                                                           |
| -------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| `canHandle(物)`                        | 卓の物を動かす・回す・書き換える・複製する・消す                                                                                     |
| `canSpeakAs(コマ)`                     | コマとして発言する                                                                                                                   |
| `canTakeUp(コマ)`                      | コマを自分の物として使う（ホットバーのスロットの主語・一人称で歩く）。自分のコマと持ち主のいないコマで、絞られたPLはみんなのコマまで |
| `canClaim(コマ, 次の持ち主)`           | コマの持ち主を変える。`DisclosureService.canSetOwner`の判断とあわせて聞く                                                            |
| `canEditBoard()`                       | 盤面を変える                                                                                                                         |
| `canMake(作る物)`                      | 物を作る。作る物は`own-character`（自分のキャラクターの持ち込み）・`range`（射程）・`thing`（それ以外。複製を含む）の3つ             |
| `canMakeAnything()`                    | 3つの作る物のどれかを作れる。置き場を出すかを決める                                                                                  |
| `canReact()`・`canTakeBackReactions()` | 発言にリアクションを付ける・付けたリアクションを外す                                                                                 |

決まりは次のとおりである。

- 絞られるのは部屋の中のPLだけで、GMは何も絞られない。見学は役割の決まり（`canRoleEdit`）のままで、話者も絞られない。部屋の外（1人で遊ぶとき・部屋に入る前）では誰も絞らない。部屋の中かは`getPeerContext().isRoom`で見る
- コマが誰の物かは`pieceStanding`が決める。持ち主が自分なら自分のコマ、持ち主がいなくてNPCの印が無ければみんなのコマ、持ち主がいなくてNPCの印があればGMのコマ、持ち主がほかの人ならほかの人のコマである。持ち主のいないコマの扱いは、視界の`isPartyEye`と同じにしてある
- `canHandle`は、物が何に当たるかを`limitSubjectOf`（`domain/peer/limit-subject`）で決める。コマはそのコマに、部位は体のコマに、コマに追従する光源と射程は追従するコマに当たる。盤面に当たるのは、テーブル・背景の層・地形・マップマスク（削るマスクを含む）・地面・機能塗りの3種類・環境・敷き絵・置いた光源である。シートの中のデータ要素とコマのパレット（チャットパレットとリモコンのパレット）は、それを持つ物として扱う。ほかの物と知らない物は、役割だけで決める
- 扉を開ける、スイッチを押す、塗った地面に入る、のように盤面を遊びとして使う操作は`canHandle`で聞かない。スイッチの動作とゲームの決まり（交戦エリアなど）が押した席から書く物も止めない。そのため判断は画面とサービスに置き、domainのsetterや同期の層には置かない
- 話者は、識別子で聞く`ChatSpeakerService.maySpeakAs`が`canSpeakAs`を読んで答える。発言を送る口（`ChatMessageService`の`sendMessage`・`sendStamp`・`sendVerbatim`）と行頭のラウンドのコマンド（`TurnChatCommandService.say`）は`maySendAs`で止め、`sendSystemMessageAsLastSpeaker`は本人として送る。スイッチのGMの言葉（`asMastersWords`）と決まりが言う行（`asRulesWords`。落下の振りなど）は止めない。話者を選ぶ画面は許されない話者を候補から外し、選んでいた話者が使えなくなれば`followWhoMaySpeak`で本人へ戻す。送る口で断ったときは、話者の名前を出さずにスナックバーで知らせる（`ChatMessageService`の`passesSpeaker`）。経路の一覧は`features/chat/chat-speaker-limit.spec.ts`が持つ
- 盤面を変える経路は、盤面の物を指すなら`canHandle`、物を指さないなら`canEditBoard`で聞く。テーブル設定のパネルは読むだけになる（`isReadOnly`）。表示するテーブルの切り替えと削除は`GameTableService`の`show`・`mayRemove`を、敷き絵は`FloorPictureService.canEdit`を通る。霧の記録（`FogMemory`）は盤面に当たらないので、記録を書く席がPLでも止めない。経路の一覧は`features/tabletop/board-limit.spec.ts`が持つ
- 盤面の物の右クリックメニューでは、書く項目に`ContextMenuAction.writes`で物を付け、`ContextMenuService`が`canHandle`で外す。`writes`と`makes`は、最上段・回転メニューの組・その下に開く一覧のどの深さでも読む。中身がすべて外れた一覧の項目と、項目がすべて外れたメニューは開かない。作るメニューは盤面の種類（`CreateEntry.board`）を出さない。見せる相手が`boardEditor`のメニューの項目を出すかは、`RolePermissionService.menuSeat`の`editsBoard`で決める
- ファイルから読む物（`TabletopService`）とAIが作る物（`AgentKindTools`）は、まだ物が無いので、同期の名前から`limitSubjectOfKind`で盤面かを決める。AIの扉の開け閉めのように遊びとして使う動作は`AgentKindAction.plays`で印を付け、`canHandle`で聞かない
- `canClaim`は、部位でも部位自身の持ち主で答える。部屋のサーバーが同じ形で見分けるためである。`DisclosureService.canSetOwner`がこれを聞き、誰に渡せるかは`canSetOwnerTo`が答える（右クリック・シート・PLツールの一覧が読む）
- 卓での操作は次の所で`canHandle`を聞く。ドラッグと回転は`MovableDirective`・`RotableDirective`、まとめて動かすときは`MultiMovableService`（触れないコマは固定と同じに残る）、移動の計画は`RideService.mayMove`（前に乗る騎手に触れるなら乗り物も動かせる）、手番を取るのは`TurnOrderService.mayTakeTurnFor`。触れないコマの右クリックは読む項目だけのメニュー（`buildReadOnlyCharacterContextMenu`）を開き、各種類が共有する複製・削除・重ね順の項目は`ContextMenuAction.writes`に書く物を持たせて、`ContextMenuService`が開くときに外す。つかんでいるコマに触れなくなると、取り上げた位置と回し始めの角度に戻して離す。経路の一覧は`features/tabletop/piece-handling-limit.spec.ts`が持つ
- ホワイトボードから物を降ろす経路（右クリックの「載っているものを降ろす」、編集画面の「降ろす」、ボードとテーブルの削除、チュートリアルの片づけ、AI）は`WhiteBoardService`を通り、触れる物だけを降ろす（`mayTakeOff`）。触れない物が載ったボードと、そのボードを持つテーブルは消さない（`mayTakeDown`）
- シート・一覧・道具からコマに書く操作も`canHandle`を聞く。シートとその設定のタブ、シートの行（`GameDataElementComponent`）とバフの行は、触れないコマなら`isReadOnly`で押せなくし、読めるまま開く（見学と同じ見た目）。メモ、パレット（`ChatPaletteWriteService.mayWrite`）、既定値に戻す操作（`DataElementEditService`）、状態のチェック（`StatusAilmentService.toggle`）、リソースのスライダー、画像の効果、リセット（`PieceResetService.run`は触れないコマを飛ばす）、部位、乗る誘い、コマにしまうダイス（`CharacterDiceService.mayKeepFor`）は、それぞれのサービスで聞く。インベントリとリモコンの一覧の行、ホバーの詳細、バフマネージャーで選んだバフは、行やバフごとに聞く。インベントリでまとめて動かす・フォルダに入れる・ドラッグする操作は触れないコマを飛ばし、触れないコマが入ったフォルダは名前を変えられず、消せない。手番を渡すボタンは`InventoryRoundService.mayGiveTurnTo`で出し分ける。触れないコマの右クリックには、読む項目としてメモも出す。経路の一覧は`features/character/piece-sheet-limit.spec.ts`が持つ
- 物を作る経路は`canMake`で聞く。作るメニュー（`CreateObjectMenuService`）は項目ごとに作る物（`CreateEntry.making`。書かない項目は`thing`、射程と立体射程は`range`）を持ち、作れない項目を出さず、各項目は作る時にも聞き直す。置き場（ドック・スマホのシート）はこの項目を並べ、何か1つでも作れる席（`canMakeAnything`）に出す。発言をメモにする、置いたままのエフェクト、物差しを置く、画像とモデルのドロップでコマを作る、敷き絵（`FloorPictureService.canLay`）も`thing`で聞く。複製の項目には`ContextMenuAction.makes`を付け、`ContextMenuService`が外す。シート・インベントリ・まとめての複製も同じ問いを通る。キャラクターの作成パネル・シートの取り込み・キャラクターのファイルは`own-character`、ホットバーとPLツールの射程は`range`なので、絞られたPLにも通す。ファイルから読む物とAIが作る物は、同期の名前から`makingOfKind`で作る物を決め、卓に置かない物（部屋・チャットのタブなど）は聞かない。AIの複製とマスクの敷き詰めには`makes`の印を付ける。見せる相手が`maker`の項目（置き場）は`menuSeat`の`makes`（`canMakeAnything`）で出し分ける。カードの山札を新しく卓に置く操作（重なったカードで山札を作る・山札を人数分に分ける・手札を全部捨てる）は、`CardGameService.mayLayStack`が`thing`で聞き、メニューの項目には`makes`を付け、手札の帯のボタンは出さず、AIの`split`と`discard_hand`にも`makes`を付ける。山札どうしを重ねるのは山札が増えないので、捨て札の山は捨てる遊びの行き先なので聞かない。スイッチの「物を出す」は聞かない。テーブルの複製はテーブルを作る操作として`canEditBoard`だけで聞く。経路の一覧は`features/tabletop/making-limit.spec.ts`が持つ
- 射程と光源を追従させる先は、`canHandle`で触れるコマだけを候補にする（AIの追従の欄と`place_range`も同じ）。追従する物は追従先のコマとして答えるので、触れないコマに付けると自分で外せなくなるためである
- リモコンの下の入力欄から狙ったコマに入れる増減・バフ・ラウンドの操作は、戦闘でほかのコマに入れる増減として止めない。ゲームの決まりが状態を付け外しする`StatusAilmentService.plant`・`pull`も聞かない
- チャットの記法のうち、話者のコマに効く`:`・`&`・`:*=既定`・`&リセット-`は、送る口の話者の判断で止まる（許されない話者の行は送らず、記法も流さない）。`t:`と`t&`で狙ったコマへの増減とリセットは、戦闘でほかのコマに入れる増減として止めない。`&&`と`&&リセット-`はもともとGMだけが使える。そのため`ResourceEditProcessor`には判断を渡さない。決まりが言う行（`asRulesWords`）は印を持たず、処理の側では送る口の判断と見分けられないためである。経路は`features/chat/chat-speaker-limit.spec.ts`が持つ
- AIのコマの道具（`AgentPieceTools`）で、コマを動かす・シートやバフを書く・絵を替える・手番の並べ替えのために値を書く・卓から下げる道具は、どれも`pieceToChange`でコマを探し、`canHandle`で断る。手番を渡す`advance_turn`の`to_piece`は`TurnOrderService.mayTakeTurnFor`で断る。断る文はコマの名前を`PieceNameService`の見せる名前で書く。AIのコマの種類の持ち主の欄は、`canSetOwnerTo`で渡す先まで確かめる。道具の一覧は`features/agent-tools/agent-piece-limit.spec.ts`が持ち、コマを変える道具を足すとそこで落ちる
- 部屋をファイルから持ち込むことは`canBringInRoom`で聞く。部屋を持ち込むと、盤面・全員のコマ・GMが決めた設定が捨てられて、ファイルの中身に入れ替わる。そのため、3つの欄のどれかで絞られたPLには許さない。判断は、部屋のデータを上書きする前に聞く`ReloadCheck`に置き、`answerCheck`・`answerWithheldCheck`・`mayTakeRoomOwn`の3つが最初に`ReloadCheck.seat`を聞く（`seat`は`AppInitializationService`が`canBringInRoom`につなぐ）。前の2つは部屋（`data.xml`の`<room>`）とチャットの一覧が聞き、断ると読み込みの残りを止める。`mayTakeRoomOwn`は部屋だけが一緒に保存するファイル（設定・プレイリスト・要約・状態異常・上げた人・鍵）を`FileArchiver`が読むときに聞き、断ってもほかの物は読み続ける。画像・音声・モデルの覚え書き（`imagetag.xml`など）は、コマ1つの保存にも付くので聞かない。メニューの読み込み・ドロップ・スナップショットの復元・AIの`load_room`は、どれもこの判断を通る。スナップショットのパネルは絞られたPLに復元のボタンを押させず、AIの`load_room`は席の人に聞く前に断る。CCFoliaの部屋の取り込みは`ReloadCheck`を通らないので、卓と物を作る操作として`canEditBoard`と`canMake('thing')`で聞く
- 部屋の設定（`config.xml`）を読み込んでも、4つの欄のうちファイルに書いていない欄は今の値のまま残す（`Config.parseInnerXml`）。部屋の保存は入の欄しか書かないので、読み込みで制限が入ることはあっても切れることはない。遊んでいる途中で古い保存を読み込んだGMが、気づかないまま制限を外すことのないようにするためである
- ホットバーのスロットの編集は、`thing`を作れない席にエフェクトの「置いたまま」の型を出さない（その型のスロットはそのまま残し、押しても置かない）
- 見学は`_guestReactions`が切でも、自分が付けたリアクションを外せる（`canTakeBackReactions`）。外すときは記録のスタンプだけを書き、名前は書き換えない
- 版8より前の部屋のサーバーは見学の書き込みを取り消す。見学のリアクションは`SERVER_FEATURE_VERSIONS.guestReactions`（版8）からで、それより前のサーバーでは`canReact`と`canTakeBackReactions`が見学に偽を返し、部屋設定の欄も押せなくして理由を出す
- PLを絞る3つの欄は`SERVER_FEATURE_VERSIONS.playLimits`（版8）からである。それより前の部屋のサーバーは、欄をGMだけに書かせることも、持ち主の付け替えを断ることもしない。そのため欄を押せなくして理由を出し、`RolePermissionService.limits()`が3つを切と読む（`withoutPlayerLimits`）。保存から読んだ部屋で3つが入っていても、GMが外せないまま絞られることはない

SkyWayでは、この設定を知らない版の席には設定が効かない。
制限は、絞られる席が自分の画面で守るもので、受け取る側は書き込んだ席を確かめない。席の役割も各自の画面が書く値なので、受け取る側で確かめても改造した画面は止められない。制限は、改造していない今の版の席どうしの取り決めである。
知っている版はカーソルの`playLimitsProtocol`を`1`にし（`markProtocols`）、部屋設定の欄の下に、印の無い席の名前を出す（`ProtocolMarksService.seatsWithout`）。
この知らせとサーバーの版の知らせは`PlayLimitsNotesComponent`の1つにまとめ、プレイヤーの操作のタブとスタンプのタブが同じ部品を置く。

## 公開範囲と秘匿

物ごとの見え方は次の4つの仕組みで決める。

| 仕組み     | 置き場                                                   | 欄                                                                                       | 決めること                                   |
| ---------- | -------------------------------------------------------- | ---------------------------------------------------------------------------------------- | -------------------------------------------- |
| 公開範囲   | `domain/disclosure/disclosure`                           | `GameCharacter`・`Card`・`DiceSymbol`・`TextNote`の`disclosureMode`・`disclosureUserIds` | 中身（シート・メモの文・詳細）を誰が読めるか |
| 持ち主     | `domain/tabletop/ownership`                              | `owner`（ユーザーID）                                                                    | 物の種類ごとに違う                           |
| 見せる相手 | `domain/tabletop/shown-to`                               | `TableTrigger`・`TableAmbience`の`shownTo`                                               | 塗った地面を誰の卓に描くか                   |
| 伏せた形   | `domain/tabletop/withheld`・`domain/peer/withheld-table` | なし                                                                                     | 手元の物が、部屋のサーバーが伏せた形か       |

公開範囲は`gm`（「GMのみ」）・`selected`（「特定PL」）・`all`（「全員」）で、空と知らない値は`all`と読む（`normalizeDisclosureMode`）。
GMと持ち主はいつも読め、ほかの席は範囲で決まる（`canViewDisclosable`）。範囲を変えられるのはGMと持ち主で、見学は持ち主でも変えられない（`DisclosureService.canEdit`）。
画面はシートや詳細を開く前に`DisclosureService.canView`を聞く。

持ち主の意味は物の種類で次のように違う。

| 物     | `owner`の意味                                                                                                                                                                                             |
| ------ | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| コマ   | その人の持ちコマ。ステルスや名前を隠したコマも持ち主には見える                                                                                                                                            |
| ダイス | 出目を読める人。持ち主のいないダイスは全員が読める（`DiceSymbol.isVisible`）                                                                                                                              |
| カード | 覗いている人（`Card.isPeeking`）。表にする・伏せる・手札に移す・山札に入れると外れる。つながっているほかの席が覗いているカードは、GMも含めて誰も裏返さず、覗かず、取らない（`CardGameService.canHandle`） |
| メモ   | いつも中身を読め、公開範囲を変えられる人                                                                                                                                                                  |

持ち主を変えられるのはGMと持ち主で、持ち主のいない物は、卓を変えられる席が自分の物にできる（`DisclosureService.canSetOwner`）。
部屋のサーバーでは、GM以外の席がメモ・ダイス・カードに付けられる持ち主は自分だけで、中身を読めないメモは自分の物にもできない（`ownerRuledByServer`・`canClaimOwnership`）。
保存した`owner`と`disclosureUserIds`は保存したときの席のユーザーIDなので、部屋を読み込むとすべて外す（`domain/peer/room`で`clearOwnership`・`forgetChosenViewers`）。
選んだ相手を残すと、そのIDをあとで使った人に物が見えるためである。ファイルから卓へ出した物は、コマだけを出した人の物にする（`claimBroughtInPiece`）。

見せる相手は`master`（GMだけ）・`sight`（視界に入ったら）・`room`（全員）の3つである。値と古いデータの読み方は[機能塗り](../features/map-editor.md#機能塗りマップエディター)にある。

部屋のサーバーはGM以外の席に物の一部を伏せて渡すことがある。`isWithheldHere`は手元の物がその形か（表の見えないカード、それを含む山札、範囲の外のメモ、ほかの人のダイス）を答える。
そうした物では「コピーを作る」などの写しを作る項目を押せなくする。伏せた形の写しが、部屋の新しい物として全員に広がるためである。
卓は部屋を出たあともその形で残り（`isTableWithheld`）、その卓の保存には`withheld`の印が付く（`SaveDataService.isRoomWithheld`）。

### 視界

卓の物を描くかは、種類ごとに`TablePiecesService`（`application/tabletop/table-pieces.service`）の`shown`が決める。
コマは`VisionService.isTokenVisible`に、カード・山札・ダイス・メモ・コイン・光源は`VisionService.isPieceHiddenByFog`に聞く。
当たり判定の`TablePickService`も同じ`TablePiecesService`から形を取るので、見えない物は描かれず、押すこともできない（[卓の描き方](../architecture.md#卓の描き方)）。
一覧（インベントリ・ラウンド・チャットの話し手）は`VisionService.mayBeListed`で絞り、卓の外にある物はいつも載せる。

見る人（`VisionService.viewer`）がGMなら、卓のすべてが見える。PLは自分とパーティの目で見て、見学はPL全員の視界を合わせた範囲を見る。
GMは`previewAsUserId`で、あるPLや見学（`GUEST_PERSONA`）の見え方を確かめられる。
手番の知らせのように全員が読む行は、書いた席の見え方ではなく`VisionService.isSeenByParty`で決める。書くのがGMなら、その画面には卓のすべてが見えているためである。

### 届けない物と画面で隠す物

SkyWayでは、部屋のデータはすべての席に届き、各席の画面が隠す。秘話の行も全員に届き、`ChatMessage.isDisplayable`が宛先と送り主の画面にだけ出す。
部屋のサーバーは次の物を、席によって届けないか、一部を伏せて届ける。
期待値は`core/network/server/contract/visibility.json`にあり、サーバーの規則はAxeの画面の判断（`canViewDisclosable`など）と同じ結果になるようにしてある。

| 物                               | 伏せる相手                                              | 伏せ方                              |
| -------------------------------- | ------------------------------------------------------- | ----------------------------------- |
| カードの表（絵・名前・文・詳細） | 表を見られない席（GMは見える）                          | 届けない                            |
| メモ                             | 公開範囲の外の席                                        | 題と文の文字を█にし、詳細は届けない |
| ダイス                           | 持ち主とGMのほか                                        | 出目を空にし、名前は届けない        |
| 秘話の行                         | 宛先と送り主のほか（GMも）                              | 届けない                            |
| シークレットダイスの行           | 送り主とGMのほか                                        | 本文を空にする                      |
| タブの行                         | そのタブを見られない役割（`plCanView`・`guestCanView`） | 届けない                            |
| シナリオテキスト                 | GMのほか                                                | 届けない                            |
| GMが伏せた物                     | GMと、その物か抱える物の持ち主のほか                    | 置き場所の名前だけの殻を届ける      |

伏せていないコマはこの表にないので、部屋のサーバーでも全員に届く。
伏せた物の殻には名前も位置も無く、中に入っている物（カード、シートの行）は届かない。殻を持つ席は、殻を保存に書かない（`knownHere`）。
ステルス・名前を隠す・コマの公開範囲は、どちらの通信でもデータは全員に届き、画面で隠すだけである（[ステルスと名前を隠す](../features/character.md#ステルスと名前を隠す)）。
こうした物は次の決まりで隠す。

- 判断には共通の関数とサービスを使う。卓と一覧は`VisionService.isTokenVisible`・`mayBeListed`（ステルスは`domain/tabletop/token-sight`の`tokenVisibleTo`が最初に見る）、名前は`application/character/piece-name.service`の`PieceNameService`、中身は`DisclosureService.canView`を使う。欄を自分で読む面を作ると、その面から漏れる
- 全員が読む行には`PieceNameService.said`で名前を書く。名前を隠したコマは、書くのがGMでも`SAID_HIDDEN_NAME`（「？？？」）になる。行はログにも残る

## 新しい機能で決めること

- 誰が変えられるか。卓の物と遊びのルールなら`canEditTabletop`、全員の画面に出る設定なら`canEditShared`、持ち主に任せる物なら`StealthService.mayToggle`のようにGMと持ち主を見る。判断はサービスに置き、画面からも消す
- 部屋設定で絞る操作に当たるか。コマに書く操作は`canHandle`、盤面は`canEditBoard`、作る操作は`canMake`、話者は`canSpeakAs`で聞く（[部屋設定で絞る操作](#部屋設定で絞る操作)）
- 誰が見えるか。全員か、中身を公開範囲で絞るか（`disclosureMode`を持たせ`canViewDisclosable`で読む）、卓の上で視界に従うか（`VisionService`）、GMだけか（`canSeeHidden`）
- 見学に何を出すか。読むだけの面は残し、書く面は閉じる（`closeWhenOffTheTable()`、右クリックメニュー）。卓の上は、PL全員の視界を合わせた範囲が見える
- 部屋の物を指すパネルか。開くときに`PanelOption.about`へその物を渡すと、消えた物と伏せた物を知らない席では開かず、開いていれば閉じる。閉じるときに書きかけを書き込む中身は`withdrawnWindow()`で確かめる（渡し忘れと確かめ忘れは`testing/panel-about.spec.ts`が拾う）
- 部屋のサーバーで届けないか。画面で隠すだけで足りなければ、backendの見え方の規則と`visibility.json`の期待値を足し、Axeの側では`isWithheldHere`にその種類を足す。契約の写し方は[プロトコルの版と契約](sync-and-network.md#プロトコルの版と契約)にある
- 全員に届く文をどう書くか。名前は`PieceNameService.said`で書き、読み手の言語で読ませる文は鍵のまま持つ（[同期する文](#同期する文)）

## 言語

翻訳は`@jsverse/transloco`で、言語は`ja`・`en`・`ko`・`zh-Hans`（簡体字）・`zh-Hant`（繁体字）の5つ、`defaultLang`と`fallbackLang`は`ja`である（`application/i18n/transloco.config`）。
始めの言語は`detectInitialLang()`が決める。このブラウザで前に選んだ言語（localStorageの`ui-lang`）があればそれを使い、なければブラウザの言語が日本語なら`ja`、韓国語なら`ko`、中国語なら`zh-Hans`か`zh-Hant`、ほかは`en`にする。中国語は、`Hant`と書いてあるか地域が台湾・香港・マカオのときに繁体字とする。
`index.html`の先頭のスクリプトも同じ決め方を持つ。アプリが動き出す前に、翻訳のファイルを先に取りに行き、読み込みの画面をその言語で書くためである。両方の答えがそろうことは`transloco.config.spec.ts`が確かめる。
`LanguageService.initialize()`は`APP_INITIALIZERS`の最初に走り、翻訳を読み終えてから最初の画面を描く（[再描画と起動の順](sync-and-network.md#再描画と起動の順)）。
メニューの命令`language`は、言語を並べた小さなメニューを開く（`MenuCommandService.chooseLanguage`）。選ぶと`setLang`が翻訳を読んでから切り替えてlocalStorageに書く。名前の入らない幅のボタンには`LANG_MARKS`の短い印を出す。
選んだ言語は、アプリが描いているすべての文書（別ウィンドウに出したパネルも）の`<html lang>`に書く。漢字は国ごとに字形が違うので、`styles/base.css`がこの値で漢字の書体（`--ui-font-han`）を選ぶ。
記法のように、読める名前が日・英・韓に限られる物を書き入れるときは`tagLanguageOf`（`domain/chat/chat-decoration`）を通す。中国語の画面では英語の名前を書くので、前の版でも読める。
翻訳のファイルは`assets/i18n/<言語>.json?v=<アプリの版>`で読む（`TranslocoHttpLoader`）。版をアドレスに入れるのは、新しい版がブラウザに残った前の版のファイルで読まれ、足した語の鍵が画面に出るのを防ぐためである。

### 訳す場所

テンプレートは`transloco`パイプ（`TranslocoModule`）で訳す。
TypeScriptのクラスは`TRANSLATE_FN`（`application/i18n/translate.token`）を`inject`し、`t(key, params)`で訳す。
`TranslocoService`を直接使うのは、言語を切り替える`LanguageService`と、選んだ言語で動画の文を組む`application/replay/replay-video-studio.service`だけである。
Angularの外の純関数（メニューの組み立てなど）は、呼ぶ側から`t: TranslateFn`を引数で受ける。domainとcoreは訳さず、鍵を返す（`roleLabelKey`）か、言語によらない記号を使う（`SAID_HIDDEN_NAME`）。
TypeScriptで文を組むメソッドや`computed`は、`LanguageService.currentLang()`を読んで言語の切り替えに追従させる（`chat-message.component`の`displayName`）。

### 鍵の決まり

- 5つの言語で鍵をそろえ、空の訳を置かない。空の訳と無い鍵では、画面に鍵の文字列がそのまま出る。
  `testing/i18n-keys.spec.ts`が、鍵のそろい・空の訳・テンプレートに字で書いた鍵を確かめる
- 値から組む鍵（`'feature.tabletop.shownTo_' + SHOWN_TO`の値）はテンプレートを読んでも見つからないので、`testing/i18n-choices.spec.ts`の`CHOICES`に値の一覧を足す
- `ja.json`と`en.json`には`"feature.controller"`・`"feature.alarm"`・`"feature.vote"`・`"feature.dataElement"`というドット入りの最上位の鍵がある。
  `ko.json`は同じ物を`feature`の下に入れ子で持つ。Translocoは読み込むときに平らにするのでどちらでも引けるが、ja・enの`feature`の下に`controller`を作ると、同じ名前空間が2か所に分かれる。足すときは既にある塊に入れる
- 繁体字は台湾の言い方で書き、簡体字の字だけを置き換えた物にしない（タブは`标签`と`分頁`、表の行と列は`行・列`と`列・欄`）。引用符は簡体字が`“”`、繁体字が`「」`で、日本語の消し忘れと合わせて`testing/i18n-keys.spec.ts`が確かめる
- JSONだけを変えたコミットでは、`pre-commit`のテストは走らない（`lefthook.yml`の対象は`src/**/*.{ts,html,css}`など）。上の2つのspecは手で流す

### 同期する文

チャットの行や名前のように同期する文は、部屋の全員がそれぞれの言語で読む。
読み手の言語で読ませる文は、訳さずに鍵のまま持つ。`encodeI18nMessage(key, params)`（`application/i18n/i18n-message`）が`@i18n:<鍵>:<引数のJSON>`の文字列を作り、読む側が`decodeI18nMessage(text, t)`で自分の言語に戻す。
包んでいない文と引数を読めない文は、そのまま返す。
引数の値も包んであれば先に戻してから埋める。コインの面の名前や手番の行動の種類のように、文の中に訳す物が入るときはこれを使う。
いくつかの文を1つの行にするときは`encodeI18nList(parts, separator)`で包む。読む側が各部分を戻してから区切りでつなぐ（投票の結果の行、アラームの開始の行）。

戻すのはチャットの行の本文（システムの行でも発言でも）とシステムの行の名前、ノベルの表示、配信用の透過画面（`features/streaming-overlay`）、リプレイ、ログの書き出しである。書き出すログは、書き出す人の言語で戻す（`SaveDataService`）。
システムの行は、`from`が`System`か、タグに`system-message`がある行である（`ChatMessage.isSystemMessage`）。投票とアラームは最後に発言した人の行として書く（`sendSystemMessageAsLastSpeaker`）ので、発言の本文も戻す。
システムの行の名前も`common.chat.systemName`を包んで持つ。

部屋に書くお知らせは全部この形で書く。書く席で`t()`に通してから書くと、書いた席の言語で全員に届き、保存したログにもその言語で残る。
値だけを運ぶのはドメインの出来事も同じで、アラームの時間切れは`AlarmTimeUpEvent`に秒数・対象・題を載せ、文は`features/alarm`のイベントハンドラが鍵で包む。
包んでいない引数の値は訳さずにそのまま渡る。名前を隠したコマの名前を、どの言語で読んでも同じ記号の`SAID_HIDDEN_NAME`にしてあるのはこのためである（`domain/character/hidden-name`）。
包んだ文は鍵のまま部屋の保存とリプレイに残る。使っている鍵の名前を変えたり消したりすると、古い行には鍵の文字列が出る。
