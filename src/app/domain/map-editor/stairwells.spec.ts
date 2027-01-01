import { stepsOfFlight } from '@axe/domain/map-editor/block-stairs';
import { type Flight, flightBetween, stairsLaid } from '@axe/domain/map-editor/ground-shapes';
import { clearForStairs, SPIRAL_STAIR, wellsOverGround, wellsOverStairs } from '@axe/domain/map-editor/stairwells';
import { bundledThing } from '@axe/domain/map-editor/thing-catalogue';
import { areaOf, isWithin } from '@axe/domain/tabletop/convex-outline';
import { cellCenterOf, cellCount, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { GridType } from '@axe/domain/tabletop/game-table';
import { FLAT_GROUND, groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { placeableModelOf } from '@axe/domain/tabletop/placeable-models';

const FLOOR = 2.5;
const LOOK = { rise: FLOOR, upTo: FLOOR };

/** A stair of the ground, four cells long unless told, running so many degrees round from a point. */
function stairOf(type: GridType, turn: number, { width = 2, free = true, x = 8, y = 7, upTo = FLOOR, long = 4 } = {}) {
  const grid = cellGridOf(16, 14, 50, type);
  const angle = (turn * Math.PI) / 180;
  const to = { x: x + long * Math.cos(angle), y: y + long * Math.sin(angle) };
  const flight = flightBetween(FLAT_GROUND, grid, { x, y }, to, { ...LOOK, upTo, width, free })!;
  const chunks = stairsLaid([], FLAT_GROUND, grid, flight, 'timber');
  return { grid, flight, chunks, ground: groundSurfaceOf(chunks) };
}

const TURNS = [0, 15, 30, 45, 60, 77, 90, 122, 180, 210, 270, 333];

describe('what is cut out of a floor for a stair of the ground', () => {
  it.each(TURNS)('is the stair itself, turned %s degrees', (turn) => {
    const { grid, flight, ground } = stairOf(GridType.HEX_VERTICAL, turn);
    const wells = wellsOverGround(ground, FLOOR, grid);

    expect(wells).toHaveLength(1);
    // No wider than the stair but for where somebody stands on the teeth of its edge, and no narrower than those are deep.
    const beside = areaOf(wells[0]) - flight.length * flight.width;
    expect(beside).toBeLessThan(1);
    expect(beside).toBeGreaterThan(-1.5);
    const onto = { x: flight.foot.x + flight.way.x * 2, y: flight.foot.y + flight.way.y * 2 };
    expect(isWithin(wells[0], onto, 0.8)).toBe(true);
  });

  it.each([GridType.SQUARE, GridType.HEX_VERTICAL, GridType.HEX_HORIZONTAL])(
    'takes in the middle of every cell somebody stands on the stair in, on a grid of kind %s',
    (type) => {
      for (const turn of TURNS) {
        for (const [x, y] of [
          [8, 7],
          [8.2, 7.45],
        ]) {
          const { grid, ground } = stairOf(type, turn, { width: 1, x, y });
          const [well] = wellsOverGround(ground, FLOOR, grid);
          for (let cell = 0; cell < cellCount(grid); cell++) {
            const middle = cellCenterOf(grid, cell);
            const [inX, inY] = [middle.x / 50, middle.y / 50];
            if (ground.heightAt(inX, inY) > 0) expect(isWithin(well, { x: inX, y: inY }, -1e-6)).toBe(true);
          }
        }
      }
    }
  );

  it.each([50, 80, 97])(
    'runs the way a long one does that was drawn along no way of so many round, as %s degrees',
    (turn) => {
      const { grid, ground } = stairOf(GridType.HEX_VERTICAL, turn, { x: 7, y: 3, long: 9, width: 1 });
      expect(wellsOverGround(ground, FLOOR, grid)).toHaveLength(1);
    }
  );

  it('is as wide and as long as it to a hair where it runs along the cells', () => {
    const { grid, ground } = stairOf(GridType.SQUARE, 0, { free: false, x: 6.5, y: 7.5, width: 1 });
    const [well] = wellsOverGround(ground, FLOOR, grid);
    expect(well.map(({ x, y }) => [x, y].map((value) => Math.round(value * 1e6) / 1e6))).toEqual([
      [6, 7],
      [11, 7],
      [11, 8],
      [6, 8],
    ]);
  });

  it('follows the treads where two stairs meet at a corner, which are no rectangle', () => {
    const { grid, flight, chunks, ground } = stairOf(GridType.SQUARE, 0, { free: false, x: 4.5, y: 7.5, width: 1 });
    const other: Flight = { ...flight, foot: { x: 8.5, y: 4 }, way: { x: 0, y: 1 }, length: 3 };
    const both = groundSurfaceOf(stairsLaid(chunks, ground, grid, other, 'timber'));
    const wells = wellsOverGround(both, FLOOR, grid);

    expect(wells.length).toBeGreaterThan(1);
    const isOpen = (x: number, y: number) => wells.some((well) => isWithin(well, { x, y }));
    expect([isOpen(5.1, 7.5), isOpen(8.4, 4.6), isOpen(5.1, 4.6)]).toEqual([true, true, false]);
  });

  it('is nothing for a stair that comes up to no floor there', () => {
    const { grid, ground } = stairOf(GridType.HEX_VERTICAL, 30, { upTo: 1 });
    expect(wellsOverGround(ground, FLOOR, grid)).toEqual([]);
    expect(wellsOverGround(FLAT_GROUND, FLOOR, grid)).toEqual([]);
  });
});

describe('what is cut out of a floor for a stair of blocks', () => {
  it('is all of its steps together, and nothing for one that comes up to no floor there', () => {
    const way = { x: Math.cos(Math.PI / 6), y: Math.sin(Math.PI / 6) };
    const flight = { foot: { x: 4, y: 4 }, way, length: 4, width: 2, low: 0, high: FLOOR };
    const how = { group: 'stair', name: 'stair', picture: 'boards', idOf: () => 'step' };
    const steps = stepsOfFlight(flight, how);

    const [well] = wellsOverStairs(steps, FLOOR);
    expect(areaOf(well)).toBeCloseTo(8, 1);
    expect(isWithin(well, { x: 4 + way.x * 2, y: 4 + way.y * 2 }, 0.99)).toBe(true);
    expect(wellsOverStairs(steps, FLOOR + 2)).toEqual([]);
  });
});

describe('what is cut out of a floor for a stair that winds round a post', () => {
  const made = bundledThing(placeableModelOf(SPIRAL_STAIR)!, 'stair');
  const stair = { ...made, id: 'stair', x: 5.5, y: 4.5, width: 1.5, depth: 1.5, turn: 30 };

  it('is as near round as few sides come, with all of the stair in it and little more', () => {
    const [well, ...more] = wellsOverStairs([stair], made.look.height);
    expect(more).toEqual([]);
    for (let at = 0; at < 24; at++) {
      const angle = (at * Math.PI) / 12;
      expect(isWithin(well, { x: 5.5 + Math.cos(angle) * 0.749, y: 4.5 + Math.sin(angle) * 0.749 })).toBe(true);
    }
    expect(areaOf(well)).toBeLessThan(1.5 * 1.5);
  });

  it('is nothing for one that comes up to another floor than that', () => {
    expect(wellsOverStairs([stair], made.look.height + 1.5)).toEqual([]);
    expect(wellsOverStairs([{ ...stair, lift: 1.5 }], made.look.height + 1.5)).toHaveLength(1);
  });
});

describe('what is left clear of a floor for the stairs up to it', () => {
  const grid = cellGridOf(16, 14, 50, GridType.SQUARE);
  const clearOf = (things: Parameters<typeof clearForStairs>[1], ground = FLAT_GROUND) =>
    clearForStairs({ ground, floorAt: FLOOR, grid }, things, FLOOR);

  it('is all of a stair of one flight and a step past its head, whichever way it is turned', () => {
    const model = placeableModelOf('prop_grandStair')!;
    for (const turn of [0, 90, 180, 270]) {
      const made = bundledThing(model, 'stair');
      const stair = { ...made, id: 'stair', x: 8, y: 7, turn, look: { ...made.look, height: FLOOR * 1.39 } };
      const clear = clearOf([stair]);
      const way = { x: Math.sin((turn * Math.PI) / 180), y: -Math.cos((turn * Math.PI) / 180) };
      const isClear = (along: number) =>
        clear.some((outline) => isWithin(outline, { x: 8 + way.x * along, y: 7 + way.y * along }));

      expect([0, stair.depth / 2 + 0.5, -stair.depth / 2 + 0.2].map(isClear)).toEqual([true, true, true]);
      expect([-stair.depth / 2 - 0.5, stair.depth / 2 + 1.6].map(isClear)).toEqual([false, false]);
    }
  });

  it('is the floor past the head of a stair of the ground as well, and nothing for one that comes up to another floor', () => {
    const { ground, flight } = stairOf(GridType.SQUARE, 0);
    const past = { x: flight.foot.x + flight.length + 0.5, y: flight.foot.y };
    const before = { x: flight.foot.x - 0.5, y: flight.foot.y };
    const clear = clearOf([], ground);

    expect(clear.some((outline) => isWithin(outline, past))).toBe(true);
    expect(clear.some((outline) => isWithin(outline, before))).toBe(false);
    expect(clearForStairs({ ground, floorAt: FLOOR * 2, grid }, [], FLOOR)).toEqual([]);
  });
});
