import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { homeOf } from '@axe/domain/rules5e/battle';
import { makingsOf } from '@axe/domain/rules5e/crafting';
import { giveGoods, takeGoods } from '@axe/domain/rules5e/gear-held';
import { gripOf } from '@axe/domain/rules5e/grips';
import { handleWeapons, planToFree } from '@axe/domain/rules5e/hands';
import { mendablesOf, mendAll } from '@axe/domain/rules5e/rest-mending';
import { heldAs } from '@axe/domain/rules5e/weapons';

/** The copper pieces a piece of gold is worth. */
const COPPER = 100;
/** The dearest thing raw stuff is made into at once, in copper pieces, so that no more is asked than a list holds. */
const DEAREST = 200_000;

/** Has a spell conjure up some goods the party then has for so many rounds (see `fadeConjured`). */
export function conjureGoods(battle: Battle, caster: Fighter, goods: string, left: number): Beat[] {
  giveGoods(battle, goods);
  caster.conjured = [...(caster.conjured ?? []), { goods, left }];
  return [{ is: 'works', who: caster.id, name: 'creation', wrought: { is: 'yielded', goods, count: 1 } }];
}

/** Has what somebody conjured up be gone again once its time is over, as so many rounds go by. */
export function fadeConjured(battle: Battle, fighter: Fighter, rounds: number): Beat[] {
  if (!fighter.conjured) return [];
  const now = fighter.conjured.map((one) => ({ ...one, left: one.left - rounds }));
  const over = now.filter(({ left }) => left <= 0);
  const still = now.filter(({ left }) => left > 0);
  fighter.conjured = still.length > 0 ? still : undefined;
  return over.map(({ goods }): Beat => {
    takeGoods(battle, goods);
    return { is: 'works', who: fighter.id, name: 'creation', wrought: { is: 'faded', goods } };
  });
}

/**
 * Has a caster turn raw stuff into something made of it at once: any of what they could make with the tools they know
 * how to use, for what the stuff it is made of costs, and nothing that is magic.
 */
export function fabricate(battle: Battle, caster: Fighter, spell: string): Beat[] {
  const told: Beat = { is: 'works', who: caster.id, name: spell, wrought: { is: 'judged' } };
  const purse = (battle.purse ?? 0) * COPPER;
  const all = makingsOf(battle, caster.creature).filter(
    ({ as, cost, chance }) => as !== 'item' && chance === undefined && cost <= Math.min(purse, DEAREST)
  );
  if (all.length < 1) return [told];
  const options = all.map(({ id }): AskOption => ({ id, name: id, thing: 'good' }));
  const pick = decide(battle, caster, { is: 'makes', who: caster.id, name: spell }, options, () => PASS);
  const made = all.find(({ id }) => id === pick);
  if (!made) return [told];
  battle.purse = Math.max(0, (battle.purse ?? 0) - made.cost / COPPER);
  giveGoods(battle, made.id, made.count);
  const wrought = { is: 'yielded' as const, goods: made.id, count: made.count };
  return [{ is: 'works', who: caster.id, name: spell, wrought }];
}

/** Has a caster mend one thing of the party's that has corroded, which they pick; whatever else is broken is judged. */
export function mendOne(battle: Battle, caster: Fighter, spell: string): Beat[] {
  const party = battle.fighters.filter((one) => homeOf(one) === homeOf(caster) && !one.gone);
  const all = battle.edition === '5.1' ? [] : mendablesOf(party);
  if (all.length < 1) return [{ is: 'works', who: caster.id, name: spell, wrought: { is: 'judged' } }];
  const idOf = (nth: number): string => `${nth}`;
  const options = all.map(({ of, what, item }, nth): AskOption => ({
    id: idOf(nth),
    name: item ?? of.creature.name,
    who: of.id,
    thing: what,
  }));
  const pick = decide(battle, caster, { is: 'makes', who: caster.id, name: spell }, options, () => idOf(0));
  return mendAll(caster, [all.find((_, nth) => idOf(nth) === pick) ?? all[0]]);
}

/** The weapons and the magic things somebody has in hand that a spell may mark to be called back. */
export function markable(battle: Battle, caster: Fighter): string[] {
  return [...new Set(gripOf(battle, caster).map(heldAs))];
}

/** Has a caster mark something they hold for it to come to their hand whenever they call it. */
export function markThing(battle: Battle, caster: Fighter, spell: string): Beat[] {
  const [first, ...others] = markable(battle, caster);
  if (first === undefined) return [];
  const options = [first, ...others].map((id): AskOption => ({ id, name: id, thing: 'weapon' }));
  const about = { is: 'wields' as const, who: caster.id, name: spell };
  const pick = others.length > 0 ? decide(battle, caster, about, options, () => first) : first;
  const name = options.some(({ id }) => id === pick) ? pick : first;
  caster.effects = caster.effects.filter(({ boon }) => boon?.recalls !== name);
  caster.effects.push({ name: spell, from: caster.id, boon: { recalls: name } });
  return [{ is: 'boon', who: caster.id, name: spell, on: true }];
}

/**
 * Has the thing somebody marked come to their hand from wherever it lies, the mark being gone with that; what somebody
 * else has does not come, and the mark tells who that is.
 */
export function callThing(battle: Battle, caster: Fighter, name: string): Beat[] {
  const plan = planToFree(battle, caster);
  if (!plan) return [];
  const beats = handleWeapons(battle, caster, plan);
  const lying = battle.dropped?.find((one) => one.who === caster.id && heldAs(one.name) === name);
  battle.dropped = battle.dropped?.filter((one) => one !== lying);
  caster.effects = caster.effects.filter(({ boon }) => boon?.recalls !== name);
  const held = gripOf(battle, caster).filter((one) => one !== name);
  caster.grip = [name, ...held];
  return [...beats, { is: 'stow', who: caster.id, name, draws: true }];
}
