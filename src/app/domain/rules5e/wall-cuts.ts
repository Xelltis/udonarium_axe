import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, flies, isUp } from '@axe/domain/rules5e/battle';
import {
  type BattleGround,
  FEET_A_CELL,
  feetBetween,
  footprintOf,
  GROUND,
  lineMeets,
} from '@axe/domain/rules5e/battle-ground';
import { speedOf } from '@axe/domain/rules5e/conditions';
import type { Spell, WallAsked } from '@axe/domain/rules5e/rules-data';
import { CUT_OFF, OWN_SHUT, strikesFromAfar, worthOfShutting } from '@axe/domain/rules5e/shutting-worth';
import { offersOf } from '@axe/domain/rules5e/wall-hand';
import {
  cellAlong,
  cellsOff,
  COURSES,
  laidEitherWay,
  likeliest,
  LOOKED_AT,
  mostCellsOf,
  type Placed,
  placedOn,
  type WallAim,
  type WallReckoning,
} from '@axe/domain/rules5e/wall-runs';
import {
  cellsApart,
  cutBy,
  pushesOf,
  ringAround,
  runBetween,
  toldOnce,
  wallGround,
  type WallLaid,
} from '@axe/domain/rules5e/walls';
import { cellIndexOf } from '@axe/domain/tabletop/fog/cell-grid';

/** How many turns out of a fight are as good as the whole of it: fights are seldom much longer. */
const FIGHT_TURNS = 3;

/** The share of what keeping a creature from its foes on foot is worth, for one that harms them from afar in sight. */
const SHOOTS_ON = 0.2;

/** The share of its fight a wall its foes go through at will, and it does not, takes out of a creature. */
const ONE_WAY = 0.6;

/** What it costs to have one of its own side pushed about by a wall. */
const SHOVED = 1;

/** How many of its foes a wall is thought of being laid between a side and, the strongest first. */
const CUT_FROM = 6;

/** The turns past which a creature is taken to be held up for as long as it matters whether all of them are. */
const HELD_UP = 1;

/** The steps from a cell to those beside it. */
const STEPS: readonly (readonly [number, number])[] = [
  [1, 0],
  [0, 1],
  [-1, 0],
  [0, -1],
  [1, 1],
  [-1, 1],
  [-1, -1],
  [1, -1],
];

/** A round wall about a middle, with the cells it goes over. */
interface Ring {
  readonly centre: number;
  readonly radius: number;
  readonly cells: readonly number[];
}

/** How many of its turns a creature is out of the fight for, out of those that matter. */
function shareOfFight(turns: number): number {
  return Math.min(1, Math.max(0, turns) / FIGHT_TURNS);
}

/** The rings of a wall a caster may lay about any of some cells, those within so many cells of one of them. */
function ringsNear(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  about: readonly number[],
  isFree: (cell: number) => boolean
): Ring[] {
  const { wall } = spell;
  const { grid } = battle.ground;
  const { isOpen, isNear } = wallGround(battle, caster, spell, false);
  const most = Math.max(1, Math.round((wall?.radius ?? FEET_A_CELL) / FEET_A_CELL));
  const isLaidOn = toldOnce(
    grid,
    (cell) => cell >= 0 && isOpen(cell) && isFree(cell) && (wall?.within !== 'all' || isNear(cell))
  );
  const found: Ring[] = [];
  for (let radius = most; radius >= 1; radius--) {
    const looked = new Set<number>();
    for (const cell of about) {
      for (let down = -radius; down <= radius; down++) {
        for (let across = -radius; across <= radius; across++) {
          const centre = cellAlong(grid, cell, [across, down], 1);
          if (centre < 0 || looked.has(centre)) continue;
          looked.add(centre);
          if (!isNear(centre)) continue;
          const cells = ringAround(grid, centre, radius);
          if (cells.every(isLaidOn)) found.push({ centre, radius, cells });
        }
      }
    }
  }
  return found;
}

/** Whether all of a space lies within a ring. */
function isWithin({ ground: { grid } }: Battle, { centre, radius }: Ring, cells: readonly number[]): boolean {
  return cells.every((cell) => Math.round(cellsApart(grid, centre, cell)) < radius);
}

