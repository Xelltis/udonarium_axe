import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import type { BattleGround, Footing } from '@axe/domain/rules5e/battle-ground';
import { cellsOfArea, FEET_A_CELL, feetBetween, GROUND, groundIs } from '@axe/domain/rules5e/battle-ground';
import { areaOfSpell, caughtIn, mayPutAreaAt } from '@axe/domain/rules5e/blows';
import type { EffectArea, Spell } from '@axe/domain/rules5e/rules-data';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';

/** What an area covers and catches put at several places at once, each cell and each creature once. */
export interface CaughtOver {
  readonly cells: number[];
  readonly caught: Fighter[];
  /** The place that catches one, the nearest of those that do. */
  readonly placeOf: (one: Fighter) => number;
}

/** Whether a spell may be put at a cell as one of its places, wherever the others are: in no wall (see `mayPutAreaAt`). */
export function placeFits(battle: Battle, caster: Fighter, spell: Spell, level: number, at: number): boolean {
  const area = areaOfSpell(spell, level);
  return area !== undefined && !groundIs(battle.ground, at, GROUND.solid) && mayPutAreaAt(battle, caster, area, at);
}

/**
 * Whether a spell may be put at some cells at once (see `Spell.places`): as many of them as it asks, each at a cell that
 * will have it (see {@link placeFits}), none on another and none away from all the rest (see {@link strayPlaces}).
 */
export function placesFit(
  battle: Battle,
  caster: Fighter,
  spell: Spell,
  level: number,
  points: readonly number[]
): boolean {
  const { most, least = 1 } = spell.places ?? { most: 0 };
  if (points.length < least || points.length > most) return false;
  const { grid } = battle.ground;
  return (
    points.every((at) => placeFits(battle, caster, spell, level, at)) &&
    points.every((at, nth) => points.slice(nth + 1).every((other) => !areOver(grid, spell, level, at, other))) &&
    strayPlaces(grid, spell, level, points).length < 1
  );
}

/**
 * Those of the places a spell is put at, by the cells they are at, that lie away from all the others: too far from any
 * of them, or against none, as the spell asks it; none of one alone, or where it asks neither.
 */
export function strayPlaces(grid: CellGrid, spell: Spell, level: number, points: readonly number[]): number[] {
  if (points.length < 2) return [];
  return points.filter((at) => !points.some((other) => other !== at && areBeside(grid, spell, level, at, other)));
}

/** Whether a place of a spell and another are as near each other as it asks: any two, where it asks nothing. */
export function areBeside(grid: CellGrid, spell: Spell, level: number, at: number, other: number): boolean {
  const { apart, joined } = spell.places ?? {};
  if (apart !== undefined) return feetBetween(grid, { at, span: 1 }, { at: other, span: 1 }) <= apart;
  if (!joined) return true;
  const [near, far] = gapsBetween(grid, at, other);
  const side = sideOf(spell, level);
  return far === side && (joined === 'touching' || near < side);
}

/** Whether two places of a spell take up some of the same ground: the same cell, but for those put against each other. */
export function areOver(grid: CellGrid, spell: Spell, level: number, at: number, other: number): boolean {
  if (!spell.places?.joined) return at === other;
  return gapsBetween(grid, at, other)[1] < sideOf(spell, level);
}

/** The place, of some a spell is put at, that takes a cell in; undefined where none does. */
export function placeOver(
  grid: CellGrid,
  spell: Spell,
  level: number,
  points: readonly number[],
  cell: number
): number | undefined {
  return points.find((at) => coversOf(grid, spell, level, at).includes(cell));
}

/**
 * The cells a spell takes up at a place of it, whatever stands there: the cell alone, but for one that lies against
 * others, which takes up as many each way as it is long (see `cellsOfArea`).
 */
export function coversOf({ cols, rows }: CellGrid, spell: Spell, level: number, at: number): number[] {
  if (!spell.places?.joined) return [at];
  const side = sideOf(spell, level);
  const behind = Math.ceil(side / 2) - 1;
  const [col, row] = [(at % cols) - behind, Math.floor(at / cols) - behind];
  const found: number[] = [];
  for (let y = Math.max(0, row); y < Math.min(rows, row + side); y++) {
    for (let x = Math.max(0, col); x < Math.min(cols, col + side); x++) found.push(y * cols + x);
  }
  return found;
}

/** What an area put at several places covers and catches between them (see {@link CaughtOver}). */
export function caughtOver(
  battle: Battle,
  source: Fighter,
  area: EffectArea,
  spots: readonly number[],
  asked: Parameters<typeof caughtIn>[4],
  foesOnly: boolean
): CaughtOver {
  const { grid } = battle.ground;
  const each = spots.map((at) => ({ at, ...caughtIn(battle, source, area, at, asked, foesOnly) }));
  const caught = battle.fighters.filter((one) => each.some((place) => place.caught.includes(one)));
  const placeOf = (one: Fighter): number =>
    each
      .filter((place) => place.caught.includes(one))
      .map(({ at }) => ({ at, feet: feetBetween(grid, { at, span: 1 }, one) }))
      .reduce((near, place) => (place.feet < near.feet ? place : near), { at: spots[0], feet: Infinity }).at;
  return { cells: [...new Set(each.flatMap(({ cells }) => cells))], caught, placeOf };
}

/** The cells an area covers put at several places, each once (see `cellsOfArea`). */
export function cellsOver(
  ground: BattleGround,
  area: EffectArea,
  from: Footing,
  spots: readonly number[],
  how: Parameters<typeof cellsOfArea>[4] = {}
): number[] {
  return [...new Set(spots.flatMap((at) => cellsOfArea(ground, area, from, at, how)))];
}

/** How many cells long the side of what a spell puts at a place is. */
export function sideOf(spell: Spell, level: number): number {
  return Math.max(1, (areaOfSpell(spell, level)?.size ?? 0) / FEET_A_CELL);
}

/** How many columns and rows lie between two cells, the fewer of them first. */
function gapsBetween({ cols }: CellGrid, at: number, other: number): [near: number, far: number] {
  const across = Math.abs((other % cols) - (at % cols));
  const down = Math.abs(Math.floor(other / cols) - Math.floor(at / cols));
  return [Math.min(across, down), Math.max(across, down)];
}
