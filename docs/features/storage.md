# 画像・ストレージ・ルームの取り込み

## 画像 / ストレージ

- **ルームの自動保存** — テーブル変更の20秒デバウンス（最長3分）で手動保存と同じzipをIndexedDBへ保存。編集権限を持つピアのみが保存し、直近5世代 / 合計256MBを上限に古い世代を自動削除。未接続起動時の復元バナーと世代一覧パネルから復元できる（`core/storage/room-snapshot-store`、`application/file/room-snapshot.service`、`features/room-archive`）
- **シナリオの部品** — テーブル・シーン・キャラクターなどを選んで1つのzipにし、ほかの部屋に足す（`features/scenario-pack`・`application/scenario-pack`・`domain/scenario-pack`）。zipの`scenario.xml`は根が`scenario-pack`で、子はふつうの保存と同じ要素。知らない根は前の版が読み飛ばすので、部屋は消えない
  - つながり。ふつうの保存は識別子をほとんど書かないので、`writeCarrying`（`core/sync/carried-identifiers`）の間だけ、入れ子の物まで全部に`carried-id`を書く。足す前に`giveFreshIdentifiers`が部品の中のUUIDを全部新しくし、属性と文の中の同じUUIDも書き換え、`sceneKey`とシーンの`castMembers`も新しくする。`readCarrying`の間に読んだ物は、その識別子を名乗る。同じzipを何度足しても、前に足した物とぶつからない。利用者・画像・部品に入れなかった物のIDは変えない
  - 一緒に入る物。`ScenarioPackSource.usedIn`が、書いたXMLに出てくる識別子から部屋の物をたどる（地形やスイッチは、それが載っているテーブルまで）。シーンの登場キャラは`sceneKey`、スイッチのカットインとエフェクトの合図は名前で探す。立っている場所（`location.*`）は使っている物に数えない。選び方は`domain/scenario-pack/pack-selection`の純関数
  - 置き場所。コマは`common`へ、GMだけの控えごと入ったコマはそのまま、カードとメモは伏せて入れる。見ている印の付いたテーブルは、印を外してから読む（全員の卓が切り替わらないように）。シーンとテキストの`order`は最後尾に続ける。足した分は1回で取り消せる（`TableHistoryService.recordApart`）
  - 部屋のzip。参加中に落とすと`ReloadCheck.askWayIn`が「入れ替える・選んで足す・やめる」を聞く。選んで足すときは`carryRoomIdentifiers`が識別子のない物に付け、シーンのテーブルは同じzipの中の同じ名前の物につなぐ
