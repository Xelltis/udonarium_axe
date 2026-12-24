import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { isUp } from '@axe/domain/rules5e/battle';
import { hasCondition, isProofAgainst, seesAbout, traitOf } from '@axe/domain/rules5e/conditions';
import type { ConditionGiven, Spell } from '@axe/domain/rules5e/rules-data';
import { isUnmoved } from '@axe/domain/rules5e/spell-proof';

/** What the older sleep lays on whoever it takes: sleep, till something hurts them or somebody shakes them. */
const ASLEEP: ConditionGiven = { is: 'unconscious', until: 'hurt', shaken: true };

/** What a spell that takes the weakest first lays on whoever it takes (see `Spell.dazzles`). */
export function laidByPool({ dazzles }: Spell): ConditionGiven {
  return dazzles ? { is: 'blinded', until: 'sourceStart' } : ASLEEP;
}

/**
 * Whom of those caught a spell takes that has so many hit points of creatures to take, the weakest first, each off what
 * is left of that, till one has more than there is: nobody it does nothing to, who is passed over. A pattern of colours
 * takes only those who see it; sleep, neither the undead nor anybody proof against being charmed.
 */
export function takenByPool(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  level: number,
  caught: readonly Fighter[],
  hp: number
): Fighter[] {
  const isTakenIn = (one: Fighter): boolean => {
    if (!isUp(one) || hasCondition(one, 'unconscious')) return false;
    if (isUnmoved(battle, one, caster.id, { name: spell.id, level })) return false;
    if (spell.dazzles) return seesAbout(battle, one) && !isProofAgainst(battle, one, 'blinded', caster.id);
    if (one.creature.type === 'undead' || traitOf(one, 'feyAncestry')) return false;
    return !isProofAgainst(battle, one, 'charmed', caster.id);
  };
  const taken: Fighter[] = [];
  let left = hp;
  for (const one of caught.filter(isTakenIn).sort((a, b) => a.hp - b.hp)) {
    if (one.hp > left) break;
    left -= one.hp;
    taken.push(one);
  }
  return taken;
}
