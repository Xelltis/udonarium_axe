import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import { type Battle, type Beat, type Fighter, homeOf, mayTouch } from '@axe/domain/rules5e/battle';
import { feetBetween, GROUND } from '@axe/domain/rules5e/battle-ground';
import { traitOf } from '@axe/domain/rules5e/conditions';
import { hasHands, mayHandle } from '@axe/domain/rules5e/grappling';
import { HANDLING } from '@axe/domain/rules5e/handling';
import { GEAR } from '@axe/domain/rules5e/magic-gear';
import { magicItemOf } from '@axe/domain/rules5e/magic-items';
import type { CreatureAction } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { type SnareStopId, stopsOf } from '@axe/domain/rules5e/snare-rules';
import { couldStop, disarm, isBeside, mayStop, stopsFor } from '@axe/domain/rules5e/snare-stops';
import { isSet, type Snare } from '@axe/domain/rules5e/snares';
import { checkWithTools, hasToolsAtHand } from '@axe/domain/rules5e/thieves-tools';

/** What somebody may put a hand to that is no creature: a trap to see to, or a lock to pick. */
export type Handled = 'snare' | 'lock';

/** What shuts a door fast, which is as good as a wall to everybody till the lock is picked. */
export interface Lock {
  /** The cells of the door, all the leaves of it. */
  readonly cells: readonly number[];
  /** Whether it was picked, so that the door is only shut. */
  picked?: true;
  /** Whether it is no lock but the stone about the door that a spell ran together, which no tools get open. */
  sealed?: true;
}

/** How hard a lock is to pick. */
export const LOCK_DC = 15;

/** Whether somebody may pick a lock: with thieves’ tools, beside the door it shuts. */
export function mayPick(battle: Battle, who: Fighter, { cells, picked, sealed }: Lock): boolean {
  return !picked && !sealed && mayHandle(battle, who) && hasToolsAtHand(battle, who) && isBeside(battle, who, cells);
}

/** Whether a trap is one somebody sees to where it lies, as none on a lock is before it is opened. */
function isInHand({ cells }: Snare): boolean {
  return cells.length > 0;
}

/**
 * What somebody has to hand to see to or to pick, the trap or the lock nearest it: of the traps, only those it may stop
 * `by` one way, where that is given.
 */
export function toHand(battle: Battle, who: Fighter, what: Handled, by?: SnareStopId): Snare | Lock | undefined {
  const { snares = [], locks = [] } = battle;
  const isStoppable = (snare: Snare): boolean =>
    by === undefined ? mayStop(battle, who, snare) : stopsFor(battle, who, snare).some(({ id }) => id === by);
  const all: readonly (Snare | Lock)[] =
    what === 'snare'
      ? snares.filter((snare) => isInHand(snare) && isStoppable(snare))
      : locks.filter((lock) => mayPick(battle, who, lock));
  const off = ({ cells }: Snare | Lock): number => Math.min(...cells.map((cell) => feetTo(battle, who, cell)));
  return [...all].sort((a, b) => off(a) - off(b))[0];
}

/** The ways somebody may see to the traps it has to hand, each once, those that set one off on purpose among them. */
export function waysToHand(battle: Battle, who: Fighter): SnareStopId[] {
  const near = (battle.snares ?? []).filter(isInHand);
  return [...new Set(near.flatMap((snare) => stopsFor(battle, who, snare).map(({ id }) => id)))];
}

/** Has somebody put its hand to what it has beside it, where it has anything, to a trap `by` one way or the best. */
export function handle(battle: Battle, who: Fighter, what: Handled, draw: Draw, by?: SnareStopId): Beat[] {
  const thing = toHand(battle, who, what, by);
  if (!thing) return [];
  return isSnare(thing) ? disarm(battle, thing, who, draw, by) : pickLock(battle, thing, who, draw);
}

