import type { DrawnBlock } from '@axe/domain/tabletop/drawn-block';
import { climbsFlight, FLIGHT_SHARE, flightHeightPxAt } from '@axe/domain/tabletop/flight-stair';

const CELL = 50;
/** A stair two cells wide and four long whose handrail stands over a storey of two cells, its middle at (200, 200). */
const stairTurned = (turn: number) =>
  ({
    modelIdentifier: 'prop_grandStair',
    ...{ width: 2, depth: 4, height: 2 / FLIGHT_SHARE, rotate: turn, modelTurn: '' },
    location: { x: 200 - 50, y: 200 - 100 },
  }) as unknown as DrawnBlock;

describe('a stair of one straight flight', () => {
  it('is told by its model, new and long used', () => {
    expect(climbsFlight({ modelIdentifier: 'prop_grandStair' })).toBe(true);
    expect(climbsFlight({ modelIdentifier: 'aged_grandStair' })).toBe(true);
    expect(climbsFlight({ modelIdentifier: 'prop_spiralStair' })).toBe(false);
    expect(climbsFlight({ modelIdentifier: '' })).toBe(false);
  });

  it('climbs a tread at a time from the side it faces to the storey over it, no further apart than a step to a cell', () => {
    const stair = stairTurned(0);
    const along = Array.from({ length: 41 }, (_, at) => flightHeightPxAt(stair, CELL, 200, 300 - at * 5));
    expect(along[0]).toBeCloseTo((2 * CELL) / 14, 5);
    expect(along[40]).toBeCloseTo(2 * CELL, 5);
    for (let at = 1; at < along.length; at++) expect(along[at]).toBeGreaterThanOrEqual(along[at - 1]);
    for (let at = 10; at < along.length; at++) expect(along[at] - along[at - 10]).toBeLessThanOrEqual(CELL);
    expect(flightHeightPxAt(stair, CELL, 155, 250)).toBe(flightHeightPxAt(stair, CELL, 245, 250));
  });

  it.each([
    [90, { x: -1, y: 0 }],
    [180, { x: 0, y: -1 }],
    [270, { x: 1, y: 0 }],
  ])('is come onto from the side it faces turned %i degrees', (turn, out) => {
    const at = (far: number) => flightHeightPxAt(stairTurned(turn), CELL, 200 + out.x * far, 200 + out.y * far);
    expect(at(95)).toBeCloseTo((2 * CELL) / 14, 5);
    expect(at(-95)).toBeCloseTo(2 * CELL, 5);
  });
});