- **自分の棚** — コマ・シートのひな形・卓の物・部屋を、このブラウザに置いておき、どの部屋でも出せる（`features/shelf`・`application/shelf`・`domain/shelf`）。部屋の物ではないので、同期にも部屋の保存にも何も足さない
  - 置き場所。IndexedDBの`axe-shelf`（`core/storage/shelf-store`）に、一覧の`entries`、1点ごとのファイルの組の`files`、画像とモデルの`assets`の3つを持つ。1点の中身は「コマを1つ保存」のzipと同じファイルの組（`SaveDataService.objectFiles`）で、部屋は`roomFilesAsync`。`assets`は中身のハッシュを鍵にするので、同じ画像は何点が使っていても1つになり、使う物がなくなったら`sweep`が消す。開く・閉じる・ほかのタブに譲る決まりは`core/storage/kept-database`にあり、スキンやダイスの画像の置き場と共用する
  - 出し方。`ShelfPlaceService`が画像とモデルを`SavedAssetsService`で取り込み、`TabletopService.bringInWritten`で卓に置く。zipを落としたときと同じ関数なので、持ち主・パーティ・部位・スイッチのつなぎ直し・取り消しの扱いも同じになる。何点かを貼るときは、保存した位置どうしの並びを保つ
  - 入れてよいか。`CarryOutService.refusalOf`（`application/tabletop`）が、伏せた形で届いた物・面の読めないカードとダイス・GMにも隠して伏せたダイス・公開されていない物・名前を隠した物を断る。コマとダイスのシートの「保存」も同じ判定を使う。棚に入れるときは、コマもコマのシートの全体と一部（`keepSheet`）も`ShelfHandsService.refusalOf`を通る
  - 入り口。右クリックの「棚に入れる」は、どの種類の物のメニューも通る`BoardSwitchMenuService.entriesFor`に足している。画面とキーは`SHELF_HANDS`のトークンから`ShelfHandsService`を動的に読むので、初期バンドルには入らない
  - 引きずり。テーブルから棚の上へ運んで放すと、`TableHistoryService.takingBack`でその移動を戻してから入れる（`ShelfCarryService`）
  - コピー。`Ctrl`＋`C`は同じ置き場に`copied`として書き、一覧には出さない。別のタブの`Ctrl`＋`V`はそれを読む。IndexedDBのないブラウザでは、コピーしたタブの中でだけ貼れる
  - 消した物。一覧から外す印（`removedAt`）だけを付け、1時間たってから次に棚を開いたときに片付ける。知らせの「元に戻す」はその印を外す
  - 丸ごとの書き出し。zipの`shelf.json`が一覧で、画像は1つずつ入る（`core/storage/shelf-archive`）。読み込むときは識別子で照らし、同じ物は新しいほうを残す
