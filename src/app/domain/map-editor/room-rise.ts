import type { GroundedScene } from '@axe/domain/map-editor/raised-floor';
import { type Builder, doorsAsWallsHave, keptOf, wallsOver } from '@axe/domain/map-editor/room-making';
import type { RoomStyle } from '@axe/domain/map-editor/room-styles';
import { aroundCell, type BuiltCells, builtKindOf, cellsUnderThing, wallLinesIn } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { raisedUnderIn } from '@axe/domain/map-editor/scene-world';
import { bundledNameOf } from '@axe/domain/map-editor/thing-catalogue';
import { mayWear, wallDressed } from '@axe/domain/map-editor/thing-look';
import {
  builtOnScene,
  floorsUnderWalls,
  type Footing,
  footingsOf,
  meetingIn,
  ON_GROUND,
  type RoomedScene,
} from '@axe/domain/map-editor/wall-floors';
import { besideCell, cellsBySide } from '@axe/domain/tabletop/cell-sides';
import type { DungeonRoomRoleValue } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { type WallLook, wallLookOf } from '@axe/domain/tabletop/wall-look';

/** The least a wall stands over the floor on posts it was brought up onto, in cells. */
const LEAST_WALL = 0.5;

/** How far over the ground the floor of a room of a style lies, for the part it plays; null for one that plays none yet. */
export function riseOf({ rise = 0, onGround = [] }: RoomStyle, role: DungeonRoomRoleValue | null): number {
  return role !== null && onGround.includes(role) ? 0 : rise;
}

/**
 * How far over the ground each cell of what closes a room off stands: on the highest of the floors it lies beside, for
 * a wall between a floor on posts and one of earth to stand on the edge of the first.
 */
export function risesOfBorder(
  border: Iterable<number>,
  raised: ReadonlyMap<number, number>,
  built: BuiltCells,
  grid: CellGrid
): Map<number, number> {
  const rises = new Map<number, number>();
  const corners: number[] = [];
  for (const cell of border) {
    const floors = aroundCell(grid, cell).filter((near) => !built.has(near));
    rises.set(cell, Math.max(0, ...floors.map((near) => raised.get(near) ?? 0)));
    if (floors.every((near) => !raised.has(near))) corners.push(cell);
  }
  // On hexes the corner of a room lies beside none of its floor, but on from walls that do.
  if (isHexGrid(grid.type)) {
    for (const cell of corners) {
      const walls = aroundCell(grid, cell).filter((near) => built.has(near) && !corners.includes(near));
      rises.set(cell, Math.max(0, ...walls.map((near) => rises.get(near) ?? raised.get(near) ?? 0)));
    }
  }
  return rises;
}

/**
 * How the feet of the walls of a map are to be told as it is changed: which of its cells are built anew, and over which
 * floor those were told how tall to stand.
 */
export interface BuiltAnew {
  readonly cells: ReadonlySet<number>;
  /** How far over the ground that floor lies; the highest beside each cell where it is not told. */
  readonly level?: number;
}

/** How the walls of a map stand at a moment: what is built on its cells, and how that stands. */
export interface WallsStanding {
  readonly built: BuiltCells;
  readonly footings: ReadonlyMap<number, Footing>;
}

/** How the walls of a map stand as it is. */
export function wallsStanding(scene: RoomedScene, grid: CellGrid): WallsStanding {
  return { built: builtOnScene(scene, grid), footings: footingsOf(scene, grid) };
}

/**
 * How the things of a map are after a hand put a door in a wall of it or took one out: each standing on its foot, on
 * the very floors it had.
 */
export function restoodAfter(
  scene: GroundedScene,
  before: readonly SceneThing[],
  after: readonly SceneThing[],
  placing: Pick<Builder, 'grid' | 'newId'>
): SceneThing[] {
  const was = wallsStanding({ ...scene, things: before }, placing.grid);
  return stoodOnFeet({ ...scene, things: after }, was, {}, placing);
}

