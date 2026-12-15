# 通話

部屋の人と声で話す通話（`features/voice`）。GMとPLは話して聞け、見学は聞くだけ。SkyWay版の部屋では声がSkyWayの部屋を通り、部屋のサーバーの部屋では部屋のサーバーが取り次ぐSFUを通る。部屋のサーバーの部屋では、話した声を部屋のサーバーが文字にしてチャットのタブに書く文字起こしもある。実験的な機能で、ビルドで入れるかを選び、通常配布のパッケージには入れない。利用者向けの説明は[website/manual/voice-call.md](../../website/manual/voice-call.md)にある。

## ビルドで入れる

- **入れるかの印** — `AXE_EXPERIMENTAL_VOICE`（型は`src/build-flags.d.ts`）。`angular.json`の`voice`構成が`define`で`true`にし、ほかの構成では偽になり、偽のビルドからは通話のコードを読む枝ごと除かれる。`npm run build:experimental`（`production,voice`）と`npm run start:voice`は通話を入れ、`ng test`も`development,voice`で通話を入れて回す
- **入っているかを確かめる** — `scripts/check-experimental-voice.mjs`が`dist/`を読み、通話だけが持つ語（`VOICE_MARKS`。SkyWayのmetadata、部屋のサーバーの通話の経路、workletの名前、`partytracks`、画面の部品のセレクタ）を探す。`npm run build`は`absent`で回し、1つでもあれば落ちる。`build:experimental`は`present`で回し、1つもなければ落ちる。zipは`axe_{版}_experimental-voice.zip`（`scripts/zip-dist.mjs`）
- **入り口** — `AppComponent`は`AXE_EXPERIMENTAL_VOICE`のときだけ`features/voice/voice-entry`を動的importする。`startVoiceCall`が通話の文言を足し、`VoiceCallService`に回線の開き方（`Network.openVoice`）を渡し、押して話すキー・部屋のイベント・文字起こしのサービスを起こし、画面の枠に部品を入れて、右上の札（`VoiceBadgeComponent`）を返す。初期バンドルには入らない
- **画面の枠** — どのビルドにもある画面は、`VoiceSlotsService`（`application/voice`）の枠を読んで通話の部品を描く。枠は接続パネルの行の印（`seatMark`）、卓のコマの足元の輪（`tableRings`）、チャット欄の声の札（`chatVoice`）、チャットのタブの印（`chatTabMark`）、リプレイの再生の音（`replaySound`）、動画の声（`replayVideoVoices`）、書き出しの声（`replayArchiveVoices`）の7つ。通話のないビルドでは枠が空のままで、何も描かず通話のコードも持たない
- **どのビルドにもある欄** — `PeerCursor`の通話の欄と`GameCharacter.voiceEffect`は、通話のないビルドにもある。ほかの席が書いた値を受け渡し、声を結びつけたキャラを保存しても結びつけが残る

## 席と回線

- **席の欄** — 席は自分の`PeerCursor`だけに書く。`voice`は通話での位置（`''`・`listen`・`on`・`off`。`domain/voice/voice-seat`）、`voiceTrack`はほかの席が声を取り込む先（SkyWayではpublicationのid、部屋のサーバーでは`セッション/名前`）、`voiceSpeakAs`は文字起こしの名前、`voiceCharacter`はチャット欄で話しているキャラの識別子。ほかの席は`voice`と`voiceTrack`を読んで声を取り込む。一覧と札は`VoiceRosterService`が席から読む
- **役割** — GMとPLは話せ、見学は`listen`で聞くだけ（`mayVoiceSpeak`）。入るときの位置は`voiceSeatOnJoining`、通話中に役割が変わったときの位置は`voiceSeatOnRole`が決める。見学になると`listen`、見学から上がると`off`になる
- **回線** — `VoiceTransport`（`core/voice/voice-transport`）は自分のトラックを受け取り、ほかの席の声を返す。誰が話してよいかは決めない
- **SkyWay** — `SkyWayVoiceTransport`（`core/network/skyway/skyway-voice`）。部屋のチャネルにmetadata`udonarium-voice`で自分の声をpublishし、publicationのidを`voiceTrack`に書く。取り込む側はそのpublicationをsubscribeする。席に書かれたpublicationが部屋に見つかるまで15秒待つ
- **部屋のサーバー** — `ServerVoiceTransport`（`core/network/server/server-voice`）。`partytracks`のクライアントで、部屋のサーバーの`/v1/rooms/:roomKey/voice`（`VOICE_PATH`）にpushとpullを頼み、部屋のサーバーが席を確かめてからSFUへ取り次ぐ。ICEサーバーは開くときに`generate-ice-servers`で聞く。通話のトークン（`VoiceToken`。15分で切れる）はwelcomeとasset-tokenで届き、通話の経路への要求に`Authorization: Bearer`で付ける。SFUのセッションが作り直されたときは、`onRenewed`で席の`voiceTrack`を書き直し、声を取り込み直す
- **開けないとき** — `ServerConnection.openVoice`は、部屋に入ってwelcomeを受け、部屋のサーバーが通話を運ぶあいだだけ開き、それ以外は`null`を返す。`VoiceCallService.join`は`null`を受けると入らずに`unavailable`（「この部屋では通話を使えません。」）を出す。開く途中で失敗したときは`transport`（「声をつなげませんでした。」）

