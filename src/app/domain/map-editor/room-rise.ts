import { type Builder, keptOf, wallsOver } from '@axe/domain/map-editor/room-making';
import type { RoomStyle } from '@axe/domain/map-editor/room-styles';
import { aroundCell, type BuiltCells, builtKindOf, cellsUnderThing } from '@axe/domain/map-editor/rooms';
import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import type { DungeonRoomRoleValue } from '@axe/domain/tabletop/dungeon/dungeon-layout';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';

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
 * The things of a map with what is built on cells whose floor has gone up by so much standing that much less tall over
 * it, or taller where it has gone down, for the tops of the walls to run on level as they did.
 */
export function toppedAsBefore(
  things: readonly SceneThing[],
  by: ReadonlyMap<number, number>,
  builder: Pick<Builder, 'grid' | 'newId'>
): SceneThing[] {
  if (![...by.values()].some((change) => change !== 0)) return [...things];
  const cutBy = (look: SceneThing['look'], change: number) => ({
    ...look,
    height: Math.max(LEAST_WALL, look.height - change),
  });
  return things.flatMap((thing) => {
    const kind = builtKindOf(thing);
    if (!kind) return [thing];
    const byChange = new Map<number, number[]>();
    for (const cell of cellsUnderThing(thing, builder.grid)) {
      const change = by.get(cell) ?? 0;
      byChange.set(change, [...(byChange.get(change) ?? []), cell]);
    }
    const [[first] = [0]] = byChange;
    if (byChange.size <= 1 || kind !== 'wall')
      return [first === 0 ? thing : { ...thing, look: cutBy(thing.look, first) }];
    return [...byChange].flatMap(([change, cells]) =>
      wallsOver(cells, cutBy(thing.look, change), builder).map((part) => ({ ...part, ...keptOf(thing) }))
    );
  });
}
