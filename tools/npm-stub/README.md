# npm-stub

`@semantic-release/npm`はnpm CLIをまるごと依存に持ち、そのnpmは自分の依存を
`bundleDependencies`として同梱している。同梱物には未修正の`tar` / `glob` / `minimatch` /
`tuf-js`などが入っていて、**同梱物には`overrides`が届かない**（npm自身も
「It cannot be fixed automatically」と表示する）。修正済みの同梱物を持つnpmはまだ出ていない
（最新の12.2.3も`tar`は`^7.5.22`のままで、auditが指摘するのは8.0.1以下）。

そこでルートの`package.json`で`npm`をこの空パッケージに差し替え、同梱物ごと`node_modules`から外す。
差し替えには次の2か所を使う。

- `devDependencies`の`"npm": "file:tools/npm-stub"`
- `overrides`の`"npm": "$npm"`

`overrides`の`$npm`はnpmを依存に持つすべてのパッケージの指定を`devDependencies`の指定に置き換える。
`@semantic-release/npm`がnpmのバージョンの範囲を変えても差し替えは外れないので、この空パッケージの`version`は合わせなくてよい。
空パッケージを`workspaces`に置かず`devDependencies`に書くのは、`$npm`が依存の欄だけを読み、`workspaces`を読まないため。
`$`を付けずに指定を直接書くと、直接の依存と食い違うとしてnpmが`EOVERRIDE`で止まる。

差し替えても動く理由は、`@semantic-release/npm`がnpmを**JSとしてimportしていない**から。
使うのは`execa("npm", …, { preferLocal: true })`だけで、`node_modules/.bin/npm`が無ければ
PATHのnpm（CIでは`actions/setup-node`が入れるもの）が使われる。バージョン番号を
`package.json`へ書き込む`npm version --no-git-tag-version`は、どのnpmでも同じ結果になる。

npm側が同梱物を差し替えたら、この差し替えは消してよい。判定は次のとおり。

```
npm view npm@<新しい版> dependencies   # tar が 8.0.1 より新しいものを要求しているか
npm install                            # devDependencies と overrides から "npm" を外した状態で
npm audit                              # 0 件になるか
```
