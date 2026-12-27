import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

/**
 * The names the screen once gave the same things in more than one way. The menu, the two tool bars
 * and the connection panel each go by one name now, on the screen and in the manual alike: メニュー,
 * GMツール, PLツール and 接続 (接続パネル inside a sentence).
 */
const FORMER_NAMES = /(?:FAB|Fav) ?メニュー|(?:GM|PL) ?ツールバー|(?:GM|PL) ツール|接続情報/;

/** The pages the site is built from, the notes of past releases left out: those say what the screen said then. */
function pagesUnder(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    if (entry === 'node_modules' || entry === 'release-notes' || entry === 'dist' || entry === 'cache') return [];
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return pagesUnder(path);
    return /\.(?:md|vue|ts)$/.test(path) ? [path] : [];
  });
}

/** The lines of a text that still use a former name, each with where it stands. */
function formerNamesIn(path: string, text: string): string[] {
  return text
    .split('\n')
    .map((line, index) => ({ line, at: index + 1 }))
    .filter(({ line }) => FORMER_NAMES.test(line))
    .map(({ line, at }) => `${path}:${at} ${line.trim().slice(0, 80)}`);
}

describe('the names of the menu, the tool bars and the connection panel', () => {
  it('are the same in every page of the site', () => {
    const pages = pagesUnder('website');
    expect(pages.length).toBeGreaterThan(80);
    expect(pages.flatMap((path) => formerNamesIn(path, readFileSync(path, 'utf8')))).toEqual([]);
  });

  it('are the same in every line the screen writes, the words a search answers to left out', () => {
    const lines = readFileSync('src/assets/i18n/ja.json', 'utf8')
      .split('\n')
      .map((line) => (/^\s*"keywords":/.test(line) ? '' : line))
      .join('\n');
    expect(formerNamesIn('src/assets/i18n/ja.json', lines)).toEqual([]);
  });

  it('finds a former name where one is written', () => {
    expect(formerNamesIn('page.md', 'FABメニューの**接続**を押します。\nメニューの**接続**を押します。')).toHaveLength(
      1
    );
    expect(formerNamesIn('page.md', 'GM ツールとPLツールバー')).toHaveLength(1);
    expect(formerNamesIn('page.md', '接続情報から再接続してください。')).toHaveLength(1);
  });
});

/** Words the screen writes in one way, each with the other ways it was once written in. */
const FORMER_SPELLINGS: Readonly<Record<string, RegExp>> = {
  部屋: /ルーム/,
  すべて: /全て/,
  '…': /\.\.\./,
  サーバー: /サーバ(?!ー)/,
  タイマー: /タイマ(?!ー)/,
  キャンセル: /^やめる$/,
};

/** Every line of a translation by its key, the words a search answers to left out. */
function linesOf(words: object, path = ''): [key: string, line: string][] {
  return Object.entries(words).flatMap(([name, value]: [string, unknown]) => {
    const key = path ? `${path}.${name}` : name;
    if (typeof value === 'object' && value !== null) return linesOf(value, key);
    return name === 'keywords' ? [] : [[key, `${value as string}`] as [string, string]];
  });
}

describe('the words of the screen', () => {
  /** ルーム is what CCFOLIA calls a room of its own, so what is brought in from there keeps the word. */
  const isOfCcfolia = (key: string, line: string): boolean =>
    /ccfolia|roomImport/i.test(key) || /ココフォリア/.test(line);

  it.each(Object.entries(FORMER_SPELLINGS))('write %s one way', (word, former) => {
    const lines = linesOf(JSON.parse(readFileSync('src/assets/i18n/ja.json', 'utf8')) as object);
    const written = lines.filter(([key, line]) => former.test(line) && !(word === '部屋' && isOfCcfolia(key, line)));
    expect(written).toEqual([]);
  });
});
