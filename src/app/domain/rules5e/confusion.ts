import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { isUp, othersAbout } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf, hasRoom } from '@axe/domain/rules5e/battle-ground';
import { strike } from '@axe/domain/rules5e/blows';
import { canAct, feetLeft, flies } from '@axe/domain/rules5e/conditions';
import { type Draw, rollDie } from '@axe/domain/rules5e/rules-dice';
import { enterWhereMoved } from '@axe/domain/rules5e/standing-spells';
import { blowInPassing, walk } from '@axe/domain/rules5e/walking';

/** The ways one who wanders may be sent: north first and round by the east, every other one a diagonal. */
const WAYS: readonly (readonly [number, number])[] = [
  [0, -1],
  [1, -1],
  [1, 0],
  [1, 1],
  [0, 1],
  [-1, 1],
  [-1, 0],
  [-1, -1],
];

/** The feet a step from one cell to the next is counted as. */
const FEET_A_STEP = 5;

/** What one whose wits are scattered does with a turn, by the face of its d10. */
export type AddledTurn = 'wander' | 'still' | 'strike' | 'free';

/** What a face of the d10 comes to. */
export function addledTurnOf(face: number): AddledTurn {
  if (face <= 1) return 'wander';
  if (face <= 6) return 'still';
  return face <= 8 ? 'strike' : 'free';
}

/**
 * The start of a turn of one whose wits a spell has scattered. It takes no reactions, and by a d10 it
 * wanders off the way another die sends it, does nothing, strikes somebody in its reach chosen by lot, or
 * acts as it likes; in all but the last its turn is spent. By the newer rules it has no bonus action either.
 */
export function actAddled(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const on = fighter.effects.find((one) => one.boon?.addled);
  if (!on || !canAct(fighter)) return [];
  fighter.reacted = true;
  const face = rollDie(10, draw);
  const does = addledTurnOf(face);
  const beats: Beat[] = [{ is: 'addled', who: fighter.id, name: on.name, face, does }];
  if (does === 'free') {
    if (battle.edition === '5.2.1') fighter.spent.bonus = true;
    return beats;
  }
  if (does === 'wander') beats.push(...wander(battle, fighter, draw));
  if (does === 'strike') beats.push(...lashOut(battle, fighter, draw));
  fighter.spent = { ...fighter.spent, action: true, bonus: true, feet: 10000 };
  return beats;
}

/** Sends a fighter as far as it can move the way a die says: one of eight by the older rules, of four by the newer. */
function wander(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const ways = battle.edition === '5.1' ? WAYS : WAYS.filter((_, at) => at % 2 === 0);
  const [across, down] = ways[rollDie(ways.length, draw) - 1];
  const { grid } = battle.ground;
  const feet = feetLeft(battle, fighter);
  const taken = new Set(othersAbout(battle, fighter).flatMap((one) => footprintOf(grid, one)));
  const way = [fighter.at];
  let col = fighter.at % grid.cols;
  let row = Math.floor(fighter.at / grid.cols);
  for (let step = 0; step < Math.floor(feet / FEET_A_STEP); step++) {
    col += across;
    row += down;
    if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) break;
    const next = { at: row * grid.cols + col, span: fighter.span };
    if (!hasRoom(battle.ground, next, flies(fighter)) || footprintOf(grid, next).some((cell) => taken.has(cell))) break;
    way.push(next.at);
  }
  return way.length > 1 ? walk(battle, fighter, way, feet, draw) : [];
}

/** Has a fighter strike once from near at one of those in its reach, friend or foe, chosen by lot. */
function lashOut(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const blow = blowInPassing(fighter);
  if (!blow) return [];
  const near = battle.fighters.filter(
    (one) =>
      one.id !== fighter.id &&
      isUp(one) &&
      !one.gone &&
      feetBetween(battle.ground.grid, fighter, one) <= (blow.reach ?? FEET_A_STEP)
  );
  if (near.length === 0) return [];
  const struck = strike(battle, fighter, blow, near[rollDie(near.length, draw) - 1], draw);
  return [...struck, ...enterWhereMoved(battle, struck, draw)];
}
