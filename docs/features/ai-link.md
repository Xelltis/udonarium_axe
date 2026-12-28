# AI連携（MCP）

AIに部屋を読ませ、操作させる仕組み。AxeのタブはMCPの接続を待ち受けられないので、手元で動くブリッジ（`tools/axe-mcp`）がMCPを受け、WebSocketでタブへ中継する。
道具の中身はすべてAxe側にあり、ブリッジはダイスやシートの処理を持たない。

## 構成

```
AI（Claude Code・Claude Desktop・自作のエージェント）
   │ MCP（stdio、または127.0.0.1のStreamable HTTP）
ブリッジ（tools/axe-mcp、1ファイルのaxe-mcp.mjs）
   │ WebSocket（ws://127.0.0.1:47610/axe、JSON）
Axeのタブ（つないだ席の権限で実行する）
```

- **定義** — `core/agent`。道具の一覧（`agent-tools`の`AGENT_TOOLS`）、入力の形とその検査（`agent-schema`。JSON Schemaの一部だけを使い、ライブラリに頼らない）、やりとりの型（`agent-protocol`）、AIへの案内（`agent-guide`）。Angularに依存せず、ブリッジもエイリアス`@axe/*`で同じファイルを読む
- **操作の層** — `application/agent`。`AgentToolRunner`が入力の検査→許可の確認→実行→結果の順に道具を走らせ、書く道具の呼び出しを履歴に残す。`AgentViews`が部屋をAI向けの形（マス・シートの木・チャットの行）に写し、`AgentEventLog`が起きたことを溜める。MCPを知らないので、内蔵のAI GMやWebMCPは同じ層に別の出口を足して作る
- **道具の実装** — `features/agent-tools`。読む道具・チャットとダイス・コマとシート・GMの道具の4つのサービスと、それらを初めてのリンクで登録する`AgentToolsSetup`。音やカットインのサービスを呼ぶのでfeaturesに置く（`FEATURE_DEPENDENCIES`は`chat`と`media`）
- **接続とパネル** — `features/ai-link`。`AiLinkService`がブリッジとの接続（`core/agent`の`AgentBridgeClient`）・許可の範囲・通知を持ち、パネルを閉じても接続は続く。パネルは遅延読み込みで、初期バンドルに入らない
- **もう1つの出口** — `axe-mcp.mjs gm`は、MCPの代わりにブリッジ自身がClaude APIを呼んでGMをする（[AI GM](ai-gm.md)）。`hello`の`mode`が`gm`になる
- **案内** — MCPのプロンプト`run_session`と、同じ文のリソース`axe://guide/run-session`（プロンプトを開けないクライアント向け）、チャットの記法のリソース`axe://guide/chat-syntax`
- **ブリッジ** — `tools/axe-mcp`（npm workspaces）。`@modelcontextprotocol/sdk`の低水準の`Server`に定義をそのまま渡し、呼び出しをタブへ中継する。`npm run build:mcp`がesbuildで1ファイルに束ね、同梱したパッケージのLICENSEを末尾に付ける。リリースには`axe-mcp.mjs`として添付し、`dist/`（サイトへ配信する物）には入れない。`npm run build:mcpb`は、束ねたファイルをそのままClaude Desktopの拡張（MCP Bundle、`axe-mcp.mcpb`）に詰め、これもリリースに添付する。マニフェストは`tools/axe-mcp/src/mcpb-manifest.ts`の純関数が作り、拡張の設定画面の項目（`--port`・`AXE_MCP_ALLOW_ORIGINS`・`AXE_MCP_FILES_DIR`）は、空のままならブリッジの既定と同じに動く初めの値を持つ。ただしファイルのフォルダだけは、空のままだと選んでいないものとして扱い、ファイルを読み書きしない

## つなぐときの取り決め

