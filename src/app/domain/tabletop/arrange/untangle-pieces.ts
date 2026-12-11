import { GameCharacter } from '@axe/domain/character/game-character';
import { ArrangeResult } from '@axe/domain/tabletop/arrange/arrange-rows';
import { CellBits } from '@axe/domain/tabletop/fog/cell-bits';
import { CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { GatherSpot, gatherSpotsAround, pieceCoverOn } from '@axe/domain/tabletop/move/gather-cells';
import { forEachCellCovered } from '@axe/domain/tabletop/move/move-grid';
import { pieceCellOf } from '@axe/domain/tabletop/move/piece-on-grid';

/** A piece standing on the floor as an overlap is judged: the cells it covers and the heights it spans. */
interface StandingPiece {
  readonly piece: GameCharacter;
  readonly cells: ReadonlySet<number>;
  readonly bottom: number;
  readonly top: number;
}

/**
 * The pieces to shift off the ones they overlap.
 *
 * Two pieces overlap where they cover a cell in common and their heights, from the bottom of each
 * to its bottom and size, cross. Of those that overlap the larger stays where it is, and of two the
 * same size the one given first. A piece that `mayMove` says this seat may not move stays where it
 * is too, and counts as standing there for the rest. Answered in the order they are to be shifted,
 * the larger first.
 *
 * The pieces are the ones on the floor of the table in the order the room holds them, those riding
 * or held or part of another left out by the caller, as they go where that one goes.
 */
export function piecesToShift(
  grid: CellGrid,
  gridSize: number,
  pieces: readonly GameCharacter[],
  mayMove: (piece: GameCharacter) => boolean
): GameCharacter[] {
  if (grid.sizePx <= 0 || gridSize <= 0) return [];
  const ranked = pieces.map((piece, index) => ({ piece, index, size: Math.max(1, piece.size) }));
  ranked.sort((a, b) => b.size - a.size || a.index - b.index);
  const staying: StandingPiece[] = [];
  const shifting: GameCharacter[] = [];
  for (const { piece } of ranked) {
    const standing = standingOf(grid, gridSize, piece);
    if (staying.some((other) => overlaps(standing, other)) && mayMove(piece)) shifting.push(piece);
    else staying.push(standing);
  }
  return shifting;
}

/**
 * Where each piece to shift goes: the nearest cell to the one it stands on with room for it, as a
 * party is gathered, in the order given, each taking the ground it is given from those after it.
 * Ground already taken, by a piece staying or a wall, is passed over; a piece that finds no room
 * within reach is answered as left.
 */
export function shiftSpotsFor(
  grid: CellGrid,
  gridSize: number,
  pieces: readonly GameCharacter[],
  taken: CellBits
): ArrangeResult {
  const ground = taken.copy();
  const spots: GatherSpot[] = [];
  const left: GameCharacter[] = [];
  for (const piece of pieces) {
    const start = grid.sizePx > 0 ? pieceCellOf(grid, piece, gridSize) : -1;
    const [spot] = start >= 0 ? gatherSpotsAround(grid, gridSize, start, [piece], ground) : [];
    if (!spot) {
      left.push(piece);
      continue;
    }
    pieceCoverOn(grid, gridSize, piece, spot.cell, (cell) => ground.set(cell));
    spots.push(spot);
  }
  return { spots, left };
}

function standingOf(grid: CellGrid, gridSize: number, piece: GameCharacter): StandingPiece {
  const span = Math.max(1, piece.size) * gridSize;
  const { x, y } = piece.location;
  const cells = new Set<number>();
  forEachCellCovered(grid, x, y, x + span - 1, y + span - 1, (cell) => cells.add(cell));
  const bottom = piece.altitude * gridSize + piece.posZ;
  return { piece, cells, bottom, top: bottom + span };
}

function overlaps(a: StandingPiece, b: StandingPiece): boolean {
  if (a.bottom >= b.top || b.bottom >= a.top) return false;
  for (const cell of a.cells) if (b.cells.has(cell)) return true;
  return false;
}
