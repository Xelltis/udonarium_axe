import {
  formatFoldedHeadings,
  headingOverLine,
  MAX_FOLDED_HEADINGS,
  paletteHeadingKeys,
  parseFoldedHeadings,
  rowsUnfolded,
} from '@axe/domain/chat/palette-fold';
import { paletteRowsOf, paletteTabsOf } from '@axe/domain/chat/palette-rows';

const PALETTE = [
  '2d6 before any heading',
  '◆attack',
  '2d+{hit} hit',
  'k20 damage',
  '//---guard---',
  '2d+{dodge} dodge',
  '',
  '◆attack',
  '2d+3 second attack',
];

describe('palette folds', () => {
  const rows = paletteRowsOf(PALETTE);

  it('keys each heading by its name and how many of that name come before it', () => {
    expect([...paletteHeadingKeys(rows).entries()]).toEqual([
      [1, 'attack#0'],
      [4, 'guard#0'],
      [7, 'attack#1'],
    ]);
  });

  it('keeps a heading’s key through lines added or taken away elsewhere in the palette', () => {
    const edited = paletteRowsOf(['added', ...PALETTE.filter((line) => line !== 'k20 damage')]);

    expect(paletteHeadingKeys(edited).get(4)).toBe('guard#0');
  });

  it('leaves out the rows under a folded heading down to the next heading, keeping every heading', () => {
    const keys = paletteHeadingKeys(rows);

    expect(rowsUnfolded(rows, keys, new Set(['attack#0'])).map((row) => row.lineIndex)).toEqual([0, 1, 4, 5, 6, 7, 8]);
    expect(rowsUnfolded(rows, keys, new Set(['attack#1'])).map((row) => row.lineIndex)).toEqual([
      0, 1, 2, 3, 4, 5, 6, 7,
    ]);
    expect(rowsUnfolded(rows, keys, new Set()).map((row) => row.lineIndex)).toEqual(PALETTE.map((_, index) => index));
  });

  it('ends a folded heading at the tab after it, and folds within the rows of one tab', () => {
    const tabbed = paletteRowsOf(['◆◆first', '◆roll', '2d6', '◆◆second', 'not under roll']);
    const keys = paletteHeadingKeys(tabbed);

    expect(rowsUnfolded(tabbed, keys, new Set(['roll#0'])).map((row) => row.text)).toEqual([
      '◆◆first',
      '◆roll',
      '◆◆second',
      'not under roll',
    ]);
    expect(rowsUnfolded(paletteTabsOf(tabbed)[0].rows, keys, new Set(['roll#0'])).map((row) => row.text)).toEqual([
      '◆roll',
    ]);
  });

  it('finds the heading a line stands under, and none above the first heading or past a tab', () => {
    expect(headingOverLine(rows, 3)?.lineIndex).toBe(1);
    expect(headingOverLine(rows, 8)?.lineIndex).toBe(7);
    expect(headingOverLine(rows, 0)).toBeNull();
    expect(headingOverLine(rows, 1)).toBeNull();
    expect(headingOverLine(paletteRowsOf(['◆roll', '◆◆tab', 'line']), 2)).toBeNull();
  });

  it('reads back what it writes, keeping each fold once, the newest last', () => {
    const written = formatFoldedHeadings([
      { piece: 'Goblin', heading: 'attack#0' },
      { piece: 'Orc', heading: 'attack#0' },
      { piece: 'Goblin', heading: 'attack#0' },
    ]);

    expect(parseFoldedHeadings(written)).toEqual([
      { piece: 'Orc', heading: 'attack#0' },
      { piece: 'Goblin', heading: 'attack#0' },
    ]);
  });

  it('reads anything but a list of pieces and headings as nothing folded', () => {
    expect(parseFoldedHeadings(null)).toEqual([]);
    expect(parseFoldedHeadings('not json')).toEqual([]);
    expect(parseFoldedHeadings('{"Goblin":["attack#0"]}')).toEqual([]);
    expect(parseFoldedHeadings('[["Goblin",""],["Goblin",3],"attack#0",["Orc","guard#0"]]')).toEqual([
      { piece: 'Orc', heading: 'guard#0' },
    ]);
  });

  it('keeps no more than the newest folds', () => {
    const many = Array.from({ length: MAX_FOLDED_HEADINGS + 5 }, (_, index) => ({
      piece: 'Goblin',
      heading: `h#${index}`,
    }));
    const kept = parseFoldedHeadings(formatFoldedHeadings(many));

    expect(kept).toHaveLength(MAX_FOLDED_HEADINGS);
    expect(kept[0].heading).toBe('h#5');
  });
});