## 通話の動き

`VoiceCallService`（`application/voice/voice-call.service`）が、入る・抜ける、マイクと声の出し方、ほかの席の音量、話している人を持つ。

- **段階** — `out`・`joining`・`in`。入るとマイクを開き、話せる席はマイクをオンで、マイクを開けなかった席はオフで入る。マイクを開けなかった理由（許可がない、見つからない、ほかのアプリが使っている）はパネルの上に出す
- **時を刻む** — `startVoiceTicking`（`core/voice/voice-ticker`）が50ms（`TICK_MS`）ごとに呼ぶ。Workerで刻むので、見えないページで時計が1秒に抑えられても声の出だしが切れない。Workerを作れないときはページで刻む
- **声を送るとき** — マイクがオンで、話し方が「声を検出して送る」（`detect`）なら自分のレベルが感度（`threshold`）を超えるあいだ、「押している間だけ」（`push`）ならキーかボタンを押しているあいだ。送る側のトラックを入れたり切ったりし、マイクのトラックは入れたままレベルを読む。レベルは効果をかける前の声から読む
- **話している人** — 各画面がそれぞれの音から決め、送らない。ほかの席の声はレベルが12を超えたら話しているとし、300ms残す。印はパネルの顔、右上の札の顔、接続パネルの行のマイクの印（`VoiceSeatMarkComponent`）、卓のコマの足元の輪（`VoiceTableRingsComponent`）に出す。輪を出すのは、話している席の`voiceCharacter`のコマで、卓に出ていて自分から見えるもの
- **聞く** — `VoiceMixer`（`core/voice/voice-mixer`）が、ほかの席の声を一人ずつの音量で1つのバスに流し、ヘッドホンのボタンでバスごと消す。ChromeはWebRTCのストリームを要素が再生しているときだけWeb Audioへ渡すので、声ごとに消音のaudio要素でも再生する。レベルは音量の前で読むので、音量を下げた人も話している印は出る
- **通話に戻る** — 入った部屋をsessionStorage（`udonarium-axe.voice-call-room`、`core/storage/voice-call-room`）に書き、抜けたら消す。読み込み直して同じ部屋に戻ったときは自分では入らず、札を「通話に戻る」にする（`returnable`）。ブラウザは押したあとでないとページに音を出させないため
- **押して話すキー** — `VoicePushKeyEventHandlerService`（`features/voice`）。文字を書く欄にいるあいだ、Ctrl・Alt・Metaと一緒のとき、ホワイトボードの編集が前にあるあいだのVでは送らない

## 設定

`VoiceSettingsService`がこのブラウザのlocalStorage（`axe.voice-call`）に、部屋をまたいで持つ。`readVoiceSettings`（`domain/voice/voice-settings`）は欄ごとに読み、欠けた欄・型の違う欄・範囲の外の欄だけを既定に戻す。

