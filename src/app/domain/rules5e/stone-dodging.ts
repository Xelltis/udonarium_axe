import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf } from '@axe/domain/rules5e/battle';
import { footprintOf, wayTo } from '@axe/domain/rules5e/battle-ground';
import { feetLeft, speedOf } from '@axe/domain/rules5e/conditions';
import { cellsAhead } from '@axe/domain/rules5e/rolling-stones';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { chanceOfStop, stopsFor } from '@axe/domain/rules5e/snare-stops';
import { isOffFloor } from '@axe/domain/rules5e/snares';
import { doPlain } from '@axe/domain/rules5e/uses';
import { reachFor, walk } from '@axe/domain/rules5e/walking';

/** How often a creature makes for somewhere else in a turn to be out of the way of a stone. */
const MOST_WALKS = 3;

/**
 * Has a creature that acts by itself see to a stone that rolls before anything else: it gets out of the way that takes on
 * its next turn, by the shortest way and running where it has to, or, out of it with nobody to fight, holds it back
 * where it stands by it and is strong enough to. Nothing where it has none to mind.
 */
export function dodgeStones(battle: Battle, fighter: Fighter, draw: Draw): Beat[] | null {
  const ahead = cellsAhead(battle);
  if (ahead.size < 1 || isOffFloor(fighter)) return null;
  const { spent, span } = fighter;
  const isInTheWay = (at: number): boolean =>
    footprintOf(battle.ground.grid, { at, span }).some((cell) => ahead.has(cell));
  if (isInTheWay(fighter.at)) return getClear(battle, fighter, isInTheWay, draw);
  if (spent.action || foesOf(battle, fighter).length > 0) return null;
  const holds = (battle.snares ?? [])
    .flatMap((snare) => stopsFor(battle, fighter, snare))
    .some((stop) => stop.id === 'hold-back' && chanceOfStop(battle, fighter, stop) > 0);
  return holds ? doPlain(battle, fighter, 'disarm', 'action', draw, undefined, 'hold-back') : null;
}

/** Has a creature go to the nearest place that is not in the way of a stone, where it gets to any this turn. */
function getClear(battle: Battle, fighter: Fighter, isInTheWay: (at: number) => boolean, draw: Draw): Beat[] | null {
  const { spent } = fighter;
  const left = feetLeft(battle, fighter);
  const most = left + (spent.action ? 0 : speedOf(battle, fighter));
  if (spent.walks >= MOST_WALKS || most <= 0) return null;
  const reach = reachFor(battle, fighter, most);
  let best: number | undefined;
  for (let cell = 0; cell < reach.feet.length; cell++) {
    if (!(reach.feet[cell] <= most) || !reach.stops(cell) || isInTheWay(cell)) continue;
    if (best === undefined || reach.feet[cell] < reach.feet[best]) best = cell;
  }
  if (best === undefined) return null;
  if (reach.feet[best] > left) return doPlain(battle, fighter, 'dash', 'action', draw);
  spent.walks++;
  const beats = walk(battle, fighter, wayTo(reach, best), left, draw);
  return beats.length > 0 ? beats : null;
}
