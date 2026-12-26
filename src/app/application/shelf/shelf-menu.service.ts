import { inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { SHELF_HANDS } from '@axe/application/shelf/shelf-hands';
import type { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';

/** The kinds of thing that can be put on the shelf and copied, by the names they are synced as. */
const KEPT_KINDS: ReadonlySet<string> = new Set([
  'character',
  'card',
  'card-stack',
  'text-note',
  'dice-symbol',
  'coin',
  'terrain',
  'table-mask',
  'floor-picture',
  'light-source',
  'white-board',
  'range',
  'table-ambience',
]);

/** Whether a thing is of a kind that can be put on the shelf and brought out of it. */
export function goesOnShelf(object: unknown): object is TabletopObject {
  return object instanceof TabletopObject && KEPT_KINDS.has(object.aliasName);
}

/** The entry the menu of anything on the table offers for putting it on this browser's shelf. */
@Injectable({ providedIn: 'root' })
export class ShelfMenuService {
  private readonly hands = inject(SHELF_HANDS);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * The entry for putting things on the shelf, one of its own each, offered to a reader who may handle the
   * first of them; none for things the shelf does not take, or where there is no shelf.
   */
  entriesFor(objects: readonly unknown[]): ContextMenuAction[] {
    const { hands } = this;
    const kept = objects.filter(goesOnShelf);
    if (!hands || kept.length < 1) return [];
    const name =
      objects.length > 1
        ? this.t('feature.shelf.menu.keepAll', { count: kept.length })
        : this.t('feature.shelf.menu.keep');
    return [{ name, writes: kept[0], action: () => void hands().then((shelf) => shelf.keep(kept)) }];
  }
}
