import { type AskOption, decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { hasBoon } from '@axe/domain/rules5e/battle';
import { type DiceThrown, thrownOf } from '@axe/domain/rules5e/rules-dice';

/** Taking temporary hit points in place of those one has, rather than going on with these. */
const GAINS: AskOption = { id: 'gains', name: 'Take the New Temporary Hit Points' };

/** What gives somebody temporary hit points: by what name, thrown how, and whether they go as it ends. */
export interface ShieldedBy {
  readonly name: string;
  readonly thrown?: DiceThrown;
  /** Whether they are lost with what gives them (see `BoonGiven.tempHpLent`). */
  readonly isLent?: boolean;
}

/**
 * Gives a creature temporary hit points in place of those it has, which are never added together, unless it gains none
 * (see `BoonGiven.unshielded`): those that were to be lost with what gave them are none of these any more. It keeps
 * whichever it would: the more of the two, where nothing else tells them apart; and where some of them are lost with
 * what gives them and others are not, it is asked. One left to itself has the more of them, and those that stay.
 */
export function shield(
  battle: Battle,
  target: Fighter,
  amount: number,
  { name, thrown, isLent = false }: ShieldedBy
): Beat[] {
  if (amount <= 0 || hasBoon(target, 'unshielded')) return [];
  if (!isTaken(battle, target, amount, { name, isLent })) return [];
  target.tempHp = amount;
  for (const one of target.effects) delete one.shielded;
  return [{ is: 'shielded', who: target.id, amount, tempHp: amount, ...thrownOf(thrown) }];
}

function isTaken(battle: Battle, target: Fighter, amount: number, { name, isLent = false }: ShieldedBy): boolean {
  const { tempHp } = target;
  if (tempHp <= 0) return true;
  const lender = lenderOf(target);
  const isAlike = lender ? isLent && lender.name === name : !isLent;
  if (isAlike) return amount > tempHp;
  const isBetter = amount > tempHp || (amount === tempHp && lender !== undefined && !isLent);
  const about = { is: 'tempHp', who: target.id, at: target.id, name, total: amount, left: tempHp } as const;
  return decides(battle, target, about, GAINS, () => isBetter);
}

/** What the temporary hit points somebody has are lost with, where they are with anything. */
function lenderOf({ effects }: Fighter): EffectOn | undefined {
  return effects.find(({ shielded }) => shielded !== undefined);
}
