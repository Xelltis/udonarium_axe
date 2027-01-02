import { keepRelief } from '@axe/domain/map-editor/relief';
import {
  cellKey,
  createLayer,
  type FunctionLayer,
  type MapLayer,
  type ReliefLayer,
} from '@axe/domain/map-editor/scene';
import type { SceneThing, ThingLook } from '@axe/domain/map-editor/scene-things';
import type { DungeonPropId } from '@axe/domain/media/texture-catalog';
import { DEFAULT_FUNCTION_SPEC } from '@axe/domain/tabletop/function-paint';
import type { GridType } from '@axe/domain/tabletop/game-table';
import { groundChunksOfRaster, type GroundRaster } from '@axe/domain/tabletop/ground/ground-raster';
import type { MapAmbience, MapBlock, MapBlocks, MapMaterial, MapWater } from '@axe/domain/tabletop/map-blocks';
import { blockCorner } from '@axe/domain/tabletop/map-grid';
import { DoorStyle, TerrainViewState } from '@axe/domain/tabletop/terrain';

/**
 * The pictures what stands on a generated map is drawn by where it is drawn as no model, by the identifiers the room
 * holds them under.
 */
export interface FlatPictures {
  readonly wall: { readonly side: string; readonly top: string };
  readonly door: (prop: DungeonPropId) => string;
  readonly material: (material: MapMaterial) => string;
}

/** How thick a door is, as a share of its cell, and how tall a stair drawn as no model. */
const DOOR_THICK = 0.25;
const STAIR_TALL = 0.05;

/** How large a block stands, across and deep, in cells. */
function sizeOf({ kind, rect, across, footprint, disguised }: MapBlock): { width: number; depth: number } {
  if (kind === 'door' && !disguised) {
    return across === 'x' ? { width: DOOR_THICK, depth: rect.h } : { width: rect.w, depth: DOOR_THICK };
  }
  return { width: footprint?.w ?? rect.w, depth: footprint?.d ?? rect.h };
}

/** The look of a block: as the table would have it, but for a door that is hidden, which is the wall it is hidden as. */
function lookOf(block: MapBlock, wallHeight: number, pictures: FlatPictures): ThingLook {
  const { placement: _placement, altitude: _altitude, storey: _storey, ...plain } = DEFAULT_FUNCTION_SPEC.terrain;
  const { wall } = pictures;
  const isWall = block.kind === 'wall' || block.disguised === true;
  const isDoor = block.kind === 'door' && !isWall;
  const own = isWall
    ? wall
    : block.kind === 'prop'
      ? {
          side: block.skin ? pictures.material(block.skin.side) : wall.side,
          top: block.skin ? pictures.material(block.skin.top) : wall.top,
        }
      : (() => {
          const face = pictures.door(block.prop ?? (isDoor ? 'door_wood' : 'stair_up'));
          return { side: face, top: face };
        })();
  return {
    ...plain,
    name: '',
    height: block.height ?? (isWall || isDoor ? wallHeight * (block.wallShare ?? 1) : STAIR_TALL),
    mode: block.floorOnly ? TerrainViewState.FLOOR : TerrainViewState.ALL,
    blocksClimb: isWall || block.blocksClimb === true,
    tiledTexture: true,
    doorStyle: isDoor ? (block.doorStyle ?? DoorStyle.SWING) : DoorStyle.NONE,
    images: { ...plain.images, wall: own.side, floor: own.top },
    model: block.model ?? '',
    modelTurn: block.modelTurn ? `${block.modelTurn}` : '',
    wallLook: block.disguised ? '' : (block.look ?? ''),
  };
}

/**
 * What stands on a generated map as the things a map of the editor holds, for it to be drawn from straight above without
 * being built: walls, doors, stairs and furniture, a door that is hidden as the wall it is hidden in. Its traps are no
 * part of it, as whoever plays sees the picture.
 */
export function thingsOfMap(
  blocks: readonly MapBlock[],
  gridType: GridType,
  wallHeight: number,
  pictures: FlatPictures
): SceneThing[] {
  return blocks.map((block, at) => {
    const { rect } = block;
    const { width, depth } = sizeOf(block);
    const corner = blockCorner(block, { type: gridType, sizePx: 1 });
    return {
      id: `${at}`,
      width,
      depth,
      x: corner.x + rect.w / 2,
      y: corner.y + rect.h / 2,
      turn: block.rotate ?? 0,
      lift: block.altitude ?? 0,
      look: lookOf(block, wallHeight, pictures),
    };
  });
}

/** The things of a map as whoever plays sees them: a door that is hidden as the wall it is hidden in. */
export function asPlayersSee(things: readonly SceneThing[]): SceneThing[] {
  return things.map((thing) =>
    thing.look.wallLook === 'secret'
      ? { ...thing, look: { ...thing.look, wallLook: '', doorStyle: DoorStyle.NONE, blocksClimb: true } }
      : thing
  );
}

/**
 * What of a generated map is laid on a table that wears all the rest of it as a picture: none of its blocks, and none
 * of its water.
 */
export function drawnOut(blocks: MapBlocks): MapBlocks {
  return { ...blocks, blocks: [], ambiences: blocks.ambiences.filter(({ water }) => !water) };
}

/**
 * The ground of a generated map and the water on it, as the layers a map of the editor has them on, for both to be
 * drawn from straight above.
 */
export function seenOver(relief: GroundRaster | null, ambiences: readonly MapAmbience[]): MapLayer[] {
  const layers: MapLayer[] = [];
  if (relief) {
    const ground = createLayer('relief', 'ground') as ReliefLayer;
    keepRelief(ground, groundChunksOfRaster(relief));
    layers.push(ground);
  }
  for (const { rect, water } of ambiences) {
    if (!water) continue;
    const layer = waterLayer(water);
    for (let row = rect.y; row < rect.y + rect.h; row++) {
      for (let col = rect.x; col < rect.x + rect.w; col++) layer.cells[cellKey(col, row)] = true;
    }
    layers.push(layer);
  }
  return layers;
}

function waterLayer({ color, turbidity, dirt, leaves, ice }: MapWater): FunctionLayer {
  const made = createLayer('function', 'water') as FunctionLayer;
  const ambience = { ...made.spec.ambience, kind: 'water' as const, color, turbidity, dirt, leaves, ice };
  return { ...made, role: 'ambience', spec: { ...made.spec, ambience } };
}
