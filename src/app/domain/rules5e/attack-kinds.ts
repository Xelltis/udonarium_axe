import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import type { BlowRiders } from '@axe/domain/rules5e/blow-riders';
import { fallsOn, kindFor } from '@axe/domain/rules5e/harm';
import { kindPicked } from '@axe/domain/rules5e/picked-kinds';
import type { DamageKind, DamageRoll } from '@axe/domain/rules5e/rules-data';

/**
 * The kinds of damage picked as an attack is made, before it is known whether it hits, for what a spell about the
 * attacker adds to it where that reaches so far (see `BoonGiven.hitsWithin`): one for each roll that may be of several.
 */
export function kindsForAttack(
  battle: Battle,
  attacker: Fighter,
  target: Fighter
): ReadonlyMap<DamageRoll, DamageKind> {
  const feet = feetBetween(battle.ground.grid, attacker, target);
  const picked = new Map<DamageRoll, DamageKind>();
  for (const { name, boon } of attacker.effects) {
    if (boon?.hitsWithin === undefined || feet > boon.hitsWithin) continue;
    for (const roll of boon.hits ?? []) {
      if (!Array.isArray(roll.type) || !fallsOn(roll, target)) continue;
      const worst = kindFor(target, roll.type, roll.type[0], true, { battle, by: attacker });
      picked.set(roll, kindPicked(battle, attacker, target, { name, kinds: roll.type, worst }));
    }
  }
  return picked;
}

/** What rides on a blow, with each roll of it of the kind picked as the attack was made (see `kindsForAttack`). */
export function ofKindsPicked(riders: BlowRiders, picked: ReadonlyMap<DamageRoll, DamageKind>): BlowRiders {
  if (picked.size < 1) return riders;
  const damage = riders.damage.map((roll) => ({ ...roll, type: picked.get(roll) ?? roll.type }));
  return { ...riders, damage };
}