| 欄                                                        | 既定     | 中身                                                       |
| --------------------------------------------------------- | -------- | ---------------------------------------------------------- |
| `talkMode`                                                | `detect` | 話し方（`detect`・`push`）                                 |
| `threshold`                                               | 35       | 感度の線（0〜100）                                         |
| `pushKey`                                                 | `KeyV`   | 押して話すキー（`KeyboardEvent.code`）                     |
| `microphone`                                              | `''`     | マイクのdevice id。空ならブラウザの既定                    |
| `echoCancellation`・`noiseSuppression`・`autoGainControl` | `true`   | ブラウザに頼むマイクの音の整え方                           |
| `speakAs`                                                 | `name`   | 文字起こしの名前（`name`・`character`）                    |
| `voice`                                                   | そのまま | 声を結びつけていないキャラと自分の名前で話すときの声の効果 |
| `people`                                                  | `{}`     | 一人ずつの音量（0〜200%）と消音。ユーザーidで引く          |

## 声の効果

- **形** — `VoiceEffect`（`domain/voice/voice-effect`）。高さ（`pitch`、±12半音）、太さ（`body`、±6。0より上でフォルマントを下げる）、ロボット（`robot`、0〜100）、帯域（`band`、`none`・`phone`・`radio`）、響き（`space`、`none`・`room`・`hall`・`cave`）、山びこの強さ（`echo`、0〜100）と遅れ（`echoDelay`、100〜800ms）。用意した声は`VOICE_PRESETS`の10個
- **書き方** — `writeVoiceEffect`は、用意した声なら名前を、手で変えた声なら部分ごとに1文字の印（`p`・`b`・`r`・`n`・`s`、山びこがあれば`e`・`d`）を空白で区切って書き、そのままの声は空にする。`readVoiceEffect`は部分ごとに読み、欠けた部分・知らない部分・範囲の外の部分はそのままの声の値にする。後の版が書いた部分も、知っている所までは読める
- **かけ方** — `VoiceEffectChain`（`core/voice/voice-effect-chain`）が、`voiceChainOf`の計画どおりに、高さと太さ、ロボットのリング変調、帯域、響き、山びこの順にかける。高さと太さは`axe-voice-effects`のAudioWorklet（`VoicePitchShifter`）で、フェーズボコーダで倍音を動かし、ケプストラムで読んだ包絡を太さの比で動かして重ね直す。声は32ms遅れて出る。TLSのないページのようにworkletを動かせないときは、高さと太さだけを変えず、ほかの効果はかける。効果を変えると新しい組を横に作って入れ替え、声が途切れず、クリックの音も出ない
- **声の出口** — `VoiceOutlet`（`core/voice/voice-outlet`）。そのままの声はマイクのトラックの写しを送る。効果をかけた声は効果の組から出るトラックを送り、鳴り始めてから写しと入れ替える。効果の組は、初めて声を変えたときか自分の声を聞いたときに読み込む。自分の声を聞くときは、同じ組を通った声を自分のスピーカーに出す。通話の外では、聞くためだけにマイクを開く。声の効果の画面を離れると止める
- **キャラに結びつける** — `VoiceChoiceService`（`application/voice`）。結びつけた声は`GameCharacter.voiceEffect`に`writeBoundVoice`で書き、そのままの声も`plain`と書いて、結びつけていないキャラと分ける。部屋の保存に入る。今の声は、チャット欄で話しているキャラ（`speakingCharacter`）に結びつけた声、なければ設定の`voice`。声を変えると、今の声の持ち主（結びつけたキャラか、このブラウザ）の声が変わる。結びつけられるのは、チャット欄で選べて発言できるキャラ（`nonTalkFlag`が偽）だけ
- **チャット欄の声の札** — `VoiceChatChipComponent`。通話に入っていて話せる席で、入力欄の発言者が今の声の持ち主と同じときだけ出す。押すと通話のパネルを声の効果の画面で開く

## 場の響き

GMが選ぶ、通話の全員の声にかける響き。聞く席がそれぞれスピーカーの手前でかけるので、送る声と文字起こしには入らない。

