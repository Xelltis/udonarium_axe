import type { AskOption } from '@axe/domain/rules5e/asking';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { firstEachWay, lineAt, placesOf } from '@axe/features/dungeon-run/ask-band/ask-places';

const grid: CellGrid = { type: GridType.SQUARE, cols: 10, rows: 10, sizePx: 50 };
const at = (col: number, row: number): number => row * grid.cols + col;
const option = (cell?: number): AskOption => ({ id: `${cell}`, name: '', ...(cell === undefined ? {} : { cell }) });

describe('placesOf', () => {
  it('tells which way each place lies and how far, and leaves out what is no place', () => {
    const around = [at(7, 5), at(6, 6), at(5, 7), at(4, 6), at(3, 5), at(4, 4), at(5, 3), at(6, 4)];
    const places = placesOf(grid, { at: at(5, 5), span: 1 }, [...around.map(option), option()]);
    expect(places.map(({ toward }) => toward)).toEqual(['e', 'se', 's', 'sw', 'w', 'nw', 'n', 'ne']);
    expect(places.map(({ feet }) => feet)).toEqual([10, 5, 10, 5, 10, 5, 10, 5]);
    expect(places[0]).toMatchObject({ id: `${at(7, 5)}`, cell: at(7, 5) });
  });

  it('measures to the near side of what is put there, as many cells across as that is', () => {
    const feetTo = (span?: number): number[] =>
      placesOf(grid, { at: at(5, 5), span: 1 }, [option(at(2, 5))], span).map(({ feet }) => feet);
    expect([feetTo(), feetTo(2)]).toEqual([[15], [10]]);
  });
});

describe('firstEachWay', () => {
  it('keeps the first of the places each way, in the order they come', () => {
    const cells = [at(6, 5), at(5, 3), at(8, 5), at(5, 2)];
    const places = placesOf(grid, { at: at(5, 5), span: 1 }, cells.map(option));
    expect(firstEachWay(places).map(({ cell }) => cell)).toEqual([at(6, 5), at(5, 3)]);
  });

  it('keeps the first of the lines each way they run, whichever way they lie', () => {
    const lines = [
      { id: 'one', name: '', cell: at(6, 5), to: at(6, 9), runs: 'ns' },
      { id: 'two', name: '', cell: at(5, 3), to: at(5, 9), runs: 'ns' },
      { id: 'three', name: '', cell: at(8, 5), to: at(1, 5), runs: 'ew' },
    ] as const;
    const places = placesOf(grid, { at: at(5, 5), span: 1 }, lines);
    expect(firstEachWay(places).map(({ id, runs }) => [id, runs])).toEqual([
      ['one', 'ns'],
      ['three', 'ew'],
    ]);
  });
});

describe('lineAt', () => {
  const row = (from: number) => Array.from({ length: 10 }, (_, col) => [at(col, from), at(col, from + 1)]).flat();
  const col = (from: number) => Array.from({ length: 10 }, (_, down) => [at(from, down), at(from + 1, down)]).flat();
  const lines = [
    { id: 'c0', cells: col(0) },
    { id: 'c1', cells: col(1) },
    { id: 'r0', cells: row(0) },
    { id: 'r1', cells: row(1) },
  ];
  const pressed = (x: number, y: number) =>
    lineAt(grid, lines, at(Math.floor(x / 50), Math.floor(y / 50)), { x, y })?.id;

  it('is the line over the cell pressed one of whose ends is the nearest to the press', () => {
    expect([pressed(75, 5), pressed(5, 75)]).toEqual(['c0', 'r0']);
    expect([pressed(98, 5), pressed(5, 98)]).toEqual(['c1', 'r1']);
    expect([pressed(75, 495), pressed(495, 75)]).toEqual(['c0', 'r0']);
  });

  it('is none where no line is over it', () => {
    expect(pressed(275, 275)).toBeUndefined();
  });
});
