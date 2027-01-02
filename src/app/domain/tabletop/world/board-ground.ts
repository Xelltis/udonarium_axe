import type { GroundSurface } from '@axe/domain/tabletop/ground/ground-surface';
import { type GroundMesh, hexGroundMesh, squareGroundMesh } from '@axe/domain/tabletop/world/ground-mesh';
import type { TableWorldBoard } from '@axe/domain/tabletop/world/table-world';

/**
 * The mesh of the board last laid over each surface, with the board it was laid for. A surface is not
 * changed once read, so the same board over the same ground has the same mesh, which is then not
 * built again.
 */
const meshesLaid = new WeakMap<GroundSurface, { readonly board: string; readonly mesh: GroundMesh }>();

type Board = Pick<TableWorldBoard, 'shape' | 'gridSize' | 'gridType' | 'widthPx' | 'depthPx'>;

/**
 * A board laid over the table's raised, sunk and levelled ground, or null where the ground is flat. Only what draws the
 * board asks for it, so that the working out, which is long, is read with the drawing and not as the page opens.
 */
export function boardGroundOf(board: Board & Pick<TableWorldBoard, 'groundSurface'>): GroundMesh | null {
  return meshOver(board, board.groundSurface);
}

/** The board laid over the ground what is laid on its floor lies over, or null where that is flat. */
export function floorGroundOf(board: Board & Pick<TableWorldBoard, 'floorSurface'>): GroundMesh | null {
  return meshOver(board, board.floorSurface);
}

function meshOver({ shape, gridSize, gridType, widthPx, depthPx }: Board, surface: GroundSurface): GroundMesh | null {
  if (surface.isFlat) return null;
  const key = `${widthPx}|${depthPx}|${gridSize}|${gridType}`;
  const laid = meshesLaid.get(surface);
  if (laid?.board === key) return laid.mesh;
  const mesh = shape.hexes
    ? hexGroundMesh(shape.hexes, shape.box, surface, gridSize)
    : squareGroundMesh(shape.box, surface, gridSize);
  meshesLaid.set(surface, { board: key, mesh });
  return mesh;
}