- ブリッジが`hello`（`protocol`・道具の定義の指紋`tools`・自分の版・`mode`）を送り、タブが`welcome`（同じ2つと席）で答える。`protocol`か`tools`が食い違えば、どちらの側も相手を断る（`refuse`の`protocol`、close 4002）。指紋は`agentToolsDigest()`で、定義を1文字変えても変わるので、版の番号の上げ忘れで食い違う定義のまま道具を走らせることがない。読めない挨拶も断る
- つなげるタブは1つ。2つ目は`refuse`の`busy`（close 4001）。20秒ごとのpingに答えないタブは切る
- 呼び出しは`call`（id・道具・引数）と`result`（idと値、または`code`と`message`）の対。AIが呼び出しを取り消すとブリッジが`cancel`を送り、タブは道具に渡した`AbortSignal`で止める。待つだけの道具（定義の`waits`。`wait_for_events`と`wait_for_turn`）は頼まれた秒数に10秒を足して、ほかは30秒で諦める
- ブリッジは`127.0.0.1`だけで待ち、`Host`が`127.0.0.1`か`localhost`でない接続と、`Origin`が許可の一覧（`AGENT_TRUSTED_ORIGINS`と`--allow-origin`・`AXE_MCP_ALLOW_ORIGINS`）にないタブを断る。HTTPでMCPを受けるときも同じく確かめ、`AXE_MCP_TOKEN`があればBearerを求める。HTTPのMCPだけは、`--allow-host`か`AXE_MCP_ALLOW_HOSTS`で名前を足すと、その`Host`でも受ける（Tailscale serveのような中継が渡す名前。`loopback`の`hostNameOf`で読む）。足せるのは`--http`と`AXE_MCP_TOKEN`があるときだけで、待ち受けは`127.0.0.1`のまま。名前を書き換えて届くページは合言葉を持たないので、DNSリバインディングの守りは保つ。ポートが使われていれば落ちずに、その理由を道具の答えにする。タブがつながっていないときの呼び出しは、8秒までタブを待ってから断る（［つなぐ］を押したタブは3秒ごとにブリッジを探すので、AIが起動直後に呼んでも間に合う）
- stdioのブリッジは標準入力が閉じたら止まる。SDKの`StdioServerTransport`は入力の終わりを見ないので、AIのアプリが閉じずに終わると、タブを待つWebSocketのサーバーが残ってポートを塞ぐため

## 許可

- パネルで選ぶ範囲（`read`・`write`。localStorageの`axe.ai-link`に番号と一緒に覚える。AI GMに`write`を貸している間は、貸す前の範囲も`lentFrom`に覚える）と席の役割で決める（`refusalOf`）。見学は常に`read`で、部屋が見学者のリアクションを許していても、見学の席のAIはスタンプを付けない。`access`が`write`の道具は`write`の範囲で見学でない席、`gm`の道具はさらにGMの席でだけ走る。断ったときは`not_allowed`と理由を返し、道具は走らせない
- GMが部屋設定でPLを絞っているときは、PLの席の道具も画面と同じ問い（`RolePermissionService`の`canHandle`・`canEditBoard`・`canMake`・`canSpeakAs`）で断る。コマの道具は`AgentPieceTools.pieceToChange`、汎用の道具は種類ごとの`changeable`・`allowKind`・`allowMaking`、持ち主の欄は`DisclosureService.canSetOwnerTo`で聞き、手番を渡す`advance_turn`の`to_piece`は`TurnOrderService.mayTakeTurnFor`で断る。断る文にはコマの名前を見せる名前（`PieceNameService.shown`）でだけ書く。部屋設定の4つの欄は、AIの`config`の種類にも画面と同じ`ROOM_SETTINGS`から出し、GMの席でだけ書ける（`players_own_pieces_only`・`board_by_game_master`・`players_make_nothing`・`guests_react`）。`get_piece`の`may_change`は、コマの道具と同じ`canHandle`で答える
- 読む道具はその席の画面と同じものだけを返す。コマは`VisionService.isTokenVisible`、名前は`PieceNameService.shown`、シートは`DisclosureService.canView`、秘話は`ChatMessage.isShownInChat`で絞り、他人のシークレットダイスは開示まで本文を`null`にする
- ページを開き直したら自動ではつながない。［つなぐ］を押したあとは、ブリッジが見つからなければ3秒ごとに探し続ける（AIをあとから起動しても、起動し直してもつながる）