- **形** — `VoiceRoomSpace`（`domain/voice/voice-room-space`）。`none`・`room`・`hall`・`cave`・`chapel`・`echo`の6つで、`voiceRoomChainOf`が効果の組の計画にする。`room`・`hall`・`cave`は声の効果の響きと同じ長さ（`SPACE_REVERBS`。0.6秒・1.8秒・3.2秒）、`chapel`は4.5秒の響き、`echo`は0.45秒遅れて返る山びこ
- **持つ所** — 部屋の設定（`Config`）の`_voiceSpace`。`voiceRoomSpace`で読み、知らない値は`none`にし、`none`は空で書く。新しい種類のオブジェクトを作らないので、部屋のサーバーは知らない欄として受け渡す。`VoiceRoomSpaceService`（`application/voice`）が読み、GMのときだけ書く
- **かけ方** — `VoiceRoomStage`（`core/voice/voice-room-stage`）。ほかの席の声のバス（`VoiceMixer`）と、自分の声を聞く出口（`VoiceOutlet`）は、スピーカーの代わりにこの段の入り口へ出す。段は初め素通しで、`none`以外を選んだときに効果の組（`VoiceEffectChain`）を読み込み、組が鳴り始めてから素通しを絞る。組を作ったあとは、`none`に戻しても組を通す。段は通話のセッションごとと、通話の外で自分の声を聞くときに1つずつ作り、抜けたときと聞くのをやめたときに外す
- **画面** — `VoiceRoomSpaceComponent`。通話のパネルの「GMの設定」（GMだけに出す）に並べる。SkyWayの部屋でも部屋のサーバーの部屋でも出る
- **シーン** — シーンの部分`voiceSpace`（`BoardScene.voiceSpace`）。反映すると`Config.voiceRoomSpace`を書く。今の盤面から作るときは`none`以外のときだけ入れ、上書きでは今の響きを`none`も含めて書く。`sceneVoiceSpaceOf`は通話のないビルドではいつも`null`を返すので、そのビルドでは一覧にも編集にも出ず、反映しても変えない。部分の名前は通話の文言（`voice.roomSpace.label`）で出し、通話のないビルドの文言に通話の語を入れない

## 文字起こし

部屋のサーバーの部屋だけにある。GMが入れたり切ったりし、入っているあいだは、各席が自分のマイクの声を区切って部屋のサーバーへ送り、部屋のサーバーが文字にしてタブに書く。部屋のサーバーは声を残さない。

- **状態** — `TranscriptionState`（`on`・`tab`・`language`。`core/network/server/server-protocol`）。welcomeの`voice.transcription`で受け、変わるたびに`TranscriptionMessage`で全員に届く。GMは`TranscriptionRequest`で頼み、断られたときは頼んだ人にだけ`refused`が届く。部屋のサーバーが自分で切ったときは`stopped`が付く（時間を使い切った`limit`、タブがなくなった`tab-gone`、文字にできないことが続いた`failed`）
- **持つ所** — `VoiceTranscriptionService`（`application/voice`）。状態、パネルの上に出す知らせ（断られた理由・止まった理由）、GMの頼みを持つ。届いた状態は`TRANSCRIPTION_CHANGED`（ローカルだけのイベント）で受ける
- **GMの設定** — `VoiceTranscriptionSettingsComponent`。通話のパネルの「GMの設定」（GMだけに出す）に、部屋のサーバーが文字起こしを運ぶときだけ出す。出すタブの初めは、前に出したタブ、なければ「通話」という名前のタブ、なければ新しく作る「通話」タブ。新しく作るときは、タブを作って送り終えるのを待ってから（5秒まで）頼む。言語はja・en・ko・zh・es・fr・deを`Intl.DisplayNames`で読み手の言葉の名前にして並べる。入っているあいだにタブか言語を変えると、すぐ頼み直す
- **声の区切り方** — `SpeechCapture`（`core/voice/speech-capture`、worklet `axe-speech-capture`）がマイクの音を効果の前で受け、`SpeechClipper`（`core/voice/speech-clip`）が区切る。話し始めの前の300msを含め、800msの間で区切り、区切りのあとに300msを残す。声が300msに足りない区切りは送らず、20秒で切る。区切りは16kHzのモノラルのWAVにする。区切りに入れるのは、ほかの席に声が届いているあいだの音だけで、マイクがオフのあいだと、押している間だけの話し方でキーを離しているあいだは入れない。押している間だけの話し方では、話し声とみなすレベルを低く（12）する
- **送り方** — `sendSpeech`（`core/network/server/server-speech`）が`voice/speech`（`SPEECH_PATH`）に、話し終えた時刻を部屋のサーバーの時計で`endedAt`に付けて送る。トークンが切れていたら、新しいトークンでもう一度送る。席に対する断り（`SPEECH_REFUSALS_FOR_THE_SEAT`）のあとは、マイクを開き直すまで送らない。文字起こしが入っていないという断り（`SPEECH_REFUSALS_UNTIL_ON`）のあとは、入るまで送るのを止める。ほかの失敗ではその区切りだけを捨てる
- **行の名前** — 席は`voiceSpeakAs`に、`name`か話しているキャラの識別子を書く（`voiceSpeakAsOnSeat`）。部屋のサーバーはその名前で行を書き、行の`ChatMessage.transcription`に話した席のpeerIdを入れる。チャットの行は`isTranscribed`で「文字起こし」の印を付ける
- **印** — 入っているあいだは、パネルの上の帯、右上の札の印、書いているタブの名前の横の印（`VoiceTabMarkComponent`）を全員に出す
- **元の声を使う** — 区切りに入れるのは効果をかける前のマイクの音なので、声を変えている人も元の声で文字にする。元の声は部屋のサーバーにだけ届き、ほかの席には届かない

