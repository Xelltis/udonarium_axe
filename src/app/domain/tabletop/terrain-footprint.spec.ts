import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { storeyTold } from '@axe/domain/tabletop/storeys/storey-tag';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { blockFootprintOf } from '@axe/domain/tabletop/terrain-footprint';

describe('the cells a block fills', () => {
  it('are those it stands square on, and none for what a stair leaves of a cell, though its box be a whole one', () => {
    const grid = cellGridOf(8, 8, 50, GridType.SQUARE);
    const floor = Terrain.create('floor', 1, 1, 0.25, '', '');
    floor.location = { name: 'table', x: 100, y: 50 };
    floor.storey = storeyTold(2, { cols: 8, rows: 8 });
    expect(blockFootprintOf(floor, grid)).toEqual([10]);

    const cut = [
      { x: 0, y: 0 },
      { x: 1, y: 0 },
      { x: 0, y: 1 },
    ];
    floor.storey = storeyTold(2, { cols: 8, rows: 8, cut });
    expect(blockFootprintOf(floor, grid)).toBeNull();
  });
});
