# 拡張機能の作り方

拡張機能はHTMLとJavaScriptで書く小さなページです。Axeのパネルの中で開き、部屋を読んだり、発言やダイスを送ったりできます。
使う人から見た説明はマニュアルの[拡張機能](/manual/extensions)にあります。

## 1つ作ってみる

次の2つのファイルを作り、zipにまとめます。フォルダごと圧縮すると読めないので、2つのファイルを選んで圧縮してください。

`extension.json`

```json
{
  "id": "example.hello",
  "name": "部屋の一覧",
  "version": "1.0.0",
  "author": "あなたの名前",
  "description": "テーブルにいるコマを並べます。",
  "entry": "index.html",
  "tools": ["list_pieces"],
  "hosts": []
}
```

`index.html`

```html
<!doctype html>
<meta charset="utf-8" />
<ul id="list"></ul>
<script>
  async function draw() {
    const pieces = await axe.call('list_pieces');
    list.replaceChildren(
      ...pieces.map(({ name }) => Object.assign(document.createElement('li'), { textContent: name }))
    );
  }
  draw();
  axe.onChange(draw);
</script>
```

Axeの**拡張機能**のパネルで**ファイルから**を押し、zipを選ぶと入ります。
直したらzipを作り直し、もう一度選びます。同じ`id`の物は入れ替わり、許したことは残ります。

## extension.json

| 項目          | 書くこと                                                                                          |
| ------------- | ------------------------------------------------------------------------------------------------- |
| `id`          | ほかと重ならない名前。英小文字・数字・`.`・`_`・`-`で64文字まで。あとから変えると別の物になります |
| `name`        | 一覧とパネルに出る名前                                                                            |
| `version`     | 版。一覧に出ます                                                                                  |
| `author`      | 作った人                                                                                          |
| `description` | 何をする物か。入れるときに読まれます                                                              |
| `entry`       | 開くページ。書かなければ`index.html`です                                                          |
| `tools`       | 使う操作の名前。60個まで。ここに無い操作は呼べません                                              |
| `hosts`       | つなぐサイト。`https://api.example.com`のように書き、8つまで。書かないサイトへはつなげません      |

`tools`と`hosts`は使う分だけ書いてください。使う人は一覧を見て許すかどうかを決めます。

## axeでできること

どのページにも、初めから`axe`が置かれています。

### axe.call(操作, 値)

操作を1つ呼び、結果を受け取ります。

```js
const { dice } = await axe.call('roll_dice', { command: '1d100<=60', as: '三島' });
console.log(dice[0].text);
```

使えるのは、[AI連携](/manual/ai-link)の操作と同じ物です。名前・渡す値・説明はソースコードの[agent-tools.ts](https://github.com/Xelltis/udonarium_axe/blob/main/src/app/core/agent/agent-tools.ts)にあります。
ファイルを読み書きする操作と、`wait_for_events`のように待つ操作は使えません。

よく使う物を挙げます。

| 操作              | できること                            | 渡す値                                 | 種類         |
| ----------------- | ------------------------------------- | -------------------------------------- | ------------ |
| `get_room`        | 部屋・自分の席・ラウンドを読む        | なし                                   | 読むだけ     |
| `list_pieces`     | コマの一覧を読む（HP・バフ・位置）    | `name`（名前で絞る。省ける）           | 読むだけ     |
| `get_piece`       | コマを1つ、シートとパレットまで読む   | `piece`（idか名前）                    | 読むだけ     |
| `get_turn_order`  | 行動順を読む                          | なし                                   | 読むだけ     |
| `read_chat`       | チャットを読む                        | `tab`・`limit`など                     | 読むだけ     |
| `send_chat`       | 発言する。`:HP-3`のような書き方も効く | `text`・`as`（話すコマ）・`tab`        | 部屋を変える |
| `roll_dice`       | ダイスを振る                          | `command`・`as`・`secret`              | 部屋を変える |
| `change_resource` | HPなどを変える                        | `piece`・`name`・`by`か`to`            | 部屋を変える |
| `set_sheet_value` | シートの項目に書く                    | `piece`・`name`・`value`（文字で渡す） | 部屋を変える |

断られると、`code`と`message`を持つ誤りになります。使う人が許していないことはよくあるので、必ず受けてください。

```js
try {
  await axe.call('send_chat', { text: 'こんにちは' });
} catch (error) {
  if (error.code === 'not_allowed') show('発言を許可してもらえていません');
}
```

### axe.onChange(関数)

部屋で何かが変わるたびに呼ばれます。1秒に1回までです。何が変わったかは渡されないので、もう一度読んでください。
やめるときは、返ってきた関数を呼びます。

### axe.file(パス)

zipに入れたファイルを読みます。文字のファイルは`{ words }`、画像や音は`{ address }`（`data:`のURL）で返ります。

## 書くときの決まり

拡張機能はほかのページから切り離された枠の中で動きます。ふつうのページと次の所が違います。

- `<script src>`・`<link rel="stylesheet">`・`<img src>`で、zipの中のファイルを相対パスで指せます。外のサイトのスクリプトは読み込めません
- `import`でほかのファイルを読めません。1つにまとめるか、`<script>`を並べてください
- `localStorage`・Cookie・IndexedDBは使えません。覚えておきたいことは共有メモやシートなど、部屋の中に書いてください
- `fetch`でつなげるのは、`hosts`に書いて、使う人が許したサイトだけです。相手のサイトが`Origin: null`からの読み取りを許している必要があります
- フォームは使えますが、送信の処理はJavaScriptで書いてください。ほかのページへは送れません
- 新しいウィンドウ、ページの移動、`alert`は使えません

部屋を変える操作は1分に120回までです。超えると止まり、使う人が**初めからやり直す**を押すまで動きません。

## 配る

zipを、ほかのページから読み取れる場所（CORSを許している場所）に置き、URLを伝えます。
GitHub Pagesに置いた物は、そのまま読めます。GitHubのリリースに付けたファイルは読めません。

新しい版は同じURLのzipを置き換えます。使う人が**読み込み直す**を押すと入れ替わります。
`tools`を増やしたときは、増えた分をもう一度許してもらうことになります。

## 見本と型

- 命中表：[zip](https://xelltis.github.io/udonarium_axe/extensions/hit-table.zip)・[中身](https://github.com/Xelltis/udonarium_axe/tree/main/website/public/extensions/hit-table)
- 行動値の自動振り：[zip](https://xelltis.github.io/udonarium_axe/extensions/auto-initiative.zip)・[中身](https://github.com/Xelltis/udonarium_axe/tree/main/website/public/extensions/auto-initiative)
- エディターの補完に使う型：[axe-extension.d.ts](https://xelltis.github.io/udonarium_axe/extensions/axe-extension.d.ts)
