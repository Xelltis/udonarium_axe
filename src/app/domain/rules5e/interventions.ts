import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf, isUp } from '@axe/domain/rules5e/battle';
import type { CreatureAction, SmallAction, Spell, SpellKnown } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { rollDice, rollDie } from '@axe/domain/rules5e/rules-dice';

const DAY_S = 24 * 60 * 60;
/** The spells one left to itself asks a god for with some of its side down or nearly so, and with many foes up. */
const MENDING = ['mass-heal', 'heal', 'mass-cure-wounds', 'mass-healing-word', 'revivify'];
const SMITING = ['fire-storm', 'flame-strike', 'insect-plague', 'spirit-guardians'];
const MANY = 3;

/**
 * The spells of a book somebody may ask for, a god or a wish casting them for it: each at its own level with no slot,
 * by what it does to ask for it however long it takes otherwise. What only words tell of, and what is only ever cast to
 * break off a spell or right after a hit, is not among them.
 */
export function askedFor(
  book: readonly Spell[],
  isOpen: (spell: Spell) => boolean,
  cast: 'action' | 'free',
  of?: string
): SpellKnown[] {
  return book
    .filter((one) => one.kind !== 'text' && one.kind !== 'counter' && !one.afterHit && isOpen(one))
    .map(({ id }) => ({ spell: id, as: { cast }, ...(of ? { of } : {}) }));
}

/**
 * Has somebody call on its god (see `Calling`): where that is heard, what it opens may be done once in the turn, and it
 * may not call again for so many days; otherwise it may again after a long rest.
 */
export function callOn(fighter: Fighter, { name, pool = name, calls }: SmallAction, draw: Draw): Beat[] {
  if (!calls) return [];
  const { chance, days, opens } = calls;
  const face = chance === undefined ? undefined : rollDie(100, draw);
  const made = face === undefined || face <= chance!;
  if (made) {
    fighter.spent.granted = [...(fighter.spent.granted ?? []), opens];
    fighter.awaits = { ...fighter.awaits, [pool]: { seconds: days * DAY_S } };
  }
  return [{ is: 'calls', who: fighter.id, name, made, days, ...(face === undefined ? {} : { face, of: chance }) }];
}

/**
 * What is over with something granted as it is done, how many long rests what takes several to come back takes, and how
 * many days what does as the last use of it is spent.
 */
export function settleAsking(fighter: Fighter, action: CreatureAction, draw: Draw): Beat[] {
  if (action.granted) fighter.spent.granted = fighter.spent.granted?.filter((one) => one !== action.name);
  if (action.daysFor !== undefined) waitForDays(fighter, action, action.daysFor);
  if (action.restsFor === undefined) return [];
  const thrown = rollDice(action.restsFor, draw);
  fighter.awaits = { ...fighter.awaits, [action.pool ?? action.name]: { rests: thrown.total } };
  return [{ is: 'awaits', who: fighter.id, name: action.pool ?? action.name, rests: thrown.total, thrown }];
}

/** Has the uses of something wait for so many days once the last of them is spent, all of them there again after that. */
function waitForDays(fighter: Fighter, { name, pool = name, perDay = 1 }: CreatureAction, days: number): void {
  if ((fighter.used[pool] ?? 0) < perDay) return;
  delete fighter.used[pool];
  fighter.awaits = { ...fighter.awaits, [pool]: { seconds: days * DAY_S } };
}

/** What one has used of what takes days to come back, which no rest gives back (see `ActionBase.daysFor`). */
export function usedForDays({ creature, used }: Fighter): Record<string, number> {
  const pools = (creature.actions ?? [])
    .filter(({ daysFor }) => daysFor !== undefined)
    .map(({ name, pool = name }) => pool);
  return Object.fromEntries(Object.entries(used).filter(([name]) => pools.includes(name)));
}

/** Counts a long rest off what takes several to come back, and has back what that was the last of. */
export function countRest(fighter: Fighter): void {
  countOff(fighter, ({ rests, ...more }) => (rests === undefined ? more : { ...more, rests: rests - 1 }));
}

/** Counts so many seconds off what takes days to come back, and has back what that was the last of. */
export function countSeconds(fighter: Fighter, by: number): void {
  countOff(fighter, ({ seconds, ...more }) => (seconds === undefined ? more : { ...more, seconds: seconds - by }));
}

type Awaited = NonNullable<Fighter['awaits']>[string];

function countOff(fighter: Fighter, count: (one: Awaited) => Awaited): void {
  if (!fighter.awaits) return;
  const left = Object.entries(fighter.awaits)
    .map(([name, one]) => [name, count(one)] as const)
    .filter(([, { rests, seconds }]) => (rests ?? 0) > 0 || (seconds ?? 0) > 0);
  fighter.awaits = left.length > 0 ? Object.fromEntries(left) : undefined;
}

/** Whether a side is hard pressed: half of it down or dead, or as good as. */
function isPressed(battle: Battle, { side }: Fighter): boolean {
  const own = battle.fighters.filter((one) => one.side === side && !one.called && !one.idle);
  return own.filter((one) => !isUp(one) || one.hp * 4 <= one.maxHp).length * 2 >= own.length;
}

/** The spells one left to itself would ask for as things stand, the rest being for whoever plays it to think of. */
function soughtBy(battle: Battle, fighter: Fighter): string[] {
  const own = battle.fighters.filter((one) => one.side === fighter.side && !one.called && !one.idle);
  const isAnyDown = own.some((one) => !isUp(one));
  const isBeset = foesOf(battle, fighter).filter(isUp).length >= MANY;
  return [...(isAnyDown || isPressed(battle, fighter) ? MENDING : []), ...(isBeset ? SMITING : [])];
}

/**
 * Whether one left to itself thinks of asking for a spell by something (see `ActionBase.asked`): of the few it would
 * ask for as things stand, and what takes several rests to come back only where its side is hard pressed; and of none
 * that another has to wish for.
 */
export function thinksOfAsking(battle: Battle, fighter: Fighter, action: CreatureAction, spell: string): boolean {
  if (action.kind === 'spells' && action.behalf) return false;
  return soughtBy(battle, fighter).includes(spell) && (action.restsFor === undefined || isPressed(battle, fighter));
}

/**
 * What calling on its god is worth to one left to itself: nothing with no spell to ask for, little where it may go
 * unheard.
 */
export function worthOfCalling(battle: Battle, fighter: Fighter, { calls }: SmallAction): number {
  if (!calls || soughtBy(battle, fighter).length < 1) return 0;
  if (calls.chance === undefined) return 8;
  return isPressed(battle, fighter) ? 3 : 0;
}
