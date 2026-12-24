import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { spellLeft } from '@axe/domain/rules5e/battle';
import { footprintOf } from '@axe/domain/rules5e/battle-ground';
import type { WebWay } from '@axe/domain/rules5e/rules-data';
import { openCells } from '@axe/domain/rules5e/wards';

/** Whether webs are to a creature what they are to those of their weavers' kind, in one of some ways (see `CreatureTrait.webs`). */
export function isAtHomeInWebs({ creature }: Pick<Fighter, 'creature'>, ...ways: WebWay[]): boolean {
  return (creature.traits ?? []).some(({ webs }) => webs?.some((way) => ways.includes(way)) === true);
}

/** Whether a creature knows where another is by a web both of them are in contact with. */
export function feelsInWeb(battle: Battle, fighter: Fighter, other: Fighter): boolean {
  if (!isAtHomeInWebs(fighter, 'senses')) return false;
  return battle.standing.some((standing) => {
    if (!standing.cells || spellLeft(battle.spellOf, standing)?.madeOf !== 'webs') return false;
    const web = new Set(openCells(battle, standing));
    return [fighter, other].every((one) => footprintOf(battle.ground.grid, one).some((cell) => web.has(cell)));
  });
}
