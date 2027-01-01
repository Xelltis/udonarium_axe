import { TOWER_REACH, TowerHull } from '@axe/domain/map-editor/tower-hull';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { cellCenterOf, cellGridOf, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { runsStraight, wallJoinsOf } from '@axe/domain/tabletop/world/wall-joins';

const WAYS = { e: { x: 1, y: 0 }, w: { x: -1, y: 0 }, s: { x: 0, y: 1 }, n: { x: 0, y: -1 } };

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'the shape of a tower on a grid of kind %s',
  (type) => {
    const grid = cellGridOf(40, 40, 50, type);
    const middle = cellIndexOf(grid, 19, 19);
    const spotOf = (cell: number) => {
      const { x, y } = cellCenterOf(grid, cell);
      return { x: x / 50, y: y / 50 };
    };
    const farOf = (cell: number) => {
      const [a, b] = [spotOf(cell), spotOf(middle)];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };

    it('is closed all round, its wall going from cell to cell beside one another, near as far out on every side', () => {
      for (let reach: number = TOWER_REACH.least; reach <= TOWER_REACH.most; reach++) {
        const hull = new TowerHull(grid, middle, reach, WAYS.e);
        expect(hull.isOnBoard).toBe(true);
        expect([...hull.within].every((cell) => farOf(cell) < reach + 0.6)).toBe(true);
        for (const cell of hull.wall) {
          expect(besideCell(grid, cell).filter((near) => hull.wall.has(near))).toHaveLength(2);
          expect(farOf(cell)).toBeGreaterThan(reach * 0.85 - 0.3);
          expect(farOf(cell)).toBeLessThan(reach * 1.13 + 0.6);
        }
      }
    });

    it('has a wall that runs straight along every side of it, aslant over squares as well, and turns at their ends alone', () => {
      const { wall } = new TowerHull(grid, middle, 6, WAYS.e);
      const joins = wallJoinsOf(grid, [{ owner: 'round', model: 'tower_wall', gap: null, cells: [...wall] }]);
      const cells = joins.get('round')!;
      const corners = cells.filter(({ arms }) => arms.length < 1 || !runsStraight(arms));
      // On hexes one that looks along a line of them is cut off, and is two corners.
      expect(corners.length).toBeGreaterThanOrEqual(isHexGrid(type) ? 6 : 8);
      expect(corners.length).toBeLessThanOrEqual(8);
    });

    it('has the small tower of its stair on the side it was drawn to, come to through the wall between, and its door across from that', () => {
      for (const toward of Object.values(WAYS)) {
        const hull = new TowerHull(grid, middle, 5, toward);
        const along = (cell: number) => {
          const [a, b] = [spotOf(cell), spotOf(middle)];
          return (a.x - b.x) * toward.x + (a.y - b.y) * toward.y;
        };
        for (const cell of hull.shaft) expect(along(cell)).toBeGreaterThan(3.5);
        expect(along(hull.entry)).toBeLessThan(-2);
        expect([hull.landing, hull.entry].every((cell) => hull.wall.has(cell))).toBe(true);
        const beside = besideCell(grid, hull.landing);
        expect(beside.some((cell) => hull.within.has(cell)) && beside.some((cell) => hull.shaft.has(cell))).toBe(true);
        expect([...hull.turret, ...hull.shaft].some((cell) => hull.wall.has(cell) || hull.within.has(cell))).toBe(
          false
        );
        for (const cell of hull.shaft) {
          const round = besideCell(grid, cell);
          expect(round.every((near) => hull.shaft.has(near) || hull.turret.has(near) || hull.wall.has(near))).toBe(
            true
          );
        }
        expect(hull.turret.has(hull.slit)).toBe(true);
        expect(new Set([...hull.lights, hull.landing, hull.entry]).size).toBe(isHexGrid(type) ? 6 : 8);
      }
    });

    it('is none where any of it would stand past the edge of the board', () => {
      expect(new TowerHull(grid, cellIndexOf(grid, 4, 19), 5, WAYS.e).isOnBoard).toBe(false);
      const edge = new TowerHull(grid, cellIndexOf(grid, 33, 19), 5, WAYS.e);
      expect([edge.isOnBoard, edge.cells.size]).toEqual([false, 0]);
      expect(new TowerHull(grid, cellIndexOf(grid, 32, 19), 5, WAYS.w).isOnBoard).toBe(true);
    });
  }
);
