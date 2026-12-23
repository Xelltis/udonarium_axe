import { seededRandom } from '@axe/core/util/seeded-random';
import {
  type Air,
  type AirSpot,
  feetStraight,
  type Flight,
  flightAlong,
  type Passage,
  reachThrough,
  stretchesPast,
} from '@axe/domain/rules5e/air-ways';
import { type Reach, STEPS, type Stretch } from '@axe/domain/rules5e/battle-ground';
import { type CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';
import { describe, expect, it } from 'vitest';

/** The board a flight goes over: what fills the air over each cell of it, and what else there is to it. */
interface Sky {
  readonly grid: CellGrid;
  /** What fills the air over a cell, by the cell. */
  readonly fills: ReadonlyMap<number, readonly Stretch[]>;
  /** How high the ceiling lets one go. */
  readonly most: number;
  /** The cells that take twice as long. */
  readonly rough?: ReadonlySet<number>;
  /** The cells nobody may stay in below a height, as those of somebody's own friends. */
  readonly taken?: ReadonlyMap<number, number>;
  readonly tall?: number;
  readonly isThick?: boolean;
}

function gridOf(cols: number, rows: number): CellGrid {
  return { cols, rows, sizePx: 50 } as CellGrid;
}

/** The air over a sky for one that starts at a cell so high up. */
function airOf(sky: Sky, start: AirSpot): Air {
  const { grid, fills, most, rough, taken, tall = 5, isThick } = sky;
  const freeAt = (cells: readonly number[]): readonly Stretch[] =>
    stretchesPast(
      { low: 0, high: most },
      tall,
      cells.flatMap((cell) => fills.get(cell) ?? [])
    );
  const columnAt = (cell: number, among: Stretch): Stretch | undefined =>
    freeAt([cell]).find(({ low, high }) => low <= among.low && among.high <= high);
  return {
    column: columnAt(start.at, { low: start.up, high: start.up }) ?? { low: start.up, high: start.up },
    passages: (from, to) => {
      const [across, down] = [to % grid.cols, Math.floor(to / grid.cols)];
      const [col, row] = [from % grid.cols, Math.floor(from / grid.cols)];
      const sides = across !== col && down !== row ? [down * grid.cols + col, row * grid.cols + across] : [];
      return freeAt([from, to, ...sides]).flatMap((one): Passage[] => {
        const column = columnAt(to, one);
        return column ? [{ ...one, column, feet: rough?.has(to) ? 10 : 5 }] : [];
      });
    },
    climbs: (cell, from, to) => Math.abs(to - from) * (rough?.has(cell) ? 2 : 1),
    floor: () => 0,
    mayRest: (cell, up) => up >= (taken?.get(cell) ?? 0),
    ...(isThick ? { isThick } : {}),
  };
}

/** Walls standing on the ground, each so many feet high. */
function walls(...them: readonly (readonly [cell: number, high: number])[]): Map<number, Stretch[]> {
  return new Map(them.map(([cell, high]) => [cell, [{ low: -Infinity, high }]]));
}

/** One going all the way along a way, step by step, each worked out anew from where it has come to. */
function flown(sky: Sky, way: readonly number[], up: number, aim: number): { feet: number; heights: number[] } {
  let feet = 0;
  let at = up;
  const heights: number[] = [];
  let air = airOf(sky, { at: way[0], up });
  for (let nth = 0; nth < way.length; nth++) {
    const { next, ends } = flightAlong(air, way.slice(nth), at, aim);
    if (!next) {
      if (ends === undefined) return { feet: Infinity, heights };
      feet += feetStraight(air, way[nth], at, ends);
      return { feet, heights: [...heights, ends] };
    }
    feet += feetStraight(air, way[nth], at, next.sets) + next.feet;
    heights.push(next.sets, next.comes);
    at = next.comes;
    air = airOf(sky, { at: way[nth + 1], up: at });
  }
  return { feet: Infinity, heights };
}

/** The least feet to be at every cell so high up, by trying every height there is at every cell, so many feet apart. */
function bySearching(sky: Sky, start: AirSpot, by: number): Map<string, number> {
  const { grid, isThick } = sky;
  const least = new Map<string, number>([[`${start.at}@${start.up}`, 0]]);
  const open: [number, number, number][] = [[0, start.at, start.up]];
  const air = airOf(sky, start);
  while (open.length > 0) {
    open.sort(([one], [other]) => one - other);
    const [gone, at, up] = open.shift() as [number, number, number];
    if (gone > (least.get(`${at}@${up}`) ?? Infinity)) continue;
    const go = (to: number, high: number, feet: number): void => {
      const key = `${to}@${high}`;
      if (gone + feet >= (least.get(key) ?? Infinity)) return;
      least.set(key, gone + feet);
      open.push([gone + feet, to, high]);
    };
    const column = airOf(sky, { at, up }).column;
    for (const high of [up - by, up + by]) {
      if (high >= column.low && high <= column.high) go(at, high, feetStraight(air, at, up, high));
    }
    for (const [dx, dy] of STEPS) {
      const to = cellIndexOf(grid, (at % grid.cols) + dx, Math.floor(at / grid.cols) + dy);
      if (to < 0) continue;
      for (const { low, high, feet } of air.passages(at, to)) {
        if (up < low || up > high) continue;
        for (let next = up - 5; next <= up + 5; next += by) {
          if (next >= low && next <= high) go(to, next, feet + (isThick ? air.climbs(at, up, next) : 0));
        }
      }
    }
  }
  return least;
}

/** A sky by a seed: walls on the ground, what hangs in the air where that is asked for, and a ceiling. */
function skyBy(seed: number, kind: 'walls' | 'ceiling' | 'hung'): { sky: Sky; start: AirSpot; aim: number } {
  const next = seededRandom(seed * 7919 + 13);
  const pick = (count: number): number => Math.floor(next() * count);
  const grid = gridOf(7, 5);
  const count = grid.cols * grid.rows;
  const most = kind === 'walls' ? 60 : 5 * (1 + pick(8));
  const fills = new Map<number, Stretch[]>();
  for (let cell = 0; cell < count; cell++) {
    const all: Stretch[] = next() < 0.35 ? [{ low: -Infinity, high: 5 * (1 + pick(5)) }] : [];
    if (kind === 'hung' && next() < 0.2) {
      const low = 5 * (1 + pick(5));
      all.push({ low, high: low + 5 * pick(4) });
    }
    if (all.length > 0) fills.set(cell, all);
  }
  for (;;) {
    const at = pick(count);
    const up = 5 * pick(most / 5 + 1);
    const free = stretchesPast({ low: 0, high: most }, 5, fills.get(at) ?? []);
    if (free.some(({ low, high }) => up >= low && up <= high)) {
      return { sky: { grid, fills, most }, start: { at, up }, aim: 5 * pick(8) };
    }
  }
}

describe('stretchesPast', () => {
  const all = { low: 0, high: 40 };

  it('leaves the whole of the air where nothing fills it', () => {
    expect(stretchesPast(all, 5, [])).toEqual([all]);
    expect(stretchesPast({ low: 5, high: 0 }, 5, [])).toEqual([]);
  });

  it('leaves what is over a wall, and what somebody so tall fits into under one that hangs', () => {
    expect(stretchesPast(all, 5, [{ low: -Infinity, high: 20 }])).toEqual([{ low: 20, high: 40 }]);
    expect(stretchesPast(all, 10, [{ low: 20, high: 30 }])).toEqual([
      { low: 0, high: 10 },
      { low: 30, high: 40 },
    ]);
    expect(stretchesPast(all, 25, [{ low: 20, high: 30 }])).toEqual([{ low: 30, high: 40 }]);
  });

  it('passes over and under what is of no thickness at all', () => {
    expect(stretchesPast(all, 5, [{ low: 20, high: 20 }])).toEqual([
      { low: 0, high: 15 },
      { low: 20, high: 40 },
    ]);
  });

  it('takes away what each of several fills, and leaves nothing where they fill it all', () => {
    const fills = [
      { low: -Infinity, high: 10 },
      { low: 20, high: 30 },
    ];
    expect(stretchesPast(all, 5, fills)).toEqual([
      { low: 10, high: 15 },
      { low: 30, high: 40 },
    ]);
    expect(stretchesPast(all, 5, [{ low: -Infinity, high: 50 }])).toEqual([]);
  });
});

describe('reachThrough', () => {
  /** A strip of cells side by side. */
  const strip = (over: Partial<Sky> = {}): Sky => ({ grid: gridOf(8, 1), fills: new Map(), most: 60, ...over });
  const reachIn = (sky: Sky, up: number, aim: number, feet = 1000): Reach =>
    reachThrough(sky.grid, airOf(sky, { at: 0, up }), { at: 0, up }, aim, feet);

  it('takes the more of the way across and the way up or down', () => {
    const reach = reachIn(strip(), 0, 20);
    expect([1, 2, 4, 6].map((cell) => reach.feet[cell])).toEqual([20, 20, 20, 30]);
    expect(reach.feet[0]).toBe(20);
    expect([0, 1, 6].map((cell) => reach.up(cell))).toEqual([20, 20, 20]);
    expect(reachIn(strip(), 20, 0).feet[3]).toBe(20);
  });

  it('goes over a wall, rising and sinking as far as that asks beyond the way itself', () => {
    const reach = reachIn(strip({ fills: walls([2, 20]) }), 0, 0);
    expect(reach.feet[1]).toBe(5);
    expect(reach.feet[3]).toBe(15 + 3 * 5 + 20);
    expect(reach.way(3)).toEqual([0, 1, 2, 3]);
    expect(reach.feet[5]).toBe(15 + 5 * 5 + 10);
    expect(reach.feet[7]).toBe(15 + 7 * 5);
  });

  it('may not stop over a wall it means to be lower than, but may where it means to be as high', () => {
    const sky = strip({ fills: walls([2, 20]) });
    expect(reachIn(sky, 0, 0).stops(2)).toBe(false);
    expect(reachIn(sky, 0, 0).feet[2]).toBeLessThan(Infinity);
    expect(reachIn(sky, 0, 20).stops(2)).toBe(true);
    expect(reachIn(sky, 0, 20).up(2)).toBe(20);
  });

  it('comes to rest as high as the air lets it, over what hangs there where it can get there and under it else', () => {
    const under = reachIn(strip({ most: 15 }), 0, 40);
    expect(under.up(2)).toBe(15);
    expect(under.feet[2]).toBe(15);
    const bridge = strip({ fills: new Map([[2, [{ low: 15, high: 20 }]]]) });
    expect(reachIn(bridge, 0, 30).up(2)).toBe(30);
    expect(reachIn(bridge, 0, 30, 25).up(2)).toBe(10);
    expect(reachIn(bridge, 0, 30, 25).feet[2]).toBe(10);
  });

  it('gets no farther than the feet it has', () => {
    const reach = reachIn(strip(), 0, 0, 20);
    expect(reach.stops(4)).toBe(true);
    expect(reach.stops(5)).toBe(false);
    expect(reach.feet[5]).toBe(Infinity);
    expect(reach.way(5)).toEqual([]);
    expect(reachIn(strip(), 0, 25, 20).stops(1)).toBe(false);
  });

  it('does not stay where somebody else is at that height', () => {
    const sky = strip({ taken: new Map([[2, 10]]) });
    expect(reachIn(sky, 0, 0).stops(2)).toBe(false);
    expect(reachIn(sky, 0, 0).stops(3)).toBe(true);
    expect(reachIn(sky, 0, 10).stops(2)).toBe(true);
  });

  it('goes round what it dreads, and tells the dread of a way apart from its feet', () => {
    const sky = { grid: gridOf(5, 3), fills: new Map(), most: 60 };
    const start = { at: 5, up: 0 };
    const seen: AirSpot[] = [];
    const dread = (_: AirSpot, to: AirSpot): number => {
      seen.push(to);
      return to.at === 7 ? 50 : 0;
    };
    const reach = reachThrough(sky.grid, airOf(sky, start), start, 10, 1000, dread);
    expect(reach.way(9)).not.toContain(7);
    expect(reach.dread[9]).toBe(0);
    expect(reach.dread[7]).toBe(50);
    expect(reach.feet[7]).toBe(10);
    expect(seen.some(({ at, up }) => at === 7 && up === 10)).toBe(true);
  });

  it('counts each foot up or down twice where the air is thick, and once over on the way across', () => {
    const reach = reachIn(strip({ isThick: true }), 0, 10);
    expect([0, 1, 2, 4].map((cell) => reach.feet[cell])).toEqual([20, 20, 20, 30]);
  });
});

describe('flightAlong', () => {
  const along = (sky: Sky, up: number, aim: number, feet?: number): Flight =>
    flightAlong(
      airOf(sky, { at: 0, up }),
      Array.from({ length: sky.grid.cols }, (_, cell) => cell),
      up,
      aim,
      feet
    );
  const strip = (cols: number, over: Partial<Sky> = {}): Sky => ({
    grid: gridOf(cols, 1),
    fills: new Map(),
    most: 60,
    ...over,
  });
  const wayOf = (cols: number): number[] => Array.from({ length: cols }, (_, cell) => cell);

  it('stays as high as it is and comes down last', () => {
    expect(flown(strip(5), wayOf(5), 10, 0)).toEqual({ feet: 20, heights: [10, 10, 10, 10, 10, 5, 5, 0, 0] });
  });

  it('rises first to be over what is in the way in time', () => {
    expect(flown(strip(5, { fills: walls([2, 20]) }), wayOf(5), 0, 0)).toEqual({
      feet: 15 + 4 * 5 + 15,
      heights: [15, 20, 20, 20, 20, 20, 20, 15, 0],
    });
  });

  it('is down in time for what it has to go under', () => {
    const sky = strip(5, { fills: new Map([[3, [{ low: 10, high: 60 }]]]) });
    expect(flown(sky, wayOf(5), 15, 15)).toEqual({ feet: 4 * 5 + 10, heights: [15, 10, 10, 5, 5, 5, 5, 5, 15] });
  });

  it('rises no more than it has to where each foot of it counts', () => {
    const sky = strip(5, { isThick: true, fills: walls([3, 10]) });
    expect(flown(sky, wayOf(5), 0, 0)).toEqual({ feet: 4 * 5 + 10 + 20, heights: [0, 5, 5, 10, 10, 10, 10, 10, 0] });
  });

  it('tells how high up it ends and what is left to go, and no more steps at the end of the way', () => {
    expect(along(strip(3), 0, 5)).toMatchObject({ ends: 5, feet: 10 });
    expect(flightAlong(airOf(strip(3), { at: 0, up: 0 }), [0], 0, 15)).toEqual({ ends: 15, feet: 15 });
  });

  it('ends no higher than the feet it has take it, where the air has a floor in it', () => {
    const sky = strip(3, { fills: new Map([[2, [{ low: 15, high: 20 }]]]) });
    expect(along(sky, 0, 30).ends).toBe(30);
    expect(along(sky, 0, 30, 25).ends).toBe(10);
  });

  it('goes along a way that is shut farther on as far as it is not, and nowhere along one shut at once', () => {
    const shut = along(strip(3, { fills: walls([2, 100]) }), 0, 0);
    expect(shut).toEqual({ next: { sets: 0, comes: 0, feet: 5 }, feet: Infinity });
    expect(along(strip(3, { fills: walls([1, 100]) }), 0, 0)).toEqual({ feet: Infinity });
  });
});

describe('a way through the air', () => {
  it('is the least of all there are, to any cell and any height', () => {
    for (const kind of ['walls', 'ceiling', 'hung'] as const) {
      for (let seed = 0; seed < 16; seed++) {
        const { sky: made, start, aim } = skyBy(seed, kind);
        const sky = seed % 2 > 0 ? { ...made, isThick: true } : made;
        const reach = reachThrough(sky.grid, airOf(sky, start), start, aim, 1000);
        const least = bySearching(sky, start, 5);
        const goal = Math.min(aim, sky.most);
        for (let cell = 0; cell < sky.grid.cols * sky.grid.rows; cell++) {
          const told = `${kind} ${seed}: ${start.at} at ${start.up} to ${cell} at ${aim}`;
          expect(reach.stops(cell) && reach.up(cell) === goal, told).toBe(least.has(`${cell}@${goal}`));
          if (!reach.stops(cell)) continue;
          expect(reach.feet[cell], told).toBe(least.get(`${cell}@${reach.up(cell)}`));
          const went = flown(sky, reach.way(cell), start.up, aim);
          expect([went.feet, went.heights.at(-1)], told).toEqual([reach.feet[cell], reach.up(cell)]);
        }
      }
    }
  });
});
