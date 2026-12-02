import { clampOr } from '@axe/core/util/clamp';

/**
 * The fewest and most cells a piece may be across, as the slider on its sheet, the piece maker and
 * the AI's tools give it.
 */
export const PIECE_SIZE_MIN_CELLS = 0.5;
export const PIECE_SIZE_MAX_CELLS = 20;

/** How far the slider for a piece's size moves at a time, in cells. */
export const PIECE_SIZE_STEP_CELLS = 0.5;

/** A piece's size held within its bounds, or the fallback where it is not a number. */
export function clampPieceSize(value: number, fallback: number): number {
  return clampOr(value, PIECE_SIZE_MIN_CELLS, PIECE_SIZE_MAX_CELLS, fallback);
}