## 誰がしたか分かる形

- 席がつながった・終えた・範囲を変えた・切れたときは、システム通知の`room`の種類で全員向けの行を出す（`feature.aiLink.notice.*`）
- AIが送った行は`ChatMessage.via`が`ai`になり、全員の画面で名前の横に印（`smart_toy`）が出る。`ChatMessageService.asAiWords`の中で送った行に付く（`asMastersWords`と同じ数え方）。初期値を持たないSyncVarなので、ほかの行と古い版の行は空で読み、保存にも書かれない
- 書く道具の呼び出しは、つないだ席のパネルの履歴（新しい順に100件。その画面だけ）に残る。書く道具かどうかは席の許可と同じ`isReadOnlyTool`で決めるので、部屋のファイルとスナップショットの保存も残る。断った呼び出しも残す。渡されたファイルは中身を文字にせず、名前と大きさだけを書く

## AIが動いている間の表示

- タブに見えるのは道具の呼び出しだけで、AIが考えている間は見えない。`AgentActivity`（`application/agent`）は、呼び出しを受けてから、最後の呼び出しが戻って15秒（`AGENT_AT_WORK_MS`）までを動いているとする。待つだけの道具を呼んでいる間は待っているとし、待つ道具が戻ってからの15秒は動いているとする（戻ったらAIが応えるため）。待つ道具を呼び直したら、その15秒は打ち切る。呼び出しは`AgentToolRunner.run`の1か所で数える
- `wait_for_turn`はブリッジが答えてタブに届かず、`gm`のブリッジには待つ道具がないので、AI GMが動いている間はブリッジの`gm.status`の`run`で決める（`thinking`は動いている、`waiting`は待っている）。番が終わったら、最後に使った道具の名前を忘れ、15秒の続きも打ち切る（`AgentActivity.backToWaiting`）
- AI連携のパネルは上の欄に1行で「動いています（道具の名前）」か「待っています」を出す。AI GMが動いていて**GMを任せる**のタブを開いている間は、AI GMのパネルの表示に任せて出さない
- 動いている間のうち、書く道具（`access`が`read`でなく、席が許した呼び出し）を呼んでいる間と、それが戻ってから15秒までは、チャットの入力中の合図を送る。合図は入力欄と同じ`callWritingAMessage`で、1秒ごとに送る。受け手が入力中の印を残す2秒（`WRITING_MARK_HOLD_MS`）の半分（`WRITING_NOTICE_KEEP_MS`）で、どちらも`application/chat/writing-notice`に置く。話者とタブと秘話の相手は、AIが`send_chat`か`roll_dice`で最後に話したもの（`AgentActivity.voice`）で、まだ話していなければ`send_chat`の既定のタブと席。その席がもう話者にできないコマ（`canSpeakAs`）なら席に戻す。秘話のあとは、合図を秘話の相手の席にだけ送り、その席がもういなければ誰にも送らない。相手の決め方は入力欄と同じ`writingNoticePeerOf`の1か所に置く。入力欄と同じく、その役割で話せないタブには送らない（見学の席の書く道具は断られるので、見学では送らない）。パネルの設定（`axe.ai-link`の`typing`、初めはオン）で切れる

## 道具

`AGENT_TOOLS`の50個。名前は英語のsnake_case、説明は英語（AIが読む）。マスは`col`・`row`を1から数え、東と南へ増える（`moveGridOf`の格子。まとめマスとヘクスもその格子の列と行）。コマは識別子か、その席に見える名前で指す（2つ以上に当たれば候補のidを並べて断る）。

