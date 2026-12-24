import { decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { boonsOf, homeOf, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { canSee, dropEffects } from '@axe/domain/rules5e/conditions';
import { hears } from '@axe/domain/rules5e/hushed';
import type { AttackAction, DamageRoll } from '@axe/domain/rules5e/rules-data';
import { usesLeftOf } from '@axe/domain/rules5e/stores';
import { heldAs, isWeaponName } from '@axe/domain/rules5e/weapons';

/** The rounds of seven days, which is how long somebody goes on after whom they have sworn to bring down. */
const SEVEN_DAYS = 7 * 14400;

/** What each hit with the bow it was sworn on deals one sworn to be brought down more. */
export const SWORN_HARM: DamageRoll = { dice: '3d6', type: 'piercing' };

/** Whoever somebody has sworn to bring down, where that one lives yet: in the fight, off its board, or gone from it. */
function isAfterSomebody({ fighters, about = [] }: Battle, to: string): boolean {
  return [...fighters, ...about].find(({ id }) => id === to)?.dead !== true;
}

/** Whether an attack is one at whom the attacker has sworn to bring down, with the weapon that was sworn on. */
export function isSworn(
  attacker: Fighter,
  target: Pick<Fighter, 'id'> | undefined,
  { name, spell }: Pick<AttackAction, 'name' | 'spell'>
): boolean {
  if (!target || spell) return false;
  return boonsOf(attacker).some(({ sworn }) => sworn?.to === target.id && sworn.blow === heldAs(name));
}

/**
 * Whether an attack is one with another weapon than whoever strikes it will have: than the one an oath was sworn on, for
 * as long as whom it was sworn against lives; or than the one a curse has them cling to (see `BoonGiven.clingsTo`).
 */
export function isUnfaithful(
  battle: Battle,
  attacker: Fighter,
  { name, spell }: Pick<AttackAction, 'name' | 'spell'>
): boolean {
  if (spell || !isWeaponName(battle.edition, name)) return false;
  const own = heldAs(name);
  return boonsOf(attacker).some(({ sworn, clingsTo }) => {
    if (sworn && sworn.blow !== own && isAfterSomebody(battle, sworn.to)) return true;
    if (!clingsTo || clingsTo.blow === own) return false;
    return clingsTo.within === undefined || hasFoeWithin(battle, attacker, clingsTo.within);
  });
}

/** Whether there is a foe somebody sees or hears no farther off than so many feet. */
function hasFoeWithin(battle: Battle, one: Fighter, feet: number): boolean {
  return battle.fighters.some(
    (foe) =>
      homeOf(foe) !== homeOf(one) &&
      isUp(foe) &&
      !foe.gone &&
      feetBetween(battle.ground.grid, one, foe) <= feet &&
      (canSee(battle, one, foe) || hears(battle, one, foe))
  );
}

/**
 * Has somebody who shoots at a creature with a bow that takes an oath (see `AttackAction.swears`) swear to bring that one
 * down, as they like, where they have no such foe already and may swear again: there is one oath a day. One left to
 * itself swears against whoever has the most hit points of those it fights.
 */
export function swear(battle: Battle, attacker: Fighter, { name, swears }: AttackAction, target: Fighter): Beat[] {
  if (!swears || usesLeftOf(attacker, swears) < 1 || boonsOf(attacker).some(({ sworn }) => sworn)) return [];
  const foes = battle.fighters.filter((one) => homeOf(one) !== homeOf(attacker) && isUp(one) && !one.gone);
  const isStrongest = (): boolean => foes.includes(target) && foes.every(({ hp }) => hp <= target.hp);
  const about = { is: 'swears' as const, who: attacker.id, at: target.id, name: swears };
  if (!decides(battle, attacker, about, { id: swears, name: swears }, isStrongest)) return [];
  attacker.used[swears] = (attacker.used[swears] ?? 0) + 1;
  const boon = { sworn: { to: target.id, blow: heldAs(name) } };
  attacker.effects.push({ name: swears, from: attacker.id, turns: SEVEN_DAYS, boon });
  return [{ is: 'use', who: attacker.id, name: swears, as: 'trait', targets: [target.id] }];
}

/** Has an oath be fulfilled as whom it was sworn against dies: another may be sworn after the next dawn. */
export function settleOaths(battle: Battle): Beat[] {
  return battle.fighters.flatMap((one) =>
    dropEffects(one, ({ name, boon }) => {
      if (!boon?.sworn || isAfterSomebody(battle, boon.sworn.to)) return false;
      one.used[name] = Math.max(1, one.used[name] ?? 0);
      return true;
    })
  );
}
