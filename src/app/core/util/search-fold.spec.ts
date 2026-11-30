import { foldForSearch, foldLetters, searchTerms } from '@axe/core/util/search-fold';

describe('search-fold', () => {
  it('reads katakana as hiragana and capitals as small letters', () => {
    expect(foldForSearch('インベントリ HP')).toBe('いんべんとり hp');
  });

  it('brings full-width letters and half-width kana to their plain forms', () => {
    expect(foldForSearch('ＢＧＭ ﾀﾞｲｽ')).toBe('bgm だいす');
  });

  it('keeps every character in its place when only the letters are folded', () => {
    const text = 'カード Deck';
    expect(foldLetters(text)).toHaveLength(text.length);
  });

  it('splits a search into its words, and a blank search into none', () => {
    expect(searchTerms('  射程　範囲 ')).toEqual(['射程', '範囲']);
    expect(searchTerms('   ')).toEqual([]);
  });
});
