import { type Builder, thingsOnBoard } from '@axe/domain/map-editor/room-making';
import type { MapScene } from '@axe/domain/map-editor/scene';
import { resizeScene } from '@axe/domain/map-editor/scene-ops';
import { gridOfScene } from '@axe/domain/map-editor/storeys';

/**
 * Makes a map, or a storey of one, as large as told, with all that is past the edge of it gone: what is painted there and
 * what stands there alike, which would else be put out on the table where nobody sees it on the map.
 */
export function resizeStorey(scene: MapScene, cols: number, rows: number, newId: Builder['newId']): void {
  const before = gridOfScene(scene);
  resizeScene(scene, cols, rows);
  if (scene.things) scene.things = thingsOnBoard(scene.things, before, { grid: gridOfScene(scene), newId });
}
