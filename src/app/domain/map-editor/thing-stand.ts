import type { SceneThing } from '@axe/domain/map-editor/scene-things';
import { hasBack } from '@axe/domain/map-editor/thing-catalogue';
import {
  againstWall,
  type MapSpot,
  settled,
  type ThingShape,
  type ThingStand,
} from '@axe/domain/map-editor/thing-hands';
import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';

/**
 * Where a thing let go at a point comes to stand: with its back to a wall beside it for one that has a back, and
 * otherwise brought to the cells, unless it is let go `loose`. `walls` are the cells walls stand on, as `col,row`.
 */
export function standOf(
  thing: ThingShape & Pick<SceneThing, 'look'>,
  at: MapSpot,
  grid: CellGrid,
  walls: ReadonlySet<string>,
  loose: boolean
): ThingStand {
  const wall = !loose && hasBack(thing) ? againstWall(thing, at, grid, (col, row) => walls.has(`${col},${row}`)) : null;
  return wall ?? settled(thing, at, grid, loose);
}