## 管理者が止めたとき

部屋のサーバーの管理者は、部屋の通話と文字起こしを止められる。

- **知らせ** — welcomeのあとに`VoiceMessage`が届く。`voice`がなければ通話を止めた（文字起こしも止まる）、`voice`があって`transcription`がなければ文字起こしだけを止めた、両方あれば戻した（文字起こしは切れている）。`ServerConnection.takeVoiceCall`が運ぶかどうかとトークンを書き換え、止めたかどうかを返す。つなぎ直したときのwelcomeに`voice`がなく、前は運んでいたときも、止めたとみなす
- **ローカルのイベント** — 文字起こしの変化は`TRANSCRIPTION_CHANGED`（`TranscriptionNews`の`withdrawn`）、通話の変化は`VOICE_CHANGED`（止めたかどうか）で流す。どちらも`network-messaging`の`LOCAL_ONLY_EVENTS`で、ほかの席へは送らない
- **通話を消す** — `ServerFeaturesService.carriesVoice`（`Network.carriesVoice`。SkyWayの部屋ではつながっていれば真）が偽になると、メニューの**通話**と機能ガイドの項目（`MenuAudience`の`caller`。`MenuSeat.calls`）、右上の札が消え、`VoiceRoomEventHandlerService`が通話のパネルを閉じる。通話に入っていた席は抜け、画面の下に「管理者がこの部屋の通話を止めました。」を1回出す。戻しても自分では入り直さない
- **文字起こしだけを消す** — GMの設定の文字起こしの項目と文字起こしの印は、状態がないと出ない。入っていたときだけ、パネルの上に「管理者が文字起こしを止めました。」を出す

## リプレイの声

記録しているあいだ通話に入っている席は、通話の声を一人ずつ録り、記録と一緒にこのブラウザに置く。声は盤面の再生で鳴り、動画と書き出した記録にも入れられる。

