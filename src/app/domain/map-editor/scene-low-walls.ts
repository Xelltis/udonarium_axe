import { builtKindOf, builtOn, cellsUnderThing } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { isWall, isWallDoor } from '@axe/domain/map-editor/thing-catalogue';
import { isJoinedWall } from '@axe/domain/map-editor/thing-look';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { type CellGrid, cellIndexOf, type CellPoint } from '@axe/domain/tabletop/fog/cell-grid';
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

/** The floor closed off from the edge of a board by what is built on it, whichever room it is of. */
export function indoorsOf(things: readonly SceneThing[], grid: CellGrid): ReadonlySet<number> {
  const built = builtOn(things, grid);
  const outside = new Set<number>();
  const waiting: number[] = [];
  const reach = (cell: number) => {
    if (cell < 0 || built.has(cell) || outside.has(cell)) return;
    outside.add(cell);
    waiting.push(cell);
  };
  for (let col = 0; col < grid.cols; col++) for (const row of [0, grid.rows - 1]) reach(cellIndexOf(grid, col, row));
  for (let row = 0; row < grid.rows; row++) for (const col of [0, grid.cols - 1]) reach(cellIndexOf(grid, col, row));
  while (waiting.length > 0) besideCell(grid, waiting.pop()!).forEach(reach);
  const indoors = new Set<number>();
  for (let cell = 0; cell < grid.cols * grid.rows; cell++)
    if (!built.has(cell) && !outside.has(cell)) indoors.add(cell);
  return indoors;
}

/**
 * The walls of a map that stand between the eye and the rooms worked in: those round the floor given, or round
 * every floor indoors for `everywhere`. A wall with nothing but open country behind it stands, as does one of a room
 * nobody is at work in: a wall is to be seen as one. The way to the eye is given as `towardEyeOf` answers it.
 */
export function sceneLowWallsOf(
  things: readonly SceneThing[],
  grid: CellGrid,
  towardEye: CellPoint,
  worked: readonly number[] | 'everywhere'
): SceneLowWalls {
  if (worked !== 'everywhere' && worked.length < 1) return NO_LOW_WALLS;
  const walls = new Set<number>();
  const gaps = new Set<number>();
  const posts = new Set<number>();
  const tall: { id: string; cells: number[]; isPlain: boolean }[] = [];
  let hasKit = false;
  for (const thing of things) {
    const isKit = isJoinedWall(thing);
    const isDoor = isWallDoor(thing);
    if (!isDoor && !isKit && !isWall(thing)) continue;
    const look = wallLookOf(thing.look.wallLook);
    const cells = cellsUnderThing(thing, grid);
    const kind = isDoor || look === 'arch' ? gaps : standsAlone(look) ? posts : walls;
    for (const cell of cells) kind.add(cell);
    if (isDoor) continue;
    if (isKit) hasKit = true;
    if (hidesWhatIsBehind(thing.look.height)) tall.push({ id: thing.id, cells, isPlain: !thing.look.model });
  }
  if (walls.size < 1) return NO_LOW_WALLS;
  const indoors = indoorsOf(things, grid);
  const open = worked === 'everywhere' ? [...indoors] : worked.filter((cell) => indoors.has(cell));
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
  return things.map((thing) => (lowered.has(thing.id) ? loweredThing(thing) : thing));
}

/** The things drawn low before, the very same again for as long as each is as it was. */
const loweredBefore = new WeakMap<SceneThing, SceneThing>();

function loweredThing(thing: SceneThing): SceneThing {
  const low = loweredBefore.get(thing) ?? { ...thing, look: { ...thing.look, height: LOW_WALL_CELLS } };
  loweredBefore.set(thing, low);
  return low;
}

/** Whether a thing is of what the ground behind walls is told by: a wall, or what fills a gap in one. */
export function isOfWalls(thing: SceneThing): boolean {
  return builtKindOf(thing) !== null || isJoinedWall(thing);
}
