import { aroundCell } from '@axe/domain/map-editor/rooms';
import {
  SEWER_WIDTHS,
  type SewerDug,
  sewerDug,
  type SewerGround,
  sewerLine,
  type SewerWidth,
} from '@axe/domain/map-editor/sewer-making';
import { cellCenterOf, cellColRow, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';

const BARE: SewerGround = { water: new Set(), floor: new Set(), built: new Set() };

/** A map as it is once a stretch is dug on it. */
function after(ground: SewerGround, dug: SewerDug): SewerGround {
  const open = new Set([...dug.water, ...dug.walk]);
  return {
    water: new Set([...ground.water, ...dug.water]),
    floor: new Set([...ground.floor, ...open, ...dug.wall]),
    built: new Set([...[...ground.built].filter((cell) => !open.has(cell)), ...dug.wall]),
  };
}

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'a stretch of sewer on a grid of kind %s',
  (type) => {
    const grid = cellGridOf(40, 34, 50, type);
    const at = (col: number, row: number) => cellIndexOf(grid, col, row);
    /** A way along this board that runs straight from cell to cell: down it, or across it where its hexes lie so. */
    const along = (from: readonly [number, number], long: number): readonly [number, number] =>
      type === GridType.HEX_HORIZONTAL ? [from[0] + long, from[1]] : [from[0], from[1] + long];
    const dig = (from: readonly [number, number], long: number, width: SewerWidth, ground = BARE) =>
      sewerDug({ from: at(...from), to: at(...along(from, long)), width }, ground, grid);

    it.each(Object.keys(SEWER_WIDTHS) as SewerWidth[])(
      'has water down the middle of it, a walkway to either side and walls all round, dug %s',
      (width) => {
        const { water, walk, wall, mouths } = dig([15, 15], 9, width);
        const open = new Set([...water, ...walk]);

        expect([...water].some((cell) => walk.has(cell) || wall.has(cell))).toBe(false);
        for (const cell of open) {
          expect(aroundCell(grid, cell).every((near) => open.has(near) || wall.has(near))).toBe(true);
        }
        const { water: half, walk: beside } = SEWER_WIDTHS[width];
        expect(water.size).toBeGreaterThanOrEqual(10 * (half * 2 + 1));
        expect(walk.size).toBeGreaterThanOrEqual(10 * beside * 2);
        // The water runs out of it at either end.
        expect(mouths.size).toBeGreaterThanOrEqual(2);
        expect([...mouths].every((cell) => wall.has(cell))).toBe(true);
      }
    );

    it('is open to another it is dug on from, their water one, and has a mouth at its far end alone', () => {
      const first = dig([15, 6], 8, 'ordinary');
      const ground = after(BARE, first);
      const on = along([15, 6], 8);
      const second = dig(on, 9, 'ordinary', ground);

      expect([...second.wall].some((cell) => first.water.has(cell) || first.walk.has(cell))).toBe(false);
      const water = new Set([...first.water, ...second.water]);
      const reached = new Set([at(15, 6)]);
      const waiting = [...reached];
      while (waiting.length > 0) {
        for (const near of aroundCell(grid, waiting.pop()!)) {
          if (!water.has(near) || reached.has(near)) continue;
          reached.add(near);
          waiting.push(near);
        }
      }
      expect(reached.size).toBe(water.size);
    });

    it('ends in the water of another it is dug from, and does not run on past it', () => {
      const first = dig([15, 4], 16, 'ordinary');
      const ground = after(BARE, first);
      const middle = type === GridType.HEX_HORIZONTAL ? at(23, 4) : at(15, 12);
      const second = sewerDug({ from: middle, to: at(28, 19), width: 'narrow' }, ground, grid);

      const { way, cells } = sewerLine(grid, middle, at(28, 19));
      const back = aroundCell(grid, middle).filter((near) => {
        const [a, b] = [cellCenterOf(grid, middle), cellCenterOf(grid, near)];
        return (b.x - a.x) * Math.cos((way * Math.PI) / 180) + (b.y - a.y) * Math.sin((way * Math.PI) / 180) < -1;
      });
      expect(cells.length).toBeGreaterThan(4);
      expect(back.filter((cell) => second.water.has(cell) && !first.water.has(cell))).toEqual([]);
    });

    it('keeps the floor of a room it is dug into, and builds no wall on it', () => {
      const room = new Set<number>();
      for (let col = 10; col < 22; col++) for (let row = 10; row < 22; row++) room.add(at(col, row));
      const ground = { ...BARE, floor: room };
      const dug = dig([15, 15], 14, 'narrow', ground);

      expect([...dug.wall].some((cell) => room.has(cell))).toBe(false);
      expect([...dug.wall].length).toBeGreaterThan(0);
    });

    it('is dug along the way over the board nearest to where the hand went, and stops at the edge', () => {
      const { water } = sewerDug({ from: at(30, 15), to: at(39, 15), width: 'wide' }, BARE, grid);
      for (const cell of water) expect(cellColRow(grid, cell).col).toBeGreaterThanOrEqual(27);
      const across = sewerDug({ from: at(8, 15), to: at(20, 16), width: 'narrow' }, BARE, grid);
      if (type === GridType.SQUARE) {
        expect([...across.water].every((cell) => cellColRow(grid, cell).row === 15)).toBe(true);
        expect(across.flow).toBe(90);
      }
    });
  }
);

describe('two stretches of sewer that meet on a grid of squares', () => {
  const grid = cellGridOf(40, 34, 50, GridType.SQUARE);
  const at = (col: number, row: number) => cellIndexOf(grid, col, row);
  const dig = (from: number, to: number, ground = BARE, width: SewerWidth = 'ordinary') =>
    sewerDug({ from, to, width }, ground, grid);

  it('cross with their water joined, and no wall where either is walked', () => {
    const first = dig(at(5, 15), at(30, 15));
    const second = dig(at(18, 5), at(18, 28), after(BARE, first));

    expect(second.water.has(at(18, 15))).toBe(true);
    expect(second.wall.has(at(18, 13)) || second.wall.has(at(18, 17)) || second.wall.has(at(18, 18))).toBe(false);
    expect(second.mouths).toEqual(new Set([at(18, 4), at(18, 29)]));
  });

  it('meet at the water of the first where the second is begun on its walkway or its wall', () => {
    const first = dig(at(5, 15), at(30, 15));
    for (const row of [16, 17, 18]) {
      const second = dig(at(18, row), at(18, 28), after(BARE, first));
      expect([16, 17, 18, 19].map((one) => second.water.has(at(18, one)))).toEqual([true, true, true, true]);
      expect(second.mouths).toEqual(new Set([at(18, 29)]));
    }
  });
});
