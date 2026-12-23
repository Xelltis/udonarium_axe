import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf, hasRoom } from '@axe/domain/rules5e/battle-ground';
import { tillDusk } from '@axe/domain/rules5e/item-charges';
import { countsAsOneOf } from '@axe/domain/rules5e/kin';
import { knownInLife, nearestTo, type Remains, remainsAbout, riseFrom } from '@axe/domain/rules5e/remains';
import type { SlainRise } from '@axe/domain/rules5e/rules-data';
import { CELLS_OF_SIZE } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDice, rollDie } from '@axe/domain/rules5e/rules-dice';
import { bringIn } from '@axe/domain/rules5e/summons';

/** The seconds of a day, of an hour, and of a round. */
const DAY_S = 24 * 3600;
const HOUR_S = 3600;
const ROUND_S = 6;

/** How far off one touches something, in feet. */
const TOUCH_FEET = 5;

/** What one killed by something that has its dead rise will rise as, and when (see `HitEffect.slainRise`). */
export interface Waking {
  readonly as: string;
  /** Whose doing it was, and what it is told by. */
  readonly by: string;
  readonly name: string;
  /** The seconds it is till then; none for one that rises as whoever killed it begins its next turn. */
  after: number;
  /** Whether it is under whoever killed it, and the most of its kind that one has under it at a time. */
  readonly isLed?: true;
  readonly most?: number;
  /** Whether nothing comes of it till its body is buried (see `bury`). */
  readonly isUnburied?: true;
  /** Whether it is the creature itself coming back to life, and the spell cast on what is left of it that ends that. */
  readonly isItself?: true;
  readonly unless?: string;
}

/**
 * Notes that somebody brought down by something is to rise if it dies of that, where it is one of those that do: one of
 * the folk, and by some of the older rules none that is evil. One brought down already is so by what kills it alone, as
 * is any by what has only those rise that it kills outright.
 */
export function noteWaking(
  target: Fighter,
  { as, hours, led, most, notEvil, buried, outright }: SlainRise,
  { by, name, wasDown }: { by: string; name: string; wasDown: boolean },
  draw: Draw
): void {
  const { creature, dead, hp, called } = target;
  if (called || !(dead || (hp <= 0 && !wasDown && !outright)) || !countsAsOneOf(creature, ['humanoid'])) return;
  if (notEvil && /evil/i.test(creature.alignment)) return;
  const after = hours === undefined ? 0 : rollDice(hours, draw).total * HOUR_S;
  target.waking = {
    as,
    by,
    name,
    after,
    ...(led ? { isLed: true } : {}),
    ...(most === undefined ? {} : { most }),
    ...(buried ? { isUnburied: true } : {}),
  };
}

/** Whether somebody comes back to life by itself where it dies: no one called up by anybody does. */
export function returnsItself({ creature, called, calledBy }: Fighter): boolean {
  return creature.returns !== undefined && (!called || calledBy === undefined);
}

/** Notes that one that has just died is to come back to life by itself, where it does that (see `Creature.returns`). */
export function noteReturn(target: Fighter, draw: Draw): void {
  const { id: by, creature } = target;
  const { returns } = creature;
  if (!returns || !returnsItself(target)) return;
  const { name, days, unless } = returns;
  const after = rollDice(days, draw).total * DAY_S;
  target.waking = { as: creature.id, by, name, after, isItself: true, ...(unless === undefined ? {} : { unless }) };
}

/** What one that rises only once it is buried is to do from a time of the story at which it is: rise as night falls. */
export function bury({ isUnburied: _, ...waking }: Waking, now: number): Waking {
  return { ...waking, after: tillDusk(now) };
}

/**
 * Has a spell just cast put an end to the coming back of those it does that to, of whom something is left within reach of
 * whoever cast it (see `Returning.unless`).
 */
export function layToRest(battle: Battle, { id: by, at, span }: Fighter, spell: string): Beat[] {
  const { ground, fighters, about = [], remains = [] } = battle;
  const isLaid = ({ waking, ...one }: Fighter | Remains): boolean =>
    waking?.unless === spell && feetBetween(ground.grid, { at, span }, one) <= TOUCH_FEET;
  const laid = [...fighters, ...about, ...remains].filter(isLaid).map(({ id }) => id);
  for (const one of [...fighters, ...about]) if (laid.includes(one.id)) delete one.waking;
  if (laid.length > 0) {
    battle.remains = remains.map(({ waking, ...one }) => (laid.includes(one.id) || !waking ? one : { ...one, waking }));
  }
  return laid.map((who) => ({ is: 'laidToRest', who, by, name: spell }));
}

