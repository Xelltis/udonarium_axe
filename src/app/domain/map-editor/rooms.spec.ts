import { roomBuilt } from '@axe/domain/map-editor/room-making';
import { ROOM_STYLES } from '@axe/domain/map-editor/room-styles';
import {
  boxBetween,
  boxOfRoom,
  builtOn,
  cellsOfBox,
  roomAt,
  sharedBorder,
  wallPath,
  wallStraight,
  wayThrough,
} from '@axe/domain/map-editor/rooms';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { cellCenterOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { roomBuilder } from '@axe/testing/room-builder';

const [STONE] = ROOM_STYLES;
const GRIDS = [GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL];

describe.each(GRIDS)('finding a room on a grid of kind %s', (gridType) => {
  const builder = roomBuilder(gridType);
  const { grid } = builder;
  const at = (col: number, row: number) => cellIndexOf(grid, col, row);
  const box = { col: 4, row: 3, width: 7, height: 6 };
  const one = roomBuilt([], box, STONE, 2, builder);

  it('finds the floor closed off by walls from any cell of it, with all that closes it off', () => {
    const { edge, inside } = cellsOfBox(box, grid);
    const built = builtOn(one, grid);
    for (const cell of inside) {
      const room = roomAt(built, grid, cell)!;
      expect([...room.cells].sort()).toEqual([...inside].sort());
    }
    const room = roomAt(built, grid, at(6, 5))!;
    // On hexes the walls at the corners need not close anything off, and are of the room all the same.
    expect([...room.border].sort()).toEqual([...edge].sort());
    expect(boxOfRoom(room, grid)).toEqual(box);
  });

  it('leaves no wall standing in a clump at a corner', () => {
    const { edge } = cellsOfBox(box, grid);
    const walls = new Set(edge);
    for (const cell of edge) {
      expect(besideCell(grid, cell).filter((near) => walls.has(near)).length).toBe(2);
    }
  });

  it('finds none on open ground, on a wall, or where a wall was taken out', () => {
    const built = builtOn(one, grid);
    expect(roomAt(built, grid, at(1, 1))).toBeNull();
    expect(roomAt(built, grid, at(4, 5))).toBeNull();
    const broken = new Map(built);
    broken.delete(at(4, 5));
    expect(roomAt(broken, grid, at(6, 5))).toBeNull();
  });

  it('takes a wall from one cell to another with no gap at its corners, as near the straight way as may be', () => {
    const path = wallPath(at(3, 4), at(9, 7), grid);
    expect([path[0], path.at(-1)]).toEqual([at(3, 4), at(9, 7)]);
    for (let step = 1; step < path.length; step++) {
      expect(besideCell(grid, path[step - 1])).toContain(path[step]);
    }
    expect(new Set(path).size).toBe(path.length);
    expect(path.length).toBeLessThanOrEqual(10);
    expect(wallPath(at(3, 4), at(3, 4), grid)).toEqual([at(3, 4)]);
  });

  it('keeps a wall to one line of cells, however the hand strays from it', () => {
    const line = wallStraight(at(5, 5), at(5, 10), grid);
    const strayed = wallStraight(at(5, 5), at(6, 10), grid);
    expect(line[0]).toBe(at(5, 5));
    expect(line.length).toBeGreaterThan(4);
    const middles = strayed.map((cell) => cellCenterOf(grid, cell));
    const way = (step: number) =>
      Math.round(Math.atan2(middles[step].y - middles[0].y, middles[step].x - middles[0].x) * 1000);
    for (let step = 2; step < middles.length; step++) expect(way(step)).toBe(way(1));
    expect(wallStraight(at(5, 5), at(5, 5), grid)).toEqual([at(5, 5)]);
  });

  it('tells the wall two rooms share from the walls that are each their own', () => {
    const two = roomBuilt(one, { col: 10, row: 3, width: 6, height: 6 }, STONE, 2, builder);
    const built = builtOn(two, grid);
    const room = roomAt(built, grid, at(6, 5))!;
    const shared = sharedBorder(room, built, grid);
    expect(shared.has(at(10, 5))).toBe(true);
    expect(shared.has(at(4, 5))).toBe(false);
  });
});

describe('the way of a wall through a cell', () => {
  it('goes by the walls beside it, on squares and on hexes', () => {
    const square = roomBuilder();
    const built = builtOn(roomBuilt([], { col: 4, row: 3, width: 7, height: 6 }, STONE, 2, square), square.grid);
    expect(wayThrough(built, square.grid, cellIndexOf(square.grid, 7, 3))).toBe(0);
    expect(wayThrough(built, square.grid, cellIndexOf(square.grid, 4, 5))).toBe(90);

    const hexes = roomBuilder(GridType.HEX_VERTICAL);
    const ringed = builtOn(roomBuilt([], { col: 4, row: 3, width: 7, height: 6 }, STONE, 2, hexes), hexes.grid);
    expect(wayThrough(ringed, hexes.grid, cellIndexOf(hexes.grid, 4, 5))).toBe(90);
    expect(wayThrough(ringed, hexes.grid, cellIndexOf(hexes.grid, 7, 3)) % 60).toBe(30);
  });
});

describe('boxBetween()', () => {
  it('is the same whichever corner it is drawn from', () => {
    const { grid } = roomBuilder();
    const [a, b] = [cellIndexOf(grid, 3, 9), cellIndexOf(grid, 8, 4)];
    expect(boxBetween(grid, a, b)).toEqual({ col: 3, row: 4, width: 6, height: 6 });
    expect(boxBetween(grid, b, a)).toEqual(boxBetween(grid, a, b));
  });
});
