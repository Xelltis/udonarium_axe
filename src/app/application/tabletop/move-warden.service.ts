import { Injectable, signal } from '@angular/core';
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
   * Walks a piece along a way it was given, the first point of which is where it stands, and answers whether
   * it goes anywhere; null for a piece it has no say in, which walks as any does.
   */
  walk(piece: GameCharacter, way: readonly CellPoint[]): Promise<boolean> | null;
  /**
   * Whether it has its own say in how far a piece goes just now, which what the rules of the room reach is
   * then not drawn over. Read within a computation, it is followed.
   */
  saysHowFar(piece: GameCharacter): boolean;
  /**
   * How high a piece in a hand stands as it is carried over a point of the table, in table pixels: on
   * the ground it would walk onto there from where it was taken up, rather than on whatever stands
   * under it; null for a piece it has no say in, which stands on what is under it as any does.
   */
  footingAt(piece: GameCharacter, x: number, y: number): number | null;
}

/** Holds whoever has a say in how pieces get about now; nobody, in a room on no adventure. */
@Injectable({ providedIn: 'root' })
export class MoveWardenService {
  private readonly held = signal<MoveWarden | null>(null);

  get current(): MoveWarden | null {
    return this.held();
  }
  set current(warden: MoveWarden | null) {
    this.held.set(warden);
  }
}