/**
 * The things of a map with all that is built there standing on its foot, as the floors beside it have come to lie: its
 * top is where it was, or as high over its floor as it was told for what is built anew, and it is taller or less tall as
 * its foot is lower or higher. Nothing is changed where no floor is on posts.
 */
export function stoodOnFeet(
  scene: GroundedScene,
  was: WallsStanding,
  { cells: told, level }: Partial<BuiltAnew>,
  placing: Pick<Builder, 'grid' | 'newId'>
): SceneThing[] {
  const { things = [] } = scene;
  const { grid } = placing;
  const { built, footings: after } = wallsStanding(scene, grid);
  const lines = wallLinesIn(built, grid);
  const before = was.footings;
  if (before.size < 1 && after.size < 1) return [...things];
  const isAnew = (cell: number) => !was.built.has(cell) || told?.has(cell) === true;
  // A door, thinner than its cell, was lifted from another ground than the wall that stands there now, or the wall than it.
  const isRemade = (cell: number) => was.built.has(cell) && was.built.get(cell)!.kind !== built.get(cell)?.kind;
  const footAt = (cell: number) => (after.get(cell) ?? ON_GROUND).foot;
  /** How much higher the foot of what is built on a cell is than it was made for. */
  const upAt = (cell: number): number => {
    const now = after.get(cell) ?? ON_GROUND;
    // Wall put where a door hung was made as tall as the wall beside it, and is to end level with that.
    if (isRemade(cell) && built.get(cell)!.kind === 'wall') {
      const tall = built.get(cell)!.thing.look.height;
      const near = besideCell(grid, cell).find(
        (one) => built.get(one)?.kind === 'wall' && !isRemade(one) && built.get(one)!.thing.look.height === tall
      );
      if (near !== undefined) return now.foot - footAt(near);
    }
    return now.foot - (isAnew(cell) ? (level ?? now.highest) : (before.get(cell) ?? ON_GROUND).foot);
  };
  const liftAt = (cell: number): number => {
    const now = after.get(cell) ?? ON_GROUND;
    const then = isAnew(cell) ? ON_GROUND : (before.get(cell) ?? ON_GROUND);
    return now.foot - now.lowest - (then.foot - then.lowest);
  };
  const liftedAt = (cell: number, lift: number): number => {
    const now = after.get(cell);
    return now && isRemade(cell) ? now.foot - now.lowest : lift + liftAt(cell);
  };
  let raisedUnder: ((thing: SceneThing) => number) | null = null;
  const raisedBy = (thing: SceneThing) => (raisedUnder ??= raisedUnderIn(scene))(thing);
  const stood = (thing: SceneThing, up: number, lift: number): SceneThing => {
    if (up === 0 && lift === thing.lift) return thing;
    return { ...thing, lift, look: { ...thing.look, height: Math.max(LEAST_WALL, thing.look.height - up) } };
  };
  return things.flatMap((thing) => {
    const kind = builtKindOf(thing);
    if (!kind) return [thing];
    const under = cellsUnderThing(thing, grid);
    if (under.length < 1) return [thing];
    if (kind !== 'wall') {
      const [cell] = under;
      if (!before.has(cell) && !after.has(cell)) return [thing];
      // Thinner than its cell, a door may lie over one of the floors there alone.
      const isRaised = kind === 'door' && after.has(cell);
      const lift = isRaised ? after.get(cell)!.foot - raisedBy(thing) : liftedAt(cell, thing.lift);
      return [stood(thing, upAt(cell), kind === 'door' && !after.has(cell) ? 0 : lift)];
    }
    // On hexes a wall that runs past the middle of its cell may leave so little of it on one side that the block is
    // told to stand on the floor of the other.
    if (isHexGrid(grid.type) && meetingIn(under[0], lines, grid).meet) {
      const [cell] = under;
      if (!before.has(cell) && !after.has(cell)) return [thing];
      return [stood(thing, upAt(cell), after.has(cell) ? after.get(cell)!.foot - raisedBy(thing) : 0)];
    }
    const byChange = new Map<string, { readonly up: number; readonly lift: number; readonly cells: number[] }>();
    for (const cell of under) {
      const [up, lift] = [upAt(cell), liftedAt(cell, thing.lift)];
      const held = byChange.get(`${up}|${lift}`) ?? { up, lift, cells: [] };
      byChange.set(`${up}|${lift}`, held);
      held.cells.push(cell);
    }
    const parts = [...byChange.values()];
    if (parts.length === 1) return [stood(thing, parts[0].up, parts[0].lift)];
    return parts.flatMap(({ up, lift, cells }) =>
      wallsOver(cells, thing.look, placing).map((part) => stood({ ...part, ...keptOf(thing) }, up, lift))
    );
  });
}

