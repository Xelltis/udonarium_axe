/**
 * The levels a board is walked on where something hangs over it to be walked over and under, as a bridge: a cell is a
 * place of its own on each of them, and a walk knows which it is on.
 */
export interface WalkLevels {
  /** How many levels any cell has. */
  readonly count: number;
  /** The level the walk sets out on. */
  readonly start: number;
  /** The level a step from a cell, on a level of it, onto the next comes to; -1 where there is no such step. */
  onto(cell: number, from: number, level: number): number;
}

/** The levels of a walk that goes on from the end of a way walked already, setting out on the level that came to. */
export function levelsAfter(levels: WalkLevels | undefined, way: readonly number[]): WalkLevels | undefined {
  if (!levels) return undefined;
  let start = levels.start;
  for (let step = 1; step < way.length; step++) {
    if (way[step] === way[step - 1]) continue;
    start = Math.max(0, levels.onto(way[step], way[step - 1], start));
  }
  return { ...levels, start };
}
