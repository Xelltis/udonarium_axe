import type { Battle, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf } from '@axe/domain/rules5e/battle';
import type { BoonGiven, ConditionName } from '@axe/domain/rules5e/rules-data';

/** What magic does not bring one it does not bind under (see `BoonGiven.unbound`). */
const BINDS: readonly ConditionName[] = ['paralyzed', 'restrained'];

/** What one slips out of where no magic holds it. */
const HOLDS: readonly ConditionName[] = ['grappled', 'restrained'];

/** Whether what lies on a creature was laid by magic: by a spell, or by what else is magic (see `SaveAsked.byMagic`). */
export function isByMagic(battle: Battle, { name, magic }: Pick<EffectOn, 'name' | 'magic'>): boolean {
  return magic === true || battle.spellOf(name) !== undefined;
}

/** Whether magic neither slows a creature nor holds it, and no ground is hard going for it (see `BoonGiven.unbound`). */
export function isUnbound(fighter: Fighter): boolean {
  return boonsOf(fighter).some(({ unbound }) => unbound !== undefined);
}

/** Whether what is, or would be, laid on a creature is a hold of magic's on one magic does not bind. */
export function isUnboundBy(battle: Battle, condition: ConditionName, by: Pick<EffectOn, 'name' | 'magic'>): boolean {
  return BINDS.includes(condition) && isByMagic(battle, by);
}

/**
 * What holds a creature that it slips out of for five feet of its movement as it sets off: whoever has it in their
 * grasp and what binds it by no magic, for one that does so (see `BoonGiven.unbound`).
 */
export function slipsOutOf(battle: Battle, fighter: Fighter): EffectOn[] {
  if (!boonsOf(fighter).some(({ unbound }) => unbound === 'all')) return [];
  return fighter.effects.filter(
    (one) => one.condition !== undefined && HOLDS.includes(one.condition) && !isByMagic(battle, one)
  );
}

/** The boons a creature is under, less those by which magic slows one it does not bind. */
export function boonsOnSpeed(battle: Battle, fighter: Fighter): BoonGiven[] {
  if (!isUnbound(fighter)) return boonsOf(fighter);
  const slows = ({ speed = 0, speedTimes = 1 }: BoonGiven): boolean => speed < 0 || speedTimes < 1;
  const spared = fighter.effects.flatMap((one) =>
    one.boon && slows(one.boon) && isByMagic(battle, one) ? [one.boon] : []
  );
  return boonsOf(fighter).filter((boon) => !spared.includes(boon));
}