/** Has those a fighter killed rise that do so as its next turn begins. */
export function wakeAtTurnOf(battle: Battle, { id }: Fighter, draw: Draw): Beat[] {
  return wake(battle, ({ by, after }) => by === id && after <= 0, draw);
}

/**
 * Has those rise whose time comes as so many rounds go by with no fight on; one that would have risen as somebody's next
 * turn began does so at once, unless that one is dead by now.
 */
export function wakeMeanwhile(battle: Battle, rounds: number, draw: Draw): Beat[] {
  const lying = [...battle.fighters, ...(battle.about ?? []), ...(battle.remains ?? [])];
  const isInTurn = new Set(lying.flatMap(({ waking }) => (waking && waking.after <= 0 ? [waking] : [])));
  for (const { waking } of lying) if (waking && !waking.isUnburied) waking.after -= rounds * ROUND_S;
  return wake(battle, (one) => one.after <= 0 && (!isInTurn.has(one) || leaderOf(battle, one) !== undefined), draw);
}

/** Whoever killed one that is to rise, where it is about yet. */
function leaderOf({ fighters, about = [] }: Battle, { by }: Waking): Fighter | undefined {
  return [...fighters, ...about].find(({ id, dead }) => id === by && !dead);
}

/** Has those of the dead rise whose time it is, each where it lies or as near that as there is room. */
function wake(battle: Battle, isDue: (waking: Waking) => boolean, draw: Draw): Beat[] {
  const due = remainsAbout(battle).filter(({ waking }) => waking && !waking.isUnburied && isDue(waking));
  return due.flatMap((one) => riseSlain(battle, one, one.waking!, draw));
}

/**
 * Has one killed rise: under whoever killed it, where it does that and has no more under it than it may, and otherwise
 * under nobody and nobody's friend, as one does that comes back to life by itself.
 */
function riseSlain(battle: Battle, body: Remains, waking: Waking, draw: Draw): Beat[] {
  const { as, by, name, isLed, most = Infinity, isItself } = waking;
  const called = { id: as, ...knownInLife(body) };
  const creature = battle.bestiary?.of(called);
  if (!creature) return [];
  const at = roomAt(battle, body, CELLS_OF_SIZE[creature.size], (creature.speed.fly ?? 0) > 0);
  if (at === undefined) return [];
  const leader = isLed ? leaderOf(battle, waking) : undefined;
  const isUnder = leader !== undefined && ledBy(battle, by, as) < most;
  const owner = isUnder ? leader : { id: body.id, side: 'foes' as const };
  const initiative = rollDie(20, draw) + creature.initiative;
  const { fighter, beat } = bringIn(battle, owner, { called, creature }, { at, initiative, spell: name }, draw);
  fighter.called = called;
  if (isUnder) fighter.calledBy = by;
  riseFrom(battle, body.id, 'body');
  const rises = { from: body.id, as: 'body' as const };
  const how = { ...(isUnder ? {} : { wild: true as const }), ...(isItself ? { itself: true as const } : {}) };
  return [{ ...beat, rises, wakes: true, ...how }];
}

/** How many of a kind somebody has under it that rose by its doing. */
function ledBy({ fighters, about = [] }: Battle, by: string, kind: string): number {
  return [...fighters, ...about].filter(
    ({ calledBy, creature, dead, gone }) => calledBy === by && creature.id === kind && !dead && !gone
  ).length;
}

/** The cell nearest to a body that one so large has room at, its own where nobody stands there. */
function roomAt(battle: Battle, { at }: Remains, span: number, flies: boolean): number | undefined {
  const { ground, fighters, about = [] } = battle;
  const up = [...fighters, ...about].filter(({ dead, gone }) => !dead && !gone);
  const taken = new Set(up.flatMap((one) => footprintOf(ground.grid, one)));
  const isOne = (cell: number): boolean =>
    hasRoom(ground, { at: cell, span }, flies) &&
    footprintOf(ground.grid, { at: cell, span }).every((under) => !taken.has(under));
  return isOne(at) ? at : nearestTo(ground.grid, at, isOne);
}
