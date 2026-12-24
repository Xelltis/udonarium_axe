import {
  type Battle,
  type Beat,
  canAct,
  type Fighter,
  type StandingSpell,
  wallStandsOn,
} from '@axe/domain/rules5e/battle';
import { FEET_A_CELL, feetBetween, footprintOf, GROUND, groundIs, spaceOf } from '@axe/domain/rules5e/battle-ground';
import { DUG_WAY } from '@axe/domain/rules5e/creature-zones';
import { doorAt, undoLock } from '@axe/domain/rules5e/door-spells';
import { openPassage } from '@axe/domain/rules5e/passages';
import { ROUNDS_WITHOUT_END, type SmallAction } from '@axe/domain/rules5e/rules-data';
import { runBetween } from '@axe/domain/rules5e/walls';

/** How many cells across the tunnel is that one going through solid rock leaves: ten feet. */
const TUNNEL = 2;

/** What a way through what stands on the ground takes away from it. */
const OPENED = GROUND.solid | GROUND.opaque | GROUND.door | GROUND.barred;

/** What bars are on the ground: solid, though what is behind them is seen. */
const BARS = GROUND.solid | GROUND.barred;

/** Opens some cells of the ground for good, as something a creature did left them, from the cell before them. */
function openFor(battle: Battle, fighter: Fighter, mouth: number, cells: readonly number[]): void {
  const was = cells.map((cell) => battle.ground.cells[cell] & OPENED);
  openPassage(battle, {
    spell: DUG_WAY.id,
    from: fighter.id,
    level: 0,
    dc: 0,
    bonus: 0,
    plus: 0,
    turns: ROUNDS_WITHOUT_END,
    castAt: fighter.at,
    forGood: true,
    passage: { mouth, cells: [...cells], was, walls: [] },
  });
}

/** Whether something of a spell, or the wall of it, stands on a cell, or a way is open through it already. */
function isTaken({ standing, ground }: Battle, cell: number): boolean {
  return standing.some(
    ({ passage, wall, fills }: StandingSpell) =>
      passage?.cells.includes(cell) === true ||
      (wall !== undefined && wallStandsOn(wall).includes(cell)) ||
      (fills !== undefined && footprintOf(ground.grid, fills).includes(cell))
  );
}

/**
 * The tunnel a creature leaves in its wake as it went from a cell through solid rock (see `CreatureTrait.digs`), ten
 * feet across about the middle of it: the rock of the board it went through stands open for good, for anybody to go
 * through. What it goes through under a floor leaves the floor as it was, and a door, or what a spell raised, stands.
 */
export function leaveTunnel(battle: Battle, fighter: Fighter, from: number): Beat[] {
  const { grid, land } = battle.ground;
  const tunnels = fighter.creature.traits?.find(({ digs }) => digs === 'tunnels');
  if (land !== 'rocky' || !tunnels || fighter.at === from) return [];
  const aside = Math.max(0, Math.floor((fighter.span - TUNNEL) / 2)) * (grid.cols + 1);
  const run = runBetween(grid, from + aside, fighter.at + aside);
  const wide = Math.min(TUNNEL, fighter.span);
  const isRock = (cell: number): boolean =>
    groundIs(battle.ground, cell, GROUND.solid) && doorAt(battle, cell).length < 1 && !isTaken(battle, cell);
  const cells = [...new Set(run.flatMap((at) => spaceOf(grid, { at, span: wide })))].filter(isRock);
  if (cells.length < 1) return [];
  openFor(battle, fighter, from + aside, cells);
  return [{ is: 'works', who: fighter.id, name: tunnels.name, wrought: { is: 'tunnelled', at: cells[0] } }];
}

/**
 * What a fighter may eat a way through that stands beside a cell of it, each as the cells of it that would be gone: a
 * door that is shut, all the leaves of it, unless it eats metal alone; and of bars those beside it. Stone, and what a
 * spell raised or ran together, it eats nothing of.
 */
function eatablesOf(battle: Battle, fighter: Fighter, { range = FEET_A_CELL, made }: SmallAction): number[][] {
  const { ground } = battle;
  const isNear = (at: number): boolean => feetBetween(ground.grid, fighter, { at, span: 1 }) <= range;
  const near = [...ground.cells.keys()].filter((cell) => isNear(cell) && !isTaken(battle, cell));
  const isSealed = (cell: number): boolean =>
    battle.locks?.some(({ cells, sealed }) => sealed === true && cells.includes(cell)) === true;
  const found: number[][] = [];
  const bars = near.filter((cell) => (ground.cells[cell] & BARS) === BARS);
  if (bars.length > 0) found.push(bars);
  if (made === 'metal') return found;
  for (const cell of near) {
    if (isSealed(cell) || found.some((cells) => cells.includes(cell))) continue;
    const door = doorAt(battle, cell);
    if (door.length > 0) found.push(door);
  }
  return found;
}

/** The cells of all a fighter may eat a way through from where it is (see `eatThrough`). */
export function edgesToEat(battle: Battle, fighter: Fighter, action: SmallAction): number[] {
  return eatablesOf(battle, fighter, action).flat();
}

/** Has a fighter set about eating through what stands on a cell, which takes it till its next turn starts. */
export function eatThrough(battle: Battle, fighter: Fighter, action: SmallAction, at: number): Beat[] {
  if (!edgesToEat(battle, fighter, action).includes(at)) return [];
  fighter.eating = { at, by: action };
  return [{ is: 'works', who: fighter.id, name: action.name, wrought: { is: 'eats', at } }];
}

/** Has what a fighter has been eating through for a round be gone as its turn starts, where it is still beside it. */
export function eatenThrough(battle: Battle, fighter: Fighter): Beat[] {
  const { eating } = fighter;
  fighter.eating = undefined;
  const cells = eating && eatablesOf(battle, fighter, eating.by).find((one) => one.includes(eating.at));
  if (!eating || !cells || !canAct(fighter)) return [];
  const doors = cells.filter((cell) => doorAt(battle, cell).length > 0);
  undoLock(battle, eating.at);
  openFor(battle, fighter, fighter.at, cells);
  return [
    { is: 'works', who: fighter.id, name: eating.by.name, wrought: { is: 'eaten', at: eating.at } },
    ...doors.map((cell): Beat => ({ is: 'open', who: fighter.id, cell })),
  ];
}
