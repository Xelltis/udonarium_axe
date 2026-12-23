import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canAct, canReact, fighterOf, foesOf, isUp, takeReaction } from '@axe/domain/rules5e/battle';
import { crowBetween, feetBetween, type Footing, footprintOf, wayTo } from '@axe/domain/rules5e/battle-ground';
import { speedOf } from '@axe/domain/rules5e/conditions';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { enemyZonesOf } from '@axe/domain/rules5e/standing-spells';
import { blowInPassing, reachFor, walk } from '@axe/domain/rules5e/walking';

/** How many feet out of its way one who flees goes to keep from drawing a blow: any way there is round it. */
const FLEEING_DREAD = 10000;

/**
 * The way to the cell farther from somebody than a fighter stands that it gets to within so many feet: the safest,
 * and of those as safe the farthest, or the farthest, and of those as far the safest; of those alike, the nearest as
 * the crow flies. Nothing where there is none.
 */
export function wayAway(
  battle: Battle,
  fighter: Fighter,
  source: Footing,
  feet: number,
  farthest: boolean
): number[] | undefined {
  const { grid } = battle.ground;
  const reach = reachFor(battle, fighter, feet, FLEEING_DREAD);
  const zones = enemyZonesOf(battle, fighter);
  const threats = foesOf(battle, fighter).flatMap((foe) => {
    const blow = canAct(foe) ? blowInPassing(battle, foe, fighter) : undefined;
    return blow ? [{ foe, reach: blow.reach ?? 5 }] : [];
  });
  const spot = (cell: number) => ({ at: cell, span: fighter.span, up: reach.up(cell) });
  const away = (cell: number): number => feetBetween(grid, spot(cell), source);
  const danger = (cell: number): number => {
    const cells = footprintOf(grid, spot(cell));
    const lies = zones.some((zone) => cells.some((one) => zone.has(one)));
    const near = threats.filter(({ foe, reach: far }) => feetBetween(grid, spot(cell), foe) <= far).length;
    return reach.dread[cell] + (near + (lies ? 1 : 0) + (battle.rouses?.(fighter, cell) ? 1 : 0)) * FLEEING_DREAD;
  };
  const crow = (cell: number): number => crowBetween(grid, spot(cell), fighter);
  const safer = (cell: number, than: number): boolean =>
    ((farthest ? away(than) - away(cell) : 0) ||
      danger(cell) - danger(than) ||
      away(than) - away(cell) ||
      crow(cell) - crow(than)) < 0;
  const here = away(fighter.at);
  let best: number | undefined;
  for (let cell = 0; cell < reach.feet.length; cell++) {
    if (!(reach.feet[cell] <= feet) || !reach.stops(cell) || away(cell) <= here) continue;
    if (best === undefined || safer(cell, best)) best = cell;
  }
  return best === undefined ? undefined : wayTo(reach, best);
}

/**
 * Has those just driven off by something (see `HitEffect.drives`) go as far from whoever did it as they get at once, by
 * the safest of the ways as far, each with its reaction: nobody who has none left, or has nowhere farther to go.
 */
export function boltOff(battle: Battle, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const one of battle.fighters) {
    const { driven } = one;
    if (!driven) continue;
    delete one.driven;
    const source = fighterOf(battle, driven.from);
    const feet = speedOf(battle, one);
    const way = source && source !== one && isUp(one) && canReact(one) && wayAway(battle, one, source, feet, true);
    if (!way) continue;
    takeReaction(one);
    const before = one.spent.feet;
    beats.push({ is: 'driven', who: one.id, ...driven }, ...walk(battle, one, way, feet, draw));
    one.spent.dashed += one.spent.feet - before;
  }
  return beats;
}
