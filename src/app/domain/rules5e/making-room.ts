import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { settleBack } from '@axe/domain/rules5e/battle';
import { gaitOn } from '@axe/domain/rules5e/battle-ground';
import { moverOf } from '@axe/domain/rules5e/gait';
import { spotOfSize, spotsAbout } from '@axe/domain/rules5e/growing';
import { bringRiders } from '@axe/domain/rules5e/riding';

/**
 * Has whoever has become as large again as it is by itself have room for that: about where it is, where there is some,
 * or drawn in there as it goes through what is narrower than it is; or else in the space nearest there that nobody is
 * in.
 */
export function makeRoom(battle: Battle): Beat[] {
  return battle.fighters.flatMap((fighter): Beat[] => {
    const { outgrew, at } = fighter;
    if (outgrew === undefined) return [];
    fighter.outgrew = undefined;
    if (fighter.dead || fighter.gone || outgrew >= fighter.span) return [];
    const to = roomAbout(battle, fighter, outgrew);
    if (to === undefined) return settleBack(battle, fighter);
    if (to === at) return [];
    fighter.at = to;
    return [{ is: 'walk', who: fighter.id, way: [at, to], feet: 0, how: 'step' }, ...bringRiders(battle, fighter)];
  });
}

/**
 * The cell a fighter has room on, or draws itself in on, whose space has all of the one it had so many cells across.
 */
function roomAbout(battle: Battle, fighter: Fighter, across: number): number | undefined {
  const { span } = fighter;
  const smaller = { ...fighter, span: across };
  const wide = spotOfSize(battle, smaller, span);
  if (wide !== undefined) return wide;
  const gait = gaitOn(battle.ground, moverOf(fighter));
  return spotsAbout(battle, smaller, span).find((at) => gait.isOpen(at));
}
