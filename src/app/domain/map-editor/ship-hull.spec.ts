import { ShipHull } from '@axe/domain/map-editor/ship-hull';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import type { Side } from '@axe/domain/tabletop/cell-steps';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';

const GRIDS = [GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL];
const BOWS: readonly Side[] = ['n', 'e', 's', 'w'];

describe.each(GRIDS.flatMap((type) => BOWS.map((bow) => ({ type, bow }))))(
  'the hull of a ship with its bow to $bow, on a grid of kind $type',
  ({ type, bow }) => {
    const grid = cellGridOf(40, 40, 50, type);
    const hullOf = (long: number, across: number) => {
      const isLevel = bow === 'e' || bow === 'w';
      const box = { col: 4, row: 4, width: isLevel ? long : across, height: isLevel ? across : long };
      return new ShipHull(box, bow, grid);
    };

    it.each([
      [13, 5],
      [22, 7],
      [21, 6],
      [26, 9],
    ])('closes the ship off all round, %s by %s', (long, across) => {
      const hull = hullOf(long, across);
      expect(hull.within.size).toBeGreaterThan(long * (across - 2) * 0.5);
      for (const cell of hull.within) {
        expect(hull.side.has(cell)).toBe(false);
        for (const near of besideCell(grid, cell))
          expect(near >= 0 && (hull.side.has(near) || hull.within.has(near))).toBe(true);
      }
      // Every cell of the side goes on to two others, and the ship is as long as it was asked for.
      for (const cell of hull.side) {
        expect(besideCell(grid, cell).filter((near) => hull.side.has(near)).length).toBeGreaterThanOrEqual(2);
      }
      const along = [...hull.side].map((cell) => hull.alongOf(cell));
      expect(Math.min(...along)).toBe(0);
      expect(Math.max(...along)).toBeGreaterThanOrEqual(long - 2);
    });

    it('is drawn in to its bow, as far from one side as from the other', () => {
      const hull = hullOf(22, 7);
      const { port, starboard } = hull.sides();
      expect(starboard - port).toBeGreaterThan(4.5);
      const places = [...hull.side].map((cell) => hull.sideAt(cell));
      const most = Math.max(...places.map(({ u }) => u));
      const tips = places.filter(({ u }) => u > most - 0.1).map(({ v }) => v);
      const tip = { u: most, v: (Math.min(...tips) + Math.max(...tips)) / 2 };
      expect(Math.abs(tip.v - (port + starboard) / 2)).toBeLessThan(0.8);
      const wideAt = (u: number) => {
        const near = places.filter((one) => Math.abs(one.u - u) < 0.6).map(({ v }) => v);
        return Math.max(...near) - Math.min(...near);
      };
      expect(wideAt(tip.u)).toBeLessThan(wideAt(tip.u - 8) - 1);
    });

    it('tells where a place on the ship is on the board, and back', () => {
      const hull = hullOf(22, 7);
      const [cell] = hull.within;
      const spot = hull.spotAt(hull.onShip(cell));
      const back = {
        u: spot.x * hull.ahead.x + spot.y * hull.ahead.y,
        v: spot.x * hull.starboard.x + spot.y * hull.starboard.y,
      };
      expect(back.u).toBeCloseTo(hull.onShip(cell).u, 6);
      expect(back.v).toBeCloseTo(hull.onShip(cell).v, 6);
    });
  }
);
