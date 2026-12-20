import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { foesOf, isUp, othersAbout } from '@axe/domain/rules5e/battle';
import {
  FEET_A_CELL,
  feetBetween,
  footprintOf,
  GROUND,
  groundIs,
  InTheWay,
  Mover,
  Reach,
  reachOf,
} from '@axe/domain/rules5e/battle-ground';
import { strike } from '@axe/domain/rules5e/blows';
import { canAct, canSee, flies, hasCondition, letGo, speedOf, traitOf } from '@axe/domain/rules5e/conditions';
import { type AttackAction, CREATURE_SIZES } from '@axe/domain/rules5e/rules-data';
import type { Draw } from '@axe/domain/rules5e/rules-dice';
import { averageOf } from '@axe/domain/rules5e/rules-dice';
import { shutBySnares, spotSnares, stepOnSnares } from '@axe/domain/rules5e/snares';
import { enterStanding, enterWhereMoved, slowsHere } from '@axe/domain/rules5e/standing-spells';

/** How a fighter gets about. */
export function moverOf(fighter: Fighter): Mover {
  return {
    at: fighter.at,
    span: fighter.span,
    flies: flies(fighter),
    sureFooted: traitOf(fighter, 'incorporeal') !== undefined || traitOf(fighter, 'freeAction') !== undefined,
    opens: fighter.creature.scores[3] > 3 && fighter.creature.type !== 'beast',
  };
}

/**
 * The cells others stand on: those a fighter may not pass, those it may pass but slowly, and all of them, for it
 * to stop on none. The traps it knows of it does not pass either.
 */
export function othersInTheWay(
  battle: Battle,
  fighter: Fighter
): { shut: Set<number>; slow: Set<number>; taken: Set<number> } {
  const shut = shutBySnares(battle, fighter);
  const slow = new Set<number>();
  const taken = new Set<number>();
  for (const other of othersAbout(battle, fighter)) {
    const isFriend = other.side === fighter.side;
    const isSmallFry = battle.edition !== '5.1' && other.creature.size === 'tiny';
    const isLetBy = isFriend || isSmallFry || !isUp(other) || hasCondition(other, 'incapacitated');
    const isShut = !isLetBy && !slipsPast(fighter, other);
    const isSlow = battle.edition === '5.1' || !(isFriend || isSmallFry);
    for (const cell of footprintOf(battle.ground.grid, other)) {
      taken.add(cell);
      if (isShut) shut.add(cell);
      if (isSlow) slow.add(cell);
    }
  }
  return { shut, slow, taken };
}

/** Whether a creature gets by an enemy for their sizes: by one two sizes off its own, or for the nimble by any larger one. */
function slipsPast(fighter: Fighter, other: Fighter): boolean {
  const sizeOf = ({ creature: { size } }: Fighter): number => CREATURE_SIZES.indexOf(size);
  const larger = sizeOf(other) - sizeOf(fighter);
  return Math.abs(larger) >= 2 || (larger > 0 && traitOf(fighter, 'halflingNimbleness') !== undefined);
}

/** The blow a creature strikes at one who leaves its reach: the hardest of those it strikes from up close. */
export function blowInPassing(fighter: Fighter): AttackAction | undefined {
  const near = (fighter.creature.actions ?? []).filter(
    (one): one is AttackAction => one.kind === 'attack' && one.to !== 'ranged' && one.recharge === undefined
  );
  const worth = (one: AttackAction): number =>
    (one.hit?.damage ?? []).reduce((sum, roll) => sum + (roll.when || roll.instead ? 0 : averageOf(roll.dice)), 0);
  return near.sort((a, b) => worth(b) - worth(a))[0];
}

/** Those who would strike at a fighter for leaving their reach, and how far each reaches. */
export function watchersOf(battle: Battle, fighter: Fighter): { foe: Fighter; reach: number; blow: AttackAction }[] {
  if (fighter.spent.slipped || traitOf(fighter, 'flyby')) return [];
  return foesOf(battle, fighter).flatMap((foe) => {
    if (foe.reacted || !canAct(foe)) return [];
    const blow = blowInPassing(foe);
    return blow ? [{ foe, reach: blow.reach ?? 5, blow }] : [];
  });
}

/** Every cell a fighter can get to within so many feet, the blows it would draw weighed in. */
export function reachFor(battle: Battle, fighter: Fighter, feet: number, dreadEach = 12): Reach {
  const { grid } = battle.ground;
  const others = othersInTheWay(battle, fighter);
  const watchers = dreadEach > 0 ? watchersOf(battle, fighter) : [];
  const dread =
    watchers.length === 0
      ? undefined
      : (from: number, to: number): number => {
          let sum = 0;
          for (const { foe, reach } of watchers) {
            const before = feetBetween(grid, foe, { at: from, span: fighter.span });
            if (before <= reach && feetBetween(grid, foe, { at: to, span: fighter.span }) > reach) sum += dreadEach;
          }
          return sum;
        };
  const way: InTheWay = { ...others, ...(dread ? { dread } : {}) };
  return reachOf(battle.ground, moverOf(fighter), feet, way);
}

