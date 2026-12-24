import { flightAlong } from '@axe/domain/rules5e/air-ways';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { fighterOf, flies, foesOf, isUp, othersAbout } from '@axe/domain/rules5e/battle';
import { feetBetween, type Footing, footprintOf, hasRoom, isLevelWith, wayTo } from '@axe/domain/rules5e/battle-ground';
import { isOfKind } from '@axe/domain/rules5e/blows';
import { burrow, mayBurrowTo } from '@axe/domain/rules5e/burrowing';
import { headroomOf } from '@axe/domain/rules5e/ceilings';
import { canSee, canSeeAt, dropEffects, hasCondition, isStopped, speedOf } from '@axe/domain/rules5e/conditions';
import { isNoLarger } from '@axe/domain/rules5e/fit-for';
import { release } from '@axe/domain/rules5e/grappling';
import { inflict, onRolls, sharedRollsOf, tellOf } from '@axe/domain/rules5e/harm';
import { isInWater, isUnderwater } from '@axe/domain/rules5e/immersion';
import type { Going, SmallAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { feelsStir } from '@axe/domain/rules5e/sensing';
import { bringThrough, takenAlong } from '@axe/domain/rules5e/striding';
import { othersInTheWay, reachFor, spaceSentTo, stepsOf, stepTo, walk } from '@axe/domain/rules5e/walking';

/**
 * The feet something has a fighter go at once: so many, or so many times the speed it goes by. One kept from moving goes
 * nowhere, unless what it is on its way is proof against being held.
 */
export function feetToGo(battle: Battle, fighter: Fighter, { move = 1, feet, by, during }: Going): number {
  const isHeld = speedOf(battle, fighter) === 0 && !during?.proofAgainst?.includes('grappled');
  return isHeld ? 0 : (feet ?? Math.floor((speedOf(battle, fighter, by) * move) / 5) * 5);
}

/**
 * The cells something may have a fighter go to at once from where it stands (see `Going`), each with the way there from
 * its own cell on: straight toward an enemy as far as nothing is in the way, or else anywhere the feet of it take it.
 * What goes by the air does only as it may fly, and what swims only where all of it is in water all the way.
 */
export function waysOff(battle: Battle, fighter: Fighter, going: Going): ReadonlyMap<number, readonly number[]> {
  return new Map([...placesOff(battle, fighter, going)].map(([cell, { way }]) => [cell, way]));
}

/** A way there is to go at once, from one's own cell on. */
interface WayOff {
  readonly way: readonly number[];
  /** How high up it is to be at the end of it, where it goes through the air: as high as it is, or so many feet. */
  readonly aim?: number;
}

/** The ways to those cells (see {@link waysOff}), one straight at an enemy through the air to be as high up as that. */
function placesOff(battle: Battle, fighter: Fighter, going: Going): ReadonlyMap<number, WayOff> {
  const feet = feetToGo(battle, fighter, going);
  const lies = hasCondition(fighter, 'prone');
  if (feet <= 0 || (going.by === 'fly' && (!flies(fighter) || lies))) return new Map();
  if ((going.under && !isUnderwater(battle, fighter)) || (going.drops && heldBy(battle, fighter).length < 1))
    return new Map();
  const swims = going.by === 'swim';
  const isWet = (at: number): boolean => !swims || isInWater(battle, { ...fighter, at });
  if (!isWet(fighter.at)) return new Map();
  if (going.toward) {
    const ways = straightOn(battle, fighter, going.toward, feet, isWet);
    return going.burrows ? new Map([...straightUnder(battle, fighter, going.toward), ...ways]) : ways;
  }
  const slipped = asSlipping(fighter, going, () => reachFor(battle, fighter, feet, going.tramples ? 0 : undefined));
  const ways = new Map<number, WayOff>(going.drops ? [[fighter.at, { way: [fighter.at] }]] : []);
  for (let cell = 0; cell < slipped.feet.length; cell++) {
    if (cell === fighter.at || !(slipped.feet[cell] <= feet) || !slipped.stops(cell)) continue;
    const way = wayTo(slipped, cell);
    if (way.length > 1 && way.every(isWet)) ways.set(cell, { way });
  }
  return going.tramples ? new Map([...ways, ...straightThrough(battle, fighter, going, [...ways.keys()], feet)]) : ways;
}

/** Those a fighter holds. */
function heldBy({ fighters }: Battle, { id }: Fighter): Fighter[] {
  return fighters.filter((one) => one.effects.some(({ condition, from }) => condition === 'grappled' && from === id));
}

/** The straight ways to cells, over whoever is in them, for one that tramples them: only those it may go. */
function straightThrough(
  battle: Battle,
  fighter: Fighter,
  going: Going,
  cells: readonly number[],
  feet: number
): [number, WayOff][] {
  return asSlipping(fighter, going, () =>
    cells.flatMap((at): [number, WayOff][] => {
      const [last] = straightAlong(battle, fighter, lineTo(battle, fighter, spotAt(fighter, at)), feet).slice(-1);
      return last?.way.at(-1) === at ? [[at, { way: last.way }]] : [];
    })
  );
}

/** A way along a line, and whether one may stop at the end of it. */
interface AlongLine {
  readonly way: readonly number[];
  readonly stops: boolean;
}

/**
 * The ways a fighter goes along a line of cells from its own on, to each of them, as far as nothing is in the way and so
 * many feet take it: over the ground, or through the air, neither higher nor lower than it is or it is to be there.
 */
function straightAlong(
  battle: Battle,
  fighter: Fighter,
  line: readonly number[],
  feet: number,
  aim = fighter.up ?? 0
): AlongLine[] {
  const { grid } = battle.ground;
  const { up = 0 } = fighter;
  const others = othersInTheWay(battle, fighter);
  const between = { low: Math.min(up, aim), high: Math.max(up, aim) };
  const { cost, gait, air } = stepsOf(battle, fighter, others, between);
  const isOn = (cells: ReadonlySet<number>, at: number): boolean =>
    footprintOf(grid, spotAt(fighter, at)).some((cell) => cells.has(cell));
  const found: AlongLine[] = [];
  let way = [fighter.at];
  let left = feet;
  for (const cell of line) {
    const last = way[way.length - 1];
    way = [...way, cell];
    if (air) {
      const { ends, feet: takes } = flightAlong(air, way, up, aim);
      if (takes === Infinity) break;
      if (takes <= feet) found.push({ way, stops: ends !== undefined });
      continue;
    }
    left -= cost(last, cell);
    if (left < 0 || !gait.mayStep(last, cell) || isOn(others.shut, cell) || isOn(others.holes, cell)) break;
    found.push({ way, stops: !isOn(others.taken, cell) && gait.isOpen(cell) });
  }
  return found;
}

function spotAt({ span }: Fighter, at: number): Footing {
  return { at, span };
}

/** The cells on the straight lines from a fighter to its enemies it may go to with so many feet, as `waysOff` has them. */
function straightOn(
  battle: Battle,
  fighter: Fighter,
  toward: NonNullable<Going['toward']>,
  feet: number,
  isWet: (at: number) => boolean
): Map<number, WayOff> {
  const ways = new Map<number, WayOff>();
  for (const foe of foesOf(battle, fighter)) {
    if (!isSought(battle, fighter, foe, toward)) continue;
    const { up: aim = 0 } = foe;
    for (const { way, stops } of straightAlong(battle, fighter, lineTo(battle, fighter, foe), feet, aim)) {
      const cell = way[way.length - 1];
      if (!isWet(cell)) break;
      if (stops) ways.set(cell, { way, aim });
    }
  }
  return ways;
}

/** The ways of something that has a fighter go straight at an enemy which it goes on the ground. */
function straightOnFoot(battle: Battle, fighter: Fighter, going: Going): ReadonlyMap<number, readonly number[]> {
  return waysOff(battle, fighter, { ...going, burrows: undefined });
}

/** The cells on the straight lines from a fighter to its enemies it may come up at through the ground (see `burrow`). */
function straightUnder(battle: Battle, fighter: Fighter, toward: NonNullable<Going['toward']>): [number, WayOff][] {
  const feet = speedOf(battle, fighter, 'burrow');
  return foesOf(battle, fighter)
    .filter((foe) => isSought(battle, fighter, foe, toward))
    .flatMap((foe) => lineTo(battle, fighter, foe))
    .filter((at) => mayBurrowTo(battle, fighter, at, true, feet))
    .map((at) => [at, { way: [fighter.at, at] }]);
}

/** The cells from a fighter, but for its own, straight to where it would stand in the middle of another, one step each. */
function lineTo({ ground: { grid } }: Battle, fighter: Fighter, other: Footing): number[] {
  const shift = (other.span - fighter.span) / 2;
  const across = (other.at % grid.cols) - (fighter.at % grid.cols) + shift;
  const down = Math.floor(other.at / grid.cols) - Math.floor(fighter.at / grid.cols) + shift;
  const steps = Math.floor(Math.max(Math.abs(across), Math.abs(down)));
  return Array.from({ length: steps }, (_, nth) => {
    const share = (nth + 1) / Math.max(Math.abs(across), Math.abs(down));
    return fighter.at + Math.round(across * share) + Math.round(down * share) * grid.cols;
  });
}

/** Whether an enemy is one something has a fighter go straight toward (see `Going.toward`). */
function isSought(battle: Battle, fighter: Fighter, foe: Fighter, toward: NonNullable<Going['toward']>): boolean {
  if (toward === 'struck') return fighter.spent.opened?.some((one) => one.toward === foe.id) === true;
  return canSee(battle, fighter, foe) || (toward !== 'seen' && feelsStir(battle, fighter, foe));
}

/** Works something out, or has it done, as a fighter goes by something that lets it by others as it may not go otherwise. */
function asSlipping<T>(fighter: Fighter, { slips, tramples }: Going, work: () => T, name = ''): T {
  const { slipped, tramples: was } = fighter.spent;
  fighter.spent.slipped = slips || slipped;
  fighter.spent.tramples = tramples && { ...tramples, name, caught: [] };
  const worked = work();
  fighter.spent.slipped = slipped;
  fighter.spent.tramples = was;
  return worked;
}

/**
 * Has a fighter go to a cell at once by something that has it (see `waysOff`), which takes nothing of the moving it does
 * in its turn; what it has as long as it is on its way is gone as it is there. Nothing comes of a cell it may not go to.
 */
export function goOff(battle: Battle, fighter: Fighter, name: string, going: Going, at: number, draw: Draw): Beat[] {
  const goal = placesOff(battle, fighter, going).get(at);
  if (!goal) return [];
  const { way, aim } = goal;
  const { feet } = fighter.spent;
  const shed = going.during && { name, from: fighter.id, boon: going.during };
  if (shed) fighter.effects = [...fighter.effects, shed];
  const proof = going.during?.proofAgainst ?? [];
  const loose = dropEffects(fighter, ({ condition }) => proof.some((one) => one === condition));
  const most = feetToGo(battle, fighter, going);
  const beats = [...loose];
  const isUnder = going.burrows === true && !straightOnFoot(battle, fighter, going).has(at);
  const goes = (): Beat[] =>
    isUnder
      ? burrow(battle, fighter, at, false, draw, speedOf(battle, fighter, 'burrow'))
      : walk(battle, fighter, way, most, draw, { aim });
  const went = asSlipping(fighter, going, goes, name);
  beats.push(...went);
  fighter.effects = fighter.effects.filter((one) => one !== shed);
  const gone = fighter.spent.feet - feet;
  if (!isStopped(battle, fighter)) fighter.spent.dashed += gone;
  return going.drops ? [...beats, ...letDrop(battle, fighter, most - gone)] : beats;
}

/** Has a fighter on the wing rise by the feet left to it and let go of those it holds there, to fall as they may. */
function letDrop(battle: Battle, fighter: Fighter, feet: number): Beat[] {
  const held = heldBy(battle, fighter);
  if (!isUp(fighter) || held.length < 1) return [];
  const up = Math.min(headroomOf(battle.ground, fighter), (fighter.up ?? 0) + Math.max(0, feet));
  const isHigher = up > (fighter.up ?? 0);
  if (isHigher) fighter.up = up;
  const beats: Beat[] = isHigher ? [{ is: 'rise', who: fighter.id, up }] : [];
  for (const one of held) {
    beats.push(...release(fighter, one));
    if (up > 0) one.up = up;
  }
  return beats;
}

/**
 * Has a fighter teleport to a cell by something it does, and harm whoever is near the space it left where that does
 * (see `SmallAction.wake`), those of its side among them, and brings along whom it takes with it.
 */
export function stepOff(battle: Battle, fighter: Fighter, action: SmallAction, at: number, draw: Draw): Beat[] {
  const { name, wake, costs = 0, withRiders } = action;
  const near = wake ? thoseAround(battle, fighter, wake.size) : [];
  const along = takenAlong(battle, fighter, action);
  fighter.spent.feet += costs;
  const beats = [...stepTo(battle, fighter, at, draw, withRiders), ...bringThrough(battle, fighter, along, draw)];
  if (!wake) return beats;
  const fail = { damage: wake.damage };
  const shared = sharedRollsOf({ fail }, draw, onRolls(battle, fighter, { name }, draw, tellOf(beats)));
  const when = { magical: true, asked: true, shared };
  return [
    ...beats,
    ...near.flatMap((one) => inflict(battle, fighter, one, fail, { name, by: fighter.id }, when, draw)),
  ];
}

/** Everybody but a fighter within so many feet of the space it is in. */
export function thoseAround(battle: Battle, fighter: Fighter, size: number): Fighter[] {
  return battle.fighters.filter(
    (one) => one !== fighter && !one.dead && !one.gone && feetBetween(battle.ground.grid, fighter, one) <= size
  );
}

/**
 * Whether a fighter may teleport another to a cell by something it does: one of its side, near enough, of the kinds that
 * is done for, seen where it has to be, who is up to be willing; as far as it goes, or so near the fighter as it brings
 * them (see `SmallAction.near`), onto a space the fighter sees that nobody is in.
 */
export function maySendTo(battle: Battle, fighter: Fighter, target: Fighter, action: SmallAction, at: number): boolean {
  const { grid } = battle.ground;
  if (!maySend(fighter, target, action) || at === target.at) return false;
  if (feetBetween(grid, fighter, target) > (action.range ?? 0)) return false;
  if (action.sighted && !canSee(battle, fighter, target)) return false;
  const spot = spaceSentTo(battle, target, at);
  const { near, distance = 0 } = action;
  if (near === undefined ? feetBetween(grid, target, spot) > distance : feetBetween(grid, fighter, spot) > near) {
    return false;
  }
  const cells = footprintOf(grid, spot);
  const isFree = !othersAbout(battle, target).some(
    (one) => isLevelWith(one, spot) && footprintOf(grid, one).some((cell) => cells.includes(cell))
  );
  const hasPlace = hasRoom(battle.ground, spot, flies(target) || spot.up !== undefined);
  return isFree && hasPlace && canSeeAt(battle, fighter, spot);
}

/** Whether another is one a fighter may teleport by something it does once near enough, wherever to (see `maySendTo`). */
export function maySend(fighter: Fighter, target: Fighter, { only, noLarger }: SmallAction): boolean {
  if (target === fighter || target.side !== fighter.side || !isUp(target) || !isNoLarger(target, noLarger))
    return false;
  return !only || only.some((kind) => isOfKind(target, kind));
}

/** Has a fighter teleport another to a cell by something it does, where it may (see `maySendTo`). */
export function sendOff(
  battle: Battle,
  fighter: Fighter,
  who: string,
  action: SmallAction,
  at: number,
  draw: Draw
): Beat[] {
  const target = fighterOf(battle, who);
  return target && maySendTo(battle, fighter, target, action, at) ? stepTo(battle, target, at, draw) : [];
}