- **読む** — `get_room`・`list_pieces`・`get_piece`（シートの木とチャットパレットと絵の一覧。絵は名前と、卓に出している番号を1から数えて返す。`AgentViews.pictures`）・`get_turn_order`・`read_chat`・`list_assets`・`read_scenario_text`・`wait_for_events`。画像は、一覧でも、idや名前で絵を選ぶ欄でも、`pickableImages`（`domain/media/pickable-images`）が返すものから選ぶ。画像の`ImageTag`はタグや秘匿を付けたときに初めてできるので、足したばかりの画像には無い。`ImageTag.searchImages`で探すと見落とす。シナリオテキストはどのピアにも届き、画面だけがGMに限っているので、`list_assets`のシナリオテキストと`read_scenario_text`もGMの席でだけ答える。`check_chat`は、送る前の行（`palette`ならチャットパレットの行）を、入力欄と同じ`ChatLintService.watch`で確かめる。指摘（位置・重さ・`code`・席の言語の文）と、参照が何に埋まるかを返し、何も送らない。話者とタブは`send_chat`と同じ関数（`speakerOf`・`spokenIn`）で確かめるので、断る理由も同じになる
- **チャットとダイス** — `send_chat`は入力欄と同じ`ChatSendService.send`を通るので、チャットの特殊記法がそのまま効く。ダイスの式なら`diceRolled$`で行ごとの答えを3秒まで待って一緒に返し、間に合わなければ振り直さないよう添え書きを付ける（遅れた答えは`wait_for_events`に届く）。コマとして話す行はそのコマのシートを参照し、リソースも変えるので、`as`に渡せるのは席がシートを開けるコマだけ。`to`にコマの名前を渡すと、そのコマのオーナーの席への秘話になり、ほかの席がオーナーでないコマは断る。手番のコマンドに本文を続けた行は断る（本文は手番が動いたあとに非同期で送られ、AIの印が付かないため）。`roll_dice`は、ダイスボットが振れない式なら送る前に断る。シークレットは、ダイスボットがすでにシークレットと読む式でなければ頭に`S`を付ける
- **コマとシート** — `move_piece`は`PieceStepService.step`（ドラッグと同じ着地）。`change_resource`は`:HP-5`のような行をそのコマとして送り、値が変わるのを待って前と後を返す（`ResourceEditProcessor`の記録と秘匿にそのまま乗る）。`set_piece_picture`は、コマが卓に出す絵を番号（`@2`と同じく1から）か絵の名前（`@笑顔`と同じ`findImageIdentifierByName`）で選び、`GameCharacter.showPicture`で切り替える。シートの絵の一覧やホットバーと同じく、チャットには何も出さない（`:ICON=1`はリソースの変更としてチャットに残る）。`folder`を渡したときは絵を選ばず、`usePortraitFolder`で立ち絵のフォルダを替える。`set_piece_effects`は、コマの絵の画像効果を状態のid（`preset`）か効果のコード（`effects`）で入れ替え、空のコードで全部外す。名前（`name`）を渡すと、チャットの`《見た目:名前》`と同じ`pictureEffectAskedInRoom`で読み、付け方も同じ`pictureEffectsChangedBy`で決める（種類の名前と`系統:なし`はその系統だけを変える）。見た目のない状態異常の名前と、どれにも当たらない名前は断る。3つのうち1つだけを受け、0個か2つ以上なら断る。付けられるかは画面と同じ`PictureEffectService.mayChange`で決め、部位と付けられないコマは断る。コードは`readPictureEffectCode`で語ごとに読み、読めない語か同じ系統の2つ目があれば、どの効果も付けずに断る。名前がコードのときも同じに断る。`get_piece`は`AgentViews.pictureEffects`で、手で付けた効果（`picture_effects`）と、状態異常の見た目を重ねて違うときの見えている効果（`picture_effects_shown`）を返す。状態異常の一覧（`status-ailment-catalog`）は行の`look`に効果のコードを書け（読めないコードは断る）、見た目を絵に出すかを`shows_looks`で読み書きする。書けるのはGMの席だけ（`StatusAilmentService.setShowsLooksOnPictures`）。シートの値を読み書きする道具（`change_resource`・`set_sheet_value`・`set_piece_picture`）は、その席がシートを開けるコマ（`AgentViews.sheetOpen`）にだけ効き、`add_buff`・`remove_buff`は、バフを隠したコマにはGMの席でだけ効く。`advance_turn`の`next_round`は`TurnOrderService.advanceRound({ ask: false })`で、未行動のコマがいても確認を出さずに進める（画面の前に人がいないため）。`set_turn_order`はインベントリの並び順の最初の項目を、インベントリの欄と同じ`writeElementField`で書いて、渡した順に並べる。使える席は`advance_turn`と同じで、行動順を動かせる見学でない席（`TurnOrderService.canTakeTurns`）。書くのはその席がシートを開けるコマ（インベントリが欄を見せるコマ）だけで、開けないコマを渡すと何も書かずに断る。渡したコマの今の値が、入れ替えるだけで渡した順になり、どれも渡さなかったコマの値より前に来るときは、値を入れ替える。そうでないときは、渡さなかったコマの数値の先へ続けて、1ずつ違う整数を書く（`turnSortValuesFor`）。渡さなかったコマのうち数えるのは、その席に見えてシートを開けるコマの値だけで、渡したとおりに並んだかも見えるコマの並びで決める。見えないコマや開けないシートの値は、書く数にも答えにも出さない。渡さなかったコマは値を変えず、渡したコマのあとに続く。並び順の項目がない部屋では断る。陣営ごとの部屋では陣営の順は変えず、陣営の中だけが渡した順になる
- **演出と卓の道具** — 画面と同じ決まりで、見学でない席が書くことも許すときに使える（`access: 'write'`）。GMの席だけの道具は、画面でもGMだけのシーンの適用（`apply_scene`）とシナリオテキスト（`send_scenario_text`）の2つ。登場キャラクターを持つシーンでは、`apply_scene`が登場するコマの名前も返す。エフェクトはその席に見せるもの（`EffectLibraryService.shownPresets`）からだけ選ぶので、GMだけのエフェクトはGMの席からだけ撃てる。画像の一覧はその席の見え方（`ImageTagLockService.sight`）で絞り、他人がロックしたタグの画像は出さない。`fire_effect`はエフェクトの対象数の上限（`targetLimit`）までのコマに撃ち、残りを`not_hit`で返す。マス撃ちは`EffectCastService.fireAt`（コマのいない的）。`switch_table`はGMの切り替えと同じく卓のBGMとカットインも出す。`place_range`の`facing`は北から時計回りの角度で、射程の`rotate`は`facing - 90`（`rotate`の0は東向き）

