import { InjectionToken } from '@angular/core';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';

/**
 * What builds the groups the menu of a selection offers for how the things among it are shown, what
 * state they are in, and who sees and owns them, as the menu of one of them offers each alone, led by
 * making the others parts of the one the menu was opened on.
 */
export interface SelectionMenuGroups {
  /**
   * The groups for the things selected, each where it changes any of them for this seat; none where none
   * does. `clicked` is the one of them the menu was opened on.
   */
  groupsFor(objects: readonly TabletopObject[], clicked: TabletopObject): ContextMenuAction[];
}

/**
 * Fetches what builds those groups (see {@link SelectionMenuGroups}). Handed in from the composition
 * root, since the features that know how a piece is shown and disclosed may not be imported here, and
 * fetched apart from the code the page starts with. Left unprovided, as in a test of the menu alone,
 * it is null, and the menu of a selection offers none of them.
 */
export const SELECTION_MENU_GROUPS = new InjectionToken<(() => Promise<SelectionMenuGroups>) | null>(
  'SELECTION_MENU_GROUPS',
  { providedIn: 'root', factory: () => null }
);
