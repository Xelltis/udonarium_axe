import { type AskOption, decide } from '@axe/domain/rules5e/asking';
import { type Battle, type Beat, canAct, type EffectOn, type Fighter, isUp } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween } from '@axe/domain/rules5e/battle-ground';
import { mayHandTo } from '@axe/domain/rules5e/charges';
import { dropEffects } from '@axe/domain/rules5e/conditions';
import { sustain } from '@axe/domain/rules5e/fare';
import { hasHands } from '@axe/domain/rules5e/grappling';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import type { SmallAction } from '@axe/domain/rules5e/rules-data';

/** What eating one of the berries a spell has in somebody's hand goes by, as no book has a name for it. */
export const EATING: HouseName = 'eat-goodberry';

/** What handing some of them over goes by, and taking up those of one that is down. */
export const HANDING_OVER: HouseName = 'hand-over-berries';
const TAKING_UP: HouseName = 'take-berries';

/** The berries a casting has left in the hand of one, those first that are the first to go bad. */
function lotsOf({ effects }: Fighter): (EffectOn & { boon: { berries: number } })[] {
  return effects
    .filter((one): one is EffectOn & { boon: { berries: number } } => (one.boon?.berries ?? 0) > 0)
    .sort((a, b) => (a.turns ?? Infinity) - (b.turns ?? Infinity));
}

/** How many berries a fighter has in its hand (see `BoonGiven.berries`). */
export function berriesLeft(fighter: Fighter): number {
  return lotsOf(fighter).reduce((sum, { boon }) => sum + boon.berries, 0);
}

/** Whether anybody of the side of a fighter that can do anything with them has berries in hand. */
export function hasBerriesAbout(battle: Battle, { side }: Fighter): boolean {
  return battle.fighters.some((one) => one.side === side && isUp(one) && berriesLeft(one) > 0);
}

/**
 * Eating one of the berries a fighter has in hand for a hit point, or having one beside it eat it, whether that one is
 * up or down: with its action by the older rules and as a bonus action by the newer.
 */
export function berryDeeds({ edition }: Battle, fighter: Fighter, as: 'action' | 'bonus'): SmallAction[] {
  if (as !== (edition === '5.1' ? 'action' : 'bonus') || berriesLeft(fighter) < 1) return [];
  const [{ boon }] = lotsOf(fighter);
  return [{ kind: 'heal', name: EATING, text: '', dice: `${1 + (boon.gentle ?? 0)}`, range: FEET_A_CELL, eats: true }];
}

/**
 * What a fighter may do besides with berries, at no cost, as it may handle one thing in its turn, or with its action:
 * hand some of its own over to a friend beside it, and take up those of one beside it that can do nothing with them.
 */
export function berryHandings(battle: Battle, fighter: Fighter, as: 'action' | 'free'): SmallAction[] {
  if (as !== (fighter.spent.handled ? 'action' : 'free') || !hasHands(battle, fighter)) return [];
  const common = { kind: 'berries', text: '', ...(as === 'free' ? { free: true } : {}) } as const;
  return [
    ...(berriesLeft(fighter) > 0
      ? [{ ...common, name: HANDING_OVER, berries: 'gives', on: 'others', range: FEET_A_CELL } as const]
      : []),
    ...(fallenBy(battle, fighter).length > 0 ? [{ ...common, name: TAKING_UP, berries: 'takes' } as const] : []),
  ];
}

/** Those of the side of a fighter beside it with berries in hand they can do nothing with. */
function fallenBy({ fighters, ground: { grid } }: Battle, fighter: Fighter): Fighter[] {
  return fighters.filter(
    (one) =>
      one !== fighter &&
      one.side === fighter.side &&
      !one.gone &&
      !canAct(one) &&
      berriesLeft(one) > 0 &&
      feetBetween(grid, fighter, one) <= FEET_A_CELL
  );
}

/** Has a fighter hand berries over, as many of them as it likes, or take up those there are beside it. */
export function handleBerries(battle: Battle, fighter: Fighter, action: SmallAction, to?: Fighter): Beat[] {
  const beats = action.berries === 'takes' ? takeUp(battle, fighter) : handOverTo(battle, fighter, to);
  if (action.free && beats.length > 0) fighter.spent.handled = true;
  return beats;
}

function takeUp(battle: Battle, fighter: Fighter): Beat[] {
  return fallenBy(battle, fighter).map((from): Beat => {
    const count = berriesLeft(from);
    pass(from, fighter, count);
    return { is: 'berries', does: 'takes', who: fighter.id, to: from.id, count };
  });
}

function handOverTo(battle: Battle, fighter: Fighter, to?: Fighter): Beat[] {
  if (!to || !mayHandTo(battle, fighter, to)) return [];
  const options = Array.from({ length: berriesLeft(fighter) }, (_, nth): AskOption => {
    return { id: `${nth + 1}`, name: '', count: nth + 1 };
  });
  const about = { is: 'handsOver', who: fighter.id, at: to.id, name: HANDING_OVER } as const;
  const count = Number(decide(battle, fighter, about, options, () => `${fairShare(battle, fighter)}`));
  if (!(count > 0)) return [];
  pass(fighter, to, count);
  return [{ is: 'berries', does: 'gives', who: fighter.id, to: to.id, count }];
}

/** Has so many berries go from one hand to another, those first that are the first to go bad. */
function pass(from: Fighter, to: Fighter, count: number): void {
  let left = count;
  for (const lot of lotsOf(from)) {
    const some = Math.min(left, lot.boon.berries);
    if (some < 1) break;
    left -= some;
    const like = lotsOf(to).find((one) => one.name === lot.name && one.from === lot.from && one.turns === lot.turns);
    if (like) like.boon = { ...like.boon, berries: like.boon.berries + some };
    else to.effects.push({ ...lot, boon: { ...lot.boon, berries: some } });
    takeOff(from, lot, some);
  }
}

function takeOff(holder: Fighter, lot: EffectOn & { boon: { berries: number } }, count: number): Beat[] {
  lot.boon = { ...lot.boon, berries: lot.boon.berries - count };
  return lot.boon.berries > 0 ? [] : dropEffects(holder, (one) => one === lot);
}

/** Those of the side of a fighter it would have berries go to: whoever is up, has hands for them and has none. */
export function withoutBerries(battle: Battle, fighter: Fighter): Fighter[] {
  return battle.fighters.filter(
    (one) =>
      one !== fighter &&
      one.side === fighter.side &&
      isUp(one) &&
      !one.gone &&
      !one.called &&
      hasHands(battle, one) &&
      berriesLeft(one) < 1
  );
}

/** How many of its berries a fighter hands to each of those that have none, for all to have as many. */
function fairShare(battle: Battle, fighter: Fighter): number {
  return Math.max(1, Math.floor(berriesLeft(fighter) / (withoutBerries(battle, fighter).length + 1)));
}

/**
 * Has somebody eat a berry off those in the hand of a fighter, of which the last leaves nothing there: it is all the
 * food whoever eats it needs that day.
 */
export function eatBerry(battle: Battle, fighter: Fighter, eater: Fighter): Beat[] {
  const [first] = lotsOf(fighter);
  if (!first) return [];
  sustain(battle, eater);
  return takeOff(fighter, first, 1);
}
