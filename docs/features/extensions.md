# 拡張機能

ほかの人が書いた小さなページを、Axeのパネルの中で動かす仕組み。利用者向けの説明は[website/manual/extensions.md](../../website/manual/extensions.md)、書き方は[website/guide/extensions.md](../../website/guide/extensions.md)にある。

## 決まり

- 拡張機能がAxeに触れる道は、[AI連携](ai-link.md)の道具（`core/agent/agent-tools`）だけ。入力の検査・席の権限・履歴は`AgentToolRunner`がそのまま受け持つ
- 動くのは、持ち主が許した道具だけ。部屋を変える道具は、初めは許していない
- 席に無い力は持たない。PLの席の拡張機能はGMだけの道具も、GMだけの物も使えない
- 中身と許可は、入れた人のブラウザにだけ置く（IndexedDBの`axe-extensions`）。部屋が持つのは「使ってよい拡張機能」の決まり（`Config._extensions`）だけ

## 切り離し

枠を2つ重ねる（`domain/extension/extension-frame`）。

1. **外の枠** — Axeが書いたページ。`sandbox`は`allow-scripts allow-forms`だけ（`EXTENSION_SANDBOX`）なので、Axeとは別の出どころ（opaque origin）になり、保存・Cookie・Cache Storage・親のページに触れない。CSPをここに置く。`default-src 'none'`から始め、`connect-src`・`img-src`・`media-src`に、許したサイトだけを足す
2. **内の枠** — 拡張機能のページ。外の枠のCSPを受け継ぐ。`frame-src 'none'`があるので、自分のページを別のアドレスへ移して持ち出すこともできない。フォームは使えるが、`form-action 'none'`があるのでどこへも送れない

外の枠がするのは、内の枠とAxeのあいだでメッセージを取り次ぐことだけ。Axeの側は、送り主が外の枠の窓のときだけ聞く（`ExtensionHostComponent.hear`）。

内の枠から外のファイルは読めないので、`infrastructure/extension/extension-page`が、zipの中のスクリプト・スタイル・画像をページに書き込んでから渡す。

`website`の見本を相手にした通しと、持ち出そうとする拡張機能を動かす確認は、[e2e/extensions.spec.ts](../../e2e/extensions.spec.ts)にある。枠やCSPを変えたら、ここへ試し方を足す。

## 道具の呼び出し

`ExtensionRunnerService.call`が、`AgentToolRunner`の手前で次を順に見る。

1. 拡張機能に出してよい道具か（`isForExtensions`）。手元のファイルを読み書きする物・控えを残す物・待つ物・外へつなぐ物は出さない
2. `extension.json`の`tools`に書いてあるか
3. 持ち主が許しているか
4. 部屋を変える道具なら、1分120回（`ChangeCount`）に収まっているか。超えたら断り、`isWild`を返す。ホストは枠ごと外して止める

道具を足すとき、拡張機能に出したくない物には、上の4つの印（`localFile`・`keepsHere`・`waits`・`openWorld`）のどれが当たるかを確かめる。

## 止めかた

- パネルを閉じる・許可を変える・一覧から外す・GMが決まりを変える・「全部止める」を入れる。どれも枠をDOMから外すので、回り続けている拡張機能も止まる
- Chromeでは、切り離した枠が別のプロセスで動く。無限に回るスクリプトがあっても、Axeの画面は固まらない。FirefoxとSafariでは同じプロセスで動くことがあり、固まったら読み込み直すしかない。拡張機能のパネルは、読み込み直しても開き直さない

## 版の違い

`Config._extensions`を知らない版の人には決まりが効かないが、その版には拡張機能そのものが無い。決まりを読めないときは、どの拡張機能も動かさない（`readExtensionRules`）。
