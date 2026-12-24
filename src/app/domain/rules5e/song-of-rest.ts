import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { isAble } from '@axe/domain/rules5e/battle';
import { traitOf } from '@axe/domain/rules5e/conditions';
import { hears } from '@axe/domain/rules5e/hushed';
import { mendByRest } from '@axe/domain/rules5e/resting';
import type { DiceThrown, Draw } from '@axe/domain/rules5e/rules-dice';
import { averageOf, rollDice } from '@axe/domain/rules5e/rules-dice';

/**
 * What one who spent hit dice at a short rest regains besides, as the rest ends, by the song of one of those it rests
 * with whom it hears; or null where none sings, or it has nothing left to regain. Of several who sing the one whose
 * dice are the best is heard alone.
 */
export function singFor(battle: Battle, party: readonly Fighter[], fighter: Fighter, draw: Draw): DiceThrown | null {
  const [dice] = party
    .filter((one) => isAble(one) && (one === fighter || hears(battle, fighter, one)))
    .flatMap((one) => traitOf(one, 'songOfRest')?.dice ?? [])
    .sort((a, b) => averageOf(b) - averageOf(a));
  if (dice === undefined || fighter.hp >= fighter.maxHp) return null;
  const { total, ...thrown } = rollDice(dice, draw);
  mendByRest(fighter, fighter.hp + total);
  return thrown;
}
