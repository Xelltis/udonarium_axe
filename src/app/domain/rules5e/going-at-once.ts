import { decide, PASS } from '@axe/domain/rules5e/asking';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { farthestGoing } from '@axe/domain/rules5e/choose';
import { goOff, waysOff } from '@axe/domain/rules5e/going';
import type { Draw } from '@axe/domain/rules5e/rules-dice';

/**
 * Has a fighter go where what it has just done in the turn of another lets it go right after (see `TurnSpent.opened`):
 * at once, as there is no turn of its own to do it in, wherever it picks within that, or nowhere. Left to itself it gets
 * away from its foes by what is there for that, and stays where it is by anything else.
 */
export function goWhileOpen(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  if (battle.turn === fighter.id) return [];
  const { creature, spent } = fighter;
  const open = (creature.bonus ?? []).filter(({ name }) => spent.opened?.some((one) => one.name === name));
  return open.flatMap((action): Beat[] => {
    if (action.kind !== 'goes' || !action.goes) return [];
    const { name, goes } = action;
    const options = [...waysOff(battle, fighter, goes).keys()].map((cell) => ({ id: `${cell}`, name: '', cell }));
    const about = { is: 'goesOff', who: fighter.id, name } as const;
    const itself = goes.away ? farthestGoing(battle, fighter, goes) : undefined;
    const pick = decide(battle, fighter, about, options, () => (itself === undefined ? PASS : `${itself}`));
    const told: Beat = { is: 'use', who: fighter.id, name, as: 'trait', targets: [] };
    const beats = pick === PASS ? [] : [told, ...goOff(battle, fighter, name, goes, Number(pick), draw)];
    spent.opened = undefined;
    return beats;
  });
}
