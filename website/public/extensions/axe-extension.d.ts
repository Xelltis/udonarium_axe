/**
 * Udonarium Axeの拡張機能の中で使えるもの。
 *
 * どの拡張機能のページにも、初めから `axe` が置かれています。
 * TypeScriptやエディターの補完で使うときに、このファイルをプロジェクトに入れてください。
 */
declare const axe: {
  /**
   * Axeの操作を1つ呼びます。操作の名前は `extension.json` の `tools` に書いたものだけです。
   *
   * 断られると、`code` と `message` を持つ `AxeError` で失敗します。
   */
  call<Answer = unknown>(tool: string, args?: Record<string, unknown>): Promise<Answer>;

  /** 拡張機能のzipに入れたファイルを読みます。文字のファイルは `words`、ほかは `address`（data URL）で返ります。 */
  file(path: string): Promise<{ readonly words: string } | { readonly address: string }>;

  /** 部屋が変わるたびに呼ばれます。1秒に1回までです。何が変わったかは、もう一度読んで確かめます。返るのは、やめるための関数です。 */
  onChange(listener: () => void): () => void;
};

interface AxeError extends Error {
  /**
   * 断られた理由。
   * - `not_allowed`: 使う人が許していない、または席の役割ではできない
   * - `unknown_tool`: その名前の操作が無い
   * - `invalid_input`: 渡した値の形が違う
   * - `not_found`: 名前やidの物が無い
   * - `ambiguous`: 同じ名前の物が2つ以上ある
   * - `failed`・`timeout`: 途中で失敗した
   */
  readonly code: 'not_allowed' | 'unknown_tool' | 'invalid_input' | 'not_found' | 'ambiguous' | 'failed' | 'timeout';
}
