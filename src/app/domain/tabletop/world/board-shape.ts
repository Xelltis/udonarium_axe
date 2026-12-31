import { clamp } from '@axe/core/util/clamp';
import type { GridType } from '@axe/domain/tabletop/game-table';
import {
  HEX_CUT_OVERLAP_PX,
  hexCellCenter,
  hexCircumradius,
  hexCornerOffsets,
  hexSpacing,
  isFlatTopGrid,
  isHexGrid,
} from '@axe/domain/tabletop/hex-geometry';
import { computeHexMaskGeometry } from '@axe/domain/tabletop/hex-mask-geometry';

/** A point of the board, in table pixels. */
export interface TableWorldPoint {
  readonly x: number;
  readonly y: number;
}

/**
 * Where the board's picture is stretched and what of it shows, in table pixels. A square board
 * shows the whole box; a hex board reaches past its cells, and is cut to them.
 */
export interface TableWorldBoardShape {
  readonly box: { readonly x: number; readonly y: number; readonly width: number; readonly height: number };
  /** The six corners of each cell a hex board is cut to, or null for a board that shows its whole box. */
  readonly hexes: readonly (readonly TableWorldPoint[])[] | null;
}

/** The box a picture of a whole board is stretched over, that of a board of hexes reaching past its cells. */
export function boardBoxOf(
  cols: number,
  rows: number,
  gridSize: number,
  gridType: GridType
): TableWorldBoardShape['box'] {
  const geo = computeHexMaskGeometry(cols, rows, gridSize, gridType);
  if (!geo) return { x: 0, y: 0, width: cols * gridSize, height: rows * gridSize };
  return { x: -geo.offsetX, y: -geo.offsetY, width: geo.pixelW, height: geo.pixelH };
}

/** The shapes boards were laid out in last, for one laid out alike to be the very same shape. */
const shapesLaid = new Map<string, TableWorldBoardShape>();
const MOST_SHAPES = 8;

/**
 * The box a board's picture is stretched over, and the hexes it is cut to where its cells are hexes: the very same one
 * for boards laid out alike, so that what is built on it is not built anew as the ground of a board is shaped.
 */
export function boardShapeOf(cols: number, rows: number, gridSize: number, gridType: GridType): TableWorldBoardShape {
  const key = `${cols}|${rows}|${gridSize}|${gridType}`;
  const shape = shapesLaid.get(key) ?? shapeLaidOut(cols, rows, gridSize, gridType);
  shapesLaid.delete(key);
  shapesLaid.set(key, shape);
  if (shapesLaid.size > MOST_SHAPES) shapesLaid.delete(shapesLaid.keys().next().value!);
  return shape;
}

function shapeLaidOut(cols: number, rows: number, gridSize: number, gridType: GridType): TableWorldBoardShape {
  const box = boardBoxOf(cols, rows, gridSize, gridType);
  if (!isHexGrid(gridType) || cols <= 0 || rows <= 0) return { box, hexes: null };
  const isFlatTop = isFlatTopGrid(gridType);
  const { colSpacing, rowSpacing } = hexSpacing(gridSize, isFlatTop);
  const corners = hexCornerOffsets(hexCircumradius(gridSize) + HEX_CUT_OVERLAP_PX, isFlatTop);
  const hexes: TableWorldPoint[][] = [];
  for (let col = 0; col < cols; col++) {
    for (let row = 0; row < rows; row++) {
      const middle = hexCellCenter(col, row, colSpacing, rowSpacing, isFlatTop);
      hexes.push(corners.map((corner) => ({ x: middle.x + corner.x, y: middle.y + corner.y })));
    }
  }
  return { box, hexes };
}

/**
 * Whether a point of the table, in table pixels, lies on the board a shape is cut to: within its box,
 * and on a board of hexes within one of its cells, as the board and what is laid over it are drawn.
 */
export function isOnBoardShape(shape: TableWorldBoardShape, point: TableWorldPoint): boolean {
  const { box } = shape;
  if (point.x < box.x || point.y < box.y || point.x > box.x + box.width || point.y > box.y + box.height) return false;
  return !shape.hexes || shape.hexes.some((hex) => isWithinHex(hex, point));
}

/**
 * The point of the board a shape is cut to that is nearest a point of the table, in table pixels: the
 * point itself where it lies on the board; otherwise the nearest point of the box of a board of squares,
 * and the middle of the nearest cell of a board of hexes.
 */
export function nearestPointOnBoardShape(shape: TableWorldBoardShape, point: TableWorldPoint): TableWorldPoint {
  const { box, hexes } = shape;
  if (!hexes) {
    return { x: clamp(point.x, box.x, box.x + box.width), y: clamp(point.y, box.y, box.y + box.height) };
  }
  if (isOnBoardShape(shape, point)) return { x: point.x, y: point.y };
  let nearest: TableWorldPoint = { x: point.x, y: point.y };
  let shortest = Infinity;
  for (const hex of hexes) {
    const middle = {
      x: hex.reduce((sum, corner) => sum + corner.x, 0) / hex.length,
      y: hex.reduce((sum, corner) => sum + corner.y, 0) / hex.length,
    };
    const distance = (middle.x - point.x) ** 2 + (middle.y - point.y) ** 2;
    if (distance < shortest) {
      shortest = distance;
      nearest = middle;
    }
  }
  return nearest;
}

/** Whether a point lies within a cell that goes round without turning back, on no side of it outside. */
function isWithinHex(hex: readonly TableWorldPoint[], point: TableWorldPoint): boolean {
  let side = 0;
  for (let i = 0; i < hex.length; i++) {
    const from = hex[i];
    const to = hex[(i + 1) % hex.length];
    const cross = Math.sign((to.x - from.x) * (point.y - from.y) - (to.y - from.y) * (point.x - from.x));
    if (cross === 0) continue;
    if (side === 0) side = cross;
    else if (cross !== side) return false;
  }
  return true;
}