/** The feet one step of a way costs. */
function stepFeet(battle: Battle, fighter: Fighter, to: number, slow: ReadonlySet<number>): number {
  const cells = footprintOf(battle.ground.grid, { at: to, span: fighter.span });
  const { flies: up, sureFooted } = moverOf(fighter);
  const rough = !up && !sureFooted && cells.some((cell) => groundIs(battle.ground, cell, GROUND.rough));
  const through = cells.some((cell) => slow.has(cell));
  const thick = cells.some((cell) => slowsHere(battle, fighter, cell));
  return rough || through || thick ? FEET_A_CELL * 2 : FEET_A_CELL;
}

/** Opens the doors a fighter is about to step into; the board is made anew, as more is seen on it. */
function openDoor(battle: Battle, fighter: Fighter, at: number): Beat[] {
  const { grid } = battle.ground;
  const cells = battle.ground.cells.slice();
  const opened = footprintOf(grid, { at, span: fighter.span }).filter((cell) => (cells[cell] & GROUND.door) !== 0);
  for (const cell of opened) cells[cell] &= ~(GROUND.door | GROUND.opaque);
  battle.ground = { grid, cells };
  return opened.map((cell) => ({ is: 'open', who: fighter.id, cell }));
}

/** Whether a fighter may stop where it stands, nobody else being there. */
function mayStop(battle: Battle, fighter: Fighter, taken: ReadonlySet<number>): boolean {
  return !footprintOf(battle.ground.grid, fighter).some((cell) => taken.has(cell));
}

/**
 * Walks a fighter along a way, a step at a time.
 *
 * Each step out of an enemy's reach draws a blow from it, once. The walk stops where the fighter is
 * felled or held, or has no feet left, and tells of itself in pieces around the blows.
 */
export function walk(battle: Battle, fighter: Fighter, way: number[], feetAllowed: number, draw: Draw): Beat[] {
  const { grid } = battle.ground;
  const beats: Beat[] = [];
  const how = flies(fighter) ? 'fly' : 'walk';
  let piece = [fighter.at];
  let pieceFeet = 0;
  let left = feetAllowed;
  let straight = 0;
  let heading = 0;
  const tell = (): void => {
    if (piece.length > 1) beats.push({ is: 'walk', who: fighter.id, way: piece, feet: pieceFeet, how });
    piece = [fighter.at];
    pieceFeet = 0;
  };
  for (let at = 1; at < way.length; at++) {
    const next = way[at];
    const spotted = spotSnares(battle, [fighter]);
    if (spotted.length > 0) {
      tell();
      beats.push(...spotted);
    }
    const shut = shutBySnares(battle, fighter);
    if (shut.size > 0 && footprintOf(grid, { at: next, span: fighter.span }).some((cell) => shut.has(cell))) break;
    const feet = stepFeet(battle, fighter, next, othersInTheWay(battle, fighter).slow);
    if (feet > left || speedOf(battle, fighter) === 0 || !canAct(fighter)) break;
    const drawn = watchersOf(battle, fighter).filter(
      ({ foe, reach }) =>
        feetBetween(grid, foe, fighter) <= reach &&
        feetBetween(grid, foe, { at: next, span: fighter.span }) > reach &&
        canSee(battle, foe, fighter)
    );
    if (drawn.length > 0) {
      tell();
      for (const { foe, blow } of drawn) {
        foe.reacted = true;
        beats.push({ is: 'use', who: foe.id, name: blow.name, as: 'reaction', targets: [fighter.id] });
        const struck = strike(battle, foe, blow, fighter, draw);
        beats.push(...struck, ...enterWhereMoved(battle, struck, draw));
      }
      if (!isUp(fighter) || speedOf(battle, fighter) === 0) break;
    }
    if (
      footprintOf(grid, { at: next, span: fighter.span }).some((cell) => groundIs(battle.ground, cell, GROUND.door))
    ) {
      tell();
      beats.push(...openDoor(battle, fighter, next));
    }
    const before = fighter.at;
    const turn = next - before;
    straight = turn === heading ? straight + FEET_A_CELL : FEET_A_CELL;
    heading = turn;
    fighter.at = next;
    fighter.spent.feet += feet;
    left -= feet;
    pieceFeet += feet;
    piece.push(next);
    const caught = enterStanding(battle, fighter, before, draw);
    if (caught.length > 0) {
      tell();
      beats.push(...caught);
      if (!isUp(fighter)) break;
    }
    const sprung = stepOnSnares(battle, fighter, before, draw);
    if (sprung.beats.length > 0) {
      tell();
      beats.push(...sprung.beats);
      if (sprung.ends) break;
    }
  }
  const { taken } = othersInTheWay(battle, fighter);
  while (piece.length > 1 && isUp(fighter) && !mayStop(battle, fighter, taken)) {
    piece.pop();
    fighter.at = piece[piece.length - 1];
  }
  tell();
  fighter.spent.run = straight;
  for (const one of battle.fighters) if (isUp(one)) beats.push(...letGo(battle, one));
  return beats;
}
