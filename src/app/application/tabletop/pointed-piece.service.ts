import { computed, inject, Injectable, type Signal, signal } from '@angular/core';
import { MoveWardenService } from '@axe/application/tabletop/move-warden.service';
import type { GameCharacter } from '@axe/domain/character/game-character';
import {
  pictureEffect,
  readPictureEffects,
  withPictureEffect,
  writePictureEffects,
} from '@axe/domain/character/picture-effect';

/** The colour a piece pointed out glows at its edge in, and what else marks it is drawn in. */
export const POINTED_PIECE_COLOUR = '#f0a43c';

/**
 * The piece a press would take up where the pointer rests over the table, as a table whose pieces get
 * about by an adventure's rules points it out to this seat alone; nothing where there is none. The table
 * draws its picture with a glowing edge (see {@link pointedLookOf}), and whoever points it out lays what
 * else marks it.
 */
@Injectable({ providedIn: 'root' })
export class PointedPieceService {
  private readonly wardens = inject(MoveWardenService);
  private readonly pointed = signal<GameCharacter | null>(null);
  private readonly followed = signal(false);
  /** Whether each piece is the one pointed out, kept for as long as the piece is. */
  private readonly pointedOf = new WeakMap<GameCharacter, Signal<boolean>>();

  /** The piece pointed out now, or null. */
  readonly piece = this.pointed.asReadonly();

  /**
   * Whether the piece the pointer is over on the table is the piece pointed out, the one a press there
   * would take up, rather than any piece whose box on the screen it is in, which takes in more than the
   * piece: on a table whose pieces get about by an adventure's rules, while something points pieces out
   * as the pointer passes (see {@link follow}). The detail of a piece and the handles that turn it then
   * come out for the piece pointed out alone, and not for a piece behind a door pointed at.
   */
  readonly followsPress = computed(() => this.followed() && this.wardens.current !== null);

  /** Says something points pieces out as the pointer passes over the table, until the function answered is called. */
  follow(): () => void {
    this.followed.set(true);
    return () => {
      this.followed.set(false);
      this.pointed.set(null);
    };
  }

  /** Points a piece out, or none. */
  point(piece: GameCharacter | null): void {
    this.pointed.set(piece);
  }

  /**
   * Whether a piece is the one pointed out now. Read in a computation, it is followed only as that
   * changes for this piece, so that pointing another out draws again only the two of them.
   */
  isPointed(piece: GameCharacter): boolean {
    let pointed = this.pointedOf.get(piece);
    if (!pointed) {
      pointed = computed(() => this.pointed() === piece);
      this.pointedOf.set(piece, pointed);
    }
    return pointed();
  }
}

/**
 * The effects a piece's picture shows, as a code `readPictureEffects` reads, with the edge of the piece
 * pointed out glowing in its colour, in place of any edge of its own.
 */
export function pointedLookOf(code: string): string {
  const effects = withPictureEffect(readPictureEffects(code), pictureEffect('glow', POINTED_PIECE_COLOUR));
  return writePictureEffects(effects, code);
}
