import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { canAct, fighterOf, isUp } from '@axe/domain/rules5e/battle';
import { feetBetween, type Footing } from '@axe/domain/rules5e/battle-ground';
import { wayAway } from '@axe/domain/rules5e/bolting';
import { comesFrom, feetLeft, speedOf } from '@axe/domain/rules5e/conditions';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { doPlain } from '@axe/domain/rules5e/uses';
import { walk } from '@axe/domain/rules5e/walking';

/** How much farther off, in feet, one goes at the least that only has to get off so far. */
const OFF_FEET = 30;

/**
 * The start of a turn of one made to flee (see `Flight`). It takes the Dash action where it can act, and moves away
 * from whoever brought that on it: by the safest way it has, for one frightened into it, the way that draws the
 * fewest blows and ends in the reach of the fewest enemies, out of what an enemy's spell left and where it brings no
 * more enemies on, as far as it can be, and of ways as safe the one that ends farthest away; as far away as it can
 * get, for the others, the safest of the ways as far; and of those alike the straightest. One frightened into it with
 * nowhere farther to go does none of that, and its turn is its own; otherwise its walk spends all its feet. One turned
 * or driven off first breaks loose of what holds it where it can, flees even one who is down, and takes the Dodge
 * action where it has nowhere farther to go; it and one that flees as far as it can spend all their feet so. One
 * that only has to go so far `off` does it on its own feet, and what is left of those and of its turn is its own.
 */
export function fleeInFear(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const on = fighter.effects.find((one) => one.flees);
  if (!on?.flees) return [];
  const [turned, isOff] = [on.flees === 'turned' || on.flees === 'driven', on.flees === 'off'];
  const found = fighterOf(battle, on.from);
  const isThere = on.spot !== undefined || (found !== undefined && (turned || isUp(found)));
  const source = isThere ? comesFrom(battle, on) : undefined;
  const beats: Beat[] = turned && isHeldFast(battle, fighter) ? doPlain(battle, fighter, 'escape', 'action', draw) : [];
  const dashes = !isOff && canAct(fighter) && !fighter.spent.action;
  const feet = feetLeft(battle, fighter) + (dashes ? speedOf(battle, fighter) : 0);
  const best =
    source &&
    (isOff ? wayOff(battle, fighter, source, feet) : wayAway(battle, fighter, source, feet, on.flees !== true));
  if (best) {
    const place = on.spot === undefined ? {} : { place: true as const };
    beats.push({ is: 'flee', who: fighter.id, from: on.from, name: on.name, ...place });
    if (dashes) beats.push(...doPlain(battle, fighter, 'dash', 'action', draw));
    beats.push(...walk(battle, fighter, best, feet, draw));
  } else if (turned) {
    beats.push(...doPlain(battle, fighter, 'dodge', 'action', draw));
  }
  if (!isOff && (best || on.flees !== true)) fighter.spent.feet += feetLeft(battle, fighter);
  return beats;
}

/** The way one takes that has to go so far off (see `Flight`): no farther than that where it can, or as far as it gets. */
function wayOff(battle: Battle, fighter: Fighter, source: Footing, feet: number): number[] | undefined {
  const { grid } = battle.ground;
  const short = wayAway(battle, fighter, source, Math.min(OFF_FEET, feet), true);
  const { span, up } = fighter;
  const off = (at: number): number => feetBetween(grid, { at, span, up }, source);
  const gained = short ? off(short[short.length - 1]) - off(fighter.at) : 0;
  return gained >= OFF_FEET || feet <= OFF_FEET ? short : wayAway(battle, fighter, source, feet, true);
}

/** Whether something holds a fighter where it is that it may break loose of. */
function isHeldFast(battle: Battle, fighter: Fighter): boolean {
  return fighter.effects.some((one) => one.escape !== undefined || one.shakes !== undefined);
}
