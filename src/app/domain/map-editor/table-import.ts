import { DEFAULT_FUNCTION_SPEC, FunctionSpec, lookKey, MapFunctionRole } from '@axe/domain/map-editor/function-layer';
import { reliefLayerOf } from '@axe/domain/map-editor/relief';
import {
  createScene,
  FunctionLayer,
  ImageLayer,
  MapScene,
  newId,
  sceneHeightPx,
  sceneWidthPx,
} from '@axe/domain/map-editor/scene';
import { thingsOfBlocks } from '@axe/domain/map-editor/scene-things';
import { storeysOffTable } from '@axe/domain/map-editor/storey-things';
import { CellRect, rectCells } from '@axe/domain/tabletop/cell-rectangles';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { TableSnapshot } from '@axe/domain/tabletop/table-snapshot';

export type { TableSnapshot };

export const IMPORTED_FLOOR_LAYER_NAME = 'floor';

function functionLayer(
  role: MapFunctionRole,
  name: string,
  cells: readonly string[],
  spec: FunctionSpec = DEFAULT_FUNCTION_SPEC
): FunctionLayer {
  const held: Record<string, true> = {};
  for (const key of cells) held[key] = true;
  return {
    id: newId(),
    kind: 'function',
    name,
    visible: true,
    locked: false,
    opacity: 1,
    role,
    cells: held,
    spec: { ...spec },
  };
}

/**
 * The blocks gathered into one layer per look.
 *
 * Two walls of different stone are two layers. Poured into one they would come back out
 * wearing whichever look happened to be read first, and half the table would change its
 * face the next time the painting was laid.
 */
function layersByLook<T extends CellRect & { spec: unknown }>(
  blocks: readonly T[],
  role: MapFunctionRole,
  name: string,
  specOf: (block: T) => FunctionSpec
): FunctionLayer[] {
  const grouped = new Map<string, { spec: FunctionSpec; cells: string[] }>();
  for (const block of blocks) {
    const key = lookKey(block.spec);
    const held = grouped.get(key) ?? { spec: specOf(block), cells: [] };
    held.cells.push(...rectCells(block));
    grouped.set(key, held);
  }
  return [...grouped.values()].map((held, index) =>
    functionLayer(role, grouped.size > 1 ? `${name} ${index + 1}` : name, held.cells, held.spec)
  );
}

/**
 * The scene a table comes into the editor as.
 *
 * The floor arrives as a picture rather than as the shapes that made it: it was baked into
 * one the moment it was laid on the table, and there is nothing to take back apart. It is
 * locked, so that painting over the map cannot drag the map itself about.
 *
 * What stands on the table comes in as things, one for each block however it got there, each known as
 * the block it is: laid again, one nobody touched is left be, and one that was changed is changed where
 * it stands. What is painted on the ground, which is only cells however it was laid, comes in as cells.
 */
export function sceneFromTable(table: TableSnapshot): MapScene {
  const scene = createScene(
    Math.max(1, Math.floor(table.cols)),
    Math.max(1, Math.floor(table.rows)),
    Math.max(1, Math.floor(table.cellPx)),
    table.gridType
  );

  // A picture is placed by its middle rather than its corner, so a floor put at the origin
  // would hang off the top left with only a quarter of it over the map.
  const width = sceneWidthPx(scene);
  const height = sceneHeightPx(scene);

  const layers: MapScene['layers'] = [];
  if (table.floorImageIdentifier.length > 0) {
    const floor: ImageLayer = {
      id: newId(),
      kind: 'image',
      name: IMPORTED_FLOOR_LAYER_NAME,
      visible: true,
      locked: true,
      opacity: 1,
      items: [
        {
          id: newId(),
          imageIdentifier: table.floorImageIdentifier,
          x: width / 2,
          y: height / 2,
          w: width,
          h: height,
          rotation: 0,
          opacity: 1,
        },
      ],
    };
    layers.push(floor);
  }

  const relief = reliefLayerOf(newId(), table.groundChunks ?? []);
  if (relief) layers.push(relief);
  layers.push(
    ...layersByLook(table.maskBlocks, 'mask', 'mask', (block) => ({ ...DEFAULT_FUNCTION_SPEC, mask: block.spec }))
  );
  layers.push(
    ...layersByLook(table.triggerBlocks, 'trigger', 'event', (block) => ({
      ...DEFAULT_FUNCTION_SPEC,
      trigger: block.spec,
    }))
  );
  layers.push(
    ...layersByLook(table.moveCostBlocks, 'moveCost', 'move cost', (block) => ({
      ...DEFAULT_FUNCTION_SPEC,
      moveCost: block.spec,
    }))
  );
  layers.push(
    ...layersByLook(table.ambienceBlocks, 'ambience', 'look', (block) => ({
      ...DEFAULT_FUNCTION_SPEC,
      ambience: block.spec,
    }))
  );
  if (table.blockedCells.length > 0) {
    layers.push(
      functionLayer('moveCost', 'no entry', table.blockedCells, {
        ...DEFAULT_FUNCTION_SPEC,
        moveCost: { ...DEFAULT_FUNCTION_SPEC.moveCost, blocks: true },
      })
    );
  }

  const grid = cellGridOf(scene.cols, scene.rows, table.cellPx, scene.gridType);
  const standing = thingsOfBlocks(table.terrainBlocks, grid, newId);
  return storeysOffTable({ ...scene, layers, ...(standing.things.length > 0 ? standing : {}) });
}