/** The cell a ring is told by, besides its middle. */
function rimOf({ ground: { grid } }: Battle, { centre, radius, cells }: Ring): number {
  const straight = cells.find((cell) => cellsApart(grid, centre, cell) === radius);
  return straight ?? cells[0];
}

/**
 * Where each of those a wall cuts is pushed to, as told of the wall: to the one of the places it may go that comes
 * first by an order.
 */
function pushesBy(
  battle: Battle,
  cut: ReadonlySet<number>,
  rankOf: (one: Fighter, at: number) => number
): Record<string, number> | undefined {
  const { grid } = battle.ground;
  const told: Record<string, number> = {};
  const all = pushesOf(battle, cut, told);
  if (!all) return undefined;
  const taken = new Set<number>();
  for (const push of all) {
    const one = fighterOf(battle, push.who);
    if (!one) return undefined;
    const spaceAt = (at: number): number[] => footprintOf(grid, { at, span: one.span });
    const offers = offersOf(battle, one, push).filter((at) => !spaceAt(at).some((cell) => taken.has(cell)));
    if (offers.length < 1) continue;
    const at = offers.reduce((best, other) => (rankOf(one, other) < rankOf(one, best) ? other : best));
    told[push.who] = at;
    for (const cell of spaceAt(at)) taken.add(cell);
  }
  return told;
}

/**
 * How a wall that closes over what is in it best shuts foes in, by themselves: by what each is worth out of the fight
 * for as long as it takes to break out, with none of the caster’s own side in there with them, and those it cuts pushed
 * in or out by the side they are on.
 */
export function bestDome(battle: Battle, caster: Fighter, spell: Spell, by: WallReckoning): WallAim | undefined {
  const { wall } = spell;
  if (!wall) return undefined;
  const there = placedOn(battle);
  const isFoe = (one: Fighter): boolean => by.foes.includes(one);
  const shoved = (one: Fighter): number => (one.side === caster.side ? SHOVED : 0);
  const shut = new Map(
    there.map(({ one }) => [
      one,
      isFoe(one)
        ? worthOfShutting(one, by.weightOf(one), false) * shareOfFight(by.breaksIn(one))
        : one.side === caster.side
          ? -by.weightOf(one) * OWN_SHUT
          : 0,
    ])
  );
  const worthOfRing = (ring: Ring): number =>
    there.reduce((sum, { one, cells }) => {
      const isCut = cells.some((cell) => ring.cells.includes(cell));
      if (isCut)
        return (
          sum + (isFoe(one) && !wall.theirs ? (shut.get(one) ?? 0) : 0) + (wall.cuts ? by.caught(one) : 0) - shoved(one)
        );
      return isWithin(battle, ring, cells) ? sum + (one === caster ? -Infinity : (shut.get(one) ?? 0)) : sum;
    }, 0);
  const about = there.filter(({ one }) => isFoe(one)).flatMap(({ cells }) => cells);
  const likely = likeliest(
    ringsNear(battle, caster, spell, about, () => true).map((ring) => ({ ring, worth: worthOfRing(ring) }))
  );
  const worthWith = (isPushed: (one: Fighter) => boolean, isShut: (one: Fighter) => boolean): number =>
    there.reduce((sum, { one }) => {
      const cut = isPushed(one) ? (wall.cuts ? by.caught(one) : 0) - shoved(one) : 0;
      if (wall.theirs && isPushed(one)) return sum + cut;
      return sum + cut + (isShut(one) ? (one === caster ? -Infinity : (shut.get(one) ?? 0)) : 0);
    }, 0);
  let best: WallAim | undefined;
  for (const { ring } of likely) {
    const { grid } = battle.ground;
    const isIn = (one: Fighter, at: number): boolean =>
      isWithin(battle, ring, footprintOf(grid, { at, span: one.span }));
    const isCut = wall.pushes ? cutBy(battle, wall, ring) : () => false;
    const most = worthWith(isCut, (one) => (isCut(one) ? one !== caster && isFoe(one) : isIn(one, one.at)));
    if (most <= (best?.worth ?? 0)) continue;
    const pushes = wall.theirs
      ? {}
      : pushesBy(battle, new Set(ring.cells), (one, at) => (isIn(one, at) === isFoe(one) ? 0 : 1));
    const laid = pushes && laidEitherWay(battle, caster, spell, { points: [ring.centre, rimOf(battle, ring)], pushes });
    if (!laid) continue;
    const { pushed } = laid.lay;
    const worth = worthWith(
      ({ id }) => pushed.has(id),
      (one) => isIn(one, pushed.get(one.id) ?? one.at)
    );
    if (worth > (best?.worth ?? 0)) best = { laid: laid.laid, worth };
  }
  return best;
}

