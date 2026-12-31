import type { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import type { TerrainBlock } from '@axe/domain/tabletop/function-paint';
import { blockOrigin } from '@axe/domain/tabletop/map-grid';
import { DoorStyle, type Terrain, TerrainViewState } from '@axe/domain/tabletop/terrain';
import { hasTerrainFaceImage, type TerrainImageSlot } from '@axe/domain/tabletop/terrain-image-slots';
import { parseSlopeSides } from '@axe/domain/tabletop/terrain-slope';

/**
 * All of a block that how it is drawn is worked out from. A terrain on the table is one as it stands,
 * and a block of a map not laid yet is made one of by {@link drawnBlockOf}, so that a map being made
 * and the table it is laid on are drawn by the very same sums.
 */
export type DrawnBlock = Readonly<
  Pick<
    Terrain,
    | 'altitude'
    | 'depth'
    | 'doorMirrored'
    | 'doorStyle'
    | 'faceImageIdentifier'
    | 'hasFaceImage'
    | 'hasFloor'
    | 'hasWall'
    | 'height'
    | 'identifier'
    | 'isDoor'
    | 'isDoorOpen'
    | 'isGrid'
    | 'isSlope'
    | 'isTiledTexture'
    | 'modelFace'
    | 'modelIdentifier'
    | 'modelIdle'
    | 'modelLook'
    | 'modelMotions'
    | 'modelScale'
    | 'modelTurn'
    | 'modelWalk'
    | 'posZ'
    | 'rotate'
    | 'storey'
    | 'tileCellsHigh'
    | 'tileCellsWide'
    | 'wallLook'
    | 'width'
  >
> & {
  readonly location: { readonly x: number; readonly y: number; readonly surface?: string };
  readonly slopeSides: Readonly<Terrain['slopeSides']>;
};

/** A block of a map as it would stand on the table once laid, known by the identifier it is given. */
export function drawnBlockOf(block: TerrainBlock, identifier: string, grid: CellGrid): DrawnBlock {
  const { spec } = block;
  const placed = spec.placement;
  const corner = placed ?? blockOrigin({ x: block.col, y: block.row, w: block.width, h: block.height }, grid);
  const faceImageIdentifier = (slot: TerrainImageSlot) =>
    slot === 'imageIdentifier' ? spec.imageIdentifier : spec.images[slot];
  return {
    identifier,
    location: { x: corner.x, y: corner.y, ...(block.surface ? { surface: block.surface } : {}) },
    width: placed ? placed.width : block.width,
    depth: placed ? placed.depth : block.height,
    height: Math.max(0, spec.height),
    altitude: grid.sizePx > 0 ? spec.altitude / grid.sizePx : 0,
    posZ: 0,
    rotate: placed ? placed.rotate : 0,
    storey: spec.storey,
    hasWall: (spec.mode & TerrainViewState.WALL) !== 0,
    hasFloor: (spec.mode & TerrainViewState.FLOOR) !== 0,
    hasFaceImage: hasTerrainFaceImage(faceImageIdentifier),
    faceImageIdentifier,
    isGrid: spec.showsGrid,
    isTiledTexture: spec.tiledTexture,
    tileCellsWide: spec.tileCellsWide,
    tileCellsHigh: spec.tileCellsHigh,
    isSlope: spec.slope,
    slopeSides: spec.slope ? parseSlopeSides(spec.slopeSides, spec.slopeDirection) : [],
    doorStyle: spec.doorStyle,
    isDoor: spec.doorStyle !== DoorStyle.NONE,
    isDoorOpen: spec.doorOpen && spec.doorStyle !== DoorStyle.NONE,
    doorMirrored: spec.doorMirrored,
    wallLook: spec.wallLook,
    modelIdentifier: spec.model,
    modelScale: spec.modelScale,
    modelTurn: spec.modelTurn,
    modelIdle: spec.modelIdle,
    modelWalk: spec.modelWalk,
    modelLook: spec.modelLook,
    modelMotions: spec.modelMotions,
    modelFace: spec.modelFace,
  };
}
