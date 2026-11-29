import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { FoldedHeading, formatFoldedHeadings, parseFoldedHeadings } from '@axe/domain/chat/palette-fold';

/**
 * Which headings of each piece's chat palette this reader keeps folded shut.
 *
 * Kept in this browser rather than in the room, since it is a way of reading a palette. A palette is
 * known by the name of its piece, which stays the same when the room is loaded again where its
 * identifier does not, and a heading by the key `paletteHeadingKeys` gives it.
 */
@Injectable({ providedIn: 'root' })
export class PaletteFoldService {
  private readonly held = signal<readonly FoldedHeading[]>(parseFoldedHeadings(readLocal(STORAGE_KEYS.paletteFolds)));

  /** The keys of the headings folded in the palette of the piece of this name. */
  foldedOf(piece: string): ReadonlySet<string> {
    return new Set(this.held().flatMap((entry) => (entry.piece === piece ? [entry.heading] : [])));
  }

  /** Folds or opens a heading of the palette of the piece of this name, and writes it down. */
  setFolded(piece: string, heading: string, folded: boolean): void {
    this.setAllFolded(piece, [heading], folded);
  }

  /** Folds every one of these headings of the palette of the piece of this name, or opens them all. */
  setAllFolded(piece: string, headings: readonly string[], folded: boolean): void {
    const rest = this.held().filter((entry) => entry.piece !== piece || !headings.includes(entry.heading));
    const added = folded ? headings.map((heading) => ({ piece, heading })) : [];
    const written = formatFoldedHeadings([...rest, ...added]);
    this.held.set(parseFoldedHeadings(written));
    writeLocal(STORAGE_KEYS.paletteFolds, written);
  }
}
