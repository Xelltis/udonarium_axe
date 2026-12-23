import { decides } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import type { Use } from '@axe/domain/rules5e/blows';
import { isAwayForGood } from '@axe/domain/rules5e/conditions';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { perform, usesOf } from '@axe/domain/rules5e/uses';

/** What one off on another plane may do about it as its turn begins: come back from there. */
export const COME_HOME = 'Return From the Other Plane';

/** What somebody off on another plane may come back by with its action, a spell or something magic it has on. */
function waysHome(battle: Battle, fighter: Fighter): Use[] {
  if (!fighter.effects.some(isAwayForGood)) return [];
  const { gone } = fighter;
  fighter.gone = undefined;
  const uses = usesOf(battle, fighter, 'action');
  fighter.gone = gone;
  return uses.filter(({ cast }) => cast?.spell.works?.does === 'returns');
}

/**
 * Has somebody that is off on another plane come back as its turn in a fight begins, where it has what brings it back
 * and chooses to, which takes its action. One left to itself comes back by whatever of its own took it there, and
 * spends no spell on it. Nobody it left is on hand to break that off.
 */
export function comeHomeInTurn(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const ways = waysHome(battle, fighter);
  const way = ways.find(({ cast }) => cast?.spell.notSpell) ?? ways[0];
  if (!way?.cast) return [];
  const { spell } = way.cast;
  const about = { is: 'comesHome' as const, who: fighter.id, name: spell.id };
  if (!decides(battle, fighter, about, { id: 'home', name: COME_HOME }, () => spell.notSpell === true)) return [];
  const ready = battle.fighters.filter((one) => one !== fighter && !one.reacted);
  for (const one of ready) one.reacted = true;
  fighter.gone = undefined;
  const beats = perform(battle, fighter, way, {}, draw);
  for (const one of ready) one.reacted = undefined;
  return beats;
}
