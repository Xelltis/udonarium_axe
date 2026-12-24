import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import type { SpellCast } from '@axe/domain/rules5e/blows';
import { traitOf } from '@axe/domain/rules5e/conditions';

/** What a cleric of life has a spell give back besides as many hit points as its level. */
const GENTLE = 2;

/**
 * How many hit points more a creature regains by a spell of a cleric of life (see `'discipleOfLife'`): by the older
 * rules whenever one of a level gives any back, by the level it is cast at; by the newer by that of the slot it is cast
 * with, on the turn it is cast on alone. None by what is no spell, or by a cantrip.
 */
export function gentleOf(
  { edition }: Pick<Battle, 'edition'>,
  caster: Fighter,
  { spell, level, slot }: Pick<SpellCast, 'spell' | 'level' | 'slot'>
): number {
  const counted = edition === '5.1' ? level : (slot ?? 0);
  return counted > 0 && !spell.notSpell && traitOf(caster, 'discipleOfLife') ? GENTLE + counted : 0;
}