- **録る** — `VoiceReplayRecorderService`（`application/voice`）。記録中（`ReplayStateService.recordingLogId`が`null`でない）で、通話に入っていて、ブラウザが録れて置けるあいだだけ録る（`isTaking`）。自分の声は送っている声（`VoiceOutlet`のトラック）を録るので、声の効果がかかり、送っていないあいだは無音になる。ほかの席の声は届いたまま（`VoiceCallService.sources`）を録り、自分で決めた音量と消音はかからない。席ごとに`VoiceTake`（`core/voice/voice-take`）を1つ持ち、通話の刻みごとに、話しているかと時刻を渡す。声は人をユーザーidで見分けるので、ユーザーidのない席は録らない
- **切れ** — 話している印が立つと切れを始め、印が消えてから遅らせた分を待って閉じる。声は`DelayNode`で300ms（`VOICE_TAKE_LEAD_MS`）遅らせてから`MediaRecorder`に入れるので、話し始めの前の300msも切れに入る。1つの切れは30秒（`VOICE_TAKE_LONGEST_MS`）で切り、話し続けていれば次の切れを始める。形式は、WebMのOpus、OggのOpus、MP4（Safari）のうちブラウザが録れる最初の物で（`voiceTakeMimeType`）、32kbpsで録る。切れはそれだけで読めるファイルなので、再生と動画は1つずつ復号する。時刻は記録の出来事と同じ`Date.now()`で、切れの始まりは話し始めの300ms前になる。盤面の再生と動画は、声を出来事の`at`と比べて並べ、記録の始まりから数える`t`とは比べない
- **録っている印** — 録っているあいだは、自分の`PeerCursor.voiceRecording`を真にする。右上の札と通話のパネルに「◯◯が声を記録中」と出る。札は通話に入っていない人の画面にも出る。この欄はリプレイに記録しない
- **置き場** — `ReplayVoiceStore`（`core/voice/replay-voice-store`）。IndexedDBの`axe-replay-voices`に置き、記録のデータベース（`axe-replay-logs`）の版は上げない。前の版のAxeも記録をそのまま読める。行は記録のid・ユーザーid・名前・始まりと終わり・録り始めの場の響き・形式で、ファイルは別のストアに置く。一覧は行だけを読み、ファイルは鳴らすときに1つずつ読む
- **片付け** — `ReplayVoiceLibraryService`（`application/voice`）。記録の一覧から消えた記録の声を消す。手で消したときも、残す本数で消えたときも消す。通話のないビルドで消した記録の声は、通話の入ったビルドで一覧を読んだときに消す。消すのは、一覧のいちばん新しい記録より古く、一覧にない記録の声。一覧が空のとき（読めなかったときを含む）は何も消さない
- **盤面で鳴らす** — `ReplayVoicePlayerService`（`application/voice`）。盤面を再生しているあいだ、記録が出来事に来ると、そこから1つ送った先（`ReplayPlaybackService.nextStopAfter`）の出来事までの当日の間に録った声を鳴らす。誰も話していない間は1秒（`REPLAY_VOICE_PAUSE_MS`）に詰め、同じときに話した声は重ねる（`planReplayVoices`、`domain/voice/replay-voice-plan`）。声には録り始めの場の響きを`VoiceRoomStage`でかける。自動再生は、`holdAutoPlay`でその声が鳴り終わるまで次へ進まない。1つ送ったときは鳴っている声を最後まで鳴らし、次の声をそのあとに続ける。戻る・飛ぶなど、ほかの動きでは止める。復号した声は64MBまで持ち、最後に鳴らしたのが古い物から手放す。次の出来事の声は先に読んでおく。読み物として送るだけのときは鳴らさない
- **再生の音** — `ReplayVoiceSoundComponent`。声のある記録で、リプレイの舞台の「盤面を映す」の下に出す欄で、開くと音量が並ぶ。BGM・環境音と効果音のスライダーは個人の音の設定（`PersonalVolumeService`）を書き、BGM・環境音は1つのスライダーで`bgm`と`background`を同じ値にする。通話の声の全体の音量（0〜100%）と、一人ずつの音量（0〜200%）と消音は、このブラウザのlocalStorage（`axe.replay-voice-mix`、`domain/voice/replay-voice-mix`）に、記録をまたいで持つ。消音にした人の声は鳴らさず、自動再生もその声を待たない
- **動画** — 間の取り方が「当日と同じ間」のときだけ入れる。`ReplayVideoVoicesComponent`が動画のパネルに「通話の声を入れる」（既定でオン）と一人ずつのチェックを出し、選んだ人の切れから`makeReplayVideoVoices`で作った声を`ReplayVideoVoicesService.chosen`に置く。時間割（`replay-video-timeline`の`heardMsOf`）は、各場面を、その場面が受け持つ当日の間の声の長さより短くしない。声の長さは、誰も話していない間を8秒（`REPLAY_QUIET_CAP_MS`）に詰めて数える。声は場面の頭から並べる（`replayVoiceCuesOf`）。音を混ぜるとき（`mixReplaySoundtrack`）は、`ReplayVoiceMixing`で切れを1つずつ読んで復号し、録り始めの場の響きをかけ、端を10msでフェードする。数秒ずつ混ぜるので、区切りの頭では、前から鳴っている響きが切れないよう、響きの尾の長さ（`voiceRoomTailOf`）だけ前から混ぜて捨てる
- **書き出した記録** — `.axe-replay.zip`の目録と同じフォルダの`voices/`に切れを`000000.webm`のような番号の名前で入れ、`voices.json`（版1）に行の情報を書く（`domain/voice/replay-voice-archive`）。入れるかは記録一覧の「通話の声を入れる」（既定でオン。`ReplayArchiveVoicesService.included`）で選ぶ。読み込むときは、`parseReplayArchive`が目録・出来事・画像・キーフレームのほかの項目を`others`で返し、`ReplayVoiceArchiveService`が新しい記録のidで声を置き直す。`voices.json`の読めない行と、見つからない切れは飛ばす。声を置き直せなくても記録は読み込む
- **編集した記録** — 編集を別の記録として保存すると（`ReplayEditorService.saveAsDerived`）、元の記録の声を新しい記録のidで置き直す（`ReplayVoiceLibraryService.carry`）。写すのは記録を保存し終えてから開くまでのあいだで、写せなくても記録は保存する。どの切れを写すかは`replayVoicesKept`（`domain/voice/replay-voice-edit`）で決める。編集前の行はどれも、その行の`at`から次の行の`at`までに聞こえた声を受け持ち、最初の行はその前の声も、最後の行はそのあとの声も受け持つ。1つの切れのうち、消した行が受け持つ分が半分を超えたら、その切れは写さない。切れは動かさないので、動かした行の声は当日の時刻のまま残る。書き足した行は声を受け持たない
- **通話のないビルド** — 再生の音・動画の声・書き出しの声は、`startVoiceCall`が`VoiceSlotsService`の`replaySound`・`replayVideoVoices`・`replayArchiveVoices`の枠に入れる。書き出す記録に声を入れ、読み込んだ記録に声を戻す物（`ReplayArchiveVoicesService`）と、編集した記録に声を写す物（`ReplayEditedVoicesService`）も`startVoiceCall`が置く。通話のないビルドでは枠もこの2つも空で、声を録らず、鳴らさず、動画にも書き出しにも入れず、編集した記録にも写さない。声の入ったzipを読み込むと、記録だけを読み、声は読み飛ばす