- **汎用の道具** — `describe_kinds`・`list_objects`・`get_object`・`create_object`・`change_object`・`remove_object`・`act_on_object`は、種類ごとの定義（`AgentKind`、`features/agent-tools/kinds`）を通して物に届く。定義は、項目の形と書ける席（`write`は見学でない席、`gm`はGMの席）、その席に見せる物の一覧、作る・消す・手続きを持ち、画面と同じサービスを呼ぶ。見せない中身は読み取りで欄ごと省き、持ち主や公開の範囲のような物ごとの決まりは`refuse`で断る。書く前に読み込みの要る種類は`ready`で待つ（カットインの縦横比を絵そのものの大きさで保つため、絵を測り終えてから書く）。待ったあとは物を探し直して書き、その間に呼び出しがあきらめられていたら何も書かない。待つものがなければ、その場で書いて答える。欄は送られた順ではなく、種類の定義に並べた順に書く（カットインは絵と動画を大きさより前に並べ、新しい絵の比率で大きさを決める）。同期する種類はすべて`AGENT_KIND_COVERAGE`に載せ、汎用の道具で届くか、専用の道具で届くか、届かない理由を書く。ソースの`@SyncObject`を読むspecが、載っていない種類で落ちる。物を1つ名指さずに種類の物をまとめて扱う手続きは`wideActions`に置き、`describe_kinds`で`whole_kind`の印を付け、`act_on_object`ではidを断る。マップマスクの`tile`は範囲を1枚N×Nマスのマスクで敷き詰める。1枚ずつ卓の右クリックの「マップマスクを作成」と同じ`TabletopActionService.createGameTableMask`で作り、名前には同じ名前のマスクの番号の続きを付ける。1回に400枚まで（`MAX_TILED_MASKS`）。`clear`は範囲に掛かるマスクを消し、名前の前方一致でも絞れる。マスクの矩形はヘクスのマスに沿わないので、どちらもヘクスの卓では断る
- **キャラクター置き場とシーンの登場キャラクター** — 置き場は`white-board`の種類で、`create_object`に`place`（`bench` / `stage`）を渡して作る。控えの入るコマは`takes`、見える人は`seen_by`（書けるのはGMの席だけ）で変える。コマは`enter_scene`と`leave_scene`で登場させ、控えに戻す。置き場のあるテーブルでは、`list_pieces`と`get_piece`がコマごとに`in_scene`を返す。シーンの種類は`characters`（登場するコマ）を読め、`take_characters`でいま登場中のコマと配置を書き、`drop_characters`で外す。`keeps_characters`は離れるときに配置を覚えるかどうかである
- **音楽** — `list_music`と`play_music`（`AgentMusicTools`）。雰囲気の語は、曲名・タグ・曲を含むプレイリストの名前に当て、GMの席ではBGMを持つシーンの名前とフォルダにも当てる（`chooseMusic`、`domain/media/music-choice`）。曲に雰囲気の欄は持たない
- **ファイル** — ファイルを読み書きする道具は、定義の`localFile`に引数と向きを持つ。ブリッジがタブを呼ぶのは`TabLink.call`の1か所で、そこで読む道具にはパスのファイルを`file`（base64）として渡し、書く道具の答えの`file`をパスに書く（`withLocalFiles`）。読み書きは`--files-dir`のフォルダの中だけで、外へ出るリンクと上書きは断る。フォルダを選んでいないとき、ディスクの一番上やホームフォルダそのものを渡されたときは、どのパスも理由をつけて断る（`not_allowed`）。この判断は`LocalFiles`の1か所に置く。ファイルシステムの失敗はすべて`LocalFiles`の中で道具の失敗に直す。書く間に同じパスにファイルができたときはパスの誤り（`invalid_input`）、権限やディスクの空きなどほかの失敗は`failed`で、理由をつけてAIに返す。画像・音・モデルの取り込みは`FileArchiver.loadAssets`で、落としたときと同じ上限と検査を通り、部屋のデータは開かない。部屋の読み込みでは、席の画面に処理を止めない形の確認（`ConfirmService.ask`の`signal`）を出す。はいのときだけ、`RoomFilesService.loadAgreed`か`RoomSnapshotService.restore`の`agreed`で、もう一度は尋ねずに読み込む
- **マップの生成** — `generate_map`は生成パネルと同じ`MapGenerationService`で作る。設定から計画を作る関数（`application/tabletop/map-generation/map-settings`）もパネルと共通なので、同じ設定なら同じマップになる。[戦場](map-generator.md#戦場)では、`atmosphere`で組み合わせを、`amounts`でその量から変えたい所だけを渡す。種類・季節・町の様式・量の選択肢は、道具の定義（`core/agent/agent-tools`）とドメインの一覧が同じかをspecで確かめる。`replace_previous`で片付けるのはAIが前に作ったマップだけで、パネルのマップには触らない。AIが作るマップは1度に1つで、作っている間に来た`generate_map`は何も作らずに断る。前のマップを片付けるのは新しいマップができたときだけで、作れなかったときは失敗のしかたによらず前のマップを覚えたままにする（`AgentMapTools`）。片付けはパネルと同じ`MapGenerationService.replace`で、全員が前のマップを見ていたら`switch_to`がfalseでも新しいマップへ移し、答えの`switched`をtrueにする
- **カードと手札** — 手札の一覧と操作の可否は、人の画面と同じ`CardHandsService`に置く。カードの種類は卓のカードと、`holders()`が席に並べる手札のカードを一覧にする。GMが伏せたコマや席から見えないコマの手札は並べず、名前を隠したコマの手札は隠した名前で並べる。カードの名前と表は`CardGameService.showsFront`で絞るので、GMの席でなければ他人の伏せた札の表を渡さない。表を見せない札のidは`AgentCardKinds.cardIdOf`の1か所で作り、札そのもののidは渡さない。札が動く・返る・手札や山札に出入りするたびに作り直すので、山札を切って配られた札を、前に見た札と結びつけられない。手札のカードを出す・渡す・公開する・伏せる手続きは、その席が操作できる手札（`canHoldFor`）のカードにだけ効く。ほかの手札から引くときの入れ先も、操作できる手札に限る。GMの席は`give`で、どの手札からどの手札へもカードを移せる（`CardHandsService.move`）。手札をまとめて扱う手続き（`reveal_hand`など）は`wideActions`に置く。手札の並べ替え（`arrange_hand`）は、帯のドラッグと同じ`CardHandsService.arrange`を通り、操作できる手札だけを並べ替える。退室した人と消えたキャラクターの手札の引き継ぎ（`hand_over`）はGMの席だけの手続きで、`CardHandsService.handOverAbsentHand`を通る。`get_room`の`hands`は`AgentCardKinds.hands()`が作り、どの手札もカードを持たず、どのキャラクターも手札を持たないときは省く。`absent_hands`は`AgentCardKinds.absentHands()`が作り、GMの席にだけ、引き継げる手札があるときに出す。手札ごとのカードは`hands`と同じ形で並べ、カードの種類の一覧も`CardHandsService.handsReached()`を読むので、GMの席はその札を1枚ずつ`draw`・`give`で動かせる。
- **ジングル** — ジュークボックスの種類の`play_jingle`と`skip_jingle`は、画面と同じ`JukeboxPlaybackService.playJingle`と`skipJingle`を呼ぶ。ジングルにできる曲かどうかは`AudioTag.isMusic`で決め、効果音と環境音を断る。`list_music`とジュークボックスの`jingle`は鳴っているジングルと戻る曲を返す。
- **敷き絵** — `floor-picture`の種類は、位置を中心の点（`middle`。テーブルの北西の角から東へ`x`、南へ`y`のマス数）で、大きさを`size`で書き、どちらも小数を受け、ヘクスの卓でも使える。中心が盤を描く形の外（`isOnBoardShape`。ヘクスの卓では外周の外）にある点は断る。`size`に片方の辺だけを渡すと、もう片方は画像の縦横比で決める（`floorPictureSizeKeptInProportion`）。作るのは画面と同じ`FloorPictureService.lay`で、書ける席かは`FloorPictureService.canEdit`に`refuse`と作る前に聞く。伏せた物を含めて64枚を越える作成は`hasRoomForFloorPicture`で断る。一覧は、テーブルが敷く物（`TabletopService.floorPictures`。64枚を超えたテーブルでは手前の64枚）のうち、その席に`TablePiecesService.isShown`が見せる物を後ろから並べるので、伏せた物とGMでない席で全体が霧の下の物は出ない。作るときと片方の辺だけを書くときは、画像の大きさを`ready`で読み終えてから書く。作る物の画像は作るときの`options`にあるので、`ready`は作る物の`options`も受け取る
- **ダンジョン探索** — `begin_dungeon`は、探索のパネルと同じ`AdventureBeginService.begin`で探索を始める（`AgentDungeonTools`）。区域・階・難しさ・版・12の職ごとの冒険者の数とレベル・連れていくキャラクター・種・部屋数・罠の数・宝の多さ・見せる速さを選べ、`RunOptions`の残りの項目（暑さ寒さ・標高・敵の見た目・魔法の品の市場と、不意打ちや病のように入れるか切るかで選ぶもの）も引数で渡せる。省いた物はパネルの最初の値にする。冒険者の数を1つも書かなければ、連れていくキャラクターがいないときはパネルの最初のパーティ（戦士・僧侶・盗賊・魔術師を1人ずつ）で、いるときは連れていくキャラクターだけで始める。連れていけるのはパネルと同じ`OwnHeroesService`の一覧にあるキャラクターで、シートからHPを読めないキャラクターは断る。始められるのは探索を率いられる席だけ（`AdventureRunService.barred`）で、部屋が探索中なら断る。一度に始めるのは1つで、探索の処理は道具が初めて呼ばれたときに読む。`core/agent`は`domain`を読めないので、区域・難しさ・版などの選択肢は定義に文字で書き、`domain`の定数と同じであることと、`RunOptions`のどの項目にも引数があることをspecで確かめる。答えは卓・区域・階・種・版・難しさと、その席に見える冒険者の名前（`AgentViews.nameOf`）
- **整形した文** — 整形の記法をAIに伝える文は`agent-kind`の`FORMATTING_MARKS`の1か所に置き、カード・マップマスク・共有メモの整形の欄と、キャラクターの`format_sheet_item`の説明に付ける。シートの長文が整形かどうかは、`get_piece`のシートの項目の`formatted`で返す。シートの項目を名前で探すのは`AgentViews.sheetItemNamed`の1か所で、`set_sheet_value`・`create_piece`・`format_sheet_item`が使う。

## 起きたこと

`AgentEventLog`はリンクを始めた時点から500件まで溜め、`wait_for_events`は前回の`cursor`より後を返す（何もなければ頼まれた秒数まで待つ）。`cursor`は記録を始めたときの印と番号の組（`印.番号`）で、ページを開き直す前の`cursor`は、今の記録の初めからとして読む。`tabs`を渡すと、そのタブのチャットの行だけを返し（ほかの種類の出来事はタブによらず返す）、ほかのタブの行しか来ない間は返らずに待つ。返す`cursor`は、返さなかった行も越えて進む。`tabs`はAIが読む量を絞る呼び出しごとの指定で、聞くタブ（[AI GM](ai-gm.md)の`tabsRead`）で絞ったあとに掛かり、渡してよい範囲は広げない。

- チャットの行（`messageAdded$`。その席が読める行だけ）
- 手番とラウンド（`TurnOrderService.progress`の変化。その席から見えないコマの手番は、コマを伏せて伝える）、見ている卓の切り替え
- コマの出入りと移動。コマの変化から600ミリ秒止まってから1回だけ、止まったマスで伝える（ドラッグの途中を流さない）
- 席の出入り。席は人ごとに数え、席の人の`userId`（ない人はカーソル）で見分ける。ページを開き直した席が前のカーソルを片付ける前に新しいカーソルで来ても、出入りとは伝えない。席が部屋にいるとは、このタブがその人のカーソルを持っていることをいう。このタブは、サーバー版では参加者の一覧から外れたカーソルを、P2P版ではこのタブとの直接のつながりが切れたカーソルを、30秒戻らなければ手放す（`PeerCursor`の切断の待ち）。P2P版でほかの人を経由してしか届かない席は、手放してから、カーソルが同期で戻るまでいないと数える
- 遊ぶ席（GMとPL）の回線（`seat_link_trouble`・`seat_link_back`。`SeatLinkWatch`）。出入りと同じ判定から読み、部屋を出たまま60秒戻らない席は理由`away`、10分の間に4回出て戻った席は理由`unstable`で伝える。`unstable`は最後に戻ってから10分出ずにいるまで繰り返さず、`away`は戻ったと伝えるまで繰り返さない。どちらかを伝えた席が戻って30秒出なければ`seat_link_back`を伝える。自分の席と見学の席は数えず、自分の席が別の部屋へ移ったら前の部屋の席は数えない。席が自分から出たのか回線が切れたのかは、P2P版でもサーバー版でも出たという知らせしか届かないので区別しない。この席の回線が切れている間（部屋のサーバーへのつなぎ直しとその失敗、ネットワークの閉じ、ブラウザのオフライン。`ownLinkDownBy`）は、ほかの席が見えなくなっても数えず、戻ったら見えている席から数え直す。タイマーは記録している間だけ、部屋を出ている席と戻って間もない席にだけ持つ
- この席の役割の変化（`seat_role_changed`。新しい役割と前の役割）。席が部屋に入ったときの役割は変化として伝えず、部屋の外では伝えない（自分のカーソルのピアIDが指す部屋で見分ける）

## テスト

- 定義・やりとり・タブの側の接続は`core/agent`の単体テスト、操作の層と道具は`application/agent`・`features/agent-tools`の単体テスト
- ブリッジは`npm run test:mcp`（`tools/axe-mcp/vitest.config.mts`。Nodeで本物のWebSocketとSDKのクライアントを使う）。CIは`Test (MCP bridge)`のジョブで型検査・テスト・ビルドを回す
