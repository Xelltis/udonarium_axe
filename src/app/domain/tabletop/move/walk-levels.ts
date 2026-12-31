/**
 * The levels a board is walked on where something hangs over it to be walked over and under, as a bridge or the upper
 * floor of a house: a cell is a place of its own on each of them, and a walk knows which it is on.
 */
export interface WalkLevels {
  /** How many levels any cell has. */
  readonly count: number;
  /** The level the walk sets out on. */
  readonly start: number;
  /** The level a step from a cell, on a level of it, onto the next comes to; -1 where there is no such step. */
  onto(cell: number, from: number, level: number): number;
  /** What going about on the storeys over the ground is told by; missing where the board has none. */
  readonly storeys?: StoreyGoing;
}

/**
 * How a walk goes about on the storeys over the ground, where neither what is painted on the ground nor what stands on
 * it is anything to it: what is built on the storey and whoever stands there is.
 */
export interface StoreyGoing {
  /** Whether a level of a cell is of a storey over the ground. */
  isOver(cell: number, level: number): boolean;
  /** What coming to a cell from the one before costs there, in steps; Infinity for one nobody enters. */
  costOf(cell: number, from: number, level: number): number;
  /** Whether coming to a cell there ends the walk. */
  stopsAt(cell: number, level: number): boolean;
  /** Whether a walk may end on a cell there. */
  restsAt(cell: number, level: number): boolean;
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

/** What is told of the cells of a board by their number alone, as of its ground. */
export interface GroundGoing {
  isBlocked(cell: number): boolean;
  readonly costOf?: (cell: number, from: number) => number;
  readonly stopsAt?: (cell: number) => boolean;
  readonly restsAt?: (cell: number) => boolean;
}

/** How a walk goes about on every level of a board: on the storeys over the ground as they have it, and elsewhere as the ground does. */
export function goingOn(ground: GroundGoing, levels: WalkLevels | undefined): StoreyGoing {
  const { costOf, stopsAt, restsAt } = ground;
  const storeys = levels?.storeys;
  const isOver = (cell: number, level: number) => storeys?.isOver(cell, level) ?? false;
  return {
    isOver,
    costOf: (cell, from, level) => {
      if (isOver(cell, level)) return storeys!.costOf(cell, from, level);
      if (ground.isBlocked(cell)) return Number.POSITIVE_INFINITY;
      return costOf ? costOf(cell, from) : 1;
    },
    stopsAt: (cell, level) => (isOver(cell, level) ? storeys!.stopsAt(cell, level) : (stopsAt?.(cell) ?? false)),
    restsAt: (cell, level) => (isOver(cell, level) ? storeys!.restsAt(cell, level) : (restsAt?.(cell) ?? true)),
  };
}