/** Has somebody try to pick a lock, after which the door it shut is one like any other. */
export function pickLock(battle: Battle, lock: Lock, who: Fighter, draw: Draw): Beat[] {
  const asked = { ...checkWithTools(battle, who), dc: LOCK_DC, name: HANDLING.lock };
  const roll = rollCheck(battle, who, asked, draw);
  const made = roll.total >= LOCK_DC;
  if (made) {
    lock.picked = true;
    battle.ground = { ...battle.ground, cells: unlocked(battle.ground.cells, lock) };
  }
  return [{ is: 'unlock', who: who.id, dc: LOCK_DC, roll, made, cells: [...lock.cells] }];
}

/** Whether somebody does with a bonus action what others take an action to do with their hands (see `Fast Hands`). */
export function isFastOfHand(who: Fighter): boolean {
  return traitOf(who, 'fastHands') !== undefined;
}

/**
 * Whether something is done with a worn thing by an action that one fast of hand does it with its bonus action, by the
 * newer rules: what is magic in it, and not a blow struck with it or in place of one.
 */
export function isQuickly(battle: Battle, who: Fighter, { kind, name }: CreatureAction): boolean {
  const item = battle.edition === '5.1' || battle.leisure || !isFastOfHand(who) ? null : magicItemOf(name);
  if (item?.sort !== 'gear' || item.base === 'javelin-of-lightning') return false;
  return kind !== 'attack' || GEAR[item.base].where !== 'weapon';
}

/** A trap or a lock in the way of somebody, and the way it has once that is out of it. */
export interface InTheWay {
  readonly what: Handled;
  readonly thing: Snare | Lock;
  readonly way: readonly number[];
}

/**
 * What one of the party that has no way to anybody may see to, or pick, to have one: the trap it knows of or the lock
 * the shortest way leads by.
 */
export function inTheWay(battle: Battle, who: Fighter, wayNow: () => readonly number[]): InTheWay | null {
  const { snares = [], locks = [], edition } = battle;
  if (homeOf(who) !== 'party' || !mayTouch(who) || wayNow().length > 0) return null;
  const known = snares.filter(
    (snare) =>
      snare.known &&
      snare.cells.length > 0 &&
      isSet(edition, snare) &&
      stopsOf(edition, snare).some((stop) => couldStop(battle, who, stop))
  );
  const shut =
    hasToolsAtHand(battle, who) && hasHands(battle, who)
      ? locks.filter(({ picked, sealed }) => !picked && !sealed)
      : [];
  const ways = [
    ...known.map((thing): InTheWay => ({ what: 'snare', thing, way: withoutSnare(thing, wayNow) })),
    ...shut.map((thing): InTheWay => ({ what: 'lock', thing, way: withoutLock(battle, thing, wayNow) })),
  ];
  return ways.filter(({ way }) => way.length > 0).sort((a, b) => a.way.length - b.way.length)[0] ?? null;
}

function withoutSnare(snare: Snare, wayNow: () => readonly number[]): readonly number[] {
  snare.known = false;
  try {
    return wayNow();
  } finally {
    snare.known = true;
  }
}

function withoutLock(battle: Battle, lock: Lock, wayNow: () => readonly number[]): readonly number[] {
  const { ground } = battle;
  battle.ground = { ...ground, cells: unlocked(ground.cells, lock) };
  try {
    return wayNow();
  } finally {
    battle.ground = ground;
  }
}

/** The cells of the ground with the door a lock shut only shut. */
function unlocked(cells: Uint16Array, lock: Lock): Uint16Array {
  const changed = cells.slice();
  for (const cell of lock.cells) changed[cell] = (changed[cell] & ~GROUND.solid) | GROUND.door;
  return changed;
}

function isSnare(thing: Snare | Lock): thing is Snare {
  return 'kind' in thing;
}

function feetTo({ ground: { grid } }: Battle, who: Fighter, at: number): number {
  return feetBetween(grid, who, { at, span: 1 });
}
