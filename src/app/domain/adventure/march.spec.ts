import { planMarch } from '@axe/domain/adventure/march';
import { GROUND, openGround } from '@axe/domain/rules5e/battle-ground';

describe('planMarch', () => {
  const COLS = 12;
  const at = (col: number, row: number) => row * COLS + col;
  const man = (col: number, row: number) => ({ at: at(col, row), span: 1 });
  const none: ReadonlySet<number> = new Set();
  const free = { taken: none, shut: none, stepsOf: (_: number, way: readonly number[]) => way.length - 1 };
  const apart = (cell: number, col: number, row: number) =>
    Math.max(Math.abs((cell % COLS) - col), Math.abs(Math.floor(cell / COLS) - row));

  it('brings everybody up beside the one they go with, each on ground of its own', () => {
    const ground = openGround(COLS, 10);
    const ways = planMarch(ground, man(8, 5), [man(0, 5), man(1, 5), man(0, 6)], free);
    const ends = ways.map((way) => way.at(-1)!);
    expect(new Set([at(8, 5), ...ends]).size).toBe(4);
    expect(ends.map((end) => apart(end, 8, 5))).toEqual([1, 1, 1]);
    expect(ends.every((end) => end % COLS <= 8)).toBe(true);
    expect(ways.map(([first]) => first)).toEqual([at(0, 5), at(1, 5), at(0, 6)]);
  });

  it('lines them up behind in a passage, the nearest first, and lets the one in front turn back through them', () => {
    const ground = openGround(COLS, 1);
    expect(planMarch(ground, man(6, 0), [man(2, 0), man(4, 0)], free).map((way) => way.at(-1))).toEqual([
      at(4, 0),
      at(5, 0),
    ]);
    const back = planMarch(ground, man(5, 0), [man(5, 0), man(4, 0)], free);
    expect(new Set([at(5, 0), ...back.map((way, index) => way.at(-1) ?? at(5 - index, 0))]).size).toBe(3);
  });

  it('lets one past the one they go with where there is no other room', () => {
    const ground = openGround(COLS, 1);
    const ways = planMarch(ground, man(1, 0), [man(1, 0), man(0, 0)], free);
    expect(ways).toEqual([
      [at(1, 0), at(0, 0)],
      [at(0, 0), at(1, 0), at(2, 0)],
    ]);
  });

  it('leaves whoever is beside already and whoever is cut off where they are', () => {
    const ground = openGround(COLS, 3);
    for (const row of [0, 1, 2]) ground.cells[at(6, row)] |= GROUND.solid;
    expect(planMarch(ground, man(3, 1), [man(4, 1), man(9, 1)], free)).toEqual([[], []]);
  });

  it('goes round ground that is not to be set foot on, and stops on nobody else', () => {
    const ground = openGround(COLS, 3);
    const shut = new Set([at(4, 0), at(4, 1)]);
    const taken = new Set([at(5, 0), at(5, 1), at(5, 2), at(6, 0), at(6, 2)]);
    const [way] = planMarch(ground, man(6, 1), [man(0, 1)], { ...free, shut, taken });
    expect(way.some((cell) => shut.has(cell))).toBe(false);
    expect(way).toContain(at(4, 2));
    expect(way.at(-1)! % COLS).toBe(7);
  });

  it('stops one as far along its way as it may go, and short of where another has come to stand', () => {
    const ground = openGround(COLS, 1);
    const stepsOf = (index: number, way: readonly number[]) => (index === 0 ? 1 : Math.min(2, way.length - 1));
    const ways = planMarch(ground, man(9, 0), [man(3, 0), man(2, 0)], { ...free, stepsOf });
    expect(ways).toEqual([
      [at(3, 0), at(4, 0)],
      [at(2, 0), at(3, 0)],
    ]);
  });
});
