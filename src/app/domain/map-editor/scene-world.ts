import { sameList } from '@axe/core/util/same-list';
import { sceneReliefChunks } from '@axe/domain/map-editor/relief';
import type { MapScene } from '@axe/domain/map-editor/scene';
import { blockOfThing, type SceneThing } from '@axe/domain/map-editor/scene-things';
import { planFunctionPaint } from '@axe/domain/map-editor/table-apply';
import { type DrawnBlock, drawnBlockOf } from '@axe/domain/tabletop/drawn-block';
import { type CellGrid, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import { groundLiftOfBlock, type GroundSurface, groundSurfaceOf } from '@axe/domain/tabletop/ground/ground-surface';
import { pieceModelOf } from '@axe/domain/tabletop/piece-model';
import { TERRAIN_IMAGE_SLOTS } from '@axe/domain/tabletop/terrain-image-slots';
import { blockFacesOf, isFlatBlock } from '@axe/domain/tabletop/world/block-faces';
import {
  blockModelsOf,
  gapLookOf,
  joinableBlocksOf,
  type ModelledBlock,
} from '@axe/domain/tabletop/world/block-models';
import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import { boardOfSize, EMPTY_TABLE_WORLD, type TableWorld } from '@axe/domain/tabletop/world/table-world';

/** Where what a map is drawn with is read from; empty for what is not to hand yet. */
export interface SceneWorldSources {
  /** The picture of the floor the layers paint. */
  readonly floorUrl: string;
  pictureOf(identifier: string): string;
  /** A model by its name or by the identifier the room holds it under. */
  modelUrlOf(model: string): string;
  /** Whether the model read from a URL is made as a wall joined to those beside it. */
  isJoined(url: string): boolean;
}

/** How faint a thing held over the map is drawn, until it is set down. */
const HELD_OPACITY = 0.8;
/** What a block of a map is told by to what draws it, as a terrain of the table is by its kind. */
const BLOCK_KIND = 'terrain';

/** The blocks things were drawn as last, which one that has not changed is drawn as again on the same grid. */
const drawnBefore = new WeakMap<SceneThing, { readonly grid: string; readonly block: DrawnBlock | null }>();

function blockDrawn(thing: SceneThing, grid: CellGrid): DrawnBlock | null {
  const key = `${grid.cols}|${grid.rows}|${grid.sizePx}|${grid.type}`;
  const before = drawnBefore.get(thing);
  if (before?.grid === key) return before.block;
  const laid = blockOfThing(thing, grid);
  const block = laid && drawnBlockOf(laid, thing.id, grid);
  drawnBefore.set(thing, { grid: key, block });
  return block;
}

/** The blocks what is painted on a map comes to, its walls and the 3D objects its brush sets out, on a table of its own. */
function paintedBlocks(scene: MapScene, grid: CellGrid): DrawnBlock[] {
  if (!scene.layers.some((layer) => layer.kind === 'function')) return [];
  const { things: _things, laid: _laid, ...painted } = scene;
  const plan = planFunctionPaint(painted, {
    cols: grid.cols,
    rows: grid.rows,
    cellPx: grid.sizePx,
    gridType: grid.type,
    floorImageIdentifier: '',
    blockedCells: [],
    terrainBlocks: [],
    maskBlocks: [],
    triggerBlocks: [],
    moveCostBlocks: [],
    ambienceBlocks: [],
  });
  return (plan?.terrain.add ?? []).map((block, index) => drawnBlockOf(block, `painted-${index}`, grid));
}

/** The ground of a map, as its relief shapes it. */
export function sceneGroundOf(scene: Pick<MapScene, 'layers'>): GroundSurface {
  const kept = scene.layers.filter((layer) => layer.kind === 'relief');
  const shapedBy = kept.flatMap(({ id, chunks, paint = {}, treads = {} }) => [
    id,
    ...[chunks, paint, treads].flatMap((held) => ['', ...Object.entries(held).flat()]),
  ]);
  const before = groundsRead.find((one) => sameList(one.shapedBy, shapedBy));
  const read = before ?? { shapedBy, ground: groundSurfaceOf(sceneReliefChunks(scene)) };
  groundsRead = [read, ...groundsRead.filter((one) => one !== before)].slice(0, MOST_READ);
  return read.ground;
}

/** The grounds read last, each by all it was read from, for one that was not touched to be the very same again. */
let groundsRead: readonly { readonly shapedBy: readonly string[]; readonly ground: GroundSurface }[] = [];
const MOST_READ = 4;

/** How far each ground lifted what stands on it last, by the very thing or block, neither of which is ever changed. */
const liftsFound = new WeakMap<GroundSurface, WeakMap<object, number>>();

function liftKept(ground: GroundSurface, of: object, lift: () => number): number {
  if (ground.isFlat) return 0;
  const found = liftsFound.get(ground) ?? new WeakMap<object, number>();
  liftsFound.set(ground, found);
  const kept = found.get(of) ?? lift();
  found.set(of, kept);
  return kept;
}

/** How far the ground lifts a thing standing on it, in cells, by the same sum the block it is on the table is lifted by. */
export function groundLiftOfThing(thing: SceneThing, ground: GroundSurface): number {
  const { x, y, width, depth, turn } = thing;
  const location = { x: x - width / 2, y: y - depth / 2 };
  return liftKept(ground, thing, () => groundLiftOfBlock(ground, 1, { location, width, depth, rotate: turn }));
}

/**
 * A map as a table it was laid on would be drawn: its board wearing the floor painted for it over the
 * ground as it is shaped, and on it the things set down and what is painted to stand there, each by the
 * same sums the table's own blocks are drawn by. What is held to be set down is drawn faint where it
 * would come to stand.
 */
export function sceneWorldOf(
  scene: MapScene,
  held: SceneThing | null,
  ground: GroundSurface,
  sources: SceneWorldSources
): TableWorld {
  const grid = cellGridOf(scene.cols, scene.rows, scene.cellPx, scene.gridType);
  const standing = (scene.things ?? []).flatMap((thing) => blockDrawn(thing, grid) ?? []);
  const blocks = [...standing, ...paintedBlocks(scene, grid)];
  const faces: DrawnBlock[] = [];
  const modelled: ModelledBlock[] = [];
  const sort = (terrain: DrawnBlock) => {
    const model = pieceModelOf(terrain);
    const url = model ? sources.modelUrlOf(model.identifier) : '';
    if (model && url) modelled.push({ terrain, model, url });
    // A model still to come is not stood in for by a block of glass, which would flash up in its place.
    else if (!model) faces.push(terrain);
  };
  blocks.forEach(sort);
  const drawn = facesDrawn(faces, grid, ground, sources);
  const isJoined = (url: string) => sources.isJoined(url);
  const walls = modelled.filter(({ url }) => isJoined(url)).map(({ terrain }) => terrain);
  // A wall runs up to a door however the door is drawn: by its faces, as a model of its own, or as one still to come.
  const known = new Set(walls);
  const doors = blocks.filter((block) => !known.has(block) && gapLookOf(block) === 'door');
  const joined = walls.length > 0 ? { grid, blocks: joinableBlocksOf([...walls, ...doors], grid) } : null;
  const models = blockModelsOf(modelled, joined, grid.sizePx, ground, BLOCK_KIND, isJoined);
  return {
    ...EMPTY_TABLE_WORLD,
    board: boardOfSize(
      { width: scene.cols, height: scene.rows, gridSize: scene.cellPx, gridType: scene.gridType },
      { pictureUrl: sources.floorUrl, veiled: false, seesUnder: false },
      ground
    ),
    walls: drawn.walls,
    caps: drawn.caps,
    models: [...models, ...heldModelsOf(held ? [held] : [], grid, ground, sources)],
  };
}

/** The faces a block was drawn by last, and all they were told by besides the block. */
const facesBefore = new WeakMap<DrawnBlock, { readonly by: readonly unknown[]; readonly faces: BlockFaces }>();
type BlockFaces = ReturnType<typeof blockFacesOf>;

/**
 * The faces of blocks, those of a block drawn as it was before being the very same again, for what draws them to have
 * only those to look at that a hand changed.
 */
function facesDrawn(
  blocks: readonly DrawnBlock[],
  { sizePx, type }: CellGrid,
  ground: GroundSurface,
  sources: SceneWorldSources
): BlockFaces {
  const pictureOf = (identifier: string) => sources.pictureOf(identifier);
  const liftOf = (block: DrawnBlock) => liftKept(ground, block, () => groundLiftOfBlock(ground, sizePx, block));
  const drawn: BlockFaces[] = [];
  for (const block of blocks) {
    if (isFlatBlock(block, sizePx)) continue;
    const pictures = TERRAIN_IMAGE_SLOTS.map((side) => block.faceImageIdentifier(side));
    const by = [sizePx, type, liftOf(block), ...pictures.map((identifier) => identifier && pictureOf(identifier))];
    const before = facesBefore.get(block);
    const kept =
      before && sameList(before.by, by)
        ? before
        : { by, faces: blockFacesOf([block], sizePx, type, pictureOf, () => null, liftOf) };
    facesBefore.set(block, kept);
    drawn.push(kept.faces);
  }
  // Those as high as nothing lie over and under each other, and are told by all of them.
  const flat = blocks.filter((block) => isFlatBlock(block, sizePx));
  if (flat.length > 0) drawn.push(blockFacesOf(flat, sizePx, type, pictureOf, () => null, liftOf));
  return { walls: drawn.flatMap(({ walls }) => walls), caps: drawn.flatMap(({ caps }) => caps) };
}

/** Things held to be set down as they are drawn, faint where they would come to stand; none for one with no model, or none come yet. */
export function heldModelsOf(
  things: readonly SceneThing[],
  grid: CellGrid,
  ground: GroundSurface,
  sources: Pick<SceneWorldSources, 'modelUrlOf' | 'isJoined'>
): TableWorldModel[] {
  const held = things.flatMap((thing): ModelledBlock[] => {
    const terrain = blockDrawn(thing, grid);
    const model = terrain && pieceModelOf(terrain);
    const url = model ? sources.modelUrlOf(model.identifier) : '';
    return terrain && model && url ? [{ terrain, model, url }] : [];
  });
  if (held.length < 1) return [];
  return blockModelsOf(held, null, grid.sizePx, ground, BLOCK_KIND, (url) => sources.isJoined(url)).map((model) => ({
    ...model,
    opacity: HELD_OPACITY,
  }));
}
