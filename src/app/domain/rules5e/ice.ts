import { type Battle, type Beat, type Fighter, flies } from '@axe/domain/rules5e/battle';
import { type BattleGround, FEET_A_CELL, type Footing, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { rollSave } from '@axe/domain/rules5e/battle-rolls';
import { isProofAgainst, traitOf } from '@axe/domain/rules5e/conditions';
import { bring } from '@axe/domain/rules5e/harm';
import type { HouseName } from '@axe/domain/rules5e/house-names';
import type { CreatureSize } from '@axe/domain/rules5e/rules-data';
import { type Draw, rollDice } from '@axe/domain/rules5e/rules-dice';

/**
 * What ice on water does to those who go over it by the newer rules: anybody may slip on it, and where it is thin it
 * gives way under more than it bears. By either of them it is slow to cross.
 */

/** What a cell of ice lies on: so many feet of water, borne or not by ice that is thin. */
export interface IceOver {
  readonly deep: number;
  readonly thin?: true;
}

/** What having slipped goes by, and having gone through. */
export const SLIPPERY_ICE: HouseName = 'slippery-ice';
export const THIN_ICE: HouseName = 'thin-ice';

const SLIPPERY_DC = 10;

/** What each ten feet square of thin ice bears: so many times ten pounds, as is rolled. */
const TOLERANCE = '3d10';
const TOLERANCE_TIMES = 10;
const SQUARE_CELLS = 10 / FEET_A_CELL;

/**
 * What a creature of each size weighs with all it has about it, in pounds, of which the rules have no word: a human
 * under way with its gear for the middle one, and each above that eight times the one before it, being twice as long.
 */
const HEFT: Readonly<Record<CreatureSize, number>> = {
  tiny: 5,
  small: 60,
  medium: 200,
  large: 1600,
  huge: 12800,
  gargantuan: 102400,
};

/** Whether somebody treads on what lies on the ground at a place, neither up over it nor within anything. */
function treads(fighter: Fighter, { up = 0 }: Pick<Footing, 'up'> = fighter): boolean {
  return up <= 0 && !flies(fighter) && fighter.within === undefined && !fighter.gone && !fighter.dead;
}

/** The cells of ice a space is on. */
function iceUnder({ grid, ices }: BattleGround, spot: Footing): number[] {
  return ices?.size ? footprintOf(grid, spot).filter((cell) => ices.has(cell)) : [];
}

/** Whether somebody would slip as it comes onto ice somewhere, or as its turn begins there. */
export function maySlipAt(battle: Battle, fighter: Fighter, at = fighter.at): boolean {
  if (battle.edition !== '5.2.1' || !battle.ground.ices?.size || !treads(fighter)) return false;
  if (fighter.effects.some(({ condition }) => condition === 'prone')) return false;
  if (traitOf(fighter, 'iceWalk') || isProofAgainst(battle, fighter, 'prone', fighter.id)) return false;
  return iceUnder(battle.ground, { at, span: fighter.span }).length > 0;
}

/**
 * Has somebody keep its feet on the ice it has come onto, or begins its turn on: with a save of its dexterity, once in a
 * turn, whoever's that is.
 */
export function slipOn(battle: Battle, fighter: Fighter, draw: Draw): Beat[] {
  if (fighter.spent.slid || !maySlipAt(battle, fighter)) return [];
  fighter.spent.slid = true;
  const name = SLIPPERY_ICE;
  const saved = rollSave(battle, fighter, 'dex', SLIPPERY_DC, { name, by: undefined, brings: ['prone'] }, draw);
  return [saved.beat, ...(saved.made ? [] : bring(battle, fighter, { is: 'prone' }, { name, by: fighter.id }))];
}

/** The ten feet squares of thin ice of a board that somebody is on, each by its cells. */
function squaresTrodden({ ground, fighters }: Battle): Map<string, number[]> {
  const { grid, ices } = ground;
  const squares = new Map<string, number[]>();
  const nameOf = (cell: number): string =>
    `${Math.floor((cell % grid.cols) / SQUARE_CELLS)},${Math.floor(cell / grid.cols / SQUARE_CELLS)}`;
  const isThin = (cell: number): boolean => ices?.get(cell)?.thin === true;
  const trodden = new Set(
    fighters.filter((one) => treads(one)).flatMap((one) => iceUnder(ground, one).filter(isThin).map(nameOf))
  );
  if (trodden.size < 1) return squares;
  for (const cell of ices?.keys() ?? []) {
    const name = nameOf(cell);
    if (isThin(cell) && trodden.has(name)) squares.set(name, [...(squares.get(name) ?? []), cell]);
  }
  return squares;
}

/** How much of the weight of all who are on some cells lies on those, in pounds. */
function weightOn({ ground: { grid }, fighters }: Battle, cells: readonly number[]): number {
  return fighters
    .filter((one) => treads(one))
    .reduce((sum, one) => {
      const under = footprintOf(grid, one);
      const share = under.filter((cell) => cells.includes(cell)).length / under.length;
      return sum + share * HEFT[one.creature.size];
    }, 0);
}

/**
 * Has thin ice break under those who are more than it bears, a square of ten feet of it at a time: how much one bears is
 * settled as somebody first comes onto it, and stays so. Those on it are in the water under it then, which is as cold as
 * ice (see `Exposure.frigid`).
 */
export function breakThinIce(battle: Battle, draw: Draw): Beat[] {
  if (battle.edition !== '5.2.1' || !battle.ground.ices?.size) return [];
  const beats: Beat[] = [];
  for (const [name, cells] of squaresTrodden(battle)) {
    const known = battle.iceBears?.[name];
    const bears = known ?? rollDice(TOLERANCE, draw).total * TOLERANCE_TIMES;
    if (known === undefined) battle.iceBears = { ...battle.iceBears, [name]: bears };
    if (weightOn(battle, cells) <= bears) continue;
    const whom = battle.fighters.filter(
      (one) => treads(one) && iceUnder(battle.ground, one).some((cell) => cells.includes(cell))
    );
    openIce(battle, cells);
    beats.push({ is: 'iceBreaks', who: whom[0].id, whom: whom.map(({ id }) => id) });
  }
  return beats;
}

/** Has there be open water where ice lay over it. */
function openIce(battle: Battle, cells: readonly number[]): void {
  const { ground } = battle;
  const ices = new Map(ground.ices);
  const waters = new Map(ground.waters);
  const icy = new Set(ground.icy);
  for (const cell of cells) {
    waters.set(cell, ices.get(cell)?.deep ?? 0);
    ices.delete(cell);
    icy.add(cell);
  }
  battle.ground = { ...ground, ices, waters, icy };
  battle.iceBroken = [...(battle.iceBroken ?? []), ...cells];
}
