import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, footprintOf, GROUND, groundIs } from '@axe/domain/rules5e/battle-ground';
import { goesUnder } from '@axe/domain/rules5e/burrowing';
import type { Spell } from '@axe/domain/rules5e/rules-data';
import { bestCut, bestDome, bestShelter } from '@axe/domain/rules5e/wall-cuts';
import { goesRound } from '@axe/domain/rules5e/wall-forms';
import {
  cellAlong,
  cellsOff,
  firstLaid,
  likeliest,
  mostCellsOf,
  type Placed,
  placedOn,
  runsThrough,
  type WallAim,
  type WallReckoning,
} from '@axe/domain/rules5e/wall-runs';
import {
  cellsApart,
  isOnSide,
  layWall,
  ringAround,
  runBetween,
  toldOnce,
  wallGround,
  type WallSide,
} from '@axe/domain/rules5e/walls';

/** How likely one in what harms those who end a turn there is taken to be there as its own ends. */
const ENDS_THERE = 0.3;

/** How likely one a ring goes all round is taken to go through it, or to stay where it burns. */
const PENNED = 0.8;

/** How many cells from a creature a wall is thought of that burns beside it. */
const BESIDE = 2;

/** The ways off a cell to its eight sides. */
const ROUND: readonly (readonly [number, number])[] = [
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
  [0, -1],
  [1, -1],
];

/**
 * Where a caster best has a straight wall rise that asks its save of whoever it cuts, by what cutting some comes to:
 * from which cell to which it is laid, and what that is worth; nothing where no way of laying it is worth anything.
 */
export function bestWallThrough(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  foes: readonly Fighter[],
  worthOf: (cut: readonly Fighter[]) => number
): { points: number[]; worth: number } | undefined {
  const { ground } = battle;
  const { grid } = ground;
  const isOpen = toldOnce(
    grid,
    (cell) =>
      !groundIs(ground, cell, GROUND.solid | GROUND.door | GROUND.gap) &&
      feetBetween(grid, caster, { at: cell, span: 1 }) <= (spell.range ?? 0)
  );
  const there = placedOn(battle);
  const through = foes.flatMap((foe) => footprintOf(grid, foe));
  const runs = [...runsThrough(grid, through, mostCellsOf(spell), isOpen).values()].map((cells) => {
    const cut = there.filter((space) => space.cells.some((cell) => cells.includes(cell))).map(({ one }) => one);
    return { points: [cells[0], cells[cells.length - 1]], worth: worthOf(cut) };
  });
  return likeliest(runs).find(({ points }) => layWall(battle, caster, spell, { points }).fault === undefined);
}

/**
 * How a caster best lays the wall of a spell, and what that is worth: one that harms through as many of its foes as may
 * be and round what burns beside it, with none of its own side there; one that shuts the way about the strongest of
 * them, or between them and its side; and one of layers about its own side, or between that and them. Nobody opens a
 * gate for a fight, nor closes a globe under foes none of whom goes through the ground, whom a dome holds as well; and
 * nothing is told where no way of laying the wall is worth anything.
 */
export function bestWall(battle: Battle, caster: Fighter, spell: Spell, asked: WallReckoning): WallAim | undefined {
  const { wall } = spell;
  if (!wall || wall.gate) return undefined;
  const reckoning = remembered(asked);
  if (wall.form === 'globe' && !wall.layers && !asked.foes.some((one) => goesUnder(battle, one))) {
    return undefined;
  }
  const isRound = goesRound(wall.form);
  if (wall.layers) return (isRound ? bestShelter : bestCut)(battle, caster, spell, reckoning);
  if (wall.blocks) return (isRound ? bestDome : bestCut)(battle, caster, spell, reckoning);
  return firstLaid(battle, caster, spell, harmingAims(battle, caster, spell, reckoning, isRound));
}

/** The cells a wall would go over, with the points it is laid by. */
interface Run {
  readonly cells: readonly number[];
  readonly points: readonly number[];
  readonly ring?: { readonly centre: number; readonly radius: number };
}

/** The ways of laying a wall that harms, each with what the harm it does is worth. */
function harmingAims(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  reckoning: WallReckoning,
  isRound: boolean
): WallAim[] {
  const { grid } = battle.ground;
  const { isOpen, isNear } = wallGround(battle, caster, spell, false);
  const isLaidOn = toldOnce(
    grid,
    (cell) => cell >= 0 && isOpen(cell) && (spell.wall?.within !== 'all' || isNear(cell))
  );
  const there = placedOn(battle);
  const foes = there.filter(({ one }) => reckoning.foes.includes(one));
  const taken = new Set(there.filter((one) => !foes.includes(one)).flatMap(({ cells }) => cells));
  const runs = isRound
    ? ringsAbout(battle, spell, foes, isLaidOn)
    : [
        ...straightRuns(grid, spell, foes, isLaidOn, taken),
        ...(spell.wall?.form === 'path' ? windingRuns(grid, spell, foes, isLaidOn) : []),
      ];
  const sides: readonly (WallSide | undefined)[] = !spell.wall?.side
    ? [undefined]
    : isRound
      ? ['inside', 'outside']
      : ['left', 'right'];
  const worthOf = worthOfHarming(battle, caster, spell, there, reckoning);
  return runs.flatMap((run) =>
    sides.map((side) => ({ laid: { points: run.points, ...(side ? { side } : {}) }, worth: worthOf(run, side) }))
  );
}