/** How many cells off each cell of the ground is from the nearest of some, by ways that go round what is shut. */
function stridesFrom(
  { grid, cells: ground }: BattleGround,
  from: Iterable<number>,
  shut: readonly number[]
): Float64Array {
  const off = new Float64Array(ground.length).fill(Infinity);
  const isShut = ground.map((kind) => kind & (GROUND.solid | GROUND.gap));
  for (const cell of shut) isShut[cell] = GROUND.solid;
  const queue = [...from];
  for (const cell of queue) off[cell] = 0;
  for (const cell of queue) {
    const col = cell % grid.cols;
    const row = Math.floor(cell / grid.cols);
    for (const [dx, dy] of STEPS) {
      const next = cellIndexOf(grid, col + dx, row + dy);
      if (next < 0 || off[next] < Infinity || isShut[next]) continue;
      if (dx !== 0 && dy !== 0 && (isShut[cell + dx] || isShut[next - dx])) continue;
      off[next] = off[cell] + 1;
      queue.push(next);
    }
  }
  return off;
}

/** A way of running a wall between some and others, by its points and all the cells it goes over. */
interface CutRun {
  readonly points: readonly number[];
  readonly cells: readonly number[];
}

/**
 * A wall run across from one end of the open ground to the other, so far as it is long enough, and otherwise with its
 * middle at a cell; of whole panels, with one of them along the side of the way where the last would come short.
 */
function runsAcross(
  battle: Battle,
  wall: WallAsked,
  most: number,
  middle: number,
  course: readonly [number, number],
  isLaidOn: (cell: number) => boolean
): CutRun[] {
  const { grid } = battle.ground;
  const each = wall.form === 'panels' ? Math.max(1, Math.round((wall.panel ?? FEET_A_CELL) / FEET_A_CELL)) : 1;
  const openTo = (way: 1 | -1): number => {
    let steps = 0;
    while (steps < most) {
      const next = cellAlong(grid, middle, course, way * (steps + 1));
      if (next < 0 || !isLaidOn(next)) break;
      steps++;
    }
    return steps;
  };
  const [back, on] = [openTo(-1), openTo(1)];
  const open = back + on + 1;
  const runOf = (from: number, long: number, before: readonly number[] = []): CutRun => {
    const [start, end] = [cellAlong(grid, middle, course, from), cellAlong(grid, middle, course, from + long - 1)];
    const points = [...before, start, ...(end === start ? [] : [end])];
    const lead = before.length > 0 ? runBetween(grid, before[0], start).slice(0, -1) : [];
    return { points, cells: [...lead, ...runBetween(grid, start, end)] };
  };
  if (open <= most && open % each === 0) return [runOf(-back, open)];
  if (open < most && open % each === 1 % each) {
    const start = cellAlong(grid, middle, course, -back);
    const [dx, dy] = course;
    const turned = [
      [-dy, dx],
      [dy, -dx],
    ] as const;
    const padded = turned.flatMap((way): CutRun[] => {
      const lead = Array.from({ length: each - 1 }, (_, nth) => cellAlong(grid, start, way, each - 1 - nth));
      return lead.every((cell) => cell >= 0 && isLaidOn(cell)) ? [runOf(-back, open, [lead[0]])] : [];
    });
    if (padded.length > 0) return padded;
  }
  const long = Math.floor(Math.min(most, open) / each) * each;
  if (long < 1) return [];
  const from = Math.max(-back, Math.min(on - long + 1, -Math.floor(long / 2)));
  return [runOf(from, long)];
}

/**
 * How a wall is best run between a side and its foes, for what they are held up by the way there is left round it, or
 * by breaking through it: the foes left with nobody to fight are out of the fight for that long, unless all of them are
 * so and the side has nobody to fight either; one of layers, which its caster’s side goes through as it pleases, holds
 * every one of them up. Those it cuts are pushed to the side they belong on.
 */
