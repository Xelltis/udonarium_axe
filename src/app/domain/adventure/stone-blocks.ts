import type { StandingSpell, StandingWall } from '@axe/domain/rules5e/battle';
import { lastingWalls } from '@axe/domain/rules5e/lasting-stone';
import { sectionIdOf } from '@axe/domain/rules5e/wall-sections';
import { mergeMaskToRects } from '@axe/domain/tabletop/dungeon/rect-merge';
import { cellCount, type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import type { MapRect } from '@axe/domain/tabletop/map-blocks';
import { blockOrigin, mergeSpanFor } from '@axe/domain/tabletop/map-grid';
import type { Terrain } from '@axe/domain/tabletop/terrain';

/** The most cells one block of a wall of stone runs to either way. */
const MOST_A_BLOCK = 10;

/** A block a section of a wall that stays for good stands as on the table: whose it is, and the cells it takes. */
export interface StoneBlock {
  /** The place of its section among those of the wall. */
  readonly section: number;
  readonly rect: MapRect;
}

/** The blocks the sections of a wall would stand as, those of the broken ones with them. */
export function blocksOfStone(grid: CellGrid, { sections = [] }: StandingWall): StoneBlock[] {
  return sections.flatMap(({ cells }, section) => {
    const mask = new Uint8Array(cellCount(grid));
    for (const cell of cells) mask[cell] = 1;
    const rects = mergeMaskToRects(mask, grid.cols, grid.rows, mergeSpanFor(grid, MOST_A_BLOCK));
    return rects.map((rect) => ({ section, rect }));
  });
}

/** The block on a table that takes the very cells one of a wall does, told by where it stands, or nothing. */
export function stoneBlockAt(grid: CellGrid, terrains: readonly Terrain[], { rect }: StoneBlock): Terrain | undefined {
  const { x, y } = blockOrigin(rect, grid);
  const isNear = (a: number, b: number): boolean => Math.abs(a - b) < grid.sizePx / 4;
  return terrains.find(
    ({ location, width, depth, isDoor }) =>
      !isDoor && width === rect.w && depth === rect.h && isNear(location.x, x) && isNear(location.y, y)
  );
}

/** What there is on a table of the walls of stone that stay for good. */
export interface StoneStood {
  /** The blocks they stand as, which the walls themselves tell of already. */
  readonly blocks: ReadonlySet<Terrain>;
  /** The sections nothing stands there of any more, whoever runs the room having taken it away, by their names. */
  readonly gone: readonly string[];
}

/** Finds the blocks the walls of stone that spells left for good stand as on a table (see `StandingWall.built`). */
export function stoneOnTable(
  grid: CellGrid,
  standing: readonly StandingSpell[],
  terrains: readonly Terrain[]
): StoneStood {
  const blocks = new Set<Terrain>();
  const gone: string[] = [];
  for (const { spell, wall } of lastingWalls(standing)) {
    const { built = [], sections = [], key } = wall;
    const found = new Set<number>();
    for (const one of blocksOfStone(grid, wall).filter(({ section }) => built.includes(section))) {
      const block = stoneBlockAt(grid, terrains, one);
      if (!block) continue;
      blocks.add(block);
      found.add(one.section);
    }
    for (const at of built) if (!found.has(at) && (sections[at]?.hp ?? 0) > 0) gone.push(sectionIdOf(spell, key, at));
  }
  return { blocks, gone };
}
