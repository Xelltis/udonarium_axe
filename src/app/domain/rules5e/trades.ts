import { type Battle, type Beat, type Fighter, homeOf, isUp } from '@axe/domain/rules5e/battle';
import { highestSlotOf, slotsOfLevelLeft, type Use } from '@axe/domain/rules5e/blows';
import type { CreatureType } from '@axe/domain/rules5e/creature-types';
import { kindsOfCreature } from '@axe/domain/rules5e/kin';
import { ROUNDS_A_MINUTE } from '@axe/domain/rules5e/rounds';
import type { SlotTrade, SmallAction } from '@axe/domain/rules5e/rules-data';
import { PACT_SLOTS, slotKeyOf } from '@axe/domain/rules5e/slot-keys';
import { giveUsesBack, mostUsesOf, usesLeftOf } from '@axe/domain/rules5e/stores';

/** The highest level of slot one left to itself gives up for something else. */
const HIGHEST_GIVEN_UP = 2;

/** One trade there is to be made, with the level of the slot it takes, or that it gives. */
export interface TradeMade extends Partial<SlotHad> {
  readonly by: SlotTrade;
}

/** A level of slot, and what it is counted under where that is apart from the others (see `slotKeyOf`). */
interface SlotHad {
  readonly slot: number;
  readonly apart?: string;
}

/**
 * Every way a fighter may make the trades of an action as it stands (see `SlotTrade`): one for each level of slot it
 * has left where it gives up a slot, or that comes back to it where it has one of that spent, and none for uses it has
 * all of already, or for what it has not enough to give.
 */
export function tradesOpen(fighter: Fighter, action: SmallAction): TradeMade[] {
  return (action.trades ?? []).flatMap((by): TradeMade[] => {
    const { pay, gain, ifNone, oncePerTurn } = by;
    if (oncePerTurn && fighter.spent.traded?.includes(action.name)) return [];
    if ('pool' in gain) {
      const left = usesLeftOf(fighter, gain.pool);
      if (left >= (mostUsesOf(fighter.creature, gain.pool) ?? 0) || (ifNone && left > 0)) return [];
    }
    if (pay === 'slot') return slotsHad(fighter).map((one) => ({ by, ...one }));
    if ('back' in gain) return slotsBack(fighter, gain).map((one) => ({ by, ...one }));
    if (pay === 'nothing') return [{ by }];
    if (usesLeftOf(fighter, pay.pool) < pay.uses) return [];
    return ['slot' in gain ? { by, slot: gain.slot } : { by }];
  });
}

/** Every use an action that trades comes to as the fighter stands. */
export function tradesOf(fighter: Fighter, action: SmallAction, as: Use['as']): Use[] {
  return tradesOpen(fighter, action).map((trade) => ({ as, action, trade }));
}

/** The slots that come back to a fighter by what gives it one it has spent back (see `SlotTrade`). */
function slotsBack({ used }: Fighter, { back, lowered }: { back: number; lowered?: boolean }): SlotHad[] {
  return [undefined, PACT_SLOTS].flatMap((apart) => {
    const before = slotKeyOf({ apart }, '');
    const spent = Object.entries(used).flatMap(([key, count]) =>
      key.startsWith(before) && count > 0 ? [Number(key.slice(before.length))] : []
    );
    const levels = spent.flatMap((level) => (level <= back ? [level] : lowered && level > back ? [back] : []));
    const sorted = [...new Set(levels)].sort((a, b) => a - b);
    return sorted.map((slot) => ({ slot, ...(apart === undefined ? {} : { apart }) }));
  });
}

/**
 * Has a fighter give up what a trade takes for what it gives. A slot it gains is had besides those it has, where none
 * of that level is spent, till the long rest that gives all of them back.
 */
