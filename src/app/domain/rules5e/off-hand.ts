import type { AttackAction } from '@axe/domain/rules5e/rules-data';

/**
 * Whether a blow adds no ability to its damage but one below nothing: one of the other hand of who has not learnt to.
 */
export function addsNone({ offHand, addsAbility }: Partial<AttackAction>): boolean {
  return offHand === true && addsAbility !== true;
}
