import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { isWall } from '@axe/domain/map-editor/thing-catalogue';
import { isKitWall } from '@axe/domain/map-editor/thing-look';
import { type CellGrid, cellIndexAt, cellIndexOf, type CellPoint } from '@axe/domain/tabletop/fog/cell-grid';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { DoorStyle } from '@axe/domain/tabletop/terrain';
import { standsAlone, wallLookOf } from '@axe/domain/tabletop/wall-look';
import { hidesWhatIsBehind, LOW_WALL_CELLS, type LowWalls, nearWallsOf } from '@axe/domain/tabletop/world/near-walls';

/** The walls of a map that are lowered for the ground behind them to be seen, and which of its things they are. */
export interface SceneLowWalls {
  /** Those drawn out of a kit, by their cells, as the engine lowers them; null for none. */
  readonly kit: LowWalls | null;
  /** The plain blocks among them, which are drawn lower as they are. */
  readonly blocks: ReadonlySet<string>;
  /** All of them, whichever way they are lowered, for a hand to reach over. */
  readonly all: ReadonlySet<string>;
}

export const NO_LOW_WALLS: SceneLowWalls = { kit: null, blocks: new Set(), all: new Set() };

function cellsUnder({ x, y, width, depth, turn }: SceneThing, grid: CellGrid): number[] {
  if (isHexGrid(grid.type)) {
    const cell = cellIndexAt(grid, x * grid.sizePx, y * grid.sizePx);
    return cell < 0 ? [] : [cell];
  }
  const aside = ((turn % 180) + 180) % 180 !== 0;
  const across = Math.max(1, Math.round(aside ? depth : width));
  const down = Math.max(1, Math.round(aside ? width : depth));
  const left = Math.floor(x - across / 2 + 0.5);
  const top = Math.floor(y - down / 2 + 0.5);
  return Array.from({ length: across * down }, (_, index) =>
    cellIndexOf(grid, left + (index % across), top + Math.floor(index / across))
  ).filter((cell) => cell >= 0);
}

/**
 * The walls of a map that stand between the eye and any ground of it, all of which is worked on: on the table only
 * those before a piece are lowered, and in the editor those before every open cell. The way to the eye is given as
 * `towardEyeOf` answers it.
 */
export function sceneLowWallsOf(things: readonly SceneThing[], grid: CellGrid, towardEye: CellPoint): SceneLowWalls {
  const walls = new Set<number>();
  const gaps = new Set<number>();
  const posts = new Set<number>();
  const tall: { id: string; cells: number[]; isPlain: boolean }[] = [];
  let hasKit = false;
  for (const thing of things) {
    const isKit = isKitWall(thing);
    const isDoor = thing.look.doorStyle !== DoorStyle.NONE;
    if (!isDoor && !isKit && !isWall(thing)) continue;
    const look = wallLookOf(thing.look.wallLook);
    const cells = cellsUnder(thing, grid);
    const kind = isDoor || look === 'arch' ? gaps : standsAlone(look) ? posts : walls;
    for (const cell of cells) kind.add(cell);
    if (isDoor) continue;
    if (isKit) hasKit = true;
    if (hidesWhatIsBehind(thing.look.height)) tall.push({ id: thing.id, cells, isPlain: !thing.look.model });
  }
  if (walls.size < 1) return NO_LOW_WALLS;
  const open: number[] = [];
  for (let cell = 0; cell < grid.cols * grid.rows; cell++) if (!walls.has(cell) && !gaps.has(cell)) open.push(cell);
  const low = nearWallsOf(grid, walls, gaps, posts, open, towardEye);
  if (low.size < 1) return NO_LOW_WALLS;
  const lowered = tall.filter(({ cells }) => cells.some((cell) => low.has(cell)));
  return {
    kit: hasKit ? { grid, cells: low } : null,
    blocks: new Set(lowered.filter(({ isPlain }) => isPlain).map(({ id }) => id)),
    all: new Set(lowered.map(({ id }) => id)),
  };
}

/** The things of a map with those given among them as low as a lowered wall is drawn. */
export function withLowered(things: readonly SceneThing[], lowered: ReadonlySet<string>): readonly SceneThing[] {
  if (lowered.size < 1) return things;
  return things.map((thing) =>
    lowered.has(thing.id) ? { ...thing, look: { ...thing.look, height: LOW_WALL_CELLS } } : thing
  );
}
