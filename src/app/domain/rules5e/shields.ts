import { decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { ArmourId } from '@axe/domain/rules5e/gear-armour';
import { giveGoods, goodsLeft, takeGoods } from '@axe/domain/rules5e/gear-held';
import { hasShieldUp } from '@axe/domain/rules5e/grips';
import { handleWeapons, planToFree } from '@axe/domain/rules5e/hands';
import { itemBehind, placeOf } from '@axe/domain/rules5e/magic-items';
import { wearsPlainly } from '@axe/domain/rules5e/stilled-magic';
import { clothesOf, holdsPlainShield } from '@axe/domain/rules5e/wearing';
import { dress } from '@axe/domain/rules5e/worn-in-shape';

/** What a shield goes by among the goods of a party. */
export const SHIELD = 'shield' as const satisfies ArmourId;

/** What came of a shield, as whoever writes that down settles it (see `Battle.gearCame`). */
export const DONNED = 'donned';
export const DOFFED = 'doffed';

/** What taking up a shield is told by. */
const DONNING = 'Don Shield';

/**
 * Whether what a fighter has on may change in the middle of a fight at all: one whose calling set it out with what it
 * carries, in its own shape and its own body.
 */
function mayChangeClothes({ redress }: Battle, { creature, form, outside }: Fighter): boolean {
  return redress !== undefined && creature.arms !== undefined && form === undefined && outside === undefined;
}

/** Whether all a fighter has to put on again is a shield that fell to the floor (see `settleShields`). */
function isShieldFallen({ unclad, unworn }: Fighter): boolean {
  return unclad !== undefined && unworn?.length === 1 && unworn[0] === 'shield';
}

/** The shields a party has that nobody bears: those of magic first, the best of them before the others, and a plain one. */
function shieldsLeft(battle: Battle): string[] {
  const plusOf = (id: string): number => itemBehind(id)?.plus ?? 0;
  const magic = Object.entries(battle.pouch ?? {}).flatMap(([id, count]) => {
    const item = itemBehind(id);
    return count > 0 && item?.sort === 'gear' && placeOf(item) === 'shield' ? [id] : [];
  });
  return [...magic.sort((a, b) => plusOf(b) - plusOf(a)), ...(goodsLeft(battle, SHIELD) > 0 ? [SHIELD] : [])];
}

/** Whether a fighter may take up a shield the party has with it, for which it needs a hand (see `planToFree`). */
export function mayDonShield(battle: Battle, fighter: Fighter): boolean {
  if (!mayChangeClothes(battle, fighter) || clothesOf(fighter.creature).shield) return false;
  const hasOne = isShieldFallen(fighter) || (fighter.unclad === undefined && shieldsLeft(battle).length > 0);
  return hasOne && planToFree(battle, fighter) !== null;
}

/** Whether a fighter may put down the shield on its arm. */
export function mayDoffShield(battle: Battle, fighter: Fighter): boolean {
  return mayChangeClothes(battle, fighter) && fighter.unclad === undefined && hasShieldUp(fighter);
}

/**
 * Has a fighter take up a shield, putting away or letting fall what is in the way of it: its own, where that lies on the
 * floor, or the one it picks out of what the party has.
 */
export function donShield(battle: Battle, fighter: Fighter): Beat[] {
  const plan = mayDonShield(battle, fighter) ? planToFree(battle, fighter) : null;
  if (!plan) return [];
  if (isShieldFallen(fighter)) {
    const beats = [...handleWeapons(battle, fighter, plan), ...dress(fighter)];
    fighter.creature = battle.redress?.(fighter, {}) ?? fighter.creature;
    wearsPlainly(fighter);
    return beats;
  }
  const id = pickShield(battle, fighter);
  if (id === SHIELD && !takeGoods(battle, SHIELD)) return [];
  const beats = handleWeapons(battle, fighter, plan);
  return changeShield(battle, fighter, id) ? beats : [];
}

/** Which of the shields the party has a fighter takes up: one left to itself the best of them. */
function pickShield(battle: Battle, fighter: Fighter): string {
  const [best, ...others] = shieldsLeft(battle);
  if (others.length < 1) return best;
  const options = [best, ...others].map((id) => ({ id, name: id }));
  const picked = decide(battle, fighter, { is: 'dons', who: fighter.id, name: DONNING }, options, () => best);
  return picked === PASS ? best : picked;
}

/** Has a fighter put its shield down among what the party has. */
export function doffShield(battle: Battle, fighter: Fighter): Beat[] {
  if (!mayDoffShield(battle, fighter)) return [];
  const isPlain = holdsPlainShield(fighter.creature);
  if (changeShield(battle, fighter, null) && isPlain) giveGoods(battle, SHIELD);
  return [];
}

/** Has a fighter be what it is with a shield, by what that goes by, or without one, and answers whether it is. */
function changeShield(battle: Battle, fighter: Fighter, on: string | null): boolean {
  const now = battle.redress?.(fighter, { shield: on !== null }, on === null || on === SHIELD ? undefined : on);
  if (!now) return false;
  fighter.creature = now;
  wearsPlainly(fighter);
  const came = { who: fighter.id, id: on ?? SHIELD, as: on === null ? DOFFED : DONNED };
  battle.gearCame = [...(battle.gearCame ?? []), came];
  return true;
}