- **画像ドロップからのコマ生成** — テーブル上に落とした画像をキャラクターコマ化。ファイル名を名前に、複数枚はずらして配置し、生成位置はテーブル範囲にクランプ（`features/tabletop/image-drop`）
- アップロード / 読み込み画像の**WebP変換**
- canvasベースの画像ダウンスケーラ（`downscaleImageBlob`）
- **画像の編集** — 取り込む画像と取り込み済みの画像を、ブラウザの中で手直しする（`ui/components/image-editor`）。回転（90度ずつ）と反転、背景の透過、切り抜き、出力サイズの変更をこの順に重ねて書き出す。回転や反転をすると、透過で押した点と切り抜きの枠も一緒に回る（`domain/media/image-edit`）。背景の透過は、押した点とつながった近い色を「色の幅」の範囲で透明にする（`domain/media/erase-connected-color`）。上下左右の4近傍で広げるので、図柄の内側にある同じ色は残る。幅の2倍までの色は半透明にして、縁に元の背景が残らないようにする。押した点は覚えておき、スライダーを動かすと元画像から全点をやり直し、「ひとつ戻す」で最後の点を取り消せる。切り抜きの比率は自由・元の比率・1:1・4:3・3:4・16:9から選ぶ。枠は画像の外から引き始めてもよく、その点は画像の縁に寄せる。手を加えていない画像はそのまま保存し、手を加えた画像はPNGとWebP（品質0.9）のうち小さい方で書き出す。2MBを超える画像は、手を加えなくても書き出し直してから保存する。それでも2MBを超えるときは書き出した大きさを示し、編集画面を開いたまま切り抜きや縮小を続けられる
- **画像の取り込みと置き換え** — 「ファイル一覧」とコマなどの画像を選ぶ画面からアップロードすると、2MB以下の画像はすぐに追加し、2MBを超える画像だけをあとから1枚ずつ編集画面で開く（`ImageEditQueue.upload`）。「編集してから追加」にチェックを入れると、選んだ画像をすべて編集画面で開く。このチェックは端末ごとに保存する（`application/file/image-upload-preference.service`）。ドロップした画像が2MBを超えたときも編集画面を開く。テーブルに落とした画像は、編集画面が閉じたあとで落とした位置にコマとして置く（`features/file/files-too-large`）。ZIPの中の音声と、縮めても収まらない画像は、大きすぎることだけを知らせる。ZIPの中の2MBを超える画像は、縦横比を保って2MBに収まるまで縮めて取り込み、縮めた枚数を同じ知らせに添える（`core/storage/image-shrink`）。「貼り付け」ボタンか、一覧にフォーカスがあるときのCtrl+Vでは、クリップボードの画像を編集画面で開く。チャットなどほかの場所への貼り付けには関わらず、ブラウザが読み取りを拒めばCtrl+Vを案内する。一覧でチェックした画像1枚を「編集」で開くと、編集後の画像で元の画像を置き換える。同期オブジェクトの値にある元の画像IDを新しいIDに書き換え、タグと非公開の指定を引き継いだうえで、元の画像は「システム予約」のタグで一覧から隠す（`application/file/image-relink.service`）。チャットの発言とリアクションは書き換えない。置き換えたあとはチェックが新しい画像に移るので、続けて編集できる。ほかのピアには新しい画像として届くので、古い版でも表示できる
- **読み込みの知らせ** — `FileArchiver.load`は、大きすぎて外したファイルと、何も作れなかったファイル（壊れたzip・使えない種類。`unread`）を`filesTooLarge$`でまとめて伝え、`features/file/files-too-large`が画面の下に出す。読めたかどうかを自分で伝える呼び出し元（自動保存の復元・開始時の部屋・AIの読み込み）は`tellsItself`を渡す。読み始めは`filesLoading$`で伝え、0.8秒を超えたら`features/file/files-loading`が「ファイルを読み込んでいます…」を出し、終わったら消す。開始時の部屋（`quiet`）では出さない
- **外部ツールのZIPの画像** — 名前だけの画像はWebPに変えて、保存先のハッシュで呼ぶ。一方、ほかのツールが作ったZIPは、部屋データの中で画像を元のバイト列のハッシュで参照している。読み込むときは先に画像を保存し、保存したIDが元のハッシュと違うものを控えてから、部屋データの中のその参照を置き換えて読む（`file-archiver`の`withImagesRenamed`）。WebPへの変換はそのまま行う。画像がハッシュの名前で入っているZIP（Axeが保存したZIP）は、参照を置き換えずに読む
- **同梱画像へのリンクの保存** — 見本のコマの絵のような同梱の画像は、部屋やコマを保存して、見本を置いていないブラウザで読み込んでも絵が消えない。保存に`imagelink.xml`を入れ、読み込むときに部屋が呼ぶ識別子のまま取り込む（`ImageLinkList`、`domain/media/image-link-list`。仕組みは[保存と素材](../architecture/save-and-assets.md)）

## 画像・音声・3Dモデルの削除と自分専用のタグ