export function bestCut(battle: Battle, caster: Fighter, spell: Spell, by: WallReckoning): WallAim | undefined {
  const { wall } = spell;
  const { ground } = battle;
  const { grid } = ground;
  if (!wall) return undefined;
  const there = placedOn(battle).filter(({ one }) => isUp(one));
  const ours = there.filter(({ one }) => one.side === caster.side);
  const foes = there.filter(({ one }) => by.foes.includes(one)).sort((a, b) => by.weightOf(b.one) - by.weightOf(a.one));
  if (ours.length < 1 || foes.length < 1) return undefined;
  const { isOpen, isNear } = wallGround(battle, caster, spell, false);
  const taken = new Set(wall.clear ? placedOn(battle).flatMap(({ cells }) => cells) : []);
  const isLaidOn = toldOnce(
    grid,
    (cell) => isOpen(cell) && !taken.has(cell) && (wall.within !== 'all' || isNear(cell))
  );
  const most = mostCellsOf(spell);
  const ways = foes.map((foe) => ({ foe, way: runBetween(grid, foe.one.at, nearestTo(battle, foe, ours).one.at) }));
  const runs = new Map<string, CutRun>();
  for (const { foe, way } of ways.slice(0, CUT_FROM)) {
    const between = way.slice(1, -1);
    const middles = new Set(
      wall.pushes ? [foe.one.at, ...between] : [between[0], between[Math.floor(between.length / 2)], between.at(-1)]
    );
    const [last] = way.slice(-1);
    const [across, down] = [
      (last % grid.cols) - (foe.one.at % grid.cols),
      rowOf(battle, last) - rowOf(battle, foe.one.at),
    ];
    for (const middle of middles) {
      if (middle === undefined || !isLaidOn(middle)) continue;
      for (const course of COURSES) {
        if (course[0] * down === course[1] * across) continue;
        for (const run of runsAcross(battle, wall, most, middle, course, isLaidOn)) runs.set(run.points.join('/'), run);
      }
    }
  }
  const crossed = ({ cells: on }: CutRun): { likely: number; isAll: boolean } => {
    const parted = ways.filter(({ way }) => way.some((at) => on.includes(at)));
    const cuts = parted.reduce((sum, { foe }) => sum + by.weightOf(foe.one), 0);
    const caught = wall.cuts
      ? there.reduce((sum, { one, cells }) => (cells.some((at) => on.includes(at)) ? sum + by.caught(one) : sum), 0)
      : 0;
    return { likely: cuts + caught, isAll: parted.length === ways.length };
  };
  const ranked = [...runs.values()]
    .map((run) => ({ run, ...crossed(run) }))
    .sort((a, b) => b.likely - a.likely || b.run.cells.length - a.run.cells.length);
  const likely = [true, false].flatMap((all) => ranked.filter(({ isAll }) => isAll === all).slice(0, LOOKED_AT));
  const before = stridesFrom(ground, cellsOf(ours), []);
  let best: WallAim | undefined;
  for (const { run } of likely) {
    const on = new Set(run.cells);
    const uncut = ours.filter(({ cells }) => !cells.some((cell) => on.has(cell)));
    const after = stridesFrom(ground, cellsOf(uncut.length > 0 ? uncut : ours), run.cells);
    const nearestIn = (one: Fighter, at: number): number =>
      Math.min(...footprintOf(grid, { at, span: one.span }).map((cell) => after[cell]));
    const isFoe = (one: Fighter): boolean => by.foes.includes(one);
    const pushes =
      wall.pushes && !wall.theirs
        ? pushesBy(battle, on, (one, at) => (isFoe(one) ? -nearestIn(one, at) : nearestIn(one, at)))
        : {};
    const told: WallLaid | undefined = pushes && {
      points: run.points,
      ...(Object.keys(pushes).length > 0 ? { pushes } : {}),
    };
    const laid = told && laidEitherWay(battle, caster, spell, told);
    if (!laid) continue;
    const { pushed } = laid.lay;
    const kin = ours.map(({ one }) => ({ ...one, at: pushed.get(one.id) ?? one.at }));
    const held = foes.map(({ one, cells }) => {
      const at = pushed.get(one.id) ?? one.at;
      const was = Math.min(...cells.map((cell) => before[cell]));
      const now = nearestIn(one, at);
      if (was === Infinity || flies(one)) return { one, turns: 0 };
      const round = ((now - was) * FEET_A_CELL) / Math.max(FEET_A_CELL, speedOf(battle, one));
      const turns = Math.min(round, by.breaksIn(one), FIGHT_TURNS);
      const shootsOn = strikesFromAfar(one) && kin.some((other) => !lineMeets(grid, { ...one, at }, other, on));
      return { one, turns: shootsOn ? turns * SHOOTS_ON : turns };
    });
    const isAll = held.every(({ turns }) => turns >= HELD_UP);
    const kept = (one: Fighter): number =>
      wall.layers
        ? by.weightOf(one) * ONE_WAY
        : isAll
          ? by.weightOf(one) * CUT_OFF
          : worthOfShutting(one, by.weightOf(one), false);
    const cut = wall.cuts ? there.reduce((sum, { one }) => (pushed.has(one.id) ? sum + by.caught(one) : sum), 0) : 0;
    const shoved = ours.filter(({ one }) => pushed.has(one.id)).length * SHOVED;
    const worth =
      held.reduce((sum, { one, turns }) => sum + kept(one) * shareOfFight(turns), 0) +
      cut -
      shoved +
      worthOfGlare(battle, wall, run.cells, by);
    if (worth > (best?.worth ?? 0)) best = { laid: laid.laid, worth };
  }
  return best;
}

