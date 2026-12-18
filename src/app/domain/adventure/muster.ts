import { type BattleGround, footprintOf, hasRoom } from '@axe/domain/rules5e/battle-ground';
import type { DungeonLayout, DungeonPoint } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import { musterCells } from '@axe/domain/tabletop/dungeon/entrance-muster';

/** How many cells about the way in are looked at for each of the party. */
const CELLS_EACH = 24;

/**
 * Where the party stands when it has just come in, a cell for each in the order they are given: as near the
 * way in as each has room for. The big ones are found room first; one there is no room for at all stands
 * where one of a single cell would.
 */
export function musterParty(
  layout: DungeonLayout,
  ground: BattleGround,
  from: DungeonPoint,
  spans: readonly number[]
): number[] {
  const cells = musterCells(layout, from, spans.length * CELLS_EACH).map(({ x, y }) => y * layout.width + x);
  const free = new Set(cells);
  const stands = new Array<number>(spans.length).fill(from.y * layout.width + from.x);
  const bySize = spans.map((span, at) => ({ span, at })).sort((a, b) => b.span - a.span || a.at - b.at);
  for (const { span, at } of bySize) {
    const fits = (cell: number): boolean =>
      hasRoom(ground, { at: cell, span }) && footprintOf(ground.grid, { at: cell, span }).every((one) => free.has(one));
    const found = cells.find((cell) => free.has(cell) && fits(cell)) ?? cells.find((cell) => free.has(cell));
    if (found === undefined) continue;
    stands[at] = found;
    for (const cell of footprintOf(ground.grid, { at: found, span })) free.delete(cell);
  }
  return stands;
}
