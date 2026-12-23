import { plus } from '@axe/domain/rules5e/adventurer-kit';
import type { Fighter } from '@axe/domain/rules5e/battle';
import { armsOfOwn } from '@axe/domain/rules5e/grips';
import { type AttackAction, modifierOf } from '@axe/domain/rules5e/rules-data';
import { IMPROVISED } from '@axe/domain/rules5e/weapons';

/** How far something thrown that is no weapon to throw goes without trouble, and the farthest it goes. */
const THROWN: [number, number] = [20, 60];

/**
 * The blow of one who goes about with weapons of the tables with whatever is at hand that is none: a stool or a stone
 * it takes up, a bow it strikes with from near, or a sword it throws. It adds its strength, as anybody does to such a
 * blow, and is practised with none of them. Nothing for those of a stat block, who strike as that tells.
 */
export function improvisedOf(fighter: Fighter): AttackAction[] {
  if (!armsOfOwn(fighter)) return [];
  const strong = modifierOf(fighter.creature.scores[0]);
  return [
    {
      kind: 'attack',
      name: IMPROVISED,
      text: '',
      anybodys: true,
      to: 'either',
      reach: 5,
      range: THROWN,
      by: 'str',
      plus: strong,
      bonus: strong,
      hit: { damage: [{ dice: `1d4${plus(strong)}`, type: 'bludgeoning' }] },
    },
  ];
}