/** The same reckoning, with what it says of each worked out no sooner than it is asked for, and once. */
function remembered({ foes, ...asked }: WallReckoning): WallReckoning {
  const once = (work: (one: Fighter) => number): ((one: Fighter) => number) => {
    const found = new Map<Fighter, number>();
    return (one) => {
      const known = found.get(one) ?? work(one);
      found.set(one, known);
      return known;
    };
  };
  return {
    foes,
    weightOf: once(asked.weightOf),
    caught: once(asked.caught),
    later: once(asked.later),
    blinded: once(asked.blinded),
    breaksIn: once(asked.breaksIn),
  };
}

/**
 * The straight ways through those a wall is to harm, or beside them for one that burns there, whoever is to be spared
 * left clear or not.
 */
function straightRuns(
  grid: Battle['ground']['grid'],
  spell: Spell,
  foes: readonly Placed[],
  isLaidOn: (cell: number) => boolean,
  taken: ReadonlySet<number>
): Run[] {
  const own = foes.flatMap(({ cells }) => cells);
  const beside = spell.wall?.side ? own.flatMap((cell) => ROUND.map((way) => cellAlong(grid, cell, way, BESIDE))) : [];
  const through = [...own, ...beside];
  const most = mostCellsOf(spell);
  const runs = new Map([
    ...runsThrough(grid, through, most, isLaidOn),
    ...(taken.size > 0 ? runsThrough(grid, through, most, (cell) => isLaidOn(cell) && !taken.has(cell)) : []),
  ]);
  return [...runs.values()].map((cells) => ({ cells, points: [cells[0], cells[cells.length - 1]] }));
}

/**
 * The ways a wall that may turn goes from one of those it is to harm to the next nearest, as many as it is long enough
 * for.
 */
function windingRuns(
  grid: Battle['ground']['grid'],
  spell: Spell,
  foes: readonly Placed[],
  isLaidOn: (cell: number) => boolean
): Run[] {
  const most = mostCellsOf(spell);
  return foes.flatMap(({ one }): Run[] => {
    const points = [one.at];
    const cells = [one.at];
    const left = new Set(foes.map((other) => other.one.at).filter((at) => at !== one.at));
    while (left.size > 0) {
      const last = points[points.length - 1];
      const [next] = [...left].sort((a, b) => cellsOff(grid, last, a) - cellsOff(grid, last, b));
      left.delete(next);
      const more = runBetween(grid, last, next).slice(1);
      if (cells.length + more.length > most || !more.every(isLaidOn)) continue;
      points.push(next);
      cells.push(...more);
    }
    return points.length > 1 ? [{ cells, points }] : [];
  });
}

/** The rings that go through one of those a wall is to harm or round about one, as wide as may be or narrower. */
function ringsAbout(
  battle: Battle,
  { wall }: Spell,
  foes: readonly Placed[],
  isLaidOn: (cell: number) => boolean
): Run[] {
  const { grid } = battle.ground;
  const most = Math.max(1, Math.round((wall?.radius ?? FEET_A_CELL) / FEET_A_CELL));
  const radii = wall?.exact ? [most] : [...new Set([most, Math.ceil(most / 2), 1])];
  const found: Run[] = [];
  for (const radius of radii) {
    const looked = new Set<number>();
    for (const cell of foes.flatMap(({ cells }) => cells)) {
      const aslant = Math.round(radius * Math.SQRT1_2);
      const middles = [
        cell,
        ...ROUND.map((way) => cellAlong(grid, cell, way, way[0] !== 0 && way[1] !== 0 ? aslant : radius)),
      ];
      for (const centre of middles) {
        if (centre < 0 || looked.has(centre)) continue;
        looked.add(centre);
        const cells = ringAround(grid, centre, radius);
        const rim = cells.find((one) => Math.round(cellsApart(grid, centre, one)) === radius);
        if (rim === undefined || !cells.every(isLaidOn)) continue;
        found.push({ cells, points: [centre, rim], ring: { centre, radius } });
      }
    }
  }
  return found;
}

/**
 * What a wall that harms comes to by where it is laid, and to which side of it burns: what it does to those in it as it
 * appears, and after that to those in it or beside its burning side who are likely to be there still as it does so, or
 * are shut in all round by it.
 */
function worthOfHarming(
  battle: Battle,
  caster: Fighter,
  { stays, wall }: Spell,
  there: readonly Placed[],
  { caught, later }: WallReckoning
): (run: Run, side: WallSide | undefined) => number {
  const { grid } = battle.ground;
  const asks = stays?.on ?? [];
  const reach = Math.round((wall?.side ?? 0) / FEET_A_CELL);
  return ({ cells: on, ring }, side) => {
    const isOn = reach > 0 ? isOnSide(grid, caster, { cells: on, ring }, side) : undefined;
    const isBurnt = (cell: number): boolean =>
      isOn?.(cell) === true && on.some((other) => cellsOff(grid, other, cell) <= reach);
    const isWithin = (cell: number): boolean => ring !== undefined && cellsApart(grid, ring.centre, cell) < ring.radius;
    let worth = 0;
    for (const { one, cells } of there) {
      const isIn = cells.some((cell) => on.includes(cell));
      if (isIn && !stays?.quiet) worth += caught(one);
      const isPenned = !isIn && cells.every(isWithin);
      const ends = asks.includes('end') && (isIn || (!isPenned && cells.some(isBurnt))) ? ENDS_THERE : 0;
      const starts = asks.includes('start') && isIn ? 1 : 0;
      const penned = isPenned && asks.includes('enter') ? PENNED : 0;
      const share = Math.max(ends, starts, penned);
      if (share > 0) worth += later(one) * share;
    }
    return worth;
  };
}
