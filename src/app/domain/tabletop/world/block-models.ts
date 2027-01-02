import type { ModelMotionFile } from '@axe/domain/media/model-motion-files';
import { type DoorMotion, movedByDoor, openDoorMotion } from '@axe/domain/tabletop/door-motion';
import type { DrawnBlock } from '@axe/domain/tabletop/drawn-block';
import { type CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { groundLiftOfBlock, type GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { isHexGrid } from '@axe/domain/tabletop/hex-geometry';
import { type PieceModel, pieceModelOf } from '@axe/domain/tabletop/piece-model';
import { storeyOf } from '@axe/domain/tabletop/storeys/storey-tag';
import { DoorStyle } from '@axe/domain/tabletop/terrain';
import { forEachCellUnder, terrainBoxOf } from '@axe/domain/tabletop/terrain-box';
import { blockFootprintOf } from '@axe/domain/tabletop/terrain-footprint';
import { hangsInWall, type WallGap, wallLookOf } from '@axe/domain/tabletop/wall-look';
import type { TableWorldModel, TableWorldModelGap } from '@axe/domain/tabletop/world/table-models';
import {
  type JoinableBlock,
  joinsStanding,
  type WallJoinCell,
  wallJoinsOf,
  type WallSpan,
} from '@axe/domain/tabletop/world/wall-joins';

/** A block drawn as a 3D model, with the model and where it is fetched from. */
export interface ModelledBlock<Block extends DrawnBlock = DrawnBlock> {
  readonly terrain: Block;
  readonly model: PieceModel;
  readonly url: string;
}

/**
 * How far inside a block's edges the middle of a cell has to stand, in table pixels, to be one of the
 * cells a block narrower than a cell stands on, and how far the middle of the block may stand from the
 * middle of those.
 */
const ON_CELLS_PX = 1;

/**
 * What a block fills a gap left in a wall with, a door or an arch walked under, or null for one that is wall, as a
 * secret door is until it is opened, or a lid in the floor, which is in no wall at all.
 */
export function gapLookOf(terrain: DrawnBlock): WallGap | null {
  const look = wallLookOf(terrain.wallLook);
  if (terrain.isDoor) {
    return hangsInWall(terrain.height) && (look !== 'secret' || terrain.isDoorOpen) ? 'door' : null;
  }
  return look === 'arch' ? 'arch' : null;
}

/**
 * The gap a door or an arch drawn out of a wall's parts fills: which way it runs, along the longer
 * side of its block, or for a block as deep as it is wide the way its model is turned, and over how
 * many cells. The leaves of a door hang on the side of it to the south or the east as the board lies,
 * which a table is first looked at from, or on the other for a door that opens the other way. None for
 * a block that is wall, or drawn as a model not made as a joined wall.
 */
export function wallGapOf({ terrain, model }: ModelledBlock, isJoined: boolean): TableWorldModelGap | undefined {
  const look = gapLookOf(terrain);
  if (!look || !isJoined) return undefined;
  const { width, depth } = terrain;
  return {
    look,
    cells: Math.max(1, Math.round(Math.max(width, depth))),
    deg:
      terrain.rotate +
      (depth > width ? 270 : depth < width ? 0 : model.turnDeg) +
      (look === 'door' && terrain.doorMirrored ? 180 : 0),
  };
}

/**
 * The blocks a wall may be joined to, with the cells each stands on: the walls drawn as a joined
 * model, and the doors whether drawn as one or not. A wall is drawn on the middles of its cells, so
 * only a block lying square on the grid is joined: one whole cells across with its corners on cell
 * corners, or on a board of hexes its middle on a hex's and turned by whole steps of it, stands on
 * the cells of its footprint; one narrower than a cell, as a fence or a door is, on the cells whose
 * middles stand well inside it, so long as it stands over the middle of those. Any other block, set
 * off its cells or turned off the grid's lines, is left out and drawn where it stands.
 */
export function joinableBlocksOf(terrains: readonly DrawnBlock[], grid: CellGrid): JoinableBlock[] {
  const blocks: JoinableBlock[] = [];
  for (const terrain of terrains) {
    const flower = !isHexGrid(grid.type) || terrain.width === terrain.depth;
    const cells = (flower ? blockFootprintOf(terrain, grid) : null) ?? narrowCellsOf(terrain, grid);
    if (cells.length < 1) continue;
    const look = wallLookOf(terrain.wallLook);
    blocks.push({
      owner: terrain.identifier,
      model: pieceModelOf(terrain)?.identifier ?? '',
      gap: gapLookOf(terrain),
      cells,
      ...(look ? { look } : {}),
      ...(storeyOf(terrain) > 1 ? { storey: storeyOf(terrain) } : {}),
    });
  }
  return blocks;
}

/**
 * The cells a block not whole cells across stands on, as {@link joinableBlocksOf} has them: those whose
 * middles stand well inside it, none for a block turned off the grid's lines or not over their middle.
 */
function narrowCellsOf(terrain: DrawnBlock, grid: CellGrid): number[] {
  // On hexes along the lines of them, or squarely across one, as a wall that runs straight goes.
  const step = isHexGrid(grid.type) ? 30 : 90;
  if (terrain.rotate % step !== 0) return [];
  const box = terrainBoxOf(terrain, grid.sizePx);
  const cells: number[] = [];
  let sumX = 0;
  let sumY = 0;
  forEachCellUnder(grid, terrain, (index, cx, cy) => {
    const inside =
      cx > box.minX + ON_CELLS_PX &&
      cx < box.maxX - ON_CELLS_PX &&
      cy > box.minY + ON_CELLS_PX &&
      cy < box.maxY - ON_CELLS_PX;
    if (!inside) return;
    cells.push(index);
    sumX += cx;
    sumY += cy;
  });
  if (cells.length < 1) return [];
  const off = Math.hypot(
    sumX / cells.length - (box.minX + box.maxX) / 2,
    sumY / cells.length - (box.minY + box.maxY) / 2
  );
  return off > ON_CELLS_PX ? [] : cells;
}

/** How far the middle of an open door has gone from where it stands shut, on the board, in table pixels. */
function doorSwungMiddle(terrain: DrawnBlock, gridSize: number, door: DoorMotion | null): { x: number; y: number } {
  if (!door) return { x: 0, y: 0 };
  const width = terrain.width * gridSize;
  const depth = terrain.depth * gridSize;
  const moved = movedByDoor(door, width / 2, depth / 2);
  const dx = moved.x - width / 2;
  const dy = moved.y - depth / 2;
  const turn = (terrain.rotate * Math.PI) / 180;
  return { x: dx * Math.cos(turn) - dy * Math.sin(turn), y: dx * Math.sin(turn) + dy * Math.cos(turn) };
}

/**
 * A block drawn as a model: stood on the middle of its box, at the foot of the block, as wide as the
 * box is wide or deep, and, for one made as a joined wall, with the arms it reaches out to the walls
 * and doors beside it with.
 */
export function blockModelOf(
  { terrain, model, url }: ModelledBlock,
  gridSize: number,
  ground: GroundSurface,
  joined: readonly WallJoinCell[] | undefined,
  kind: string,
  motions?: readonly ModelMotionFile[]
): TableWorldModel {
  const box = terrainBoxOf(terrain, gridSize);
  const door = openDoorMotion(terrain, gridSize);
  const swung = doorSwungMiddle(terrain, gridSize, door);
  // A door in a wall that runs past the middle of its cell is drawn where the wall runs.
  const hung = gapLookOf(terrain) ? joined?.[0] : undefined;
  return {
    owner: terrain.identifier,
    kind,
    url,
    model,
    ...(motions ? { motions } : {}),
    foot: {
      x: hung?.x ?? (box.minX + box.maxX) / 2,
      y: hung?.y ?? (box.minY + box.maxY) / 2,
      z: terrain.posZ + groundLiftOfBlock(ground, gridSize, terrain),
    },
    footprintPx: Math.max(terrain.width, terrain.depth) * gridSize,
    heightPx: Math.max(0, terrain.height) * gridSize,
    boxPx: { widthPx: terrain.width * gridSize, depthPx: terrain.depth * gridSize, cellPx: gridSize },
    rotateDeg: terrain.rotate,
    rollDeg: 0,
    pivotPx: 0,
    altitudePx: terrain.altitude * gridSize,
    walking: false,
    ...(joined && !hung ? { joins: joined } : {}),
    ...(terrain.doorStyle !== DoorStyle.NONE
      ? {
          door: {
            open: door !== null,
            shiftX: swung.x,
            shiftY: swung.y,
            turnDeg: door?.turnDeg ?? 0,
            liftPx: door?.lift ?? 0,
          },
        }
      : {}),
  };
}

/** How a block the ground lifts so far stands on its board: how high its foot is, and how tall it is, in table pixels. */
export function blockSpanOf(terrain: DrawnBlock, gridSize: number, groundLift: number): WallSpan {
  const basePx = terrain.posZ + groundLift + terrain.altitude * gridSize;
  return { basePx, heightPx: Math.max(0, terrain.height) * gridSize };
}

/**
 * All the blocks drawn as models, each wall made to be joined reaching out to the walls, the doors and
 * the arches beside it, and each door or arch drawn out of such a wall's parts filling its gap.
 */
export function blockModelsOf(
  drawn: readonly ModelledBlock[],
  walls: { readonly grid: CellGrid; readonly blocks: readonly JoinableBlock[] } | null,
  gridSize: number,
  ground: GroundSurface,
  kind: string,
  isJoined: (url: string) => boolean,
  motionsOf?: (model: string) => readonly ModelMotionFile[]
): TableWorldModel[] {
  const joins = walls ? wallJoinsOf(walls.grid, walls.blocks) : new Map<string, WallJoinCell[]>();
  const byOwner = new Map(drawn.map(({ terrain }) => [terrain.identifier, terrain]));
  const spanOf = (owner: string) => {
    const terrain = byOwner.get(owner);
    return terrain && blockSpanOf(terrain, gridSize, groundLiftOfBlock(ground, gridSize, terrain));
  };
  return drawn.map((one) => {
    const gap = wallGapOf(one, isJoined(one.url));
    const motions = motionsOf?.(one.model.identifier);
    const { identifier } = one.terrain;
    const reaching = joins.get(identifier);
    const joined = reaching && joinsStanding(identifier, reaching, spanOf);
    const placed = blockModelOf(one, gridSize, ground, joined, kind, motions);
    return gap ? { ...placed, gap } : placed;
  });
}
