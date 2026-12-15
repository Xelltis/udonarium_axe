import { ObjectStore } from '@axe/core/sync/object-store';
import { shiftBetweenCells, shiftThing } from '@axe/domain/tabletop/board-switch/switch-copy';
import { cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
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
