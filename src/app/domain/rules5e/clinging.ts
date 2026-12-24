import type { Battle, Beat, EffectOn, Fighter } from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, isUnshut } from '@axe/domain/rules5e/battle-ground';
import { placeBeside } from '@axe/domain/rules5e/coming-along';
import { carryInside } from '@axe/domain/rules5e/swallowing';
import { placeOf, toldMoved } from '@axe/domain/rules5e/trails';

/** Whether an effect is another creature fastened on the one it is on (see `Festering.clings`). */
export function isClung(one: EffectOn): boolean {
  return one.festers?.clings === true;
}

/** Whether an effect is a creature fastened on the one it is on, and that creature one by an id. */
export function isClungBy(one: EffectOn, { id }: Fighter): boolean {
  return isClung(one) && one.from === id;
}

/** Whom a creature is fastened on, where it is fastened on anybody still there. */
export function hostOf(battle: Battle, fighter: Fighter): Fighter | undefined {
  return battle.fighters.find((one) => !one.dead && !one.gone && one.effects.some((each) => isClungBy(each, fighter)));
}

/**
 * Has those that go where a creature goes come along as it has moved: whoever is fastened on it, and whoever it holds
 * and carries (see `ConditionGiven.carried`), as well as whoever is inside of it (see `carryInside`). Each is put in the
 * free place beside it nearest to where that one was, up or down with it, and stays where it is with none free.
 */
export function bringAlong(battle: Battle, mover: Fighter): Beat[] {
  const { ground } = battle;
  const along = battle.fighters.filter(
    (one) =>
      one !== mover &&
      !one.dead &&
      !one.gone &&
      (mover.effects.some((each) => isClungBy(each, one)) ||
        one.effects.some((each) => each.carried && each.from === mover.id))
  );
  const beats = along.flatMap((one): Beat[] => {
    if (feetBetween(ground.grid, one, mover) <= FEET_A_CELL) return [];
    const from = placeOf(one);
    const place = placeBeside(battle, one, mover, FEET_A_CELL, one.up ?? 0);
    if (!place || !isUnshut(ground, one, { ...place, span: one.span })) return [];
    Object.assign(one, place);
    return toldMoved(one, from, 'along');
  });
  return [...beats, ...carryInside(battle)];
}
