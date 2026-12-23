import { type Battle, type Fighter, homeOf } from '@axe/domain/rules5e/battle';
import type { GearId } from '@axe/domain/rules5e/gear-goods';
import { DEVICE, deviceOf, gearBehind } from '@axe/domain/rules5e/gear-names';
import { hasHands } from '@axe/domain/rules5e/grappling';

/**
 * What the party has about it in a fight or out of one that has no magic in it (see `gear-goods`): how many of each
 * thing there are for one of them to use, and what becomes of that as it is used.
 */

/**
 * Whether a fighter may put its hands to what the party has: one of the party's own, with hands to do so, and nobody a
 * spell called up. Nobody may where nothing is told of what there is.
 */
export function hasGoodsAtHand(battle: Battle, fighter: Fighter): boolean {
  return battle.goods !== undefined && homeOf(fighter) === 'party' && !fighter.called && hasHands(battle, fighter);
}

/** What is let down into a pit, by which of them is taken for that first. */
const HANGS: readonly string[] = ['rope', 'silk-rope', 'ladder'] satisfies GearId[];

/** How many of something hang down into pits, each of which one rope or ladder does (see `Snare.roped`). */
function goodsHanging({ goods = {}, snares = [] }: Battle, id: string): number {
  if (!HANGS.includes(id)) return 0;
  const before = HANGS.slice(0, HANGS.indexOf(id)).reduce((sum, one) => sum + (goods[one] ?? 0), 0);
  return Math.max(0, snares.filter(({ roped }) => roped).length - before);
}

/** How many devices of a kind there are, or of any, by those they are told on. */
function devicesMade({ fighters }: Battle, id?: string): number {
  const isOne = (name: string): boolean => deviceOf(name) !== undefined && (id === undefined || deviceOf(name) === id);
  return fighters.reduce((sum, { effects }) => sum + effects.filter(({ name }) => isOne(name)).length, 0);
}

/**
 * How many of something are in use where somebody is held by it, or where it lies, and come back once they are not:
 * one for each it is on, but for those who are gone or dead, and one for each place it lies or hangs at.
 */
function goodsInUse(battle: Battle, id: string): number {
  const { fighters, standing } = battle;
  const isOne = (name: string): boolean => gearBehind(name)?.id === id;
  if (id === ('clockwork-parts' satisfies GearId)) return devicesMade(battle);
  const on = fighters.filter(({ dead, gone, effects }) => !dead && !gone && effects.some(({ name }) => isOne(name)));
  return on.length + standing.filter(({ spell }) => isOne(spell)).length + goodsHanging(battle, id);
}

/** The goods that are in use for as long as they hold somebody or lie somewhere, and are there again after that. */
const KEPT: readonly string[] = [
  'net',
  'rope',
  'silk-rope',
  'chain',
  'manacles',
  'hunting-trap',
  'climbers-kit',
  'ladder',
  'clockwork-parts',
] satisfies GearId[];

/** How many of something the party has to use now, those in use left out. */
export function goodsLeft(battle: Battle, id: string): number {
  const { goods = {}, standing } = battle;
  if (id.startsWith(DEVICE))
    return devicesMade(battle, id) - standing.filter(({ spell }) => gearBehind(spell)?.id === id).length;
  const had = Object.hasOwn(goods, id) ? goods[id] : 0;
  return KEPT.includes(id) ? Math.max(0, had - goodsInUse(battle, id)) : had;
}

/** The first of some things the party has any of to use now, or nothing where it has none of them. */
export function firstLeft<T extends string>(battle: Battle, ids: readonly T[]): T | undefined {
  return ids.find((id) => goodsLeft(battle, id) > 0);
}

/** Takes so many of something out of what the party has, or answers that there are not so many. */
export function takeGoods(battle: Battle, id: string, count = 1): boolean {
  const { goods = {} } = battle;
  const had = Object.hasOwn(goods, id) ? goods[id] : 0;
  if (had < count) return false;
  const { [id]: _, ...others } = goods;
  battle.goods = had > count ? { ...others, [id]: had - count } : others;
  return true;
}

/** Puts so many of something back among what the party has. */
export function giveGoods(battle: Battle, id: string, count = 1): void {
  const { goods = {} } = battle;
  battle.goods = { ...goods, [id]: (Object.hasOwn(goods, id) ? goods[id] : 0) + count };
}

/** Takes what held somebody out of what the party has, as that is broken: it was in use there (see `goodsLeft`). */
export function breakTie(battle: Battle, name: string): void {
  const { id } = gearBehind(name) ?? {};
  if (id !== undefined && KEPT.includes(id)) takeGoods(battle, id);
}
