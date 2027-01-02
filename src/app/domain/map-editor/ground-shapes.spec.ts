import {
  flightBetween,
  levelledTo,
  rampLaid,
  stairsLaid,
  treadsAlong,
  treadsOfCells,
  unlevelled,
} from '@axe/domain/map-editor/ground-shapes';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import type { GroundChunkData } from '@axe/domain/tabletop/ground/ground-chunk-data';
import { groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { overlaid } from '@axe/domain/tabletop/ground/tread-laying';
import { landingHeightsOn } from '@axe/domain/tabletop/move/landing-height';

const GRID = cellGridOf(20, 12, 50, GridType.SQUARE);
const cellsIn = (x0: number, y0: number, x1: number, y1: number, cols = 20) => {
  const cells = new Set<number>();
  for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) cells.add(y * cols + x);
  return cells;
};
const stone = { face: 'masonry', digs: false } as const;
const LOOK = { width: 2, rise: 1, free: false };

/** Ground raised by two cells from 8,0 to 14,6. */
function raised(): GroundChunkData[] {
  return levelledTo([], groundSurfaceOf([]), treadsOfCells(cellsIn(8, 0, 14, 6), GRID), { ...stone, height: 2 });
}

describe('shaping the ground in steps', () => {
  it('raises the cells drawn over to a height, and leaves what stands higher among them as it is', () => {
    const low = raised();
    const more = levelledTo(low, groundSurfaceOf(low), treadsOfCells(cellsIn(6, 0, 10, 6), GRID), {
      ...stone,
      height: 1,
    });
    const ground = groundSurfaceOf(overlaid(low, more));
    expect([5.5, 6.5, 8.5, 13.5, 14.5].map((x) => ground.heightAt(x, 2.5))).toEqual([0, 1, 2, 2, 0]);
  });

  it('digs to a depth, and no deeper ground is filled by it', () => {
    const places = treadsOfCells(cellsIn(2, 2, 6, 6), GRID);
    const pit = levelledTo([], groundSurfaceOf([]), places, { face: 'earth', digs: true, height: -1 });
    const shallow = levelledTo(pit, groundSurfaceOf(pit), places, { face: 'earth', digs: true, height: -0.5 });
    expect(groundSurfaceOf(overlaid(pit, shallow)).heightAt(3.5, 3.5)).toBe(-1);
    expect(groundSurfaceOf(overlaid(pit, unlevelled(pit, places))).heightAt(3.5, 3.5)).toBe(0);
  });

  it('follows the way of the hand, as wide as the brush, and no further than the board', () => {
    const places = treadsAlong(
      [
        { x: 1, y: 1 },
        { x: 5, y: 1 },
      ],
      1,
      GRID
    );
    const at = (x: number, y: number) => places.some(([a, b]) => a === x * 4 && b === y * 4);
    expect([at(3, 0.5), at(3, 1.75), at(3, 2.25)]).toEqual([true, true, false]);
    expect(places.every(([a, b]) => a >= 0 && b >= 0)).toBe(true);
  });

  it('draws a stair from the foot of what is higher up to it, whichever way it was drawn', () => {
    const ground = groundSurfaceOf(raised());
    const up = flightBetween(ground, GRID, { x: 10.4, y: 9.5 }, { x: 10.6, y: 4.2 }, LOOK)!;
    expect(up).toMatchObject({ foot: { x: 10, y: 10 }, way: { x: 0, y: -1 }, length: 4, low: 0, high: 2 });
    const down = flightBetween(ground, GRID, { x: 10.4, y: 4.2 }, { x: 10.6, y: 9.5 }, LOOK)!;
    expect(down).toMatchObject({ way: up.way, length: 4, low: 0, high: 2 });
    expect(down.foot.y).toBe(10);
  });

  it('climbs by itself as far as it is told where it leads to nothing', () => {
    const flight = flightBetween(groundSurfaceOf([]), GRID, { x: 2.5, y: 2.5 }, { x: 5.5, y: 2.5 }, LOOK)!;
    expect(flight).toMatchObject({ foot: { x: 2, y: 3 }, way: { x: 1, y: 0 }, length: 4, low: 0, high: 1 });
  });

  it('cuts steps a foot is lifted by into the ground, which a piece walks up a cell at a time', () => {
    const chunks = raised();
    const ground = groundSurfaceOf(chunks);
    const flight = flightBetween(ground, GRID, { x: 10.4, y: 8.5 }, { x: 10.6, y: 4.2 }, LOOK)!;
    const made = groundSurfaceOf(overlaid(chunks, stairsLaid(chunks, ground, GRID, flight, 'masonry')));
    const heights = Array.from({ length: 12 }, (_, step) => made.heightAt(10.5, 8.9 - step * 0.25));
    const rises = heights.slice(1).map((height, at) => height - heights[at]);
    expect(Math.max(...rises)).toBeLessThan(0.45);
    expect(Math.min(...rises)).toBeGreaterThanOrEqual(0);
    expect(made.heightAt(10.5, 5.9)).toBe(2);
    expect([8.9, 12.1].map((x) => made.heightAt(x, 7.5))).toEqual([0, 0]);

    const walked = landingHeightsOn(GRID, [], made);
    const column = [9, 8, 7, 6, 5].map((row) => walked[row * 20 + 10] / 50);
    column.slice(1).forEach((height, at) => expect(height - column[at]).toBeLessThanOrEqual(1));
  });

  it('brings the ground to a slope from the foot to the head, without a step in it', () => {
    const chunks = raised();
    const ground = groundSurfaceOf(chunks);
    const flight = flightBetween(ground, GRID, { x: 10.4, y: 9.5 }, { x: 10.6, y: 4.2 }, LOOK)!;
    const made = groundSurfaceOf(overlaid(chunks, rampLaid(chunks, ground, GRID, flight, 'earth')));
    for (const far of [0.1, 1, 2.3, 3, 3.9]) expect(made.heightAt(9.6, 10 - far)).toBeCloseTo(far / 2, 1);
    expect(made.heightAt(10.5, 5.5)).toBe(2);
    expect([8.9, 11.1].map((x) => made.heightAt(x, 8))).toEqual([0, 0]);
    expect(made.treads!.at(40, 32)).toMatchObject({ sloped: true, dressed: false });
    const paved = groundSurfaceOf(rampLaid(chunks, ground, GRID, flight, 'timber'));
    expect(paved.treads!.at(40, 32)).toMatchObject({ sloped: true, dressed: true });
  });

  it('comes down into a pit from its rim', () => {
    const pit = levelledTo([], groundSurfaceOf([]), treadsOfCells(cellsIn(2, 2, 8, 8), GRID), {
      ...{ face: 'earth', digs: true },
      height: -1,
    });
    const ground = groundSurfaceOf(pit);
    const flight = flightBetween(ground, GRID, { x: 0.5, y: 4.5 }, { x: 5.5, y: 4.5 }, { ...LOOK, width: 1 })!;
    expect(flight).toMatchObject({ foot: { x: 6, y: 4.5 }, way: { x: -1, y: 0 }, length: 4, low: -1, high: 0 });
  });

  it.each([GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
    'raises whole cells of a board of hexes, on grid %s',
    (type) => {
      const grid = cellGridOf(8, 8, 50, type);
      const places = treadsOfCells(new Set([27]), grid);
      expect(places.length).toBeGreaterThan(13);
      expect(places.length).toBeLessThan(23);
      const ground = groundSurfaceOf(levelledTo([], groundSurfaceOf([]), places, { ...stone, height: 1 }));
      expect(landingHeightsOn(grid, [], ground)[27] / 50).toBe(1);
    }
  );
});
