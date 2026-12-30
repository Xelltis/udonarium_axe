import { inKeptOrder, keptOrderAfter, PALETTE_ORDER_MOST, parsePaletteOrder } from '@axe/domain/chat/palette-order';

const ordered = (names: readonly string[], order: readonly string[]) => inKeptOrder(names, (name) => name, order);

describe('the order palettes stand in', () => {
  it('is that they were left in, with those never put in order after the rest as they came', () => {
    expect(ordered(['石像', 'オーガ', '新顔', 'ウルフ', '客'], ['ウルフ', 'オーガ', '石像'])).toEqual([
      'ウルフ',
      'オーガ',
      '石像',
      '新顔',
      '客',
    ]);
    expect(ordered(['b', 'a'], [])).toEqual(['b', 'a']);
  });

  it('gives one more of a kind the place of its kind', () => {
    expect(ordered(['オーガ', 'ゴブリンD', 'ゴブリンA'], ['ゴブリンA', 'オーガ'])).toEqual([
      'ゴブリンD',
      'ゴブリンA',
      'オーガ',
    ]);
  });

  it('keeps names not among those moved where they were, and puts new ones last', () => {
    expect(keptOrderAfter(['a', 'b', 'よそ', 'c'], ['c', 'a', 'b'])).toEqual(['c', 'a', 'よそ', 'b']);
    expect(keptOrderAfter(['a'], ['新', 'a'])).toEqual(['新', 'a']);
    expect(keptOrderAfter([], ['a', 'a', 'b'])).toEqual(['a', 'b']);
  });

  it('holds no more names than it is let to, and reads nothing out of what is no order', () => {
    const many = Array.from({ length: PALETTE_ORDER_MOST + 20 }, (_, at) => `駒${at}番`);
    expect(keptOrderAfter([], many)).toHaveLength(PALETTE_ORDER_MOST);
    expect(parsePaletteOrder(JSON.stringify(many))).toHaveLength(PALETTE_ORDER_MOST);
    expect(parsePaletteOrder('["a",3,"","b","a"]')).toEqual(['a', 'b']);
    for (const raw of [null, '', '{', '{}', '3']) expect(parsePaletteOrder(raw), String(raw)).toEqual([]);
  });
});
