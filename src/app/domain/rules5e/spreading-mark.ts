import { type AskOption, decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { canSee, traitOf } from '@axe/domain/rules5e/conditions';
import { inflict } from '@axe/domain/rules5e/harm';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/** The spell whose mark it is. */
const MARK = 'hunters-mark';
/** How near the one marked another has to be. */
const NEAR = 30;

/**
 * Has a ranger that dealt damage to the one under its mark deal what the mark adds to another as well, once a turn: one
 * it picks of those it sees near the first, its foes alone being offered. By itself it picks whoever is the nearest to
 * falling.
 */
export function spreadMark(battle: Battle, attacker: Fighter, first: Fighter, draw: Draw): Beat[] {
  const trait = traitOf(attacker, 'spreadsMark');
  const mark = first.effects.find(({ name, from, boon }) => name === MARK && from === attacker.id && boon?.marked);
  const damage = mark?.boon?.marked;
  if (!trait || !damage || attacker.spent.spread) return [];
  const others = battle.fighters.filter(
    (one) =>
      one !== first &&
      one.side !== attacker.side &&
      isUp(one) &&
      feetBetween(battle.ground.grid, first, one) <= NEAR &&
      canSee(battle, attacker, one)
  );
  if (others.length < 1) return [];
  const { name } = trait;
  const options = others.map(({ id, creature }): AskOption => ({ id, name: creature.name, who: id }));
  const weakest = others.reduce((least, one) => (one.hp < least.hp ? one : least));
  const pick = decide(battle, attacker, { is: 'gives', who: attacker.id, name }, options, () => weakest.id);
  const other = pick === PASS ? undefined : others.find(({ id }) => id === pick);
  if (!other) return [];
  attacker.spent.spread = true;
  const from = { name, by: attacker.id };
  return [
    { is: 'use', who: attacker.id, name, as: 'trait', targets: [other.id] },
    ...inflict(battle, attacker, other, { damage: [...damage] }, from, { magical: true, asked: true }, draw),
  ];
}
