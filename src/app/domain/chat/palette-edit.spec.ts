import { paletteTabAtLine, paletteTabSpan, withPaletteLine, withPaletteTab } from '@axe/domain/chat/palette-edit';

const PALETTE = ['はじめ', '◆◆戦闘', '2d6 斬る', '2d6 突く', '◆◆↓', '◆◆補助', 'ヒール'];

describe('rewriting a tab of a palette', () => {
  it('takes the lines of the tab, the one that opens it among them and none of what the next needs', () => {
    expect([0, 1, 2, 3].map((at) => paletteTabSpan(PALETTE, at))).toEqual([
      { from: 0, to: 1 },
      { from: 1, to: 4 },
      { from: 5, to: 7 },
      null,
    ]);
    expect(paletteTabSpan(['2d6'], 0)).toBeNull();
  });

  it('tells the tab a line stands in', () => {
    expect([0, 1, 3, 4, 6].map((line) => paletteTabAtLine(PALETTE, line))).toEqual([0, 1, 1, 1, 2]);
    expect(paletteTabAtLine(['2d6'], 0)).toBe(-1);
  });

  it('writes the tab back and leaves the rest as it stands now', () => {
    const opened = { at: 1, name: '戦闘', text: '◆◆戦闘\n2d6 斬る\n2d6 突く' };
    const since = ['はじめ', 'もう1行', ...PALETTE.slice(1, 6), 'ヒール改'];

    expect(withPaletteTab(since, opened, '◆◆戦い\n3d6 斬る')).toEqual({
      lines: ['はじめ', 'もう1行', '◆◆戦い', '3d6 斬る', '◆◆↓', '◆◆補助', 'ヒール改'],
      from: 2,
    });
  });

  it('finds a tab written since by its name, and brings back one that is gone', () => {
    const opened = { at: 1, name: '戦闘', text: '◆◆戦闘\n2d6 斬る\n2d6 突く' };

    expect(withPaletteTab(['◆◆補助', 'ヒール', '◆◆戦闘', '1d6'], opened, '◆◆戦闘\n9d6').lines).toEqual([
      '◆◆補助',
      'ヒール',
      '◆◆戦闘',
      '9d6',
    ]);
    expect(withPaletteTab(['◆◆補助', 'ヒール'], opened, '◆◆戦闘\n9d6')).toEqual({
      lines: ['◆◆補助', 'ヒール', '◆◆戦闘', '9d6'],
      from: 2,
    });
  });
});

describe('withPaletteLine()', () => {
  it('writes a line anew where it stands now, and nothing where it reads so no longer', () => {
    expect(withPaletteLine(['a', 'b'], 1, 'b', 'c')).toEqual(['a', 'c']);
    expect(withPaletteLine(['x', 'a', 'b'], 1, 'b', 'c')).toEqual(['x', 'a', 'c']);
    expect(withPaletteLine(['a'], 0, 'b', 'c')).toBeNull();
  });
});
