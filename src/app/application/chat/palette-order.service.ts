import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { inKeptOrder, keptOrderAfter, parsePaletteOrder } from '@axe/domain/chat/palette-order';

/**
 * The order this reader has the palettes of the pieces stand in, wherever they are out.
 *
 * Kept in this browser rather than in the room, since it is a way of reading them. A palette is known by the
 * name of its piece, as its folds are (`PaletteFoldService`): it stays the same when the room is loaded again
 * where the identifier of the piece does not, so a campaign has its order at its next session.
 */
@Injectable({ providedIn: 'root' })
export class PaletteOrderService {
  private readonly held = signal<readonly string[]>(parsePaletteOrder(readLocal(STORAGE_KEYS.paletteOrder)));

  /** Things in the order kept for their names, those never put in order last. */
  arrange<Thing>(things: readonly Thing[], nameOf: (thing: Thing) => string): Thing[] {
    return inKeptOrder(things, nameOf, this.held());
  }

  /** Keeps the order some names were put in, and writes it down. */
  keep(names: readonly string[]): void {
    this.held.update((held) => keptOrderAfter(held, names));
    writeLocal(STORAGE_KEYS.paletteOrder, JSON.stringify(this.held()));
  }
}
