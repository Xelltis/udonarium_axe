import type { Battle, BattleSide, Fighter } from '@axe/domain/rules5e/battle';
import { LOSES_TURN } from '@axe/domain/rules5e/harm';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { type Draw, modeOf, rollD20, type RollMode } from '@axe/domain/rules5e/rules-dice';

/** What somebody rolled for who acts first. */
export interface InitiativeRoll {
  readonly who: string;
  readonly faces: readonly number[];
  readonly mode: RollMode;
  readonly bonus: number;
  readonly total: number;
}

/**
 * Rolls for who acts first, each for itself, and writes it on those it is given.
 *
 * A side caught off its guard rolls the worse of two by the later rules, and by the earlier ones goes
 * without its first turn, and without reactions until that turn is over.
 */
export function rollInitiative(
  { edition }: { readonly edition: RulesEdition },
  fighters: readonly Fighter[],
  caught: BattleSide | null,
  draw: Draw
): InitiativeRoll[] {
  return fighters.map((fighter) => {
    const isCaught = fighter.side === caught;
    const { faces, face } = rollD20(modeOf(0, isCaught && edition === '5.2.1' ? 1 : 0), draw);
    const bonus = fighter.creature.initiative;
    fighter.initiative = face + bonus;
    if (isCaught && edition === '5.1') {
      fighter.effects.push({ name: LOSES_TURN, from: fighter.id, until: 'targetEnd' });
      fighter.reacted = true;
    }
    const mode = faces.length > 1 ? 'disadvantage' : 'plain';
    return { who: fighter.id, faces, mode, bonus, total: fighter.initiative };
  });
}

/** Those of a fight in the order they act in: the highest roll first, and of equal ones the quicker. */
export function orderOf(battle: Pick<Battle, 'fighters'>): Fighter[] {
  return [...battle.fighters].sort(
    (a, b) => b.initiative - a.initiative || b.creature.initiative - a.creature.initiative || a.id.localeCompare(b.id)
  );
}
