import { cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { CellWalls, crossesWall } from '@axe/domain/tabletop/move/cell-walls';

describe('the sides between cells a piece may not step across', () => {
  const grid = cellGridOf(6, 6, 50, GridType.SQUARE);
  const at = (col: number, row: number) => cellIndexOf(grid, col, row);

  it('shuts a side either way across it, and no other', () => {
    const walls = new CellWalls(36);
    expect(walls.isEmpty).toBe(true);

    walls.close(at(2, 0), at(2, 1));

    expect(walls.isEmpty).toBe(false);
    expect(walls.closes(at(2, 0), at(2, 1))).toBe(true);
    expect(walls.closes(at(2, 1), at(2, 0))).toBe(true);
    expect(walls.closes(at(2, 0), at(3, 0))).toBe(false);
  });

  it('shuts nothing between a cell and itself, or off the board', () => {
    const walls = new CellWalls(36);

    walls.close(at(1, 1), at(1, 1));
    walls.close(-1, at(1, 1));
    walls.close(at(1, 1), 36);

    expect(walls.isEmpty).toBe(true);
    expect(walls.closes(-1, at(1, 1))).toBe(false);
  });

  it('stops a step straight across a shut side', () => {
    const walls = new CellWalls(36);
    walls.close(at(2, 0), at(2, 1));

    expect(crossesWall(grid, walls, at(2, 0), at(2, 1))).toBe(true);
    expect(crossesWall(grid, walls, at(2, 1), at(2, 0))).toBe(true);
    expect(crossesWall(grid, walls, at(2, 0), at(3, 0))).toBe(false);
  });

  it('lets a piece past the end of a single board, one way round the corner being open', () => {
    const walls = new CellWalls(36);
    walls.close(at(2, 2), at(3, 2));

    expect(crossesWall(grid, walls, at(2, 2), at(3, 3))).toBe(false);
    expect(crossesWall(grid, walls, at(2, 2), at(3, 1))).toBe(false);
  });

  it('stops a step across the corner where a straight board runs across both ways round it', () => {
    const walls = new CellWalls(36);
    walls.close(at(2, 2), at(3, 2));
    walls.close(at(2, 3), at(3, 3));

    expect(crossesWall(grid, walls, at(2, 2), at(3, 3))).toBe(true);
    expect(crossesWall(grid, walls, at(3, 3), at(2, 2))).toBe(true);
    expect(crossesWall(grid, walls, at(2, 3), at(3, 2))).toBe(true);
  });

  it('stops a step across the corner of a room where two boards meet', () => {
    const walls = new CellWalls(36);
    walls.close(at(2, 2), at(3, 2));
    walls.close(at(2, 2), at(2, 3));

    expect(crossesWall(grid, walls, at(2, 2), at(3, 3))).toBe(true);
  });

  it('stops nothing where there are no walls', () => {
    expect(crossesWall(grid, null, at(2, 0), at(2, 1))).toBe(false);
    expect(crossesWall(grid, new CellWalls(36), at(2, 0), at(2, 1))).toBe(false);
  });

  it('asks a hex board only of the side between the two hexes', () => {
    const hex = cellGridOf(6, 6, 50, GridType.HEX_VERTICAL);
    const walls = new CellWalls(36);
    walls.close(cellIndexOf(hex, 2, 2), cellIndexOf(hex, 3, 2));

    expect(crossesWall(hex, walls, cellIndexOf(hex, 2, 2), cellIndexOf(hex, 3, 2))).toBe(true);
    expect(crossesWall(hex, walls, cellIndexOf(hex, 2, 2), cellIndexOf(hex, 3, 3))).toBe(false);
  });
});
