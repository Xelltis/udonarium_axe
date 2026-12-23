import { type BattleGround, FEET_A_CELL, type Footing, footprintOf } from '@axe/domain/rules5e/battle-ground';
import { roomUnder } from '@axe/domain/rules5e/wall-heights';

/**
 * How many feet off the ground a creature may be where it is, by steps of five feet: up to the ceiling with the whole
 * of it, which is as high as it is across, or up to a wall a spell left closed over it, or hung there; as high as
 * anything where there is nothing over it.
 */
export function headroomOf(ground: BattleGround, space: Footing): number {
  return Math.min(Math.max(0, roomUnder(ground, space)), ceilingOver(ground, space));
}

/** How many feet off the ground the ceiling alone lets something of a space be, by steps of five feet. */
export function ceilingOver(ground: BattleGround, { at, span }: Pick<Footing, 'at' | 'span'>): number {
  const { grid, ceiling } = ground;
  const isUnder = ceiling && footprintOf(grid, { at, span }).some((cell) => ceiling.cells.get(cell));
  return isUnder ? highestUnder(ground, span) : Infinity;
}

/** How many feet off the ground something of a span gets under the ceiling there is, wherever that is. */
export function highestUnder({ ceiling }: BattleGround, span: number): number {
  return ceiling ? Math.max(0, Math.floor(ceiling.high / FEET_A_CELL - span) * FEET_A_CELL) : Infinity;
}
