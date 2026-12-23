import type { BattlefieldBoard } from '@axe/domain/tabletop/battlefield/battlefield-board';
import { settleSlopes } from '@axe/domain/tabletop/battlefield/battlefield-hills';
import { anyWayRules, type BattlefieldCrossing, layWay } from '@axe/domain/tabletop/battlefield/battlefield-roads';
import { findWay, type WayRules } from '@axe/domain/tabletop/battlefield/way-finder';

/**
 * The cells an army reaches on foot from any of the ones given, 1 for each and 0 for the rest: from side
 * to side of the cells alone, over ground it walks, which on every board and for every piece is a way
 * through.
 */
export function reachedOnFoot(board: BattlefieldBoard, from: readonly number[]): Uint8Array {
  const reached = new Uint8Array(board.cells);
  const waiting = from.filter((index) => board.isWalked(index));
  for (const index of waiting) reached[index] = 1;
  for (let at = 0; at < waiting.length; at++) {
    for (const next of board.sidesOf(waiting[at])) {
      if (reached[next] || !board.isWalked(next)) continue;
      reached[next] = 1;
      waiting.push(next);
    }
  }
  return reached;
}

/**
 * Sees that nothing shuts the places of a board off from each other, once everything is laid: any not
 * reached on foot from the first is joined to it by a road, cut through mountains and woods and bridged
 * over water as it must be. This is the one place a board is held to being open, whatever was laid on it
 * and by whom. Tells the bridges it laid.
 */
export function keepOpen(
  board: BattlefieldBoard,
  places: readonly (readonly number[])[],
  rules: WayRules
): BattlefieldCrossing[] {
  const crossings: BattlefieldCrossing[] = [];
  for (const place of places.slice(1)) {
    const reached = reachedOnFoot(board, places[0]);
    if (place.some((index) => reached[index])) continue;
    const goals = new Set(place);
    const from = Array.from(reached.keys()).filter((index) => reached[index] === 1);
    const isGoal = (index: number) => goals.has(index);
    const way = findWay(board, from, isGoal, rules) ?? findWay(board, from, isGoal, anyWayRules(rules, board));
    if (way) crossings.push(...layWay(board, way));
  }
  settleSlopes(board);
  return crossings;
}
