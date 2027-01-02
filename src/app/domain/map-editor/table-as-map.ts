import { cellUnder } from '@axe/domain/map-editor/doors';
import { type Builder, doorHungIn } from '@axe/domain/map-editor/room-making';
import { builtOn } from '@axe/domain/map-editor/rooms';
import { createScene, type MapScene } from '@axe/domain/map-editor/scene';
import { type LaidThings, type SceneThing, thingsOfBlocks } from '@axe/domain/map-editor/scene-things';
import { storeysOffTable, thingsOfStoreys } from '@axe/domain/map-editor/storey-things';
import { cellsFilledBy, isWall, isWallDoor, type ThingInHand } from '@axe/domain/map-editor/thing-catalogue';
import type { MapSpot } from '@axe/domain/map-editor/thing-hands';
import { standOf } from '@axe/domain/map-editor/thing-stand';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import type { TableSnapshot } from '@axe/domain/tabletop/table-snapshot';

/*
 * The table itself worked on as a map, for things to be set down straight onto it: what stands there storey by storey,
 * and nothing of what its floor is painted with.
 */

/** A table as such a map, over the ground it has. */
export function mapOfTable(table: TableSnapshot, ground: GroundSurface, newId: () => string): MapScene {
  const { cols, rows, cellPx, gridType, terrainBlocks } = table;
  const standing = thingsOfBlocks(terrainBlocks, cellGridOf(cols, rows, cellPx, gridType), newId);
  return storeysOffTable({ ...createScene(cols, rows, cellPx, gridType), ...standing }, ground);
}

/**
 * What stands on such a map as the table holds it, and which of its blocks the map answers for. The floors of storeys are
 * the table's own: nothing is laid in them here, and none of them is taken for gone.
 */
export function standingOnMap(scene: MapScene, ground: GroundSurface): { things: SceneThing[]; laid: LaidThings } {
  const laid = Object.fromEntries(Object.entries(scene.laid ?? {}).filter(([, { as }]) => !as.slab));
  return { things: thingsOfStoreys(scene, ground), laid };
}

/** The things of a map, or of a storey of one, with another set down where it would come to stand let go at a point: a door in the wall there. */
export function withSetDown(
  things: readonly SceneThing[],
  thing: ThingInHand,
  at: MapSpot,
  { grid, newId }: Pick<Builder, 'grid' | 'newId'>
): SceneThing[] {
  const cell = cellUnder(at, grid);
  const isHung = isWallDoor(thing) && builtOn(things, grid).has(cell);
  const hung = isHung ? doorHungIn(things, cell, thing, { grid, newId }) : null;
  const walls = new Set(things.filter(isWall).flatMap(cellsFilledBy));
  return hung ?? [...things, { ...thing, ...standOf(thing, at, grid, walls, false), id: newId() }];
}
