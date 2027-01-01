import type { DrawnBlock } from '@axe/domain/tabletop/drawn-block';
import { firstPersonWorldOf } from '@axe/domain/tabletop/first-person/first-person-world';
import { GameTable, GridType } from '@axe/domain/tabletop/game-table';
import { FLAT_GROUND, groundLiftOfBlock, GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { tableWallSettings } from '@axe/domain/tabletop/table-walls';
import { TerrainFogCover } from '@axe/domain/tabletop/terrain-cover';
import { beamFacesOf } from '@axe/domain/tabletop/world/beam-faces';
import { blockFacesOf } from '@axe/domain/tabletop/world/block-faces';
import { boardShapeOf, type TableWorldBoardShape, type TableWorldPoint } from '@axe/domain/tabletop/world/board-shape';
import type { TableWorldFloorPicture } from '@axe/domain/tabletop/world/floor-pictures';
import { GroundMesh, hexGroundMesh, squareGroundMesh } from '@axe/domain/tabletop/world/ground-mesh';
import { TableWorldCoin } from '@axe/domain/tabletop/world/table-coins';
import type { TableWorldBackdrop, TableWorldLayer } from '@axe/domain/tabletop/world/table-layers';
import type { TableWorldModel } from '@axe/domain/tabletop/world/table-models';
import type { TableWorldGuide, TableWorldSolid } from '@axe/domain/tabletop/world/table-solids';
import { TableWorldSprite } from '@axe/domain/tabletop/world/table-sprites';
import { NO_WATER, type TableWorldWater } from '@axe/domain/tabletop/world/table-water';

/** The board of the table in view, as the scene lays it out, in table pixels. */
export interface TableWorldBoard {
  readonly widthPx: number;
  readonly depthPx: number;
  readonly gridSize: number;
  readonly gridType: GridType;
  readonly shape: TableWorldBoardShape;
  /** The picture laid over the board, or empty for none. */
  readonly pictureUrl: string;
  /** Whether the board is whitened a little, as it is while nothing is laid under it. */
  readonly veiled: boolean;
  /**
   * Whether the clear parts of the board's picture are cut out of it, so that what lies under the
   * floor shows through them; how the board is drawn only.
   */
  readonly seesUnder: boolean;
  /** The board laid over the table's raised and sunk ground, or null where the ground is flat. */
  readonly ground: GroundMesh | null;
  /**
   * The ground what is laid on the floor lies over, as where a piece may move: the board's own ground,
   * lifted to the ice wherever water is frozen over it; null where that is flat.
   */
  readonly floorGround: GroundMesh | null;
  /** The ground what is laid on the floor lies over, as {@link floorGround} is drawn from, flat or not. */
  readonly floorSurface: GroundSurface;
}

/**
 * An upright face standing on the floor between two points, from a height to a height, in table
 * pixels: a side of a block, or a wall of the table.
 */
export interface TableWorldWall {
  readonly id: string;
  readonly ax: number;
  readonly ay: number;
  readonly bx: number;
  readonly by: number;
  readonly basePx: number;
  readonly topPx: number;
  /**
   * How high the face's top stands along it, from its first point (0) to its second (1), for a side
   * under a slope; a face without one is `topPx` high all along.
   */
  readonly profile?: readonly { readonly at: number; readonly heightPx: number }[];
  /** The picture the face wears, or empty for none. */
  readonly pictureUrl: string;
  /** The width of one tile of the picture along the face, or 0 where the picture is stretched over the face. */
  readonly tilePx: number;
  /** How tall one tile of the picture stands, where it is not as tall as it is wide; a tile is square otherwise. */
  readonly tileUpPx?: number;
  /**
   * How far up its picture the face's foot stands, as a part of a tile, for a tiled picture taller
   * than a cell laid on from the blocks under it; at the foot of the picture otherwise.
   */
  readonly vFrom?: number;
  /** Whether the face is glass, as a block with no picture on any face is. */
  readonly glass: boolean;
  /**
   * How far across its picture the face's first and second points stand, for a face that is a part
   * of a wider one or a tiled one laid on from the blocks beside it; a whole face runs across its
   * picture from its first point otherwise.
   */
  readonly uFrom?: number;
  readonly uTo?: number;
  /**
   * Where on its picture the face's corners stand, across and up, for a face whose picture is turned
   * on it, as one side of a beam standing out from a wall wears its picture on its side: its first
   * point at its foot and its second, then its second point at its top and its first. A face with a
   * profile does not take them.
   */
  readonly uvs?: readonly [TableWorldPoint, TableWorldPoint, TableWorldPoint, TableWorldPoint];
  /**
   * The picture of the table's grid laid over the face's own, as the page lays it over a wall of the
   * table and over the front of a beam standing out from one, or none.
   */
  readonly gridUrl?: string;
  /**
   * Where on the grid's picture the face's corners stand, in the order `uvs` gives them, for a face
   * whose own picture runs otherwise than the wall's grid does; the grid is otherwise laid as its own
   * picture is.
   */
  readonly gridUvs?: readonly [TableWorldPoint, TableWorldPoint, TableWorldPoint, TableWorldPoint];
  /** How the face is drawn where its block has no thickness; see {@link TableWorldSheet}. */
  readonly sheet?: TableWorldSheet;
  /** Whether the face is of a block the master has put out of sight, drawn faint for a seat that knows of it; see `faintFaces`. */
  readonly faint?: boolean;
}

/**
 * How a face of a block with no thickness one way is drawn, over the face it lies against: from
 * `outside` only where another face of the same block lies a hair behind it looking the other way,
 * so neither shows through the other, and from `both` sides where it has none behind it.
 */
export type TableWorldSheet = 'outside' | 'both';

/** A flat face lying at a height, facing up or down: the top or the underside of a block. */
export interface TableWorldCap {
  readonly id: string;
  readonly outline: readonly TableWorldPoint[];
  readonly zPx: number;
  /** How high each corner of the outline stands, for a piece of a slope; otherwise all stand at `zPx`. */
  readonly heights?: readonly number[];
  /** Where on its picture each corner of the outline stands, across and up; otherwise laid out on the board. */
  readonly uvs?: readonly TableWorldPoint[];
  /** Whether the table's grid is laid over the face, as it is over the top of a block that asks for it. */
  readonly gridded?: boolean;
  readonly facing: 'up' | 'down';
  readonly pictureUrl: string;
  readonly tilePx: number;
  readonly glass: boolean;
  /**
   * The colour a face with no picture is painted, as a ceiling is, which throws no shadow; one with
   * neither is drawn as glass.
   */
  readonly colour?: string;
  /** How the face is drawn where its block has no thickness; see {@link TableWorldSheet}. */
  readonly sheet?: TableWorldSheet;
  /**
   * Whether the face lies in the plane of the floor under its block, as the top of a block sunk into
   * the floor up to its top does, for a renderer to draw it over the floor there.
   */
  readonly onFloor?: boolean;
  /** Whether the face is of a block the master has put out of sight, drawn faint for a seat that knows of it; see `faintFaces`. */
  readonly faint?: boolean;
}

/**
 * What the table in view puts in front of the camera: everything a renderer draws, worked out from
 * the objects of the room and nothing else. A table with no board in view draws nothing.
 */
export interface TableWorld {
  readonly board: TableWorldBoard | null;
  readonly walls: readonly TableWorldWall[];
  readonly caps: readonly TableWorldCap[];
  /** The pictures and frames most pieces on the table are drawn with. */
  readonly sprites: readonly TableWorldSprite[];
  readonly coins: readonly TableWorldCoin[];
  /** The pictures drifting under and over the board, those under first. */
  readonly layers: readonly TableWorldLayer[];
  /** The pictures laid on the board's floor, back to front. */
  readonly floorPictures: readonly TableWorldFloorPicture[];
  /** The water lying on the table. */
  readonly water: TableWorldWater;
  /** The pictures laid behind everything, which a scene with a sky stands round the board. */
  readonly backdrops: readonly TableWorldBackdrop[];
  /** The pieces and blocks drawn as 3D models. */
  readonly models: readonly TableWorldModel[];
  /** The ranges standing up off the table. */
  readonly solids: readonly TableWorldSolid[];
  /** The lines this seat is shown while it moves or points a range standing up off the table. */
  readonly guides: readonly TableWorldGuide[];
}

/**
 * Whether two scenes draw the same: the faces of the board and the blocks the very same, and the
 * rest the same in every value. A scene built again with nothing in it changed, as when the room's
 * connections change and the pieces are worked out afresh, is then not handed to a renderer again.
 */
export function sameTableWorld(a: TableWorld, b: TableWorld): boolean {
  return (
    a === b ||
    (sameParts(a.walls, b.walls) &&
      sameParts(a.caps, b.caps) &&
      sameValue(a.board, b.board) &&
      sameValue(a.sprites, b.sprites) &&
      sameValue(a.coins, b.coins) &&
      sameValue(a.models, b.models) &&
      sameValue(a.solids, b.solids) &&
      sameValue(a.guides, b.guides) &&
      sameValue(a.layers, b.layers) &&
      sameValue(a.floorPictures, b.floorPictures) &&
      sameValue(a.backdrops, b.backdrops) &&
      sameValue(a.water, b.water))
  );
}

function sameParts<T>(a: readonly T[], b: readonly T[]): boolean {
  return a === b || (a.length === b.length && a.every((part, index) => part === b[index]));
}

/**
 * Whether what throws a shadow in two lots of things drawn is the same, whatever else may have come or gone: as the lamp on
 * a wall that is drawn low, which goes with it while the view turns.
 */
export function sameThrowers<T>(a: readonly T[], b: readonly T[], throwsShadow: (one: T) => boolean): boolean {
  return a === b || sameValue(a.filter(throwsShadow), b.filter(throwsShadow));
}

/**
 * Whether two values are the same in every value. A list is weighed one entry at a time, so that the
 * entries a scene built again carries over as they were are passed over without being written out.
 */
function sameValue(a: unknown, b: unknown): boolean {
  if (a === b) return true;
  if (Array.isArray(a) && Array.isArray(b)) {
    return a.length === b.length && a.every((value, index) => sameValue(value, b[index]));
  }
  return JSON.stringify(a) === JSON.stringify(b);
}

/** The scene with nothing in it. */
export const EMPTY_TABLE_WORLD: TableWorld = {
  board: null,
  walls: [],
  caps: [],
  sprites: [],
  coins: [],
  layers: [],
  floorPictures: [],
  water: NO_WATER,
  backdrops: [],
  models: [],
  solids: [],
  guides: [],
};

/**
 * The mesh of the board last laid over each surface, with the board it was laid for. A surface is not
 * changed once read, so the same board over the same ground has the same mesh, which the canvas does
 * not build again.
 */
const meshesLaid = new WeakMap<GroundSurface, { readonly board: string; readonly mesh: GroundMesh }>();

/** How large a board is, in cells and in pixels to the cell, and which grid it is marked with. */
export type BoardSize = Pick<GameTable, 'width' | 'height' | 'gridSize' | 'gridType'>;

/**
 * A board of a size as it is drawn, wearing the picture read from a URL, lying over `ground`, and with
 * what is laid on its floor lying over `standing`.
 */
export function boardOfSize(
  size: BoardSize,
  wears: Pick<TableWorldBoard, 'pictureUrl' | 'veiled' | 'seesUnder'>,
  ground: GroundSurface = FLAT_GROUND,
  standing: GroundSurface = ground
): TableWorldBoard {
  const gridSize = size.gridSize > 0 ? size.gridSize : 50;
  const shape = boardShapeOf(size.width, size.height, gridSize, size.gridType);
  const boardKey = `${size.width}|${size.height}|${gridSize}|${size.gridType}`;
  const meshOf = (surface: GroundSurface) => {
    if (surface.isFlat) return null;
    const laid = meshesLaid.get(surface);
    if (laid?.board === boardKey) return laid.mesh;
    const mesh = shape.hexes
      ? hexGroundMesh(shape.hexes, shape.box, surface, gridSize)
      : squareGroundMesh(shape.box, surface, gridSize);
    meshesLaid.set(surface, { board: boardKey, mesh });
    return mesh;
  };
  const groundMesh = meshOf(ground);
  return {
    widthPx: size.width * gridSize,
    depthPx: size.height * gridSize,
    gridSize,
    gridType: size.gridType,
    shape,
    ...wears,
    ground: groundMesh,
    floorGround: standing === ground ? groundMesh : meshOf(standing),
    floorSurface: standing,
  };
}

/**
 * The scene of a table, or the empty scene where there is none in view, with the blocks given
 * standing on it and no pieces: the sprites the pieces are drawn with, the layers drifting past the
 * board and behind it, the pictures laid on its floor and the water, are worked out apart.
 * `pictureOf` says where the picture an identifier names is to be read from, or nothing for one
 * there is no picture for.
 *
 * The board lies over `ground`, and the blocks on the floor stand on `standing`, which is the ground
 * as it is stood on, lifted to the ice over frozen water, as what is laid on the floor lies over it.
 *
 * Only what the seat may see is to be given: a block left out is not in the scene at all, and of a
 * block the fog lies over in part, `coverOf` says which of its cells the seat has reached.
 */
export function tableWorldOf<Block extends DrawnBlock>(
  table: GameTable | null | undefined,
  pictureOf: (identifier: string) => string = () => '',
  terrains: readonly Block[] = [],
  coverOf: (terrain: Block) => TerrainFogCover | null = () => null,
  ground: GroundSurface = FLAT_GROUND,
  standing: GroundSurface = ground
): TableWorld {
  if (!table) return EMPTY_TABLE_WORLD;
  const laidUnder = table.backgroundLayers.some(
    (layer) => !layer.placedOver && !layer.placedBackdrop && pictureOf(layer.imageIdentifier) !== ''
  );
  return {
    board: boardOfSize(
      table,
      { pictureUrl: pictureOf(table.imageIdentifier), veiled: !laidUnder, seesUnder: table.seesUnderFloor },
      ground,
      standing
    ),
    ...facesOf(table, terrains, pictureOf, coverOf, standing),
    sprites: [],
    coins: [],
    layers: [],
    floorPictures: [],
    water: NO_WATER,
    backdrops: [],
    models: [],
    solids: [],
    guides: [],
  };
}

/**
 * The faces of the blocks on the floor, of the blocks put on the table's own walls, and of those
 * walls. A wall of the table is drawn only with a picture, as the page draws it, and so are the
 * blocks put on it.
 */
function facesOf<Block extends DrawnBlock>(
  table: GameTable,
  terrains: readonly Block[],
  pictureOf: (identifier: string) => string,
  coverOf: (terrain: Block) => TerrainFogCover | null,
  ground: GroundSurface
): Pick<TableWorld, 'walls' | 'caps'> {
  const blocks = blockFacesOn(table, terrains, pictureOf, coverOf, ground);
  const tableWalls = firstPersonWorldOf(table, [])
    .walls.map((wall): TableWorldWall => ({
      id: wall.id,
      ax: wall.ax,
      ay: wall.ay,
      bx: wall.bx,
      by: wall.by,
      basePx: wall.basePx,
      topPx: wall.topPx,
      pictureUrl: wall.image ? pictureOf(wall.image) : '',
      tilePx: wall.tilePx,
      glass: wall.glass,
    }))
    .filter((wall) => wall.pictureUrl !== '');
  return { walls: [...blocks.walls, ...tableWalls], caps: blocks.caps };
}

/**
 * The faces of blocks standing on a table, those on its floor and those put on its own walls, without
 * the walls: as the blocks are drawn among the faces of the table, or apart, as the blocks put out of
 * sight are drawn faint where they stood. A block put on a wall the table draws no picture on is not
 * drawn, as the page does not draw it.
 */
export function blockFacesOn<Block extends DrawnBlock>(
  table: GameTable,
  terrains: readonly Block[],
  pictureOf: (identifier: string) => string,
  coverOf: (terrain: Block) => TerrainFogCover | null,
  ground: GroundSurface
): Pick<TableWorld, 'walls' | 'caps'> {
  const gridSize = table.gridSize > 0 ? table.gridSize : 50;
  const blocks = blockFacesOf(terrains, gridSize, table.gridType, pictureOf, coverOf, (terrain) =>
    groundLiftOfBlock(ground, gridSize, terrain)
  );
  const drawnWalls = new Set(
    tableWallSettings(table)
      .filter((wall) => wall.shown && wall.imageIdentifier && pictureOf(wall.imageIdentifier))
      .map((wall) => wall.surface as string)
  );
  const beams = beamFacesOf(
    terrains,
    gridSize,
    { widthPx: table.width * gridSize, depthPx: table.height * gridSize, wallHeightPx: table.wallHeight * gridSize },
    (surface) => drawnWalls.has(surface),
    pictureOf
  );
  return { walls: [...blocks.walls, ...beams.walls], caps: [...blocks.caps, ...beams.caps] };
}
