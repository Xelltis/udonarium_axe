import { type Battle, type Beat, type Fighter, homeOf, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween } from '@axe/domain/rules5e/battle-ground';
import { followsAny } from '@axe/domain/rules5e/callings';
import { goodsLeft, takeGoods } from '@axe/domain/rules5e/gear-held';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { anoint, mayAnoint } from '@axe/domain/rules5e/sicknesses';

/** What making a dose of ointment for rotting eyes, and putting it to them, goes by, and the seconds it takes. */
export const ANOINTS = 'Make Eye Ointment';
export const ANOINT_S = 60 * 60;

/** The flower the ointment is made of by the older book, as the party carries it. */
export const EYEBRIGHT = 'eyebright';

/** The callings that know how to use an herbalism kit, as others may have learnt to. */
const HERBALISTS: readonly string[] = ['druid'];
/** How near one has to be to put something to somebody’s eyes, in feet. */
const TOUCH_FEET = 5;

/**
 * Whether somebody could make a dose of ointment for rotting eyes: one that knows how to use an herbalism kit, with a
 * flower of eyebright to make it of by the older book.
 */
function knowsHow(battle: Battle, { creature }: Fighter): boolean {
  const isHerbalist = followsAny(creature, HERBALISTS) || creature.tools?.['herbalism-kit'] !== undefined;
  return isHerbalist && (battle.edition !== '5.1' || goodsLeft(battle, EYEBRIGHT) > 0);
}

/** Whoever of its own side somebody would put ointment to the eyes of, itself last. */
export function toAnoint(battle: Battle, who: Fighter): Fighter | undefined {
  if (!isUp(who) || !knowsHow(battle, who)) return undefined;
  return battle.fighters
    .filter((one) => homeOf(one) === homeOf(who) && mayAnoint(one))
    .filter((one) => feetBetween(battle.ground.grid, who, one) <= TOUCH_FEET)
    .sort((a, b) => Number(a === who) - Number(b === who))[0];
}

/** Has somebody make a dose of ointment and put it to the eyes of whoever needs it by it (see {@link toAnoint}). */
export function makeOintment(battle: Battle, who: Fighter, draw: Draw): Beat[] {
  const one = toAnoint(battle, who);
  if (!one) return [];
  if (battle.edition === '5.1') takeGoods(battle, EYEBRIGHT);
  return [
    { is: 'use', who: who.id, name: ANOINTS, as: 'action', targets: [one.id] },
    ...anoint(battle, who, one, draw),
  ];
}
