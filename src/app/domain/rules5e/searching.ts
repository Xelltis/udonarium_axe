import { rollCheck } from '@axe/domain/rules5e/ability-checks';
import type { Battle, Beat, Fighter, RollShown } from '@axe/domain/rules5e/battle';
import { foesOf } from '@axe/domain/rules5e/battle';
import { type Footing, hasSight } from '@axe/domain/rules5e/battle-ground';
import {
  findsOut,
  hasCondition,
  isDimTo,
  isLightWorse,
  isSoughtWell,
  isTakenUp,
  noticesWell,
  stillnessOf,
} from '@axe/domain/rules5e/conditions';
import { hears } from '@axe/domain/rules5e/hushed';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';
import { findSnares } from '@axe/domain/rules5e/snares';
import { findOut, isFoundBy } from '@axe/domain/rules5e/stillness';
import { findTrodden } from '@axe/domain/rules5e/trodden-ground';

/**
 * Those of the other side who go unseen by a fighter, though it may see or hear them where they are, and though a look
 * about may find them out.
 */
export function unfoundBy(battle: Battle, fighter: Fighter): Fighter[] {
  const sees = !hasCondition(fighter, 'blinded');
  return foesOf(battle, fighter).filter(
    (foe) =>
      !findsOut(battle, fighter, foe) &&
      stillnessOf(foe) !== 'always' &&
      ((sees && hasSight(battle.ground, fighter, foe)) || hears(battle, fighter, foe))
  );
}

/**
 * Has a fighter look and listen about it for whatever goes unnoticed, by a check of wisdom (perception): those hidden
 * from it whom it outdoes are hidden no more, and the traps that takes are known. What it looks at in poor light, and
 * whoever it looks for while taken up with another (see `isTakenUp`), it makes out by the worse of two dice, as a check
 * at a disadvantage is rolled; and whom it marked, by the better of two (see `isSoughtWell`).
 */
export function search(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const asked = {
    ability: 'wis' as const,
    skill: 'perception',
    better: noticesWell(battle, fighter, 'sight') ? 1 : 0,
    worse: isLightWorse(battle, fighter, 'sight') ? 1 : 0,
  };
  const roll = rollCheck(battle, fighter, asked, draw);
  const other = rollDie(20, draw);
  const dimly = inPoorLight(roll, other);
  const totalFor = (foe: Fighter): number => {
    const isWorse = isDimTo(battle, fighter, foe) || isTakenUp(fighter, foe);
    if (isWorse === isSoughtWell(fighter, foe)) return roll.total;
    return isWorse ? dimly : asSought(roll, other);
  };
  const found = unfoundBy(battle, fighter).filter((foe) => isFoundBy(battle, fighter, foe, totalFor(foe)));
  for (const foe of found) findOut(battle, fighter, foe);
  const noticed = (spot: Footing): number => (isDimTo(battle, fighter, spot) ? dimly : roll.total);
  return [
    { is: 'search', who: fighter.id, roll, found: found.map(({ id }) => id) },
    ...findSnares(battle, fighter, noticed),
    ...findTrodden(battle, fighter, noticed),
  ];
}

/** The face a check was taken to have come up with, of those it was rolled with. */
function faceOf({ mode, faces }: RollShown): number {
  return mode === 'advantage' ? Math.max(...faces) : mode === 'disadvantage' ? Math.min(...faces) : faces[0];
}

/** What a check comes to at one advantage more than it was rolled with, by a die rolled besides. */
function asSought(roll: RollShown, other: number): number {
  const { mode, faces, total } = roll;
  if (mode === 'advantage') return total;
  return total - faceOf(roll) + (mode === 'disadvantage' ? faces[0] : Math.max(faces[0], other));
}

/** What a check comes to at one disadvantage more than it was rolled with, by a die rolled besides. */
function inPoorLight(roll: RollShown, other: number): number {
  const { mode, faces, total } = roll;
  const came = faceOf(roll);
  if (mode === 'disadvantage') return total;
  return total - came + (mode === 'advantage' ? faces[0] : Math.min(came, other));
}
