import { ObjectStore } from '@axe/core/sync/object-store';
import { copyCellsAround, shiftBetweenCells, shiftThing } from '@axe/domain/tabletop/board-switch/switch-copy';
import { cellCenterOf, cellColRow, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/grid-type';
import { TableRuler } from '@axe/domain/tabletop/table-ruler';
import { TextNote } from '@axe/domain/tabletop/text-note';

describe('moving a thing across the table', () => {
  const square = cellGridOf(8, 8, 50, GridType.SQUARE);

  afterEach(() => {
    for (const object of ObjectStore.instance.getObjects()) ObjectStore.instance.remove(object);
  });

  it('moves a thing from the middle of one cell to the middle of another', () => {
    expect(shiftBetweenCells(square, cellIndexOf(square, 1, 1), cellIndexOf(square, 3, 2))).toEqual({ x: 100, y: 50 });
    expect(shiftBetweenCells(square, -1, 0)).toEqual({ x: 0, y: 0 });
  });

  it('moves a note by where it stands, and a ruler by the ends no piece holds', () => {
    const note = TextNote.create('メモ', '', 16, 2, 1);
    note.location = { name: 'table', x: 100, y: 200 };
    const ruler = TableRuler.create('物差し', {
      from: { x: 10, y: 20, z: 0 },
      to: { x: 0, y: 0, z: 0, piece: 'hero' },
    });

    shiftThing(note, { x: 50, y: -50 });
    shiftThing(ruler, { x: 50, y: -50 });

    expect(note.location).toMatchObject({ name: 'table', x: 150, y: 150 });
    expect(ruler.rulerLine).toMatchObject({ from: { x: 60, y: -30, z: 0 }, to: { x: 0, y: 0, piece: 'hero' } });
    expect(ruler.location).toMatchObject({ x: 60, y: -30 });
  });
});

describe('the cells copies of a thing out of sight are set on', () => {
  const square = cellGridOf(8, 8, 50, GridType.SQUARE);

  function colRows(cells: readonly number[], grid = square): string[] {
    return cells.map((cell) => {
      const { col, row } = cellColRow(grid, cell);
      return `${col},${row}`;
    });
  }

  it('takes the cell itself first and then a cell apiece, nearest first', () => {
    const cells = copyCellsAround(square, cellIndexOf(square, 3, 3), 9);

    expect(colRows(cells)[0]).toBe('3,3');
    expect(new Set(cells).size).toBe(9);
    expect(colRows(cells).sort()).toEqual(['2,2', '2,3', '2,4', '3,2', '3,3', '3,4', '4,2', '4,3', '4,4'].sort());
  });

  it('takes as many as the board has in a corner, and none off it', () => {
    const tiny = cellGridOf(2, 1, 50, GridType.SQUARE);

    expect(copyCellsAround(tiny, cellIndexOf(tiny, 0, 0), 5)).toHaveLength(2);
    expect(copyCellsAround(square, -1, 3)).toEqual([]);
    expect(copyCellsAround(square, cellIndexOf(square, 0, 0), 0)).toEqual([]);
  });

  it('steps round a hex by its six sides', () => {
    const hexes = cellGridOf(8, 8, 50, GridType.HEX_VERTICAL);
    const start = cellIndexOf(hexes, 3, 3);

    const cells = copyCellsAround(hexes, start, 7);

    expect(cells[0]).toBe(start);
    const middle = cellCenterOf(hexes, start);
    const reaches = cells.slice(1).map((cell) => {
      const centre = cellCenterOf(hexes, cell);
      return Math.round(Math.hypot(centre.x - middle.x, centre.y - middle.y));
    });
    expect(new Set(reaches).size).toBe(1);
  });
});
