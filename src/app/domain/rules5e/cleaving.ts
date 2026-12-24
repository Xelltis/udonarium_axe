import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isUp } from '@axe/domain/rules5e/battle';
import { feetBetween, hasLine } from '@axe/domain/rules5e/battle-ground';
import { strike } from '@axe/domain/rules5e/blows';
import { mayStrikeAt } from '@axe/domain/rules5e/fit-for';
import type { AttackAction } from '@axe/domain/rules5e/rules-data';
import { diceOf, diceText, type Draw } from '@axe/domain/rules5e/rules-dice';

/** The mastery of a weapon that goes on into a second creature. */
const CLEAVE = 'Cleave';

/** The same blow with none of what the ability it is struck with adds to its damage, unless that takes off it. */
function withoutAbility(action: AttackAction): AttackAction {
  const [first, ...rest] = action.hit?.damage ?? [];
  const dice = first && diceOf(first.dice);
  if (!first || !dice) return action;
  const bare = { ...first, dice: diceText({ ...dice, plus: dice.plus - Math.max(0, action.plus ?? 0) }) };
  return { ...action, hit: { ...action.hit, damage: [bare, ...rest] } };
}

/**
 * Has a hit from near with a weapon that cleaves go on into a second creature, once a turn, whoever's that is: one
 * within five feet of the first and in reach, struck at with the same weapon, which deals it what it deals by itself.
 * By itself a fighter goes on into whoever is the nearest to falling. The hit goes on being the first one where the
 * second misses, for what may follow it yet.
 */
export function cleaveOn(battle: Battle, attacker: Fighter, action: AttackAction, first: Fighter, draw: Draw): Beat[] {
  const { spent } = attacker;
  const { hit } = spent;
  if (!action.cleaves || spent.cleaved || !hit?.melee || hit.target !== first.id || !isUp(attacker)) return [];
  const { ground, fighters } = battle;
  const isNear = (one: Fighter): boolean =>
    feetBetween(ground.grid, first, one) <= 5 &&
    feetBetween(ground.grid, attacker, one) <= (action.reach ?? 5) &&
    hasLine(ground, attacker, one) &&
    mayStrikeAt(battle, attacker, one, action);
  const seconds = fighters.filter(
    (one) => one !== attacker && one !== first && one.side !== attacker.side && isUp(one) && isNear(one)
  );
  if (seconds.length < 1) return [];
  const options = seconds.map(({ id }): AskOption => ({ id, name: CLEAVE, who: id }));
  const about = { is: 'cleaves', who: attacker.id, at: first.id, name: action.name } as const;
  const weakest = seconds.reduce((least, one) => (one.hp < least.hp ? one : least));
  const pick = decide(battle, attacker, about, options, () => weakest.id);
  const second = pick === PASS ? undefined : seconds.find(({ id }) => id === pick);
  if (!second) return [];
  spent.cleaved = true;
  const told: Beat = { is: 'use', who: attacker.id, name: CLEAVE, as: 'trait', targets: [second.id] };
  const beats = [told, ...strike(battle, attacker, withoutAbility(action), second, draw)];
  spent.hit ??= hit;
  return beats;
}
