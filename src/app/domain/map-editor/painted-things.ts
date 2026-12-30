import type { MapScene } from '@axe/domain/map-editor/scene';
import { newId } from '@axe/domain/map-editor/scene';
import { thingsOfBlocks } from '@axe/domain/map-editor/scene-things';
import { planFunctionPaint } from '@axe/domain/map-editor/table-apply';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { blankTableSnapshot } from '@axe/domain/tabletop/table-snapshot';

/**
 * A map with the walls and the 3D objects painted on it, as a map saved before things were set down one by one
 * has them, made into things: each where the painting would have laid it and looking as it would, to be picked,
 * moved and changed by itself. A map with none painted is answered as it is.
 */
export function paintedAsThings(scene: MapScene): MapScene {
  const isStood = (layer: MapScene['layers'][number]) =>
    layer.kind === 'function' && (layer.role === 'terrain' || layer.role === 'object');
  if (!scene.layers.some(isStood)) return scene;
  const { things = [], laid: _laid, ...painted } = scene;
  const grid = cellGridOf(scene.cols, scene.rows, scene.cellPx, scene.gridType);
  const plan = planFunctionPaint(painted, blankTableSnapshot(scene));
  const made = thingsOfBlocks(plan?.terrain.add ?? [], grid, newId).things.map((thing) =>
    thing.look.paintedObject ? { ...thing, look: { ...thing.look, paintedObject: false } } : thing
  );
  return { ...scene, layers: scene.layers.filter((layer) => !isStood(layer)), things: [...things, ...made] };
}