export function makeTrade(
  battle: Battle,
  fighter: Fighter,
  { name }: SmallAction,
  { by, slot, apart }: TradeMade
): Beat[] {
  const { pay, gain, oncePerTurn } = by;
  if (oncePerTurn) (fighter.spent.traded ??= []).push(name);
  const paid = slotKeyOf({ apart }, slot ?? 1);
  if (pay === 'slot') fighter.used[paid] = (fighter.used[paid] ?? 0) + 1;
  else if (pay !== 'nothing') fighter.used[pay.pool] = (fighter.used[pay.pool] ?? 0) + pay.uses;
  if ('slot' in gain || 'back' in gain) {
    const level = 'slot' in gain ? gain.slot : (slot ?? gain.back);
    const key = slotKeyOf({ apart }, level);
    fighter.used[key] = (fighter.used[key] ?? 0) - 1;
    return [{ is: 'regains', who: fighter.id, name, slot: level }];
  }
  if ('senses' in gain) {
    return feelFor(battle, fighter, name, gain.senses, slot ?? 1);
  }
  const uses = gain.uses === 'slotLevel' ? (slot ?? 1) : (gain.uses ?? 1);
  const count = giveUsesBack(fighter, gain.pool, usesLeftOf(fighter, gain.pool) + uses);
  return [{ is: 'regains', who: fighter.id, name, pool: gain.pool, count }];
}

/** Has somebody feel for creatures of some kinds for so many minutes: of which there are any, and which come later. */
function feelFor(
  battle: Battle,
  fighter: Fighter,
  name: string,
  kinds: readonly CreatureType[],
  minutes: number
): Beat[] {
  const found = kindsAbout(battle, fighter, kinds);
  fighter.effects = fighter.effects.filter((one) => one.name !== name || one.from !== fighter.id);
  fighter.effects.push({ name, from: fighter.id, turns: minutes * ROUNDS_A_MINUTE, feels: { for: kinds, found } });
  return [{ is: 'feels', who: fighter.id, name, for: kinds, found }];
}

/** Has somebody who still feels for creatures of some kinds know of those come near that were not there before. */
export function feelMore(battle: Battle, fighter: Fighter): Beat[] {
  return fighter.effects.flatMap((one): Beat[] => {
    if (!one.feels) return [];
    const { for: kinds, found } = one.feels;
    const now = kindsAbout(battle, fighter, kinds);
    const come = now.filter((kind) => !found.includes(kind));
    one.feels = { for: kinds, found: now };
    return come.length > 0
      ? [{ is: 'feels', who: fighter.id, name: one.name, for: kinds, found: come, later: true }]
      : [];
  });
}

/** Of which of some kinds there is anybody alive on the floor besides those of a fighter's own side. */
function kindsAbout(
  { fighters, about: others = [] }: Battle,
  fighter: Fighter,
  kinds: readonly CreatureType[]
): CreatureType[] {
  const about = new Set(
    [...fighters, ...others]
      .filter((one) => isUp(one) && homeOf(one) !== homeOf(fighter))
      .flatMap(({ creature }) => kindsOfCreature(creature))
  );
  return kinds.filter((kind) => about.has(kind));
}

/**
 * What a trade is worth to a fighter left to itself: one low slot of several for uses of what it has none left of; and
 * for a slot of a level it has none left of, no more than half of the uses it has left. What it would come to
 * know of who is about changes nothing it does, and a slot it has spent it has come back once no fight is on.
 */
export function worthOfTrade(fighter: Fighter, { by: { pay, gain }, slot = 0 }: TradeMade): number {
  if ('pool' in gain) {
    if (usesLeftOf(fighter, gain.pool) > 0) return 0;
    if (pay === 'nothing') return 1;
    if (pay !== 'slot') return usesLeftOf(fighter, pay.pool) >= pay.uses * 2 ? 1 : 0;
    const isSpare = slot <= HIGHEST_GIVEN_UP && slotsOfLevelLeft(fighter, slot) > 1 && slot < highestSlotOf(fighter);
    return isSpare ? 1 / slot : 0;
  }
  if (!('slot' in gain) || pay === 'slot' || pay === 'nothing' || slotsOfLevelLeft(fighter, gain.slot) > 0) return 0;
  return usesLeftOf(fighter, pay.pool) >= pay.uses * 2 ? gain.slot : 0;
}

/** The levels a fighter has a slot left of, the lowest first, and after those what of a pact is counted apart from them. */
function slotsHad(fighter: Fighter): SlotHad[] {
  const all = Array.from({ length: highestSlotOf(fighter) }, (_, at) => at + 1);
  return [undefined, PACT_SLOTS].flatMap((apart) =>
    all
      .filter((level) => slotsOfLevelLeft(fighter, level, apart) > 0)
      .map((slot) => ({ slot, ...(apart === undefined ? {} : { apart }) }))
  );
}