## 記録と保存

- **リプレイ** — 席の通話の欄（`voice`・`voiceTrack`・`voiceSpeakAs`・`voiceCharacter`・`voiceRecording`）は記録しない（`domain/replay/replay-unrecorded`）。通話の声は記録の出来事に入れず、別のデータベースに置く（→ [リプレイの声](#リプレイの声)）。文字起こしで書いた行はチャットの行として記録する
- **部屋の保存** — `GameCharacter.voiceEffect`と、場の響き（`Config`の`_voiceSpace`、シーンの`voiceSpace`）が入る。結びつけていないキャラと、場の響きのない部屋は空で書く。前の版は知らない欄として読み飛ばす

## 部屋のサーバーとのやりとりの版と互換

通話と文字起こしは、やりとりの版（`PROTOCOL_VERSION`）9で足した。welcomeとasset-tokenの`voice`、`TranscriptionRequest`・`TranscriptionMessage`・`VoiceMessage`、通話の経路と`voice/speech`がこの版から。封筒を足したので前の版では入り直さず（`SPOKEN_PROTOCOL_VERSIONS`は9だけ）、Axe v1.89.0は部屋のサーバーv1.10.0以降とだけつながる。

SkyWay版の部屋では、通話のないビルドと前の版のAxeとも同じ部屋に入れる。その席は通話の欄を書かないので、通話の一覧に出ず、声も届かない。
