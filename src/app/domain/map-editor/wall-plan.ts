import { bundledMapModelName } from '@axe/core/storage/bundled-models';
import { builtOn, wallLinesIn } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { bundledNameOf, isWallDoor } from '@axe/domain/map-editor/thing-catalogue';
import { isJoinedWall } from '@axe/domain/map-editor/thing-look';
import type { ThingBody } from '@axe/domain/map-editor/thing-ray';
import { besideCell } from '@axe/domain/tabletop/cell-sides';
import { cellCenterOf, cellGridOf, cellIndexAt } from '@axe/domain/tabletop/fog/cell-grid';
import type { GridType } from '@axe/domain/tabletop/game-table';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { standsAlone, STRAIGHT_WALLS, type WallLook, wallLookOf } from '@axe/domain/tabletop/wall-look';

/** A point of a map, in cells. */
interface PlanPoint {
  readonly x: number;
  readonly y: number;
}

/** One cell of wall as it is drawn from straight above: its middle, and where the wall runs to from there. */
export interface WallCell extends PlanPoint {
  /** The thing it is of. */
  readonly owner: string;
  /** The kit it is of. */
  readonly kit: string;
  readonly look: WallLook | '';
  /** The points the wall runs to from its middle, each halfway to a wall or a door beside it. */
  readonly runs: readonly PlanPoint[];
}

/** The walls of a map drawn out of kits, cell by cell, and everything else on it, the doors where those walls run. */
export interface WallPlan {
  readonly cells: readonly WallCell[];
  readonly others: readonly SceneThing[];
}

/** How thick a wall of a kit is, in cells. */
export const WALL_THICK = 0.4;
/** How thick those are, in cells, that are another: the roof along a wall of clay, and a fence of bamboo. */
const OTHERWISE_THICK: Readonly<Record<string, number>> = { clay_fence: 0.5, bamboo_fence: 0.12 };

/** How thick a wall of a kit or of a village is seen from above, in cells. */
export function wallThickOf(kit: string): number {
  return OTHERWISE_THICK[kit] ?? WALL_THICK;
}

/** How far apart the middles of two cells side by side are at most, in cells, on squares and on hexes. */
const BESIDE = 1.05;

/** The middles of the cells a thing stands over, or null for one turned aslant to them. */
function middlesOf({ x, y, width, depth, turn }: SceneThing, isHex: boolean): PlanPoint[] | null {
  if (isHex) return [{ x, y }];
  if (((turn % 90) + 90) % 90 !== 0) return null;
  const aside = ((turn % 180) + 180) % 180 !== 0;
  const across = Math.max(1, Math.round(aside ? depth : width));
  const down = Math.max(1, Math.round(aside ? width : depth));
  return Array.from({ length: across * down }, (_, index) => ({
    x: x + (index % across) - (across - 1) / 2,
    y: y + Math.floor(index / across) - (down - 1) / 2,
  }));
}

/** How the walls that run straight on hexes run over the cell of a point, by where they meet there; nothing for any other. */
function straightPlan(
  things: readonly SceneThing[],
  gridType: GridType
): ((at: PlanPoint) => Pick<WallCell, 'x' | 'y' | 'runs'> | null) | null {
  const isStraight = ({ look }: SceneThing) => STRAIGHT_WALLS.has(bundledNameOf(look.model));
  if (!things.some((thing) => isStraight(thing) && isJoinedWall(thing))) return null;
  const most = (of: 'x' | 'y') => Math.ceil(Math.max(...things.map((thing) => thing[of]))) + 2;
  // Every other row or column of hexes lies half a cell on, and those of either lie closer than a cell.
  const grid = cellGridOf(most('x') * 2, most('y') * 2, 1, gridType);
  const lines = wallLinesIn(builtOn(things, grid), grid);
  return (at) => {
    const cell = cellIndexAt(grid, at.x, at.y);
    if (cell < 0 || !lines.isStraight(cell)) return null;
    const [middle, meet] = [cellCenterOf(grid, cell), lines.middleOf(cell)];
    const runs = besideCell(grid, cell)
      .filter((next) => next >= 0 && lines.joins(cell, next))
      .map((next) => cellCenterOf(grid, next))
      .map(({ x, y }) => ({ x: (middle.x + x) / 2, y: (middle.y + y) / 2 }));
    return { x: meet.x, y: meet.y, runs };
  };
}

