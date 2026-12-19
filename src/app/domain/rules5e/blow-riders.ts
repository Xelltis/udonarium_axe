import type { Battle, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { traitOf } from '@axe/domain/rules5e/conditions';
import type { AttackAction, BoonGiven, DamageRoll, HitEffect } from '@axe/domain/rules5e/rules-data';

/** How a blow was struck, for what is added to it by how. */
export interface BlowStruck {
  /** Whether it was struck from afar. */
  far: boolean;
  /** Whether it is the attack of a spell, and no weapon's. */
  spell: boolean;
}

/** What rides on a blow that hit, and what of the attacker's it uses up. */
export interface BlowRiders {
  damage: DamageRoll[];
  /** The effects on the attacker that were there for one blow, and go with this one. */
  spent: EffectOn[];
}

/** Whether what a boon adds to the blows of the one who has it is added to this one. */
function bearsOn({ hitsBy }: BoonGiven, { by }: AttackAction, { far, spell }: BlowStruck): boolean {
  if (spell) return false;
  if (hitsBy === undefined) return true;
  return !far && (hitsBy === 'melee' || by === 'str');
}

/**
 * What a blow that hit deals more than is written of it: what the boons of the one who struck add to its
 * blows with a weapon, what a mark it laid on the one it hit adds to any of its attacks, and what its
 * calling adds to its blows from near, to every one or to one in each of its turns, which may be only while
 * it is under something of a name. What is added once a turn is marked as dealt here.
 */
export function ridersOf(
  battle: Battle,
  attacker: Fighter,
  target: Fighter,
  action: AttackAction,
  struck: BlowStruck
): BlowRiders {
  const lent = attacker.effects.filter((one) => one.boon?.hits && bearsOn(one.boon, action, struck));
  const marks = target.effects.filter((one) => one.from === attacker.id && one.boon?.marked);
  const damage = [...lent.flatMap((one) => one.boon?.hits ?? []), ...marks.flatMap((one) => one.boon?.marked ?? [])];
  if (!struck.spell && !struck.far) damage.push(...(traitOf(attacker, 'everyBlow')?.hit?.damage ?? []));
  const once = traitOf(attacker, 'oncePerTurnBlow');
  const isUnder = !once?.with || attacker.effects.some((one) => one.name === once.with);
  const rolls = (isUnder && once?.hit?.damage) || [];
  const fitting = rolls.filter((roll) => roll.when !== 'hurt' || target.hp < target.maxHp);
  if (!struck.spell && fitting.length > 0 && !attacker.spent.preyed && battle.turn === attacker.id) {
    attacker.spent.preyed = true;
    damage.push(...fitting);
  }
  return { damage, spent: lent.filter((one) => one.boon?.once === true) };
}

/** An effect with what rides on the blow added to its damage. */
export function withRiders(hit: HitEffect, { damage }: BlowRiders): HitEffect {
  return damage.length > 0 ? { ...hit, damage: [...(hit.damage ?? []), ...damage] } : hit;
}
