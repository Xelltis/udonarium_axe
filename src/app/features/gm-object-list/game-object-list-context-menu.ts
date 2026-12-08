import type { TranslateFn } from '@axe/application/i18n/translate.token';
import { ContextMenuAction, ContextMenuSeparator } from '@axe/application/ui/context-menu.service';
import { buildLockToggleAction } from '@axe/application/ui/tabletop-context-menu-actions';

/** Where the list sends an object of a row: onto the table, to the shared place, or to the graveyard. */
export type ObjectRowDestination = 'table' | 'common' | 'graveyard';

/** What the menu of an object's row in the list does, as the panel does it to that object. */
export interface ObjectRowHands {
  /** Finds the object on the table; null where it is not on the table, which offers no finding. */
  readonly focus: (() => void) | null;
  readonly openDetail: () => void;
  readonly moveTo: (destination: ObjectRowDestination) => void;
  readonly setLocked: (next: boolean) => void;
  readonly remove: () => void;
}

/** The entries the menu of an object's row takes from the table's own menu of the object. */
export interface ObjectRowAround {
  /** Putting it on another surface of the table (`buildSurfaceSwitchContextMenu`). */
  readonly surfaces: readonly ContextMenuAction[];
  /** Copying it beside itself (`buildCopyAction`). */
  readonly copy: ContextMenuAction;
  /** Who it is shown to (`buildDisclosureContextMenu`); none for an object kept from nobody. */
  readonly disclosure: readonly ContextMenuAction[];
}

/**
 * The menu of an object's row in the game master's list of objects: finding it on the table where it is
 * there, its sheet, sending it to the table, the shared place or the graveyard, the surface it stands on,
 * its lock, a copy of it, who it is shown to, and deleting it.
 */
export function buildObjectRowMenu(
  locked: boolean,
  hands: ObjectRowHands,
  around: ObjectRowAround,
  t: TranslateFn
): ContextMenuAction[] {
  return [
    ...focusEntry(hands.focus, t),
    { name: t('feature.gmObjectList.menu.detail'), action: () => hands.openDetail() },
    ContextMenuSeparator,
    {
      name: t('feature.gmObjectList.menu.move'),
      subActions: [
        { name: t('feature.gmObjectList.menu.moveTable'), action: () => hands.moveTo('table') },
        { name: t('feature.gmObjectList.menu.moveCommon'), action: () => hands.moveTo('common') },
        { name: t('feature.gmObjectList.menu.moveGraveyard'), action: () => hands.moveTo('graveyard') },
      ],
    },
    ...around.surfaces,
    ContextMenuSeparator,
    buildLockToggleAction(locked, (next) => hands.setLocked(next), t),
    around.copy,
    ...around.disclosure,
    ContextMenuSeparator,
    { name: t('feature.gmObjectList.menu.delete'), action: () => hands.remove() },
  ];
}

/** What the menu of a floor picture's row in the list does, as the panel does it to that picture. */
export interface FloorPictureRowHands {
  /** Finds the picture on the table; null where it is not on the table, which offers no finding. */
  readonly focus: (() => void) | null;
  readonly edit: () => void;
  readonly setLocked: (next: boolean) => void;
  readonly copy: () => void;
  readonly remove: () => void;
}

/**
 * The menu of a picture laid on the floor in the game master's list of objects: finding it on the table,
 * its sheet, its lock, a copy of it beside it and deleting it. It lies on its table alone, so it is sent
 * nowhere else.
 */
export function buildFloorPictureRowMenu(
  locked: boolean,
  hands: FloorPictureRowHands,
  t: TranslateFn
): ContextMenuAction[] {
  return [
    ...focusEntry(hands.focus, t),
    { name: t('feature.floorPicture.menu.edit'), action: () => hands.edit() },
    ContextMenuSeparator,
    buildLockToggleAction(locked, (next) => hands.setLocked(next), t),
    { name: t('feature.tabletop.contextMenu.copy'), action: () => hands.copy() },
    ContextMenuSeparator,
    { name: t('feature.gmObjectList.menu.delete'), action: () => hands.remove() },
  ];
}

/** The entry that finds a row's object on the table, where it is there. */
function focusEntry(focus: (() => void) | null, t: TranslateFn): ContextMenuAction[] {
  return focus ? [{ name: t('feature.gmObjectList.menu.focus'), action: () => focus() }] : [];
}
