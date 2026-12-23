import { FEET_A_CELL, type Reach, STEPS, type Stretch } from '@axe/domain/rules5e/battle-ground';
import { CellQueue } from '@axe/domain/rules5e/cell-queue';
import { type CellGrid, cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/**
 * The stretches of heights between two that something so many feet tall may have its foot at, past what fills the air
 * there: over the top of each of those, or with all of itself under the foot of it.
 */
export function stretchesPast(between: Stretch, tall: number, fills: readonly Stretch[]): readonly Stretch[] {
  let free: readonly Stretch[] = between.low <= between.high ? [between] : [];
  for (const { low, high } of fills) {
    free = free.flatMap((one) => {
      if (one.low >= high || one.high + tall <= low) return [one];
      return [
        { low: one.low, high: Math.min(one.high, low - tall) },
        { low: Math.max(one.low, high), high: one.high },
      ].filter((part) => part.low <= part.high);
    });
  }
  return free;
}

/**
 * A way to take a step through the air: the heights it is taken between, which one is among as it sets out and as it
 * comes to the cell alike, so that it cuts the corner of nothing that fills the air beside it.
 */
export interface Passage extends Stretch {
  /** Those of them it may come to the cell at, for whoever is there; all of them where nothing is said. */
  readonly ends?: Stretch;
  /** The heights there are for it at the cell it comes to, to go straight up and down between. */
  readonly column: Stretch;
  /** The feet of moving the step takes, rising or sinking by no more than it goes across. */
  readonly feet: number;
}

/** The air over a board, as one that goes about in it finds it. */
export interface Air {
  /** The heights there are for it where it is, to go straight up and down between. */
  readonly column: Stretch;
  /** Every way there is to take a step from a cell to one beside it. */
  readonly passages: (from: number, to: number) => readonly Passage[];
  /** How many feet of moving it takes at a cell to go straight from so high up to so high, either way. */
  readonly climbs: (cell: number, from: number, to: number) => number;
  /** The lowest it is of its own will over a cell: the ground, or the floor of the pit it is down in. */
  readonly floor: (cell: number) => number;
  /** Whether it may stay over a cell so high up. */
  readonly mayRest: (cell: number, up: number) => boolean;
  /** Whether each foot up or down takes a foot of moving more, on the way across too, as on the ethereal plane. */
  readonly isThick?: boolean;
}

/** A place in the air: over a cell, so many feet up. */
export interface AirSpot {
  readonly at: number;
  readonly up: number;
}

/** Where one may have got to over a cell by some way: any of these heights, for the feet of moving it has gone. */
interface Aloft extends Stretch {
  readonly at: number;
  /** The heights there are for it there, to go straight up and down between. */
  readonly column: Stretch;
  readonly feet: number;
  /** Which of those heights it is at for just those feet in thick air, each foot up or down from it taking one more. */
  readonly point: number;
  /** What was dreaded on the way there, and how little it likes a way as long as another: both besides the feet. */
  readonly dread: number;
  readonly lean: number;
  /** Where it was a step before, and the way it took from there. */
  readonly before?: Aloft;
  readonly by?: Passage;
}

/** A height, or the nearest to it of those of a stretch. */
function into(up: number, { low, high }: Stretch): number {
  return Math.min(Math.max(up, low), high);
}

/** What of a stretch is in another, or the end of that other nearest to it. */
function partIn(one: Stretch, other: Stretch): Stretch {
  if (one.high < other.low) return { low: other.low, high: other.low };
  if (one.low > other.high) return { low: other.high, high: other.high };
  return { low: Math.max(one.low, other.low), high: Math.min(one.high, other.high) };
}

/** What going straight up or down at a cell takes one that goes nowhere across. */
export function feetStraight(air: Air, cell: number, from: number, to: number): number {
  return air.climbs(cell, from, to) * (air.isThick ? 2 : 1);
}

/** What it takes one that has got over a cell to be so high up there. */
function feetTo(air: Air, on: Aloft, up: number): number {
  return air.climbs(on.at, into(up, on), up) + (air.isThick ? air.climbs(on.at, on.point, up) : 0);
}

/** What a way to be over a cell weighs, its feet and all else that tells against it. */
function weightOf({ feet, dread, lean }: Aloft): number {
  return feet + dread + lean;
}

/** The heights a step may be set out on at, of those there are where one is. */
function settingOut(column: Stretch, by: Passage): Stretch {
  const { low, high } = by.ends ?? by;
  return {
    low: Math.max(by.low, column.low, low - FEET_A_CELL),
    high: Math.min(by.high, column.high, high + FEET_A_CELL),
  };
}

/** One having taken a step, straight up or down first as far as it has to for it; nothing where it cannot. */
function stepped(air: Air, was: Aloft, to: number, by: Passage): Aloft | undefined {
  const sets = settingOut(was.column, by);
  if (sets.low > sets.high) return undefined;
  const ends = by.ends ?? by;
  const part = partIn(was, sets);
  const out = air.isThick ? into(was.point, sets) : part.low;
  const point = into(out, ends);
  const slants = air.isThick ? air.climbs(was.at, out, point) : 0;
  const feet = was.feet + feetTo(air, was, out) + by.feet + slants;
  if (!(feet < Infinity)) return undefined;
  return {
    at: to,
    low: Math.max(part.low - FEET_A_CELL, ends.low),
    high: Math.min(part.high + FEET_A_CELL, ends.high),
    column: by.column,
    feet,
    point,
    dread: was.dread,
    lean: was.lean,
    before: was,
    by,
  };
}

/** Whether another way to be over the same cell takes one there no dearer to any height at all. */
function isOutdone(air: Air, one: Aloft, others: readonly Aloft[]): boolean {
  const heights = [one.low, one.high, one.point];
  return others.some(
    (other) =>
      other.column.low === one.column.low &&
      other.column.high === one.column.high &&
      heights.every((up) => weightOf(other) + feetTo(air, other, up) <= weightOf(one) + feetTo(air, one, up))
  );
}

/** One as it is before it goes anywhere. */
function atFirst({ column }: Air, { at, up }: AirSpot): Aloft {
  return { at, low: up, high: up, column, feet: 0, point: up, dread: 0, lean: 0 };
}

/** How one comes to rest over a cell. */
interface Rest {
  readonly on: Aloft;
  /** How high up; nothing where it may not stay there. */
  readonly up?: number;
  /** The feet of moving the whole way takes. */
  readonly feet: number;
}

/**
 * Of the ways one has got over a cell by, that which brings it to rest there nearest to as high as it means to be, or
 * as high as the air lets it, within so many feet; of several the least dear; nothing where they all take more.
 */
function restOf(air: Air, ways: readonly Aloft[], aim: number, feet: number): Rest | undefined {
  let best: (Rest & { off: number; weight: number }) | undefined;
  for (const on of ways) {
    const { low, high } = on.column;
    const goal = Math.min(Math.max(aim, air.floor(on.at)), high);
    const mayRest = goal >= low && air.mayRest(on.at, goal);
    const straight = feetTo(air, on, into(goal, on.column));
    if (on.feet + straight > feet) continue;
    const off = mayRest ? Math.abs(goal - aim) : Infinity;
    const weight = weightOf(on) + straight;
    if (best && (off > best.off || (off === best.off && weight >= best.weight))) continue;
    best = { on, ...(mayRest ? { up: goal } : {}), feet: on.feet + straight, off, weight };
  }
  return best;
}

/** The way one has come, from where it set out. */
function wayOf(on: Aloft): Aloft[] {
  const back: Aloft[] = [];
  for (let one: Aloft | undefined = on; one; one = one.before) back.push(one);
  return back.reverse();
}

/**
 * Every cell one that goes through the air can get to within so many feet, to be so high up there or as high as the air
 * lets it, by the way that takes it least.
 *
 * A step across is one up or down as well, as far as it goes: the feet a way takes are the more of those across and
 * those between how high it sets out and how high it comes to rest, but for what lies in between that it has to go
 * over, or under. What is dreaded is weighed along with the feet, and left out of those counted.
 */
export function reachThrough(
  grid: CellGrid,
  air: Air,
  start: AirSpot,
  aim: number,
  feet: number,
  dread?: (from: AirSpot, to: AirSpot) => number
): Reach {
  const count = grid.cols * grid.rows;
  const settled: Aloft[][] = [];
  const open: Aloft[] = [];
  const queue = new CellQueue();
  const keeps = Math.max(start.up, aim);
  const add = (one: Aloft): void => {
    if (isOutdone(air, one, settled[one.at] ?? [])) return;
    queue.push(open.length, weightOf(one));
    open.push(one);
  };
  const risen = (at: number, from: number, to: number): number =>
    from === to ? 0 : (dread?.({ at, up: from }, { at, up: to }) ?? 0);
  add(atFirst(air, start));
  for (let nth = queue.pop(); nth >= 0; nth = queue.pop()) {
    const was = open[nth];
    const { at } = was;
    if (isOutdone(air, was, settled[at] ?? [])) continue;
    (settled[at] ??= []).push(was);
    const col = at % grid.cols;
    const row = Math.floor(at / grid.cols);
    for (const [dx, dy] of STEPS) {
      const to = cellIndexOf(grid, col + dx, row + dy);
      if (to < 0) continue;
      for (const by of air.passages(at, to)) {
        const on = stepped(air, was, to, by);
        if (!on || on.feet > feet) continue;
        const feared = dread?.({ at, up: into(keeps, was) }, { at: to, up: into(keeps, on) }) ?? 0;
        add({ ...on, dread: on.dread + feared, lean: on.lean + (dx !== 0 && dy !== 0 ? 0.01 : 0) });
      }
    }
  }
  const rests: (Rest | undefined)[] = [];
  const takes = new Float64Array(count).fill(Infinity);
  const dreaded = new Float64Array(count);
  settled.forEach((ways, cell) => {
    const rest = restOf(air, ways, aim, feet);
    if (!rest) return;
    rests[cell] = rest;
    takes[cell] = rest.feet;
    const { on, up: comes = into(keeps, on) } = rest;
    dreaded[cell] = on.dread + risen(cell, into(keeps, on), comes);
  });
  return {
    feet: takes,
    dread: dreaded,
    stops: (cell) => rests[cell]?.up !== undefined,
    up: (cell) => rests[cell]?.up ?? 0,
    way: (cell) => {
      const rest = rests[cell];
      return rest ? wayOf(rest.on).map(({ at }) => at) : [];
    },
  };
}

/** The next step of a flight along a way. */
export interface Leg {
  /** How high up it sets out at, having gone straight up or down to that. */
  readonly sets: number;
  /** How high up it comes to the next cell at. */
  readonly comes: number;
  /** The feet of moving the step takes, rising or sinking on the way among them where that counts. */
  readonly feet: number;
}

/** A flight along a way, as it lies ahead. */
export interface Flight {
  /** The next step of it; nothing at the end of the way, or where there is no going on. */
  readonly next?: Leg;
  /** How high up it ends, where it gets to the end of the way and may stay there. */
  readonly ends?: number;
  /** The feet of moving all of it takes. */
  readonly feet: number;
}

/** How one gets along a way, by the least dear of what steps there are; as far as those go where they end before it does. */
function restAlong(
  air: Air,
  way: readonly number[],
  up: number,
  aim: number,
  feet: number
): Rest & { isWhole: boolean } {
  let ways: Aloft[] = [atFirst(air, { at: way[0], up })];
  for (let nth = 1; nth < way.length; nth++) {
    const next = ways
      .flatMap((was) => air.passages(was.at, way[nth]).map((by) => stepped(air, was, way[nth], by)))
      .filter((one) => one !== undefined)
      .sort((one, other) => one.feet - other.feet);
    const kept: Aloft[] = [];
    for (const one of next) if (!isOutdone(air, one, kept)) kept.push(one);
    if (kept.length < 1) return { on: ways[0], feet: Infinity, isWhole: false };
    ways = kept;
  }
  const rest = restOf(air, ways, aim, feet) ?? restOf(air, ways, aim, Infinity);
  return { ...(rest ?? { on: ways[0], feet: Infinity }), isWhole: rest !== undefined };
}

/**
 * How one so high up flies along a way, the first cell of it where it is, to be so high at the end of it, or as high as
 * the air lets it there within the feet it has.
 *
 * It stays as high as it is, or as it means to be, for as long as it may, rising first and coming down last; it goes
 * higher only over what is in the way, for which it begins to rise early enough to do so on the way across, and it is
 * down in time for what it has to go under. Where each foot up or down counts, it goes neither up nor down but for that.
 */
export function flightAlong(air: Air, way: readonly number[], up: number, aim: number, feet = Infinity): Flight {
  const { on, up: ends, feet: all, isWhole } = restAlong(air, way, up, aim, feet);
  const told = { ...(ends === undefined ? {} : { ends }), feet: isWhole ? all : Infinity };
  const steps = wayOf(on).flatMap(({ before, by }) =>
    before && by ? [{ by, sets: settingOut(before.column, by), comes: by.ends ?? by }] : []
  );
  if (steps.length < 1) return told;
  const last = steps[steps.length - 1].comes;
  let asks: Stretch = ends === undefined ? last : { low: into(ends, last), high: into(ends, last) };
  for (let nth = steps.length - 1; nth > 0; nth--) {
    const [{ comes }, { sets }] = [steps[nth - 1], steps[nth]];
    const lets = { low: into(sets.low, comes), high: into(sets.high, comes) };
    asks = { low: into(asks.low - FEET_A_CELL, lets), high: into(asks.high + FEET_A_CELL, lets) };
  }
  const [{ by, sets, comes }] = steps;
  let out = into(up, sets);
  const rises = Math.min(asks.low - FEET_A_CELL, sets.high);
  if (rises > out) {
    const straight = feetStraight(air, way[0], up, rises);
    if (straight + restAlong(air, way, rises, aim, feet - straight).feet <= all) out = rises;
  }
  const keeps = into(air.isThick ? up : Math.max(up, ends ?? up), asks);
  const goes = into(into(keeps, { low: out - FEET_A_CELL, high: out + FEET_A_CELL }), comes);
  const slants = air.isThick ? air.climbs(way[0], out, goes) : 0;
  return { ...told, next: { sets: out, comes: goes, feet: by.feet + slants } };
}
