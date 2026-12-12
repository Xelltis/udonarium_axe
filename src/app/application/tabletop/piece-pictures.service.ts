import { Injectable, signal, type WritableSignal } from '@angular/core';
import type { PickPoint2 } from '@axe/domain/tabletop/pick/pick-geometry';
import type { PagePaper } from '@axe/domain/tabletop/world/table-sprites';

/**
 * A part of a piece as a picture: where the picture is, how big the page lays the part out, and
 * where its top left corner lies off the piece's own corner, which is nowhere off it where not given.
 */
export interface PiecePicture {
  readonly url: string;
  readonly widthPx: number;
  readonly heightPx: number;
  readonly offsetX?: number;
  readonly offsetY?: number;
  /**
   * The parts of the picture a press takes the piece by, as polygons in its pixels from its top left
   * corner, where only what is painted takes it; the whole picture where not given.
   */
  readonly pickAreas?: readonly (readonly PickPoint2[])[];
  /**
   * The colour the part is painted under what it shows, and how opaque, where the page tells it: what
   * a piece seen from behind is drawn in.
   */
  readonly paper?: PagePaper;
}

/** A picture drawn for a look, shared by every piece that looks so. */
interface SharedPicture {
  /** Where the picture is once it is drawn, or null where it could not be. */
  readonly url: Promise<string | null>;
  /** How many have been given the picture's url and have not let go of it. */
  holders: number;
}

/**
 * The pictures of the parts of pieces the page lays out itself, which the canvas draws those pieces
 * with: a note's text, or a mask cut to its open cells, is laid out by the page, so the page's piece
 * takes a picture of its own part and hands the picture here. A picture is drawn once for a look,
 * and pieces that look the same share it, as the pedestals of pieces of one size do, so the canvas
 * reads it once.
 */
@Injectable({ providedIn: 'root' })
export class PiecePicturesService {
  private readonly held = new Map<string, PiecePicture>();
  /**
   * The picture of each piece something has read, followed piece by piece, so that taking one
   * piece's picture again wakes only what reads that piece's.
   */
  private readonly followed = new Map<string, WritableSignal<PiecePicture | null>>();
  private pending = 0;
  /** The pictures drawn for looks, each by the look it was drawn for. */
  private readonly looks = new Map<string, SharedPicture>();
  /** The look each picture drawn for a look was drawn for, by its url. */
  private readonly lookAt = new Map<string, string>();

  /** The picture of a piece, or null while there is none. Follows the pictures handed over for that piece. */
  pictureOf(identifier: string): PiecePicture | null {
    let one = this.followed.get(identifier);
    if (!one) {
      one = signal(this.held.get(identifier) ?? null);
      this.followed.set(identifier, one);
    }
    return one();
  }

  /** How many pictures of pieces are being taken now, each to be handed over once it is. */
  taking(): number {
    return this.pending;
  }

  /** Counts a picture as being taken until it is, or until taking it fails. */
  async whileTaking<T>(picture: Promise<T>): Promise<T> {
    this.pending++;
    try {
      return await picture;
    } finally {
      this.pending--;
    }
  }

  /**
   * The url of the picture of a look, drawn by `draw` only where no picture of the same look is held
   * or being drawn. The url is held for the caller until the caller lets go of it, by showing it for a
   * piece and then letting go of that piece's picture, or by `letGo`; the picture goes once nothing
   * holds it. Null where the picture could not be drawn, which holds nothing.
   */
  pictureOfLook(look: string, draw: () => Promise<Blob | null>): Promise<string | null> {
    let shared = this.looks.get(look);
    if (!shared) {
      shared = { url: this.drawnFor(look, draw), holders: 0 };
      this.looks.set(look, shared);
    }
    shared.holders++;
    return shared.url;
  }

  /** Lets go of a picture held, which goes once nothing holds it. */
  letGo(url: string): void {
    const look = this.lookAt.get(url);
    const shared = look === undefined ? undefined : this.looks.get(look);
    if (shared && --shared.holders > 0) return;
    if (look !== undefined) {
      this.looks.delete(look);
      this.lookAt.delete(url);
    }
    URL.revokeObjectURL(url);
  }

  /** Takes the picture of a piece, letting go of the one it had. */
  show(identifier: string, picture: PiecePicture): void {
    const before = this.held.get(identifier);
    if (before?.url === picture.url && !this.lookAt.has(picture.url)) return;
    this.held.set(identifier, picture);
    this.followed.get(identifier)?.set(picture);
    if (before) this.letGo(before.url);
  }

  /** Lets go of the picture of a piece, as once the piece is gone or the page draws it itself again. */
  forget(identifier: string): void {
    const before = this.held.get(identifier);
    if (!before) return;
    this.held.delete(identifier);
    this.followed.get(identifier)?.set(null);
    this.letGo(before.url);
  }

  /** Draws the picture of a look, and notes the look it is of; forgets the look where it cannot be drawn. */
  private async drawnFor(look: string, draw: () => Promise<Blob | null>): Promise<string | null> {
    let picture: Blob | null = null;
    try {
      picture = await draw();
    } finally {
      if (!picture) this.looks.delete(look);
    }
    if (!picture) return null;
    const url = URL.createObjectURL(picture);
    this.lookAt.set(url, look);
    return url;
  }
}
