import type { GameCharacter } from '@axe/domain/character/game-character';
import type { SceneCastPlace } from '@axe/domain/scene/scene-cast';
import type { GameTable } from '@axe/domain/tabletop/game-table';
import { gridSnapPosition } from '@axe/domain/tabletop/grid-snap';
import { pieceCornerOnSquare, pieceWidthPx } from '@axe/domain/tabletop/move/piece-on-grid';
import { type SurfaceFrame, surfaceFrame } from '@axe/domain/tabletop/surface-space';
import { TABLE_SURFACES, type TableSurface } from '@axe/domain/tabletop/table-surface';
import { whiteBoardFrame } from '@axe/domain/tabletop/white-board-frame';

/** A point of a table's floor, in px. */
export interface MapPoint {
  readonly x: number;
  readonly y: number;
}

/** The table a map of a scene is drawn of. */
export type MapTable = Pick<
  GameTable,
  'width' | 'height' | 'gridSize' | 'gridType' | 'gridSnap' | 'gridSnapStyle' | 'squareSpan' | 'boardsShown'
>;

/**
 * Where on the floor a scene has the middle of a piece, as seen from straight above: at the foot of a wall
 * for one on it, and on the ground under a board for one on that. A face no longer there is read as the floor.
 */
export function middleOnMap(table: MapTable, place: SceneCastPlace, piece: Pick<GameCharacter, 'size'>): MapPoint {
  const cellPx = table.gridSize;
  const half = widthOf(piece, cellPx) / 2;
  const { origin, u, v } = faceOf(table, place.surface);
  const across = place.x * cellPx + half;
  const down = place.y * cellPx + half;
  return { x: origin.x + u.x * across + v.x * down, y: origin.y + u.y * across + v.y * down };
}

/**
 * Where a scene has a piece stand once it was put down on the map with its middle at a point: on the floor,
 * kept on the table, and snapped as the table snaps a piece put down on it, unless `free`. It goes on facing
 * the way it did and flying as high.
 */
export function placeOnMap(
  table: MapTable,
  piece: GameCharacter,
  middle: MapPoint,
  was: SceneCastPlace | null,
  free = false
): SceneCastPlace {
  const cellPx = table.gridSize;
  const width = widthOf(piece, cellPx);
  const dropped = {
    x: within(middle.x, table.width * cellPx) - width / 2,
    y: within(middle.y, table.height * cellPx) - width / 2,
  };
  const { x, y } = free || !table.gridSnap ? dropped : snapped(table, piece, dropped, width);
  return {
    x: x / cellPx,
    y: y / cellPx,
    z: 0,
    altitude: was?.altitude ?? 0,
    rotate: was?.rotate ?? (Number(piece.rotate) || 0),
    surface: 'floor',
  };
}

function snapped(table: MapTable, piece: GameCharacter, corner: MapPoint, width: number): MapPoint {
  const { gridSize, gridType, gridSnapStyle: snapStyle } = table;
  return (
    pieceCornerOnSquare(table, piece, corner) ??
    gridSnapPosition({ ...corner, width, height: width, gridSize, gridType, snapStyle })
  );
}

function faceOf(table: MapTable, surface: string): Pick<SurfaceFrame, 'origin' | 'u' | 'v'> {
  const cellPx = table.gridSize;
  const board = table.boardsShown.find(({ identifier }) => identifier === surface);
  if (board) return whiteBoardFrame(board, cellPx);
  const face = TABLE_SURFACES.includes(surface as TableSurface) ? (surface as TableSurface) : 'floor';
  return surfaceFrame(face, { widthPx: table.width * cellPx, depthPx: table.height * cellPx, wallHeightPx: 0 });
}

function widthOf(piece: Pick<GameCharacter, 'size'>, cellPx: number): number {
  return pieceWidthPx(piece as GameCharacter, cellPx);
}

function within(value: number, most: number): number {
  return Math.min(Math.max(value, 0), most);
}
