import { Injectable } from '@angular/core';
import type { GameCharacter } from '@axe/domain/character/game-character';
import type { CellPoint } from '@axe/domain/tabletop/fog/cell-grid';

/**
 * Somebody with a say of their own in how pieces get about, besides the room's rules for it, as an
 * adventure has while the room is on one.
 */
export interface MoveWarden {
  /** Told of a piece a hand has taken up to carry. */
  lifted(piece: GameCharacter): void;
  /** Told that the hand has let go, wherever that left the piece. */
  released(): void;
  /** Puts pieces a hand has just put down where they may come to stand, before anything follows from it. */
  setDown(pieces: readonly GameCharacter[]): void;
  /**
   * Walks a piece along a way it was given, the first point of which is where it stands; null for a piece
   * it has no say in, which walks as any does.
   */
  walk(piece: GameCharacter, way: readonly CellPoint[]): Promise<void> | null;
}

/** Holds whoever has a say in how pieces get about now; nobody, in a room on no adventure. */
@Injectable({ providedIn: 'root' })
export class MoveWardenService {
  current: MoveWarden | null = null;
}
