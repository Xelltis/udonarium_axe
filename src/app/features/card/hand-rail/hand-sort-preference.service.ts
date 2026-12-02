import { Injectable, signal } from '@angular/core';
import { readLocal, writeLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { HandSort, readHandSort } from '@axe/domain/card/hand-sort';

/**
 * How this browser lays out its hand on the rail. It is kept in this browser alone: nobody else's
 * rail follows it, the room's save leaves it out, and the order arranged by hand stays as it was.
 */
@Injectable({ providedIn: 'root' })
export class HandSortPreferenceService {
  private readonly _sort = signal<HandSort>(readHandSort(readLocal(STORAGE_KEYS.handSort)));
  /** The way the rail lays the hand out, as this browser last left it; the arrangement by hand at first. */
  readonly sort = this._sort.asReadonly();

  /**
   * Lays the hand out another way and has this browser keep the choice. Where the browser refuses to
   * keep it, it still holds while the page is open.
   */
  setSort(sort: HandSort): void {
    this._sort.set(sort);
    writeLocal(STORAGE_KEYS.handSort, sort);
  }
}
