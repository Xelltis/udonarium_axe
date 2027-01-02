import { DEFAULT_AMBIENCE_DENSITY } from '@axe/domain/effect/ambience/ambience-kind';
import { objectBlocksOf } from '@axe/domain/map-editor/object-placements';
import { groundChangeOf, sceneReliefChunks, sceneSpeaksForRelief } from '@axe/domain/map-editor/relief';
import { FunctionLayer, MapScene } from '@axe/domain/map-editor/scene';
import { isAsLaid, planThings, ThingsPlan } from '@axe/domain/map-editor/scene-things';
import { triggersOver } from '@axe/domain/map-editor/storeys';
import { parseCellKey } from '@axe/domain/tabletop/cell-key';
import { CellRect, largestRectangles } from '@axe/domain/tabletop/cell-rectangles';
import { cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import {
  AmbienceBlock,
  ambienceLaid,
  BlockChange,
  blockChange,
  DEFAULT_FUNCTION_SPEC,
  FunctionPaintPlan,
  MapFunctionRole,
  MaskBlock,
  MoveCostBlock,
  TerrainBlock,
  TriggerBlock,
  waterDepthOf,
  waterDirtOf,
  waterFlowDirectionOf,
  waterFlowSpeedOf,
  waterIceOf,
  waterLeavesOf,
  waterTurbidityOf,
} from '@axe/domain/tabletop/function-paint';
import { hazardExtraCostOf, hazardPresetOf } from '@axe/domain/tabletop/hazard-presets';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { TableSnapshot } from '@axe/domain/tabletop/table-snapshot';
import {
  DEFAULT_DIRT,
  DEFAULT_ICE,
  DEFAULT_LEAVES,
  DEFAULT_SURFACE_CELLS,
  DEFAULT_TURBIDITY,
} from '@axe/domain/tabletop/water/water-surface';

export type { BlockChange, FunctionPaintPlan };

/** What laying a scene on a table comes to, with which of its things each block is for. */
export interface ScenePlan extends FunctionPaintPlan {
  things?: ThingsPlan;
}

/**
 * The cells one role holds across the whole scene.
 *
 * A layer that has been hidden counts all the same. Hiding is a way of getting a look at
 * what is underneath, and a table losing its walls because somebody closed an eye on them
 * would be a poor trade for that.
 */
export function cellsForRole(scene: MapScene, role: MapFunctionRole): string[] {
  const held = new Set<string>();
  for (const layer of scene.layers) {
    if (layer.kind !== 'function') continue;
    if ((layer as FunctionLayer).role !== role) continue;
    for (const key of Object.keys((layer as FunctionLayer).cells)) held.add(key);
  }
  return [...held];
}

/**
 * The cells of a layer, gathered into as few blocks as will stand for them.
 *
 * On squares a run of cells is a rectangle and one block stands for a dozen. A terrain on a
 * hex board is drawn as a flower of `min(width, depth)` cells across, so a block standing for
 * a run of five would paint one and leave four bare: there, every cell is its own block.
 */
function blockRectsOf(cells: readonly string[], hex: boolean): CellRect[] {
  if (!hex) return largestRectangles(cells);
  const rects: CellRect[] = [];
  for (const key of cells) {
    const cell = parseCellKey(key);
    if (cell) rects.push({ col: cell.col, row: cell.row, width: 1, height: 1 });
  }
  return rects;
}

/**
 * The blocks a role's painting comes to, layer by layer.
 *
 * Each layer is cut on its own and keeps the look it carries, so two walls of different
 * stone stay two walls of different stone rather than collapsing into whichever came first.
 *
 * Layers are walked from the bottom up, and a cell already built on carries the next layer
 * that high: paint a wall over a wall and it becomes a second storey rather than the two
 * standing inside one another. Cells of a layer that start at different heights are cut
 * apart, since one block can only begin at one height.
 */
function terrainBlocksOf(scene: MapScene, cellPx: number, hex: boolean): TerrainBlock[] {
  const blocks: TerrainBlock[] = [];
  const standing = new Map<string, number>();
  for (const layer of functionLayersOf(scene, 'terrain')) {
    const spec = layer.spec.terrain;
    const cells = Object.keys(layer.cells);
    const byLevel = new Map<number, string[]>();
    for (const key of cells) {
      const level = standing.get(key) ?? 0;
      const group = byLevel.get(level);
      if (group) group.push(key);
      else byLevel.set(level, [key]);
    }
    for (const level of [...byLevel.keys()].sort((a, b) => a - b)) {
      const raised = level === 0 ? spec : { ...spec, altitude: spec.altitude + level * cellPx };
      for (const rect of blockRectsOf(byLevel.get(level) ?? [], hex)) {
        blocks.push({ ...rect, spec: raised });
      }
    }
    const tall = Math.max(0, Math.round(spec.height));
    for (const key of cells) standing.set(key, (standing.get(key) ?? 0) + tall);
  }
  return blocks;
}

/**
 * The blocks the 3D objects painted come to: each layer's model set out over its cells as its brush
 * says, known by the identifier the room holds the model under, which `modelOf` turns a bundled
 * model's name into. A layer whose model the room does not hold lays nothing.
 */
function paintedObjectBlocksOf(scene: MapScene, cellPx: number, modelOf: (model: string) => string): TerrainBlock[] {
  const grid = cellGridOf(scene.cols, scene.rows, cellPx, scene.gridType);
  const blocks: TerrainBlock[] = [];
  for (const layer of functionLayersOf(scene, 'object')) {
    const spec = layer.spec.object;
    blocks.push(...objectBlocksOf(Object.keys(layer.cells), spec, grid, modelOf(spec.model)));
  }
  return blocks;
}

/**
 * The models the 3D objects of a scene are painted as, and those of the things set down on it that are
 * not on the table as they are now, each named once, for the room to hold before they are laid.
 */
export function objectModelsOf(scene: MapScene): string[] {
  const painted = functionLayersOf(scene, 'object').map((layer) => layer.spec.object.model);
  const setDown = (scene.things ?? []).filter((thing) => !isAsLaid(thing, scene.laid));
  return [...new Set([...painted, ...setDown.map((thing) => thing.look.model)])].filter((model) => model.length > 0);
}

/** Whether a block read off the table was laid by the brush for 3D objects. */
function laidAsObject(block: TerrainBlock): boolean {
  return block.spec.paintedObject;
}

/**
 * The walls and the 3D objects laid on the table, and what they take the place of: every block on
 * it where the scene paints walls, and only those the brush for objects laid where it paints objects
 * alone, so that setting trees out over a table leaves its walls, and the trees and towers a field or
 * a fort was generated with, standing. The blocks that are things set down one by one are no part of it.
 */
function terrainChangeOf(
  scene: MapScene,
  table: TableSnapshot,
  hex: boolean,
  modelOf: (model: string) => string,
  things: ThingsPlan | undefined
): BlockChange<TerrainBlock> {
  const walls = sceneSpeaksFor(scene, 'terrain');
  const objects = sceneSpeaksFor(scene, 'object');
  if (!walls && !objects) return { add: [], remove: [] };
  const wanted = [
    ...(walls ? terrainBlocksOf(scene, table.cellPx, hex) : []),
    ...(objects ? paintedObjectBlocksOf(scene, table.cellPx, modelOf) : []),
  ];
  const setDown = new Set([
    ...Object.values(scene.laid ?? {}).map(({ identifier }) => identifier),
    ...(things?.found ?? []).map(({ identifier }) => identifier),
  ]);
  const held = table.terrainBlocks.filter(({ identifier }) => !identifier || !setDown.has(identifier));
  return blockChange(wanted, walls ? held : held.filter(laidAsObject));
}

function maskBlocksOf(scene: MapScene, hex: boolean): MaskBlock[] {
  const blocks: MaskBlock[] = [];
  for (const layer of functionLayersOf(scene, 'mask')) {
    for (const rect of blockRectsOf(Object.keys(layer.cells), hex)) {
      blocks.push({ ...rect, spec: layer.spec.mask });
    }
  }
  return blocks;
}

function triggerBlocksOf(scene: MapScene, hex: boolean): TriggerBlock[] {
  const blocks: TriggerBlock[] = [];
  for (const layer of [...functionLayersOf(scene, 'trigger'), ...triggersOver(scene)]) {
    for (const rect of blockRectsOf(Object.keys(layer.cells), hex)) {
      blocks.push({ ...rect, spec: layer.spec.trigger });
    }
  }
  return blocks;
}

function moveCostBlocksOf(scene: MapScene, hex: boolean): MoveCostBlock[] {
  const blocks: MoveCostBlock[] = [];
  for (const layer of functionLayersOf(scene, 'moveCost')) {
    if (layer.spec.moveCost.blocks) continue;
    for (const rect of blockRectsOf(Object.keys(layer.cells), hex)) {
      blocks.push({ ...rect, spec: layer.spec.moveCost });
    }
  }
  return blocks;
}

/**
 * What the dangerous-ground brush comes to, sorted into the three things it lays.
 *
 * One stroke is a look, a going and a thing that happens, and the table carries the three
 * apart. The sorting is done here so that everything downstream sees the same three kinds of
 * block it always saw, whether a master laid them one at a time or all at once.
 */
function hazardBlocksOf(
  scene: MapScene,
  hex: boolean
): { ambience: AmbienceBlock[]; moveCost: MoveCostBlock[]; trigger: TriggerBlock[] } {
  const ambience: AmbienceBlock[] = [];
  const moveCost: MoveCostBlock[] = [];
  const trigger: TriggerBlock[] = [];
  for (const layer of functionLayersOf(scene, 'hazard')) {
    const spec = layer.spec.hazard;
    const preset = hazardPresetOf(spec.kind);
    const taken = spec.element.trim();
    const extraCost = hazardExtraCostOf(spec.kind, spec.extraCost);
    const water = preset.ambience === 'water';
    const surfaceHeight = water ? waterDepthOf(spec.depth) : DEFAULT_SURFACE_CELLS;
    const turbidity = water ? waterTurbidityOf(spec.turbidity) : DEFAULT_TURBIDITY;
    const dirt = water ? waterDirtOf(spec.dirt) : DEFAULT_DIRT;
    const leaves = water ? waterLeavesOf(spec.leaves) : DEFAULT_LEAVES;
    const flowSpeed = water ? waterFlowSpeedOf(spec.flowSpeed) : 0;
    const flowDirection = water ? waterFlowDirectionOf(spec.flowDirection) : 0;
    const ice = water ? waterIceOf(spec.ice) : DEFAULT_ICE;
    const color = water ? (spec.color ?? '').trim() : '';
    for (const rect of blockRectsOf(Object.keys(layer.cells), hex)) {
      ambience.push({
        ...rect,
        spec: {
          kind: preset.ambience,
          color,
          density: DEFAULT_AMBIENCE_DENSITY,
          blocksSight: preset.blocksSight,
          surfaceHeight,
          turbidity,
          dirt,
          leaves,
          flowSpeed,
          flowDirection,
          ice,
        },
      });
      // Dangerous ground is dear to cross rather than shut: what nobody gets through at all is
      // the movement brush's own far end, painted over the same cells where a table wants both.
      if (extraCost > 0) {
        moveCost.push({
          ...rect,
          spec: { blocks: false, halves: false, extraCost, color: preset.color },
        });
      }
      // Ground that takes nothing and leaves no mark needs nothing to happen on it: laying a
      // trap that does nothing would put an object on the table for every cell of a fog bank.
      if ((taken.length > 0 && preset.amount.length > 0) || preset.ailment.length > 0) {
        trigger.push({
          ...rect,
          spec: {
            ...DEFAULT_FUNCTION_SPEC.trigger,
            name: layer.name,
            moment: preset.moment,
            open: true,
            color: preset.color,
            element: preset.amount.length > 0 ? taken : '',
            amount: preset.amount.length > 0 ? preset.amount : '',
            ailment: preset.ailment,
          },
        });
      }
    }
  }
  return { ambience, moveCost, trigger };
}

/** The water and the looks painted over the ground, each layer of them its own. */
function paintedLooksOf(scene: MapScene, hex: boolean): AmbienceBlock[] {
  return functionLayersOf(scene, 'ambience').flatMap((layer) => {
    const spec = ambienceLaid(layer.spec.ambience);
    // Water is told by the cell; every other look is one thing over all of its rectangle, on hexes as well.
    const rects = blockRectsOf(Object.keys(layer.cells), hex && spec.kind === 'water');
    return rects.map((rect) => ({ ...rect, spec }));
  });
}

/** All that lies over the ground of a scene, as water and dangerous ground do: what was painted as a look, and what danger looks like. */
export function sceneAmbienceBlocks(scene: MapScene): AmbienceBlock[] {
  const hex = isHexGrid(scene.gridType);
  return [...paintedLooksOf(scene, hex), ...hazardBlocksOf(scene, hex).ambience];
}

/** Whether a scene answers for what lies nameless over the ground of the table. */
export function sceneSpeaksForLooks(scene: MapScene): boolean {
  return sceneSpeaksFor(scene, 'ambience') || sceneSpeaksFor(scene, 'hazard');
}

/**
 * The cells the one brush shuts outright, as against the ones it merely puts a price on.
 *
 * The table carries the two differently — a map of shut cells, and a block apiece for the rest —
 * so what was painted with one brush is sorted back into two here and nowhere else.
 */
function blockedCellsOf(scene: MapScene): string[] {
  const held = new Set<string>();
  for (const layer of functionLayersOf(scene, 'moveCost')) {
    if (!layer.spec.moveCost.blocks) continue;
    for (const key of Object.keys(layer.cells)) held.add(key);
  }
  return [...held];
}

/**
 * Whether the scene says anything at all about what the table's cells do.
 *
 * A plan built from a scene holding none of these is a plan to take away everything the table
 * has, which is the right answer for somebody who deleted their layers and the wrong one for
 * somebody who only ever drew a floor.
 */
export function sceneCarriesFunctions(scene: MapScene, role?: MapFunctionRole): boolean {
  if (triggersOver(scene).length > 0 && (role === undefined || role === 'trigger')) return true;
  return scene.layers.some(
    (layer) =>
      (layer.kind === 'function' && (role === undefined || (layer as FunctionLayer).role === role)) ||
      (layer.kind === 'relief' && role === undefined)
  );
}

/**
 * Whether the scene has anything to say about a role, layer or no layer.
 *
 * A layer that has been deleted still speaks: the scene wrote the role down while the layer was
 * there, so a table asked to take the painting again hears "none of that" rather than silence.
 * Without it, rubbing a layer out would leave every wall and trap it had laid standing, and the
 * only way to clear them would be to keep an empty layer about for ever.
 */
export function sceneSpeaksFor(scene: MapScene, role?: MapFunctionRole): boolean {
  if (sceneCarriesFunctions(scene, role)) return true;
  const upper = (scene.upper ?? []).some(({ paintedRoles = [] }) => paintedRoles.includes('trigger'));
  const spoken = [...(scene.paintedRoles ?? []), ...(upper ? (['trigger'] as const) : [])];
  if (role !== undefined) return spoken.includes(role);
  return spoken.length > 0 || sceneSpeaksForRelief(scene) || sceneSpeaksForThings(scene);
}

/** Whether the scene has things set down on it, or answers for any on the table. */
function sceneSpeaksForThings(scene: MapScene): boolean {
  return (scene.things?.length ?? 0) > 0 || Object.keys(scene.laid ?? {}).length > 0;
}

function functionLayersOf(scene: MapScene, role: MapFunctionRole): FunctionLayer[] {
  return scene.layers.filter(
    (layer): layer is FunctionLayer => layer.kind === 'function' && (layer as FunctionLayer).role === role
  );
}

/**
 * What laying the painted cells on the table would come to.
 *
 * Nothing is touched here: the answer is a list of what to add and what to take away, so
 * what the editor would do to a table can be read without a table to do it to.
 *
 * A scene on a different grid answers with nothing rather than guessing where its cells
 * would land. The cells were painted against one grid, and there is no honest way to hang
 * them on another. The 3D objects are laid as the models `modelOf` says the room holds them
 * under; left out, a model is taken to be held under its own name.
 */
export function planFunctionPaint(
  scene: MapScene,
  table: TableSnapshot,
  modelOf: (model: string) => string = (model) => model
): ScenePlan | null {
  if (scene.cols !== table.cols || scene.rows !== table.rows || scene.gridType !== table.gridType) return null;
  const hex = isHexGrid(table.gridType);
  // Dangerous ground is laid as three ordinary things, so it is taken apart before anything
  // downstream is asked to work out what changed.
  const hazard = hazardBlocksOf(scene, hex);
  const laysHazards = sceneSpeaksFor(scene, 'hazard');
  const grid = cellGridOf(table.cols, table.rows, table.cellPx, table.gridType);
  const things = sceneSpeaksForThings(scene)
    ? planThings(scene.things ?? [], scene.laid ?? {}, table.terrainBlocks, grid, modelOf)
    : undefined;

  // A role the scene has never had a layer for is a role it has said nothing about, and saying
  // nothing is not the same as saying none: a scene that only ever had walls painted on it must
  // not take the table's masks away with them. Emptying a layer speaks, and so does deleting
  // one, since the scene wrote the role down while the layer was still there.
  return {
    blocked: sceneSpeaksFor(scene, 'moveCost') ? blockedCellsOf(scene) : [...table.blockedCells],
    moveCost:
      sceneSpeaksFor(scene, 'moveCost') || laysHazards
        ? blockChange([...moveCostBlocksOf(scene, hex), ...hazard.moveCost], table.moveCostBlocks)
        : { add: [], remove: [] },
    ambience: sceneSpeaksForLooks(scene)
      ? blockChange([...paintedLooksOf(scene, hex), ...hazard.ambience], table.ambienceBlocks)
      : { add: [], remove: [] },
    terrain: terrainChangeOf(scene, table, hex, modelOf, things),
    mask: sceneSpeaksFor(scene, 'mask')
      ? blockChange(maskBlocksOf(scene, hex), table.maskBlocks)
      : { add: [], remove: [] },
    trigger:
      sceneSpeaksFor(scene, 'trigger') || laysHazards
        ? blockChange([...triggerBlocksOf(scene, hex), ...hazard.trigger], table.triggerBlocks)
        : { add: [], remove: [] },
    ground: sceneSpeaksForRelief(scene) ? groundChangeOf(sceneReliefChunks(scene), table.groundChunks ?? []) : [],
    ...(things ? { things } : {}),
  };
}
