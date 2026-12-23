import type { BattlefieldBoard } from '@axe/domain/tabletop/battlefield/battlefield-board';
import type { BattlefieldAmount } from '@axe/domain/tabletop/battlefield/battlefield-request';
import { shareOfCells } from '@axe/domain/tabletop/battlefield/battlefield-shares';
import { mergeMaskToRects } from '@axe/domain/tabletop/dungeon/rect-merge';
import { makeValueNoise, warpedFbm } from '@axe/domain/tabletop/field/field-noise';
import type { MapRect } from '@axe/domain/tabletop/map-blocks';

/** How far across a wood is, in cells to the fold of its noise. */
const WOOD = 6.5;
/** The smallest wood left standing, in cells. */
const LEAST_WOOD = 4;

/**
 * Grows woods over the plain that is left, in clumps, until they take their share of the board: where
 * their noise is thickest first, stands too small to be a wood given over to the edges of the others.
 */
export function layWoods(board: BattlefieldBoard, amount: BattlefieldAmount, seed: number): void {
  const wanted = Math.round(shareOfCells('forest', amount) * board.cells);
  if (wanted === 0) return;
  const noise = makeValueNoise(seed + 1013);
  const drift = makeValueNoise(seed + 2027);
  const thick = new Float64Array(board.cells);
  const spots: number[] = [];
  for (let index = 0; index < board.cells; index++) {
    if (board.at(index) !== 'plain' || !board.isSpare(index)) continue;
    const { x, y } = board.point(index);
    thick[index] = warpedFbm(noise, drift, x / WOOD, y / WOOD, 3, 0.6);
    spots.push(index);
  }
  spots.sort((left, right) => thick[right] - thick[left]);
  for (const index of spots.slice(0, wanted)) board.lay(index, 'forest');
  let grown = Math.min(wanted, spots.length);
  const woods = board.stretchesOf(board.maskOf('forest'));
  for (const wood of woods.slice(1)) {
    if (wood.length >= LEAST_WOOD) continue;
    for (const index of wood) board.lay(index, 'plain');
    grown -= wood.length;
  }
  spread(board, spots, thick, wanted - grown);
}

/**
 * Lets the woods take so many more cells beside them, the thickest first, one ring of them at a time;
 * where every wood has grown as far as it can, another is begun where it would be thickest.
 */
function spread(board: BattlefieldBoard, spots: readonly number[], thick: Float64Array, more: number): void {
  let left = more;
  while (left > 0) {
    const open = spots.filter((index) => board.at(index) === 'plain');
    if (open.length === 0) return;
    const edge = open.filter((index) => board.sidesOf(index).some((next) => board.at(next) === 'forest'));
    const ring = edge.length > 0 ? edge.slice(0, Math.min(left, Math.ceil(edge.length / 2))) : open.slice(0, 1);
    for (const index of ring) board.lay(index, 'forest');
    left -= ring.length;
  }
}

/** A stand of trees: a square of four cells of wood grown over by one thicket, or a cell with a tree of its own. */
export interface BattlefieldGrove {
  readonly rect: MapRect;
}

/**
 * The stands the woods of a board fall into: four cells to one wherever a square of them is all wood,
 * and a cell to each of the rest. On hexes, which gather into no squares, every cell is its own.
 */
export function grovesOf(board: BattlefieldBoard): BattlefieldGrove[] {
  return squaresOfTwo(board, board.maskOf('forest')).map((rect) => ({ rect }));
}

/** The cells of a mask gathered into squares of two by two wherever they make one, and cells alone. */
export function squaresOfTwo(board: BattlefieldBoard, mask: Uint8Array): MapRect[] {
  return mergeMaskToRects(mask, board.width, board.height, board.isHex ? 1 : 2).flatMap((rect) => {
    if (rect.w === rect.h) return [rect];
    return board.cellsOf(rect).map((index) => ({ ...board.point(index), w: 1, h: 1 }));
  });
}
