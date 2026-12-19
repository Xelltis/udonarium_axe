import type { Battle, BattleSide, Fighter, RolledAgain } from '@axe/domain/rules5e/battle';
import { homeOf } from '@axe/domain/rules5e/battle';
import { rollAgain } from '@axe/domain/rules5e/battle-rolls';
import { traitOf } from '@axe/domain/rules5e/conditions';
import { LOSES_TURN } from '@axe/domain/rules5e/harm';
import type { RulesEdition } from '@axe/domain/rules5e/rules-data';
import { type Draw, modeOf, rollD20, type RollMode } from '@axe/domain/rules5e/rules-dice';

/** What somebody rolled for who acts first. */
export interface InitiativeRoll {
  readonly who: string;
  /** The others of its kind it rolled for, who act on the same roll, where foes of one kind rolled together. */
  readonly with?: readonly string[];
  readonly faces: readonly number[];
  readonly mode: RollMode;
  readonly bonus: number;
  readonly total: number;
  readonly again?: RolledAgain;
}

/**
 * Rolls for who acts first and writes it on those it is given. Each of the party rolls for itself;
 * the foes roll as the GM rolls for monsters by both books, once for each kind of them, and every
 * one of a kind has what that came to.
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
  return rollingTogether(fighters).map(([first, ...rest]) => {
    const isCaught = first.side === caught;
    const mode = modeOf(traitOf(first, 'quickToAct') ? 1 : 0, isCaught && edition === '5.2.1' ? 1 : 0);
    const { faces, face, again } = rollAgain(first, mode, rollD20(mode, draw), draw);
    const bonus = first.creature.initiative;
    for (const fighter of [first, ...rest]) {
      fighter.initiative = face + bonus;
      if (isCaught && edition === '5.1') {
        fighter.effects.push({ name: LOSES_TURN, from: fighter.id, until: 'targetEnd' });
        fighter.reacted = true;
      }
    }
    return {
      who: first.id,
      ...(rest.length > 0 ? { with: rest.map(({ id }) => id) } : {}),
      faces,
      mode,
      bonus,
      total: first.initiative,
      ...(again ? { again } : {}),
    };
  });
}

/**
 * Those given, in the lots that roll for who acts first together: each of the party alone, and the
 * foes by the creature they are, as many of a kind as come in at once, each lot where its first comes.
 */
function rollingTogether(fighters: readonly Fighter[]): Fighter[][] {
  const lots: Fighter[][] = [];
  const ofKind = new Map<string, Fighter[]>();
  for (const fighter of fighters) {
    const kind = homeOf(fighter) === 'foes' ? ofKind.get(fighter.creature.id) : undefined;
    if (kind) {
      kind.push(fighter);
      continue;
    }
    const lot = [fighter];
    if (homeOf(fighter) === 'foes') ofKind.set(fighter.creature.id, lot);
    lots.push(lot);
  }
  return lots;
}

/**
 * Those of a fight in the order they act in: the highest roll first, of equal ones the quicker, and
 * those of one kind on the same roll one after another.
 */
export function orderOf(battle: Pick<Battle, 'fighters'>): Fighter[] {
  return [...battle.fighters].sort(
    (a, b) =>
      b.initiative - a.initiative ||
      b.creature.initiative - a.creature.initiative ||
      a.creature.id.localeCompare(b.creature.id) ||
      a.id.localeCompare(b.id)
  );
}
