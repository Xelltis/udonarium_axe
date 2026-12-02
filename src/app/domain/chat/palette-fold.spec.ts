import {
  formatFoldedHeadings,
  headingsOverLine,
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
    const over = (palette: typeof rows, line: number) => headingsOverLine(palette, line).map((row) => row.lineIndex);

    expect(over(rows, 3)).toEqual([1]);
    expect(over(rows, 8)).toEqual([7]);
    expect(over(rows, 0)).toEqual([]);
    expect(over(rows, 1)).toEqual([]);
    expect(over(paletteRowsOf(['◆roll', '◆◆tab', 'line']), 2)).toEqual([]);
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

  it('reads back the folds of sub-headings with those of headings', () => {
    const held = [
      { piece: 'Goblin', heading: 'attack#0' },
      { piece: 'Goblin', heading: 'attack#0\nhit#0' },
    ];

    expect(parseFoldedHeadings(formatFoldedHeadings(held))).toEqual(held);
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

describe('palette folds with sub-headings', () => {
  const PALETTE = [
    '2d6 before any heading',
    '◆attack',
    '2d6 swing',
    '■hit',
    '2d+{hit} hit',
    '■guard',
    '2d6 parry',
    '◆attack',
    '■hit',
    '2d6 second hit',
    '■hit',
    '2d6 third hit',
    '◆guard',
    '2d6 dodge',
  ];
  const rows = paletteRowsOf(PALETTE);
  const keys = paletteHeadingKeys(rows);
  const drawn = (...folded: string[]) => rowsUnfolded(rows, keys, new Set(folded)).map((row) => row.lineIndex);

  it('keys a sub-heading by the heading it stands under and the sub-headings of its name before it there', () => {
    expect([3, 5, 8, 10].map((line) => keys.get(line))).toEqual([
      'attack#0\nhit#0',
      'attack#0\nguard#0',
      'attack#1\nhit#0',
      'attack#1\nhit#1',
    ]);
  });

  it('keys each heading as it is keyed where its square lines are said, so a fold kept for those still finds it', () => {
    const said = paletteHeadingKeys(paletteRowsOf(PALETTE.map((line) => line.replace(/^■/, ' ■'))));

    expect([1, 7, 12].map((line) => keys.get(line))).toEqual([1, 7, 12].map((line) => said.get(line)));
    expect([1, 7, 12].map((line) => keys.get(line))).toEqual(['attack#0', 'attack#1', 'guard#0']);
    expect([...said.keys()]).toEqual([1, 7, 12]);
  });

  it('folds the sub-headings under a heading with their lines, down to the next heading', () => {
    expect(drawn('attack#0')).toEqual([0, 1, 7, 8, 9, 10, 11, 12, 13]);
  });

  it('folds only the lines under a sub-heading, down to the next sub-heading or heading', () => {
    expect(drawn('attack#0\nhit#0')).toEqual([0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
    expect(drawn('attack#0\nguard#0')).toEqual([0, 1, 2, 3, 4, 5, 7, 8, 9, 10, 11, 12, 13]);
  });

  it('keeps a sub-heading folded under a heading folded over it, for when the heading is opened', () => {
    expect(drawn('attack#0', 'attack#0\nhit#0')).toEqual([0, 1, 7, 8, 9, 10, 11, 12, 13]);
    expect(drawn('attack#0\nhit#0')).toEqual([0, 1, 2, 3, 5, 6, 7, 8, 9, 10, 11, 12, 13]);
  });

  it('ends a folded sub-heading at the tab after it', () => {
    const tabbed = paletteRowsOf(['◆roll', '■hit', '2d6', '◆◆second', 'not under hit']);

    expect(rowsUnfolded(tabbed, paletteHeadingKeys(tabbed), new Set(['roll#0\nhit#0'])).map((row) => row.text)).toEqual(
      ['◆roll', '■hit', '◆◆second', 'not under hit']
    );
  });

  it('finds the heading and the sub-heading a line stands under, and only the heading over a sub-heading', () => {
    const over = (line: number) => headingsOverLine(rows, line).map((row) => row.lineIndex);

    expect(over(4)).toEqual([1, 3]);
    expect(over(2)).toEqual([1]);
    expect(over(9)).toEqual([7, 8]);
    expect(over(13)).toEqual([12]);
    expect(over(3)).toEqual([1]);
    expect(over(5)).toEqual([1]);
    expect(over(10)).toEqual([7]);
  });

  it('finds no heading over a heading, however many stand above it', () => {
    expect(headingsOverLine(rows, 7)).toEqual([]);
    expect(headingsOverLine(rows, 12)).toEqual([]);
  });
});