- **削除できる人** — 部屋から画像・音声・3Dモデルを削除できるのは、GMならどれでも、PLなら自分が追加したものだけ。見学の席は削除できない（`application/file/asset-removal.service`）。削除できるのは人が追加したSHA-256の名前の物だけで、同梱のもの・URLで指すもの・「システム予約」のタグの画像は削除できない。画像は「ファイル一覧」の「削除」から、音声は「ジュークボックス」から、3Dモデルは「3Dモデル」のパネル（[モデル一覧](models.md#モデル一覧)）から削除する
- **削除の前の確認** — 部屋の中で使っている所の数と、選んだうち残る件数（ほかの人が追加した物と、同梱のように誰も削除できない物）を出してから削除する。使っている所には、タグ・追加した人や削除の記録・チャットの発言とリアクション・止まっている環境音を数えない。音声は、BGM・環境音・表示中のカットインで鳴っていれば先に止める
- **まとめて選ぶ** — 「ファイル一覧」・ジュークボックスのライブラリ・「3Dモデル」のパネルは、チェックの決まりを`TickList`（`ui/components/tick-bar/tick-list`）の1か所に置く。操作の対象は、いまのタグで一覧に出ている物だけ（`acted`）。ほかのタグで付けたチェックは残し、件数だけ出す（`elsewhereCount`）。見えていない物を削除したりタグを変えたりしないため。Shiftを押しながらのチェックは、1つ前に押した物との間を同じ向きにそろえる。操作で一覧から出ていった物は、チェックを外す。全選択・全解除・件数は`ui-tick-bar`が描き、タグの並びと一緒に上へ固定する
- **削除の頼み方** — 部屋のサーバーは、1人の追加と削除を合わせて1分に100件までしか受け付けない。まとめて削除するときは、サーバーへ`STORE_LOT`件ずつ、`STORE_LOT_MS`おきに頼む。部屋の記録（`AssetRemoval`）は先に全部書くので、各席の画面からはすぐに消える
- **削除の記録** — 削除は`AssetRemoval`（`@SyncObject('asset-removal')`、`domain/media/asset-removal`）の`removed`を`'1'`にして部屋に書く。各席はこれを受けて手元の物を手放し、ほかの席からも取り寄せない（`features/file/asset-removal-event-handler.service`）。部屋のサーバーの部屋では、サーバーの置き場からも消すよう頼み、2分後にもう一度頼む。使っていたコマなどは書き換えない。識別子は中身のハッシュなので、GMが同じファイルを足し直すと、使っていた所にそのまま戻る。GM以外が足し直そうとすると「部屋から削除された画像です。足し直せるのはGMだけです」（音声・3Dモデルも同じ形）と知らせる
- **追加した人** — 画像・音声・3Dモデルを最初に追加した席を`AssetOwner`（`@SyncObject('asset-owner')`、`domain/media/asset-owner`）の`owner`に書く。同じファイルをあとから足しても変わらない。書くのは、見学でない席が追加したSHA-256の名前の物だけ（`application/file/asset-ownership.service`）
- **席の見分け方** — 部屋のサーバーの部屋では、ログインしているアカウントのユーザーIDで席を見分け、サーバーがすべての記録をこれで確かめる。ピアの間ではブラウザごとの鍵（`owner_`で始まり、localStorageの`udonarium-axe.owner-key`に保存）で見分けるので、タブを閉じて別の日に入り直しても同じ人として扱う。ピアの間では誰も確かめないので、決まりを守る人にだけ効く
- **タグを自分専用にする** — 「ファイル一覧」で選んだタグを「自分専用にする」と、そのタグの画像は、鍵をかけた人とGM以外の一覧と選択画面に出なくなる（`application/file/image-tag-lock.service`）。卓に置いた画像は全員に見え、どの席も画像のバイトを持ったままなので、隠れるのは一覧と選択画面からだけ。見学でない席なら、誰も鍵をかけていないタグに鍵をかけられる（「システム予約」のタグは除く）。鍵はかけた人とGMが外せる。GM以外は、ほかの人が鍵をかけたタグに画像を入れられない。記録は`ImageTagLock`（`@SyncObject('image-tag-lock')`、`domain/media/image-tag-lock`）の`tag`・`owner`・`locked`
- **記録を消さない** — `AssetRemoval`・`AssetOwner`・`ImageTagLock`はどれもdestroyしない。一度破棄した識別子は作り直せないので、削除を戻すときは`removed`を、鍵を外すときは`locked`を空にする。画像や音声のタグに印を付けずに別の種類にしたのは、旧版がタグを丸ごと書き換えて送り、知らない種類は読み飛ばすから
- **保存** — 追加した人と自分専用のタグは部屋の保存に入り、読み込むと戻る。コマなど1つの物の保存には入れない（`AssetOwnerList`・`ImageTagLockList`。仕組みは[保存と素材](../architecture/save-and-assets.md)）

## シナリオのリンク

- **ファイルの形** — 部屋の保存と同じzipに`scenario.json`（`domain/scenario-share/scenario-about`の`ScenarioAbout`。題名・作者・紹介文・人数・時間・システム・注意・利用の条件・表紙の画像・最初のシーン）を足したもの。前の版は`scenario.json`を読み飛ばし、部屋として開く。ほかの人が書いたファイルなので、`readScenarioAbout`が欄ごとに種類と長さを確かめ、合わない欄は空にする
- **人の情報を抜く** — `domain/scenario-share/without-people`の`roomWithoutPeople`と`chatWithoutPeople`が、書き出したXMLの文字から、持ち主・公開範囲で選んだ相手・手札の場所・発言・発言に付いたスタンプ・探索の途中経過・タブに残る立ち絵と閲覧者を取り除く。XMLとして読み直さないのは、読めなかったときに元のまま通ってしまう道を作らないため。画像は、取り除いたあとの文から集めるので、発言だけが使っていた画像も入らない（`SaveDataService.scenarioFilesAsync`）。`assetowner.xml`と`imagelock.xml`は入れない。同期の欄に人のIDや名前を足したら、`without-people`にも足す
- **リンク** — `#play?u=（zipのURL）&s=（バイト数）`（`domain/scenario-share/scenario-link`）。httpsだけを通し、手元の確認用に`localhost`のhttpも通す。GitHubのファイルのページのURLは`raw.githubusercontent.com`に直す。GitHubのReleasesはほかのサイトのページから読めないので、取りに行かずに断る
- **取ってくる** — `core/util/fetch-file`。Cookieとリファラーを付けず、100MB（`MAX_SCENARIO_BYTES`）を超えた時点でやめる。失敗は、断られた・消えた・返さない・大きすぎる、に分ける
- **始める** — `ScenarioAskService`が起動時に`#`を読み、`app.component`が扉（`features/scenario-share/scenario-door`）を遅延で読み込む。`ScenarioDoorService`は、読み手が押すまで通信しない。始めるときは、今の卓を`createWholeRoomArchiveAsync`でメモリに控え、役割をGMにし（`takeOwnRole`）、`FileArchiver.load`に「同意済み」で渡して、最初のシーンを出す。**前の卓に戻す**は控えを同じ道で読み込む。控えは保存しないので、ページを読み込み直すと戻せない。部屋の中ではGMだけが始められ、ふつうの読み込みと同じく、入れ替えるかを尋ねる
- **書き出しとリンク作り** — 「シナリオの部品」のパネルの**配る**（`features/scenario-pack/hand-round-view`）と`ScenarioExportService`。リンクを作るときは、配る先の人と同じ取り方で一度読み、読めたときだけリンクを出す。題名などの下書きは`axe.scenario.about`でこのブラウザに残す
- **一覧** — `ScenarioListService`が、パネル**シナリオを探す**を開いたときに`config.json`の`scenarios.url`（書かなければサイトの`scenarios/index.json`）を読む。形は`domain/scenario-share/scenario-list`。書き方のおかしい項目はその1件だけを飛ばす。表紙は一覧と同じOriginのものだけを出し、眺めただけでほかのサイトへ通信が行かないようにする。一覧の「開く」は置き場所と大きさを見せたうえでの同意なので、扉の1枚目を飛ばして取りに行く。取ってきたファイルのハッシュが項目の`sha256`と違えば、表紙にそう出す。項目は`scripts/scenario-list.mjs`が作り、一覧を変えるPRでは`.github/workflows/scenarios.yml`が全件を読んで確かめる

## 地図ファイルの取り込み

- **受け口** — 拡張子`.dd2vtt`・`.uvtt`・`.df2vtt`（`core/storage/map-file`の`isMapFileName`）のファイルは、`FileArchiver`がほかの読み方を試さずに`mapFileDropped$`で渡す。テーブル設定の「地図を読み込む」も同じ`load`を通る。受け手は`MapImportEventHandlerService`（`features/map-import`）で、盤面を変えられる席だけが使え、読む所とダイアログは初めて使うときに取りに行く
- **読み取り** — `readUvtt`（`domain/map-import/uvtt`）が、マス単位の壁（`line_of_sight`）・物の輪郭（`objects_line_of_sight`）・扉（`portals`）・光源（`lights`）と絵（base64）を取り出す。`map_origin`を引き、マス数が整数でない地図は絵と一緒に整数のマス数へ伸ばす。読めない物は飛ばして数える。色の8桁は、書き出すツールによって不透明度の位置が違うので、`ff`のある側を不透明度と読む（どちらでもなければ先頭）。`RGBA(…)`と小数で書くツールもある。絵の入っていないファイルも読み、床の空いたテーブルにする
- **壁のまとめ** — `joinedLines`（`domain/map-import/wall-lines`）が、同じ直線の上で触れるか重なる線を1本にする。許すずれは1マスの2%。円い壁の短い線は、向きが違うのでそのまま残る
- **テーブルを組む** — `UvttBuildService`（`application/tabletop/uvtt-build.service`）が、新しいテーブルと、固定した通れない地形（`passage`が`shut`）・扉・光源を作る。今のテーブルは変えず、切り替えもしない。取り消しの対象にもしない（マップ生成と同じく、テーブルごと消す）
- **絵のままの壁** — 厚み0.05マスの地形に、透明な画像（`assets/images/clear.png`）を貼る。画像の1枚もない地形はガラスとして描かれるので、見えなくするには画像が要る。厚みを0にしないのは、厚みのない板が、斜めに通るマスを丸ごと塞ぐため（[移動範囲](movement.md#移動範囲)）
- **絵の大きさ** — 2MBを超える絵は`shrinkFileToFit`で縮める。収まらなければ、テーブルを作らずに知らせる

## PDFの資料

- **受け口** — PDF（`core/storage/pdf-file`の`isPdfFile`）は、`FileArchiver`が`pdfDropped$`で渡す。`DocumentsEventHandlerService`（`features/documents`）が`DocumentsInboxService`に入れてパネルを開き、パネルが取り出す。パネル・読み取りの部品（`pdfjs-dist`）・文字の表は、どれも初めて使うときに取りに行く
- **部屋に送らない** — PDFは`ImageStorage`にも部屋の保存にも入れない。一覧としおりは席の設定でもなく、ブラウザごとの`DocumentStore`（`core/storage/document-store`、データベースは`axe-documents`）にだけ書く。一覧の`entries`とファイルの`files`を分け、ページをめくるたびに書くのは一覧の1件だけにする
- **ファイルのまま持つ** — ほかの置き場はバイトに読み出してから書くが、PDFは数百MBになりうるので`Blob`のまま書く。`Blob`を断るブラウザ（WebKitのプライベートウィンドウ）と空きの足りないブラウザでは、保存せずに、ページを閉じるまで読めるようにする（`DocumentsService.isUnkept`）
- **読み取り** — `openPdf`（`infrastructure/pdf/pdf-book`）が、ファイルを要る所だけ切り出して`pdfjs-dist`へ渡す（`FileStretches`）。解析はワーカーで行う。文字の表・書体・画像の読み取りは、ビルドのときに`node_modules`から`assets/pdf/`へ写した物を使い、外のサーバーには取りに行かない。`DocumentsService`は`PDF_OPENER`を通して開くので、specは代役を渡せる
- **描画** — 1ページだけを別のcanvasに描き、終わってから画面のcanvasへ写す（`DocumentReaderComponent`）。ページをめくったら、前のページの描画をやめ、そのページの絵を手放す
- **検索** — `placesOf`（`domain/documents/document-search`）が、空白を除き、NFKCと小文字にそろえて探す。日本語のPDFは1文字ずつ間を空けて置かれることがあるため。紙面の色は、文字の層にCSS Custom Highlight APIで付ける（`document-search-light`）
- **ページを見せる** — `DocumentsService.show`が、そのページを長辺2000pxで描いて画像にし、時間で閉じない`CutIn`を作って流す。同期されるのはこの2つだけで、同じページをもう一度見せるときは作った物を使う。盤面を変えられ、物を置ける席だけが使える

## ルームの取り込み（実験的）

- **ココフォリア ルームデータzip** — `__data.json`を持つzipをテーブルに落とすと、通常のzip展開を止めて取り込みへ回す（`core/storage/room-archive`、`core/storage/file-archiver`、`features/ccfolia-room-import`）
- **場面 = テーブル** — `scenes` 1件を`GameTable` 1枚へ（名前はシーン名、`order`順）。ココフォリアは場面を切り替えてもパネルとコマが残るため、パネルは全テーブルへ複製し、コマは1体ずつ生成する（Axeのコマはテーブル横断）。盤面サイズはコマ座標の基準を揃えるためルームの値で統一する
- **画像レイヤー** — ココフォリアの前景が盤面サイズちょうどの絵なので`imageIdentifier`（テーブル面）へ、背景は盤面外の壁紙なので`backgroundImageIdentifier`へ写す
- **写像** — `items`を床のみの`Terrain`（視界・光を遮らない）へ、`characters`を`ImportedCharacterFactory`経由の`GameCharacter`へ。`faces`はコマ画像ギャラリーに追加し、`secret` / `invisible`は`DisclosureMode.GameMaster`にする
- **座標** — 原点は盤面中央。パネルはマス単位、コマだけは1マス = 25のピクセル単位（`domain/tabletop/import/ccfolia-room-layout`）。盤外配置は意図的な用法なのでクランプしない
- **重なりパネル** — gravityが常時走るため、`z` 1段ぶんの厚み（`PANEL_THICKNESS`）を与えて物理的に積む。0厚だと支持面に落ちてzファイティングする
- **取りこぼしの明示** — BGM（仕様上zipに非同梱）・`decks` / `effects` / 非表示パネルは写さず、件数をチャットのシステムメッセージで報告

## アプリのファイルを手元に置く

- **働き手** — `src/sw.js`（service worker）。一度つながって開いたAxeを、つながっていないときも開けるようにする。どの版を配っているかを知らない作りなので、版を上げても中身が変わらず、service workerの入れ替え待ちが起きない
- **版を混ぜない** — 置き場（Cache Storage）は、`index.html`の最初のスクリプトの名前ごとに1つ（`axe-app:main-….js`）。どのページがどの版で開いたかを覚え、その版の置き場からだけ返す。1つ前の版までを残し、それより前は、新しい版の卓が出てから消す
- **先に確かめる物** — `index.html`・`assets/config.json`・`assets/i18n/`は、必ず置き場所に聞いてから使う。手元の物を先に出すと、版が上がった日に前の版で開き、同じ部屋に版の違う人が混ざるため。3秒返らないか、つながらないときだけ手元の物を使う
- **触らない物** — パスで決める（`isKept`）。アプリのファイルでない物（同じ置き場所にあるサーバーのAPI、ログインから戻るページ、Range付きの要求、別のサイト）は、そのままブラウザに任せる
- **はじめの1回** — service workerが入る前に読んだファイルは素通りしている。設定を読んで5秒たったら`OfflineAppService`が登録し、読み終えたファイルの一覧を渡して、まとめて置く
- **外す** — `config.json`の`app.offline`が`false`のときと、「このブラウザのデータをすべて消す」のとき、`forgetKeptApp`が登録と置き場を消す。開いているページは閉じるまで働き手を通るので、もう置かないように先に知らせる
- **開発とe2e** — `ng serve`では登録しない。e2eは、specが差し替える応答より先に答えてしまわないように`serviceWorkers: 'block'`で外し、`e2e/offline.spec.ts`だけが入れる
- **アプリとして入れる** — ブラウザの`beforeinstallprompt`は、アプリの起動より先に来ることがあるので、`index.html`が受けて`window.axeInstallPrompt`に置き、`InstallAppService`が引き取る
