import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { homeOf } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { trulyOf } from '@axe/domain/rules5e/own-shapes';
import type { Company } from '@axe/domain/rules5e/rules-data';

/** Whether a creature is truly of a kind, by a word of the id its book has it under. */
function isOneOf(fighter: Fighter, word: string): boolean {
  return trulyOf(fighter).id.split('-').includes(word);
}

/**
 * Whether as many allies of a kind are as near to a fighter as something it does takes (see `ActionBase.amid`), alive and
 * on this plane, whatever shape they are in.
 */
export function isInCompany(battle: Battle, fighter: Fighter, { of, count, feet }: Company): boolean {
  const near = [...battle.fighters, ...(battle.about ?? [])].filter(
    (one) =>
      one.id !== fighter.id &&
      !one.dead &&
      !one.gone &&
      homeOf(one) === homeOf(fighter) &&
      isOneOf(one, of) &&
      feetBetween(battle.ground.grid, fighter, one) <= feet
  );
  return near.length >= count;
}
