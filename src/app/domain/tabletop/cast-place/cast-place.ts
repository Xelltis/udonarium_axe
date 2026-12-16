import { isOffTheFloor } from '@axe/domain/tabletop/table-surface';
import type { WhiteBoard } from '@axe/domain/tabletop/white-board';

/**
 * What a board set out for characters is for: a bench, where those not in the scene wait, or a stage,
 * where those in it stand.
 */
export type CastPlace = 'bench' | 'stage';

/** Whom a bench takes in: player characters, characters of the master's, or anybody. */
export type BenchTakes = 'pc' | 'npc' | 'any';

/** What a board says about the characters on it, as much of it as is asked here. */
export type CastBoard = Pick<WhiteBoard, 'identifier' | 'place' | 'benchTakes' | 'benchSeenBy'>;

/** A piece as a place for characters asks about it: where it is, and whether it is a player's. */
export interface CastPiece {
  readonly location: { readonly name: string; readonly surface?: string; readonly bench?: string };
  readonly isNpc: boolean;
}

/**
 * What a board is set out for, or null for a board like any other, as one is that was made before
 * there were such places or says something this version does not know.
 */
export function castPlaceOf(board: Pick<WhiteBoard, 'place'>): CastPlace | null {
  const place = `${board.place ?? ''}`;
  return place === 'bench' || place === 'stage' ? place : null;
}

/** Whether a board is a bench. */
export function isBench(board: Pick<WhiteBoard, 'place'>): boolean {
  return castPlaceOf(board) === 'bench';
}

/** Whether a board is a stage. */
export function isStage(board: Pick<WhiteBoard, 'place'>): boolean {
  return castPlaceOf(board) === 'stage';
}

/** Whom a bench takes in; anybody where it says nothing this version knows. */
export function benchTakesOf(board: Pick<WhiteBoard, 'benchTakes'>): BenchTakes {
  const takes = `${board.benchTakes ?? ''}`;
  return takes === 'pc' || takes === 'npc' ? takes : 'any';
}

/**
 * Whether only the game master sees a board and who waits on it: a bench said to be so, and no
 * other board, whatever it says.
 */
export function isMastersBench(board: Pick<WhiteBoard, 'place' | 'benchSeenBy'>): boolean {
  return isBench(board) && `${board.benchSeenBy ?? ''}` === 'gm';
}

/** Whether any of the boards is set out for characters, without which nothing of them is kept at all. */
export function keepsCast(boards: readonly CastBoard[]): boolean {
  return boards.some((board) => castPlaceOf(board) !== null);
}

/**
 * The bench of a table a piece goes to when it leaves the scene, or null where none takes it: one that
 * takes its kind alone before one that takes anybody, and the first of those alike.
 */
export function benchFor(piece: Pick<CastPiece, 'isNpc'>, boards: readonly CastBoard[]): CastBoard | null {
  const kind: BenchTakes = piece.isNpc ? 'npc' : 'pc';
  const benches = boards.filter(isBench);
  return (
    benches.find((bench) => benchTakesOf(bench) === kind) ??
    benches.find((bench) => benchTakesOf(bench) === 'any') ??
    null
  );
}

/** What is read of the table to say where a piece stands among the places set out for characters. */
export interface CastGround<B extends CastBoard> {
  /** The board a piece stands or waits on; null for one on the floor, on a wall or on a board no longer there. */
  boardOf(piece: CastPiece): B | null;
  /** Whether a piece on the floor stands on the ground a stage marks out. */
  isOnStage(piece: CastPiece, stage: B): boolean;
}

/**
 * Whether a piece is in the scene played on a table: on the ground one of its stages marks out where it
 * has any, and otherwise anywhere out on the table but on a bench, whichever table the bench is of. A
 * piece put away, put out of sight or in the graveyard is not. `boards` are the table's own.
 */
export function isInScene<B extends CastBoard>(piece: CastPiece, boards: readonly B[], ground: CastGround<B>): boolean {
  if (piece.location.name !== 'table') return false;
  const on = ground.boardOf(piece);
  const stages = boards.filter(isStage);
  if (stages.length < 1) return on === null || !isBench(on);
  if (on) return stages.some((stage) => stage.identifier === on.identifier);
  return !isOffTheFloor(piece) && stages.some((stage) => ground.isOnStage(piece, stage));
}