/** A door as it stands, or where the wall it hangs in runs, for one that runs otherwise than through the middle of its cell. */
function hungAt(door: SceneThing, run: PlanPoint | null | undefined): SceneThing {
  return !run || Math.hypot(run.x - door.x, run.y - door.y) < 0.01 ? door : { ...door, x: run.x, y: run.y };
}

/**
 * How the walls of a map run, for them to be drawn as the bands of stone they are on the table rather than as
 * filled cells: from the middle of each cell to those of the walls and the doors beside it. A pillar standing
 * alone runs to none and none runs to it.
 */
export function wallPlanOf(things: readonly SceneThing[], gridType: GridType): WallPlan {
  const isHex = isHexGrid(gridType);
  const straight = isHex ? straightPlan(things, gridType) : null;
  const others: SceneThing[] = [];
  const walls: { at: PlanPoint; owner: string; kit: string; look: WallLook | '' }[] = [];
  const joined = new Map<string, PlanPoint[]>();
  const square = ({ x, y }: PlanPoint) => `${Math.floor(x)},${Math.floor(y)}`;
  const join = (at: PlanPoint) => joined.set(square(at), [...(joined.get(square(at)) ?? []), at]);
  for (const thing of things) {
    const isDoor = isWallDoor(thing);
    const isWall = !isDoor && isJoinedWall(thing);
    const middles = isDoor || isWall ? middlesOf(thing, isHex) : null;
    if (!isWall || !middles) others.push(isDoor ? hungAt(thing, straight?.(thing)) : thing);
    if (!middles) continue;
    const look = isWall ? wallLookOf(thing.look.wallLook) : '';
    if (!standsAlone(look)) middles.forEach(join);
    if (!isWall) continue;
    const { model } = thing.look;
    for (const at of middles) walls.push({ at, owner: thing.id, kit: bundledMapModelName(model) ?? model, look });
  }
  const beside = (at: PlanPoint) =>
    [-1, 0, 1].flatMap((dx) =>
      [-1, 0, 1].flatMap((dy) =>
        (joined.get(square({ x: at.x + dx, y: at.y + dy })) ?? []).filter((other) => {
          const far = Math.hypot(other.x - at.x, other.y - at.y);
          return far > 0.5 && far <= BESIDE;
        })
      )
    );
  const cells = walls.map(({ at, owner, kit, look }): WallCell => {
    const run = straight?.(at);
    if (run) return { ...run, owner, kit, look };
    const runs = standsAlone(look) ? [] : beside(at).map(({ x, y }) => ({ x: (at.x + x) / 2, y: (at.y + y) / 2 }));
    return { ...at, owner, kit, look, runs };
  });
  return { cells, others };
}

/**
 * The stone of the walls of a map, and the doors in them, as the boxes they fill, by the thing each is of: what a hand
 * takes hold of them by, so that what stands beside a wall in the rest of its cell is not taken for the wall.
 */
export function wallBodiesOf({ cells, others }: WallPlan): ReadonlyMap<string, readonly ThingBody[]> {
  const bodies = new Map<string, ThingBody[]>(others.map((thing) => [thing.id, [thing]]));
  for (const { owner, kit, x, y, runs } of cells) {
    // What is thin is taken hold of by a little more than there is of it.
    const thick = Math.max(0.2, wallThickOf(kit));
    const held = bodies.get(owner) ?? [];
    bodies.set(owner, held);
    held.push({ x, y, width: thick, depth: thick, turn: 0 });
    for (const to of runs) {
      held.push({
        x: (x + to.x) / 2,
        y: (y + to.y) / 2,
        width: Math.hypot(to.x - x, to.y - y),
        depth: thick,
        turn: (Math.atan2(to.y - y, to.x - x) * 180) / Math.PI,
      });
    }
  }
  return bodies;
}
