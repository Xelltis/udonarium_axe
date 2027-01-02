import { cellsOfBox } from '@axe/domain/map-editor/rooms';
import { besideCell, cellsLookedTo, WITHIN_WALLS } from '@axe/domain/tabletop/cell-sides';
import { cellCenterOf, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { wallLinesOf } from '@axe/domain/tabletop/wall-line';

const SIZE = 50;
const HEXES = [GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL];
const gridOf = (type: GridType) => cellGridOf(24, 24, SIZE, type);
/** Where the walls run on a board of hexes: from where they meet in each cell to the middle of each side they go on over. */
function stretchesOf(cells: readonly number[], kit: string, type: GridType) {
  const grid = gridOf(type);
  const lines = wallLinesOf(grid, (cell) => (cells.includes(cell) ? kit : undefined));
  return cells.flatMap((cell) => {
    const [middle, from] = [cellCenterOf(grid, cell), lines.middleOf(cell)];
    return besideCell(grid, cell)
      .filter((next) => next >= 0 && lines.joins(cell, next))
      .map((next) => {
        const at = cellCenterOf(grid, next);
        const to = { x: (middle.x + at.x) / 2, y: (middle.y + at.y) / 2 };
        return { from, to, turn: Math.round((Math.atan2(to.y - from.y, to.x - from.x) * 180) / Math.PI) };
      });
  });
}

describe('how the walls of a room run on hexes', () => {
  const boxes = [
    { col: 3, row: 3, width: 8, height: 7 },
    { col: 4, row: 4, width: 9, height: 6 },
    { col: 3, row: 4, width: 7, height: 8 },
  ];

  it.each(HEXES.flatMap((type) => boxes.map((box) => ({ type, box }))))(
    'are four straight ones with square corners, of a kind that runs straight, on a grid of kind $type',
    ({ type, box }) => {
      const { edge } = cellsOfBox(box, gridOf(type), 'ship_wall');
      const runs = stretchesOf(edge, 'ship_wall', type);
      expect(runs).toHaveLength(edge.length * 2);
      expect(runs.every(({ turn }) => turn % 90 === 0)).toBe(true);
      const [xs, ys] = [runs.map(({ from }) => from.x), runs.map(({ from }) => from.y)];
      const sides = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
      const isOnSide = ({ from }: (typeof runs)[number]) =>
        [from.x - sides[0], from.x - sides[1], from.y - sides[2], from.y - sides[3]].some(
          (off) => Math.abs(off) < 1e-6
        );
      expect(runs.every(isOnSide)).toBe(true);
    }
  );

  it('are bent in every cell of any other kind, as they were', () => {
    const { edge } = cellsOfBox(boxes[0], gridOf(GridType.HEX_VERTICAL), 'timber_wall');
    const runs = stretchesOf(edge, 'timber_wall', GridType.HEX_VERTICAL);
    expect(runs.some(({ turn }) => turn % 90 !== 0)).toBe(true);
  });

  it('go straight on past a wall that turns off from them, and past a door let into them', () => {
    const type = GridType.HEX_VERTICAL;
    const grid = gridOf(type);
    const { edge } = cellsOfBox({ col: 3, row: 3, width: 11, height: 8 }, grid, 'ship_wall');
    const partition = Array.from({ length: 6 }, (_, at) => cellIndexOf(grid, 8, 4 + at));
    const cells = [...edge, ...partition];
    expect(stretchesOf(cells, 'ship_wall', type).every(({ turn }) => turn % 90 === 0)).toBe(true);
    const door = cellIndexOf(grid, 6, 3);
    const hung = wallLinesOf(grid, (cell) => (cell === door ? '' : cells.includes(cell) ? 'ship_wall' : undefined));
    const whole = wallLinesOf(grid, (cell) => (cells.includes(cell) ? 'ship_wall' : undefined));
    expect(cells.map(hung.middleOf)).toEqual(cells.map(whole.middleOf));
  });

  it('go through the middles of cells where they run along a line of them, aslant as well', () => {
    const grid = gridOf(GridType.HEX_VERTICAL);
    const down = Array.from({ length: 5 }, (_, at) => cellIndexOf(grid, 5, 5 + at));
    const aslant = [5, 6, 7, 8, 9].map((col) => cellIndexOf(grid, col, 5 + Math.floor((col - 4) / 2)));
    for (const cells of [down, aslant]) {
      const lines = wallLinesOf(grid, (cell) => (cells.includes(cell) ? 'ship_wall' : undefined));
      expect(cells.map(lines.middleOf)).toEqual(cells.map((cell) => cellCenterOf(grid, cell)));
    }
  });

  it('meet in the middles of their cells on squares', () => {
    const grid = gridOf(GridType.SQUARE);
    const { edge } = cellsOfBox(boxes[0], grid, 'ship_wall');
    const lines = wallLinesOf(grid, (cell) => (edge.includes(cell) ? 'ship_wall' : undefined));
    expect(edge.map(lines.middleOf)).toEqual(edge.map((cell) => cellCenterOf(grid, cell)));
  });
});

describe('what lies under the corner of a room whose walls run straight on hexes', () => {
  it.each(HEXES)('is its floor within, and out of doors past it, on a grid of kind %s', (type) => {
    const grid = gridOf(type);
    const { edge, inside } = cellsOfBox({ col: 3, row: 3, width: 8, height: 7 }, grid, 'ship_wall');
    const lines = wallLinesOf(grid, (cell) => (edge.includes(cell) ? 'ship_wall' : undefined));
    for (const cell of edge) {
      const looks = cellsLookedTo(cell, lines, grid);
      expect(looks.some((look) => inside.includes(look))).toBe(true);
      expect(looks.some((look) => look >= 0 && !inside.includes(look))).toBe(true);
      expect(looks).not.toContain(WITHIN_WALLS);
    }
  });
});

describe('walls that run straight over squares', () => {
  const grid = gridOf(GridType.SQUARE);
  const at = (col: number, row: number) => cellIndexOf(grid, col, row);
  const linesOver = (cells: readonly number[], kit = 'ship_wall') =>
    wallLinesOf(grid, (cell) => (cells.includes(cell) ? kit : undefined));
  /** A wall going along a row, and from its end down and on by a cell at a time. */
  const stair = (steps: number) => {
    const cells = [at(3, 3), at(4, 3)];
    for (let step = 0; step < steps; step++) cells.push(at(5 + step, 3 + step), at(5 + step, 4 + step));
    return cells;
  };

  it('are one wall aslant where they go down as a stair, every step of it on one line', () => {
    const cells = stair(3);
    const lines = linesOver(cells);
    const steps = cells.slice(2, -1).map(lines.middleOf);
    for (const { x, y } of steps) expect(x - y).toBeCloseTo(steps[0].x - steps[0].y, 6);
    expect(cells.slice(0, 2).map(lines.middleOf)).toEqual(cells.slice(0, 2).map((cell) => cellCenterOf(grid, cell)));
  });

  it('are set back square by square where there is but one step, and of any other kind', () => {
    const one = [...stair(1), at(6, 4), at(7, 4)];
    expect(one.map(linesOver(one).middleOf)).toEqual(one.map((cell) => cellCenterOf(grid, cell)));
    const other = stair(3);
    expect(other.map(linesOver(other, 'timber_wall').middleOf)).toEqual(other.map((cell) => cellCenterOf(grid, cell)));
  });

  it('go on over a bulwark into the side of a cabin as one line', () => {
    const hexes = gridOf(GridType.HEX_VERTICAL);
    const row = Array.from({ length: 8 }, (_, col) => cellIndexOf(hexes, 3 + col, 5));
    const mixed = wallLinesOf(hexes, (cell) => {
      const spot = row.indexOf(cell);
      return spot < 0 ? undefined : spot < 4 ? 'ship_wall' : 'ship_rail_wall';
    });
    const ys = row.map((cell) => mixed.middleOf(cell).y);
    expect(Math.max(...ys) - Math.min(...ys)).toBeLessThan(1e-6);
  });
});
