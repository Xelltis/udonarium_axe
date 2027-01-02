import { cornerAt, outlinesOfCorners } from '@axe/domain/map-editor/wall-sides';
import { cellsBySide, cellsLookedTo, OFF_BOARD, WITHIN_WALLS } from '@axe/domain/tabletop/cell-sides';
import {
  cellCenterOf,
  type CellGrid,
  cellGridOf,
  cellIndexOf,
  cellPolygonOf,
} from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { wallLinesOf } from '@axe/domain/tabletop/wall-line';

const GRIDS = [GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL];
const wallsOn = (cells: readonly number[], grid: CellGrid) =>
  wallLinesOf(grid, (cell) => (cells.includes(cell) ? 'timber_wall' : undefined));
const areaOf = (spots: readonly { x: number; y: number }[]) =>
  Math.abs(
    spots.reduce((sum, { x, y }, at) => {
      const next = spots[(at + 1) % spots.length];
      return sum + x * next.y - next.x * y;
    }, 0)
  ) / 2;

describe.each(GRIDS)('the sides of a cell of wall, on a grid of kind %s', (gridType) => {
  const grid = cellGridOf(12, 12, 50, gridType);
  const cell = cellIndexOf(grid, 5, 5);
  const beside = cellsBySide(grid, cell);
  const count = beside.length;

  it('are told in the order of its outline, each past the side it lies across', () => {
    const outline = cellPolygonOf(grid, cell);
    const middle = cellCenterOf(grid, cell);
    beside.forEach((near, side) => {
      const next = outline[(side + 1) % count];
      const past = { x: outline[side].x + next.x - middle.x, y: outline[side].y + next.y - middle.y };
      const at = cellCenterOf(grid, near);
      expect(Math.hypot(at.x - past.x, at.y - past.y)).toBeLessThan(6);
    });
  });

  it('are parted by a wall that runs through the cell, one half looking one way and the other the other', () => {
    const across = [beside[0], beside[count / 2]];
    const looks = cellsLookedTo(cell, wallsOn([cell, ...across], grid), grid);
    const [one, other] = [beside.slice(1, count / 2), beside.slice(count / 2 + 1)];
    expect(looks.slice(1, count / 2 + 1).every((look) => one.includes(look))).toBe(true);
    expect([looks[0], ...looks.slice(count / 2 + 1)].every((look) => other.includes(look))).toBe(true);
  });

  it('are all one round the end of a wall, and where no wall goes on from it', () => {
    expect(cellsLookedTo(cell, wallsOn([cell], grid), grid).every((look) => beside.includes(look))).toBe(true);
    const looks = cellsLookedTo(cell, wallsOn([cell, beside[0]], grid), grid);
    expect(looks).toHaveLength(count);
    expect(looks.every((look) => look !== beside[0] && beside.includes(look))).toBe(true);
  });

  it('are none where walls close a corner in, and off the board where nothing lies past it', () => {
    const everyone = Array.from({ length: 144 }, (_, at) => at);
    expect(new Set(cellsLookedTo(cell, wallsOn(everyone, grid), grid))).toEqual(new Set([WITHIN_WALLS]));
    const rim = cellIndexOf(grid, 0, 5);
    const along = [cellIndexOf(grid, 0, 4), rim, cellIndexOf(grid, 0, 6)];
    expect(cellsLookedTo(rim, wallsOn(along, grid), grid)).toContain(OFF_BOARD);
  });

  it('make parts with no hollow that cover the cell between them, each corner in its own', () => {
    const whole = areaOf(outlinesOfCorners(cell, [...beside.keys()], grid)[0]);
    const half = [...beside.keys()].slice(0, count / 2);
    const rest = [...beside.keys()].slice(count / 2);
    const area = [half, rest].map((corners) =>
      outlinesOfCorners(cell, corners, grid).reduce((sum, part) => sum + areaOf(part), 0)
    );
    expect(area[0]).toBeCloseTo(whole / 2, 5);
    expect(area[0] + area[1]).toBeCloseTo(whole, 5);
    cellPolygonOf(grid, cell).forEach(({ x, y }, corner) => {
      const { x: cx, y: cy } = cellCenterOf(grid, cell);
      expect(cornerAt(cell, { x: (x * 0.6 + cx * 0.4) / 50, y: (y * 0.6 + cy * 0.4) / 50 }, grid)).toBe(corner);
    });
  });
});

describe('a corner where two walls meet squarely', () => {
  it('looks to the cell that lies past it aslant', () => {
    const grid = cellGridOf(12, 12, 50, GridType.SQUARE);
    const at = (col: number, row: number) => cellIndexOf(grid, col, row);
    // The north-west corner of a room: walls go on to the east and to the south.
    const looks = cellsLookedTo(at(5, 5), wallsOn([at(5, 5), at(6, 5), at(5, 6)], grid), grid);
    expect(looks[2]).toBe(at(6, 6));
    expect([looks[0], looks[1], looks[3]].every((look) => look === at(5, 4) || look === at(4, 5))).toBe(true);
  });
});
