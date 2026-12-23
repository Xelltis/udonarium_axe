import { decides } from '@axe/domain/rules5e/asking';
import { type Battle, type Beat, type Fighter, friendsOf } from '@axe/domain/rules5e/battle';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import { isAflame } from '@axe/domain/rules5e/burning';
import { burnsOn, smother } from '@axe/domain/rules5e/lamps-doused';
import { cellsWithin } from '@axe/domain/rules5e/light-sources';
import { usesLeftOf } from '@axe/domain/rules5e/stores';
import { douse } from '@axe/domain/rules5e/water-made';

/**
 * Has somebody who takes some weapons in hand put out the flames about them by the cold of one of those (see
 * `CreatureTrait.douses`), where that has it to do yet and there is any flame to put out: they are asked, and by
 * themselves do so for one of their own side on fire.
 */
export function douseAsDrawn(battle: Battle, fighter: Fighter, draws: readonly string[]): Beat[] {
  return (fighter.creature.traits ?? []).flatMap(({ name, holding, douses }): Beat[] => {
    if (!douses || holding === undefined || !draws.includes(holding) || usesLeftOf(fighter, name) < 1) return [];
    const { grid } = battle.ground;
    const cells = new Set(cellsWithin(grid, fighter, douses));
    const isThere = (one: Fighter): boolean =>
      !one.gone && one.within === undefined && footprintOf(grid, one).some((cell) => cells.has(cell));
    const burning = battle.fighters.filter((one) => one.effects.some(isAflame) && isThere(one));
    const isBurning = battle.standing.some(({ alight }) =>
      alight?.some((one) => one.cells.some((at) => cells.has(at)))
    );
    if (burning.length < 1 && !isBurning && !burnsOn(battle, cells)) return [];
    const friends = [fighter, ...friendsOf(battle, fighter)];
    const about = { is: 'quenches' as const, who: fighter.id, name };
    if (!decides(battle, fighter, about, { id: name, name }, () => burning.some((one) => friends.includes(one)))) {
      return [];
    }
    fighter.used[name] = (fighter.used[name] ?? 0) + 1;
    return [
      { is: 'use', who: fighter.id, name, as: 'trait', targets: [] },
      ...douse(battle, cells),
      ...smother(battle, cells),
    ];
  });
}
