import { InjectionToken } from '@angular/core';
import type { DataElement } from '@axe/domain/data/data-element';
import type { TabletopObject } from '@axe/domain/tabletop/tabletop-object';

/** What puts things on this browser's shelf and copies them, asking and telling the reader as it goes. */
export interface ShelfHands {
  /** Puts things off the table on the shelf, each as a thing of its own. */
  keep(objects: readonly TabletopObject[]): Promise<void>;
  /** Puts a sheet on the shelf to fill in again, under a name: the whole of one, or a section or group of it. */
  keepSheet(element: DataElement, name: string, isWhole: boolean): Promise<void>;
  /** Copies things, to be pasted in this room or in any other this browser has open. */
  copy(objects: readonly TabletopObject[]): Promise<void>;
  /** Lays what was last copied on the table, under the pointer, or in the middle of what is in view. */
  paste(): Promise<void>;
}

/**
 * Fetches what works the shelf (see {@link ShelfHands}). Handed in from the composition root, as the menus of
 * things on the table and the keys may not import the feature that shows the shelf, and fetched apart from
 * the code the page starts with. Left unprovided, as in a test of one menu alone, it is null, and nothing
 * offers the shelf.
 */
export const SHELF_HANDS = new InjectionToken<(() => Promise<ShelfHands>) | null>('SHELF_HANDS', {
  providedIn: 'root',
  factory: () => null,
});
