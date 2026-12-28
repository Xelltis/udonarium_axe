import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

import { SUPPORTED_LANGS } from '@axe/application/i18n/transloco.config';
import {
  isPieceResetCommand,
  isTableResetCommand,
  parseBuffClearanceCommand,
} from '@axe/domain/character/buff-bulk-removal';
import { CHAT_LINT_CODES } from '@axe/domain/chat-syntax/chat-lint';
import { readDefaultResetCommand } from '@axe/domain/data/resource-command-words';
import { appWordsOf } from '@axe/testing/app-words';

type Tree = Record<string, unknown>;

function flatten(value: unknown, prefix = '', all: Record<string, string> = {}): Record<string, string> {
  if (typeof value !== 'object' || value === null) {
    all[prefix] = String(value);
    return all;
  }
  for (const [key, child] of Object.entries(value as Tree)) {
    flatten(child, prefix.length > 0 ? `${prefix}.${key}` : key, all);
  }
  return all;
}

function templatesIn(directory: string): string[] {
  return readdirSync(directory).flatMap((entry) => {
    const path = join(directory, entry);
    if (statSync(path).isDirectory()) return templatesIn(path);
    return path.endsWith('.html') ? [path] : [];
  });
}

const KEY_IN_TEMPLATE = /'([a-zA-Z][a-zA-Z0-9_.]*)'\s*\|\s*transloco/g;

const JSON_STRING = /"(?:[^"\\]|\\.)*"/y;

/** The keys a JSON text writes more than once in one object, by their paths, of which only the last would be read. */
function keysWrittenTwice(text: string): string[] {
  const twice: string[] = [];
  const open: { keys?: Set<string>; path: string; key?: string }[] = [];
  let isKey = false;
  for (let at = 0; at < text.length; at++) {
    const char = text[at];
    const top = open.at(-1);
    if (char === '"') {
      JSON_STRING.lastIndex = at;
      const token = JSON_STRING.exec(text)?.[0] ?? '""';
      at += token.length - 1;
      if (!isKey || !top?.keys) continue;
      const key = JSON.parse(token) as string;
      if (top.keys.has(key)) twice.push(`${top.path}${key}`);
      top.keys.add(key);
      top.key = key;
      isKey = false;
    } else if (char === '{' || char === '[') {
      const path = top ? `${top.path}${top.key ?? '[]'}.` : '';
      open.push(char === '{' ? { keys: new Set(), path } : { path });
      isKey = char === '{';
    } else if (char === '}' || char === ']') {
      open.pop();
    } else if (char === ',') {
      isKey = top?.keys !== undefined;
    }
  }
  return twice;
}

describe('translation keys', () => {
  const dictionaries = Object.fromEntries(SUPPORTED_LANGS.map((lang) => [lang, flatten(appWordsOf(lang))]));

  it('say every chat syntax finding, built from its code, in every language', () => {
    for (const lang of SUPPORTED_LANGS) {
      const missing = CHAT_LINT_CODES.filter((code) => !dictionaries[lang][`feature.chat.lint.${code}`]);
      expect(missing, lang).toEqual([]);
    }
  });

  it('give the chat syntax menu, in every language, words the reset commands are read by', () => {
    for (const lang of SUPPORTED_LANGS) {
      const word = (key: string) => dictionaries[lang][`feature.chat.syntax.${key}`];

      expect(parseBuffClearanceCommand(`&*${word('buffKindWord')}-`), lang).toEqual({ kind: 'buffs' });
      expect(parseBuffClearanceCommand(`&*${word('debuffKindWord')}-`), lang).toEqual({ kind: 'debuffs' });
      expect(isPieceResetCommand(`&${word('resetWord')}-`), lang).toBe(true);
      expect(isTableResetCommand(`&&${word('resetWord')}-`), lang).toBe(true);
      expect(readDefaultResetCommand(`:*=${word('defaultWord')}`), lang).toEqual({ kind: 'all' });
    }
  });

  it('hold the same keys in every language', () => {
    const reference = Object.keys(dictionaries['ja']).sort();
    for (const lang of SUPPORTED_LANGS) {
      expect(Object.keys(dictionaries[lang]).sort()).toEqual(reference);
    }
  });

  it('write no key twice in one place, of which all but the last would never be shown', () => {
    const paths = SUPPORTED_LANGS.flatMap((lang) => [
      `src/assets/i18n/${lang}.json`,
      `src/app/features/voice/i18n/${lang}.json`,
    ]);
    const twice = paths.flatMap((path) =>
      keysWrittenTwice(readFileSync(path, 'utf-8')).map((key) => `${path}: ${key}`)
    );
    expect(twice).toEqual([]);
    expect(keysWrittenTwice('{"a":{"b":1,"c":[{"b":2},{"b":3}],"b":4},"d":{"b":5},"a":6}')).toEqual(['a.b', 'a']);
  });

  it('leave nothing empty, which the screens would show as the key itself', () => {
    const empty = Object.entries(dictionaries).flatMap(([language, dictionary]) =>
      Object.entries(dictionary)
        .filter(([, text]) => text === '')
        .map(([key]) => `${language}: ${key}`)
    );

    expect(empty).toEqual([]);
  });

  it('are in Chinese throughout, with the quotation marks of each way of writing it', () => {
    const lines = (lang: string) => Object.entries(dictionaries[lang]);
    // The site is called so everywhere, and the heading is the one written on the sheet itself.
    const asItIs = /ゆとシート|バフの項目/g;
    const chinese = [...lines('zh-Hans'), ...lines('zh-Hant')];

    expect(chinese.filter(([, text]) => /[ぁ-ゖァ-ヺ]/.test(text.replace(asItIs, '')))).toEqual([]);
    expect(lines('zh-Hans').filter(([, text]) => /[「」『』]/.test(text))).toEqual([]);
    expect(lines('zh-Hant').filter(([, text]) => /[“”‘’]/.test(text))).toEqual([]);
  });

  it('name, in the hint shown while an effect is held ready, the keys and the button that cast it and call it off', () => {
    for (const lang of SUPPORTED_LANGS) {
      const hint = dictionaries[lang]['feature.effect.pickingHint'];
      expect(hint, lang).toContain('Enter');
      expect(hint, lang).toContain('Esc');
      expect(hint, lang).toContain(dictionaries[lang]['feature.tabletop.targetBand.fire']);
    }
    expect(dictionaries['ja']['feature.effect.pickingHint']).not.toContain(' ');
  });

  it('cover every key the screens ask for', () => {
    const missing: string[] = [];
    for (const template of templatesIn('src/app')) {
      const source = readFileSync(template, 'utf-8');
      for (const [, key] of source.matchAll(KEY_IN_TEMPLATE)) {
        if (!key.includes('.')) continue;
        for (const [language, dictionary] of Object.entries(dictionaries)) {
          if (!(key in dictionary)) missing.push(`${language}: ${key} (${template})`);
        }
      }
    }
    expect(missing).toEqual([]);
  });
});