/**
 * What closes one room of a house with mats off from another: sliding panels where their floors lie as high, paper
 * doors where one is stepped up onto from a room of earth.
 */
export type Partition = Extract<WallLook, 'panel' | 'window'>;

/**
 * The things of a map with what slides between two rooms in place of the plaster between those that have come to lie side
 * by side, and of the windows that looked out there until then: panels, or paper doors up from a room of earth, the one
 * for the other as one of the two is laid anew; and plaster again where one is gone. The doors there go along. What is
 * held in place, and what else a hand made of such a wall since, stays as it is.
 */
export function partitionedBetween(
  things: readonly SceneThing[],
  before: ReadonlyMap<number, Partition>,
  after: ReadonlyMap<number, Partition>,
  builder: Builder
): SceneThing[] {
  const changed = new Set([...before.keys(), ...after.keys()].filter((cell) => before.get(cell) !== after.get(cell)));
  if (changed.size < 1) return [...things];
  const dressAt = (cell: number, worn: WallLook | ''): WallLook | '' => {
    if (!changed.has(cell)) return worn;
    const was = before.get(cell);
    const isAsLeft = was === undefined ? worn === '' || worn === 'window' : worn === was;
    return isAsLeft ? (after.get(cell) ?? '') : worn;
  };
  const dressed = things.flatMap((thing) => {
    if (thing.pinned || builtKindOf(thing) !== 'wall' || !mayWear(bundledNameOf(thing.look.model), 'panel'))
      return [thing];
    const worn = wallLookOf(thing.look.wallLook);
    const byDress = new Map<WallLook | '', number[]>();
    for (const cell of cellsUnderThing(thing, builder.grid)) {
      const dress = dressAt(cell, worn);
      byDress.set(dress, [...(byDress.get(dress) ?? []), cell]);
    }
    if (byDress.size === 1 && byDress.has(worn)) return [thing];
    return [...byDress].flatMap(([dress, cells]) => {
      const look = { ...wallDressed(thing.look, dress), name: builder.nameOf(dress || 'wall') };
      return wallsOver(cells, look, builder).map((part) => ({ ...part, ...keptOf(thing) }));
    });
  });
  return doorsAsWallsHave(dressed, changed, builder);
}

/**
 * The cells of wall between two rooms where one has its floor on posts, or that are on a storey, and what closes the two
 * off from one another there.
 */
export function partitionsOf(scene: RoomedScene, grid: CellGrid, isStorey: boolean): Map<number, Partition> {
  const built = builtOnScene(scene, grid);
  const between = new Map<number, Partition>();
  for (const [cell, floors] of floorsUnderWalls(scene, grid)) {
    const sides = floors.filter(({ looksTo }) => looksTo !== 'within');
    if (sides.length < 1 || !sides.every(({ looksTo }) => looksTo === 'room')) continue;
    // A wall that stops within one room has that room on every side of it.
    if (cellsBySide(grid, cell).filter((near) => near >= 0 && built.has(near)).length < 2) continue;
    const rises = sides.map(({ rise }) => rise);
    const [lowest, highest] = [Math.min(...rises), Math.max(...rises)];
    if (lowest === highest && (isStorey || highest > 0)) between.set(cell, 'panel');
    else if (lowest === 0 && highest > 0) between.set(cell, 'window');
  }
  return between;
}
