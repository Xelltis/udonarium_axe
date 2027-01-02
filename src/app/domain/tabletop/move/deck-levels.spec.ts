import { cellCenterOf, cellCount, type CellGrid, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { groundHeightsOn } from '@axe/domain/tabletop/ground/ground-heights';
import { groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { layTreads, type TreadPlace } from '@axe/domain/tabletop/ground/tread-laying';
import { cheapestPath } from '@axe/domain/tabletop/move/cheapest-path';
import { deckLevelsOn, isDeck } from '@axe/domain/tabletop/move/deck-levels';
import { footingHeightAt, walkedHeightAt } from '@axe/domain/tabletop/move/landing-height';
import { reachableCells } from '@axe/domain/tabletop/move/reachable-cells';
import { levelsAfter, type WalkLevels } from '@axe/domain/tabletop/move/walk-levels';
import { walkedPath } from '@axe/domain/tabletop/move/walked-path';
import { Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';

const CELL = 50;

/** Two tables of rock two cells high with a gorge four cells wide between them. */
function gorge() {
  const places: TreadPlace[] = [];
  for (let b = 0; b < 48; b++) for (let a = 0; a < 48; a++) if (a < 16 || a >= 32) places.push([a, b]);
  return groundSurfaceOf(layTreads([], places, () => ({ height: 2, face: 'rock', dressed: false })));
}

/** A slab over the gorge from rim to rim, along the row given, its top level with the rock. */
function bridge(row = 5, top = 2): Terrain {
  const slab = Terrain.create('橋', 4, 1, 0.25, '', '');
  slab.mode = TerrainViewState.FLOOR;
  slab.altitude = top - 0.25;
  slab.location = { name: 'table', x: 4 * CELL, y: row * CELL };
  return slab;
}

describe.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
  'decks on a grid of kind %s',
  (type) => {
    const grid: CellGrid = cellGridOf(12, 12, CELL, type);
    const wide = (row: number, rows: number, top = 2) => {
      const slab = bridge(row, top);
      slab.depth = rows;
      return slab;
    };
    const levelsOf = (...slabs: Terrain[]) => deckLevelsOn(grid, CELL, slabs, gorge(), groundHeightsOn(grid, gorge()))!;
    const walkOf = (start: number, level: number, ...slabs: Terrain[]): WalkLevels => {
      const levels = levelsOf(...slabs);
      return {
        count: levels.count,
        start: level,
        onto: (cell, from, on) => levels.onto(cell, from, on),
      };
    };
    const at = (x: number, y: number) => {
      let best = 0;
      for (let cell = 1; cell < cellCount(grid); cell++) {
        const far = (one: number) => {
          const { x: cx, y: cy } = cellCenterOf(grid, one);
          return Math.hypot(cx - x * CELL, cy - y * CELL);
        };
        if (far(cell) < far(best)) best = cell;
      }
      return best;
    };
    const open = () => false;

    it('is one level where nothing hangs over the board', () => {
      expect(deckLevelsOn(grid, CELL, [], gorge(), null)).toBeNull();
      const low = bridge(5, 1);
      expect(isDeck(low)).toBe(false);
      expect(deckLevelsOn(grid, CELL, [low], gorge(), null)).toBeNull();
    });

    it('is walked onto from the top of the rock and under from the foot of it', () => {
      const levels = levelsOf(wide(4, 3));
      const middle = at(6, 5.5);
      expect(levels.levelFrom(middle, 2 * CELL)).toBe(1);
      expect(levels.heightOf(middle, 1)).toBe(2 * CELL);
      expect(levels.levelFrom(middle, 0)).toBe(0);
      expect(levels.levelNear(middle, 2 * CELL)).toBe(1);
      expect(levels.levelNear(middle, 10)).toBe(0);
      // Off the side of it there is no step down to the foot of the gorge.
      expect(levels.levelFrom(at(6, 9), 2 * CELL)).toBe(-1);
    });

    it('takes a walk from rim to rim, and another along the gorge under it', () => {
      const slab = wide(4, 3);
      const rim = at(3, 5.5);
      const over = reachableCells(grid, rim, 8, open, { levels: walkOf(rim, 0, slab) });
      expect([over.get(at(9, 5.5)), over.get(at(6, 9))]).toEqual([true, false]);

      const foot = at(6, 9);
      const under = reachableCells(grid, foot, 9, open, { levels: walkOf(foot, 0, slab) });
      expect([under.get(at(6, 2)), under.get(rim)]).toEqual([true, false]);

      const heights = groundHeightsOn(grid, gorge())!;
      const none = reachableCells(grid, rim, 8, open, {
        costOf: (index, from) => (Math.abs(heights[index] - heights[from]) > CELL ? Infinity : 1),
      });
      expect(none.get(at(9, 5.5))).toBe(false);
    });

    it('finds the way over it, counts the steps of it, and goes on from where that came to', () => {
      const slab = wide(4, 3);
      const [rim, far] = [at(3, 5.5), at(9, 5.5)];
      const levels = walkOf(rim, 0, slab);
      const way = cheapestPath(grid, rim, far, 12, open, { levels })!;
      expect(way[0]).toBe(rim);
      expect(way.at(-1)).toBe(far);
      expect(walkedPath(grid, way, open, { levels })).toMatchObject({ walkable: true });
      const half = way.slice(0, 4);
      expect(levelsAfter(levels, half)!.start).toBe(1);
      const down = at(6, 9);
      expect(reachableCells(grid, half.at(-1)!, 8, open, { levels: levelsAfter(levels, half) }).get(down)).toBe(false);
      expect(walkedPath(grid, [half.at(-1)!, half.at(-1)!], open, { levels }).walkable).toBe(true);
    });

    it('is not walked under over what stands on the ground there and is stepped onto, where that leaves no room', () => {
      const slab = wide(4, 3, 1.5);
      const chest = Terrain.create('箱', 1, 1, 0.9, '', '');
      chest.mode = TerrainViewState.FLOOR;
      const cell = at(6, 5.5);
      const { x, y } = cellCenterOf(grid, cell);
      chest.location = { name: 'table', x: x - CELL / 2, y: y - CELL / 2 };
      const flat = groundSurfaceOf([]);
      const beside = at(6, 4.5);
      expect(deckLevelsOn(grid, CELL, [slab], flat, null)!.onto(cell, beside, 0)).toBe(0);
      expect(deckLevelsOn(grid, CELL, [slab, chest], flat, null)!.onto(cell, beside, 0)).toBe(-1);
      chest.height = 0.1;
      expect(deckLevelsOn(grid, CELL, [slab, chest], flat, null)!.onto(cell, beside, 0)).toBe(0);
    });

    it('is not walked under where it hangs too low over the ground', () => {
      const slab = wide(4, 3, 2);
      const pit = groundSurfaceOf([]);
      slab.altitude = 1;
      const levels = deckLevelsOn(grid, CELL, [slab], pit, null)!;
      expect(levels.levelFrom(at(6, 5.5), 0)).toBe(0);
      const raised: TreadPlace[] = [];
      for (let b = 0; b < 48; b++) for (let a = 0; a < 48; a++) if (a >= 24) raised.push([a, b]);
      const step = groundSurfaceOf(layTreads([], raised, () => ({ height: 0.5, face: 'rock', dressed: false })));
      const over = deckLevelsOn(grid, CELL, [slab], step, groundHeightsOn(grid, step))!;
      expect(over.levelFrom(at(7, 5.5), 0)).toBe(-1);
    });
  }
);

describe('walking over and under a bridge', () => {
  const from = (liftPx: number) => ({ ground: gorge(), liftPx });
  const walk = (x: number, kept: number, liftPx: number) =>
    walkedHeightAt([bridge()], CELL, x * CELL, 5.5 * CELL, GridType.SQUARE, kept, from(liftPx));

  it('keeps a piece at the height of the bridge over the gorge, and at none on the rock past it', () => {
    expect(walk(4.5, 0, 2 * CELL)).toBe(2 * CELL);
    expect(walk(6.5, 2 * CELL, 0)).toBe(2 * CELL);
    expect(walk(8.5, 2 * CELL, 0)).toBe(0);
  });

  it('keeps a piece coming along the gorge on the foot of it', () => {
    expect(walk(6.5, 0, 0)).toBe(0);
  });

  it('has a piece carried off the rock stand on the bridge, and one carried along the gorge under it', () => {
    const carried = (kept: number, liftPx: number) =>
      footingHeightAt([bridge()], CELL, 6.5 * CELL, 5.5 * CELL, GridType.SQUARE, kept, from(liftPx));
    expect([carried(0, 2 * CELL), carried(0, 0)]).toEqual([2 * CELL, 0]);
  });
});