function rowOf({ ground: { grid } }: Battle, cell: number): number {
  return Math.floor(cell / grid.cols);
}

function cellsOf(some: readonly Placed[]): number[] {
  return some.flatMap(({ cells }) => cells);
}

function nearestTo({ ground: { grid } }: Battle, { one }: Placed, some: readonly Placed[]): Placed {
  return some.reduce((best, other) =>
    feetBetween(grid, one, other.one) < feetBetween(grid, one, best.one) ? other : best
  );
}

/** What a wall that blinds those who come near it is worth for those of its caster’s foes who are near it already. */
function worthOfGlare(
  { ground: { grid } }: Battle,
  { blinds }: WallAsked,
  cells: readonly number[],
  { foes, blinded }: WallReckoning
): number {
  if (!blinds) return 0;
  const reach = blinds.feet / FEET_A_CELL;
  const isNear = (one: Fighter): boolean =>
    footprintOf(grid, one).some((at) => cells.some((cell) => cellsOff(grid, cell, at) <= reach));
  return foes.filter(isNear).reduce((sum, one) => sum + blinded(one), 0);
}

/**
 * How a wall of layers is best closed about a caster’s own side, who go in and out as they please: for the share of
 * them in there, and the foes left outside of it, who hardly get in, and those of these it blinds; nobody standing
 * where it runs.
 */
export function bestShelter(battle: Battle, caster: Fighter, spell: Spell, by: WallReckoning): WallAim | undefined {
  const { wall } = spell;
  if (!wall) return undefined;
  const there = placedOn(battle);
  const ours = there.filter(({ one }) => one.side === caster.side && isUp(one));
  const foes = there.filter(({ one }) => by.foes.includes(one));
  const taken = new Set(cellsOf(there));
  const aims = ringsNear(battle, caster, spell, cellsOf(ours), (cell) => !taken.has(cell)).map((ring): WallAim => {
    const sheltered = ours.filter(({ cells }) => isWithin(battle, ring, cells)).length / Math.max(1, ours.length);
    const without = foes.filter(({ cells }) => !isWithin(battle, ring, cells));
    const kept = without.reduce((sum, { one }) => sum + by.weightOf(one), 0) * ONE_WAY * sheltered;
    const glare = sheltered > 0 ? worthOfGlare(battle, wall, ring.cells, by) : 0;
    return { laid: { points: [ring.centre, rimOf(battle, ring)] }, worth: kept + glare };
  });
  return likeliest(aims).find(({ laid }) => laidEitherWay(battle, caster, spell, laid) !== undefined);
}
