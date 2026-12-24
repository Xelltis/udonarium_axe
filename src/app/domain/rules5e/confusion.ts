import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { flies, isUp, othersAbout } from '@axe/domain/rules5e/battle';
import { feetBetween, footprintOf, hasRoom, isLevelWith, isUnshut } from '@axe/domain/rules5e/battle-ground';
import { strike } from '@axe/domain/rules5e/blows';
import { canAct, feetLeft } from '@axe/domain/rules5e/conditions';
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

/** What a face of the d10 comes to, or of the d8 of one who heard a mouther babble. */
export function addledTurnOf(face: number, babbled = false): AddledTurn {
  if (babbled) return face <= 4 ? 'still' : face <= 6 ? 'wander' : 'strike';
  if (face <= 1) return 'wander';
  if (face <= 6) return 'still';
  return face <= 8 ? 'strike' : 'free';
}

/**
 * The start of a turn of one whose wits something has scattered. By a die (see `BoonGiven.addled`) it wanders off the
 * way another die sends it, does nothing, strikes somebody in its reach chosen by lot, or acts as it likes; in all but
 * the last its turn is spent, and by the newer rules it has no bonus action in that either. By the older rules a strike
 * a spell has it make takes its action alone, and the rest of the turn is its own. One driven insane only ever wanders.
 * Each thing that scatters its wits has its own die, till one of them spends the turn.
 */
export function actAddled(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const beats: Beat[] = [];
  for (const { name, boon } of fighter.effects.filter((one) => one.boon?.addled)) {
    if (!canAct(fighter)) break;
    if (boon?.addled === 'insane') {
      const face = rollDie(WAYS.length, draw);
      beats.push({ is: 'addled', who: fighter.id, name, die: WAYS.length, face, does: 'wander' });
      beats.push(...wanderOff(battle, fighter, WAYS[face - 1], draw));
      fighter.spent = { ...fighter.spent, action: true, bonus: true, feet: 10000 };
      break;
    }
    const babbled = boon?.addled === 'babble';
    const die = babbled ? 8 : 10;
    const face = rollDie(die, draw);
    const does = addledTurnOf(face, babbled);
    beats.push({ is: 'addled', who: fighter.id, name, die, face, does });
    if (does === 'free') {
      if (battle.edition === '5.2.1') fighter.spent.bonus = true;
      continue;
    }
    if (does === 'wander') beats.push(...wander(battle, fighter, draw));
    const struck = does === 'strike' ? lashOut(battle, fighter, draw) : [];
    beats.push(...struck);
    if (struck.length > 0 && !babbled && battle.edition === '5.1') fighter.spent.action = true;
    else fighter.spent = { ...fighter.spent, action: true, bonus: true, feet: 10000 };
    break;
  }
  return beats;
}

/** Sends a fighter as far as it can move the way a die says: one of eight by the older rules, of four by the newer. */
function wander(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const ways = battle.edition === '5.1' ? WAYS : WAYS.filter((_, at) => at % 2 === 0);
  return wanderOff(battle, fighter, ways[rollDie(ways.length, draw) - 1], draw);
}

/** Sends a fighter as far as it can move one way. */
function wanderOff(battle: Battle, fighter: Fighter, [across, down]: (typeof WAYS)[number], draw: Draw): Beat[] {
  const { grid } = battle.ground;
  const feet = feetLeft(battle, fighter);
  const { span, up } = fighter;
  const about = othersAbout(battle, fighter).filter((one) => isLevelWith(fighter, one));
  const taken = new Set(about.flatMap((one) => footprintOf(grid, one)));
  const way = [fighter.at];
  let col = fighter.at % grid.cols;
  let row = Math.floor(fighter.at / grid.cols);
  for (let step = 0; step < Math.floor(feet / FEET_A_STEP); step++) {
    col += across;
    row += down;
    if (col < 0 || row < 0 || col >= grid.cols || row >= grid.rows) break;
    const next = { at: row * grid.cols + col, span, up };
    const isOpen = hasRoom(battle.ground, next, flies(fighter)) && isUnshut(battle.ground, fighter, next);
    if (!isOpen || footprintOf(grid, next).some((cell) => taken.has(cell))) break;
    way.push(next.at);
  }
  return way.length > 1 ? walk(battle, fighter, way, feet, draw) : [];
}

/** Has a fighter strike once from near at one of those in its reach, friend or foe, chosen by lot. */
function lashOut(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  const near = battle.fighters.flatMap((one) => {
    if (one.id === fighter.id || !isUp(one) || one.gone) return [];
    const blow = blowInPassing(battle, fighter, one);
    const reaches = blow && feetBetween(battle.ground.grid, fighter, one) <= (blow.reach ?? FEET_A_STEP);
    return reaches ? [{ one, blow }] : [];
  });
  if (near.length === 0) return [];
  const { one, blow } = near[rollDie(near.length, draw) - 1];
  const struck = strike(battle, fighter, blow, one, draw);
  return [...struck, ...enterWhereMoved(battle, struck, draw)];
}
