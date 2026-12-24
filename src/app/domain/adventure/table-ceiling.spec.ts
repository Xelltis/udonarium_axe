import { ceilingOfTable } from '@axe/domain/adventure/table-ceiling';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { DoorStyle, Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';
import { mapModelOf } from '@axe/testing/map-models';
import { afterEach, describe, expect, it } from 'vitest';

describe('ceilingOfTable', () => {
  const COLS = 7;
  const made: Terrain[] = [];

  afterEach(() => {
    for (const one of made.splice(0)) one.destroy();
  });

  function wall(col: number, row: number, height = 2): Terrain {
    const terrain = Terrain.create('壁', 1, 1, height, '', '');
    terrain.location = { name: 'table', x: col * 50, y: row * 50 };
    made.push(terrain);
    return terrain;
  }

  /** The walls of a room of three cells by three with its corner at the first of the board. */
  function room(height = 2): Terrain[] {
    const ring: Terrain[] = [];
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 5; col++) {
        if (row === 0 || col === 0 || row === 4 || col === 4) ring.push(wall(col, row, height));
      }
    }
    return ring;
  }

  const over = (type: GridType, walls: readonly Terrain[]) => {
    const { ceiling } = ceilingOfTable(cellGridOf(COLS, 5, 50, type), walls);
    return ceiling && [ceiling.high, ceiling.cells.get(2 * COLS + 2), ceiling.cells.get(2 * COLS + 6)];
  };

  it('is as high as the tallest wall, over all that walls and doors shut in and over nothing else', () => {
    const walls = room();
    walls[7].setDoor(DoorStyle.SWING, true);
    walls[0].height = 3;
    walls[7].mode = TerrainViewState.FLOOR;
    walls[7].height = 5;
    expect(over(GridType.SQUARE, walls)).toEqual([15, true, false]);
    expect(over(GridType.NONE, walls)).toEqual([15, true, false]);
  });

  it('is over nothing walls leave open, nor over what stands within models alone', () => {
    const [, , , ...open] = room();
    expect(over(GridType.SQUARE, open)).toEqual([10, false, false]);
    expect(over(GridType.SQUARE, [])).toBeUndefined();
    const models = room();
    for (const one of models) one.modelIdentifier = mapModelOf('prop_barrel');
    expect(over(GridType.SQUARE, models)).toBeUndefined();
  });

  it('goes by the hexes of a table laid out in those', () => {
    const { ceiling } = ceilingOfTable(cellGridOf(COLS, 5, 50, GridType.HEX_VERTICAL), hexRoom());
    expect([ceiling?.high, ceiling?.cells.get(2 * COLS + 2), ceiling?.cells.get(6)]).toEqual([10, true, false]);
  });

  function hexRoom(): Terrain[] {
    const walls: Terrain[] = [];
    for (let row = 0; row < 5; row++) {
      for (let col = 0; col < 5; col++) {
        if (row === 0 || col === 0 || row === 4 || col === 4) {
          const one = wall(0, 0);
          one.location = { name: 'table', x: col * 43.3, y: row * 50 + (col % 2 ? 25 : 0) };
          walls.push(one);
        }
      }
    }
    return walls;
  }
});
