import { TranslateFn } from '@axe/application/i18n/translate.token';
import { ContextMenuAction, ContextMenuSeparator } from '@axe/application/ui/context-menu.service';
import type { PieceMenuModel } from '@axe/application/ui/piece-context-menu.service';
import { buildDeleteAction, buildLockToggleAction } from '@axe/application/ui/tabletop-context-menu-actions';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';

/** What the menu of a picture laid on the floor does once an entry is chosen. */
export interface FloorPictureMenuHands {
  /** Opens its sheet. */
  edit(): void;
  /** Asks for another picture and lays it in its place. */
  changePicture(): void;
  /** Locks it in place, or lets it go. */
  setLocked(locked: boolean): void;
  /** Puts it over every other picture laid on the floor of its table. */
  bringToFront(): void;
  /** Puts it under every other picture laid on the floor of its table. */
  sendToBack(): void;
  /** Lays a copy of it beside it. */
  copy(): void;
  /** Puts it out of sight until a switch or the table's menu brings it back; null for a seat that may not. */
  readonly conceal: (() => void) | null;
}

/**
 * The menu of a picture laid on the floor: opening its sheet and changing its picture, its switches,
 * locking it, putting it over or under the other pictures, copying it, deleting it and, for the master,
 * putting it out of sight; then what lies over it at the point and what can be made there. The
 * rotating menu shows the same entries in groups.
 */
export function buildFloorPictureContextMenu(
  picture: FloorPicture,
  hands: FloorPictureMenuHands,
  around: {
    readonly overlap: readonly ContextMenuAction[];
    readonly create: readonly ContextMenuAction[];
    /** The entries for the switches on it. Left out for none. */
    readonly switches?: readonly ContextMenuAction[];
  },
  t: TranslateFn
): PieceMenuModel {
  const look: ContextMenuAction[] = [
    { name: t('feature.floorPicture.menu.edit'), action: () => hands.edit() },
    { name: t('feature.floorPicture.menu.changePicture'), action: () => hands.changePicture() },
    { name: t('feature.tabletop.contextMenu.moveToTopmost'), action: () => hands.bringToFront() },
    { name: t('feature.tabletop.contextMenu.moveToBottommost'), action: () => hands.sendToBack() },
  ];
  const object: ContextMenuAction[] = [
    ...(around.switches ?? []),
    buildLockToggleAction(picture.isLock, (locked) => hands.setLocked(locked), t),
    { name: t('feature.tabletop.contextMenu.copy'), makes: 'thing', action: () => hands.copy() },
    buildDeleteAction(picture, t),
    ...(hands.conceal ? [{ name: t('feature.boardSwitch.menu.conceal'), action: hands.conceal }] : []),
  ];
  const create: ContextMenuAction = {
    name: t('feature.tabletop.contextMenu.createObject'),
    action: undefined,
    makes: 'thing',
    subActions: [...around.create],
  };
  return {
    actions: [
      ...(around.overlap.length > 0 ? [...around.overlap, ContextMenuSeparator] : []),
      ...look,
      ContextMenuSeparator,
      ...object,
      ContextMenuSeparator,
      create,
    ],
    radialGroups: [
      { name: t('feature.floorPicture.menu.radialLook'), icon: 'wallpaper', actions: look },
      {
        name: t('feature.tabletop.contextMenu.radialObject'),
        icon: 'settings',
        actions: [...around.overlap, ...object, create],
      },
    ],
  };
}

/** A picture laid on the floor and locked in place at a point of the table, as the table's menu offers it. */
export interface LockedFloorPictureEntry {
  /** What it is called. */
  readonly name: string;
  /** Lets it go, so it can be taken hold of again. */
  readonly unlock: () => void;
  /** Opens its sheet. */
  readonly edit: () => void;
}

/**
 * The entries the table's menu adds for the pictures laid on the floor and locked in place at the point
 * it was opened at, the nearest first: each named as a picture laid on the floor, holding the ways to
 * let it go and to open its sheet, which a press on it no longer reaches.
 */
export function buildLockedFloorPictureMenu(
  entries: readonly LockedFloorPictureEntry[],
  t: TranslateFn
): ContextMenuAction[] {
  const kind = t('feature.tabletop.contextMenu.aliasFloorPicture');
  return entries.map((entry) => ({
    name: entry.name.trim() ? `${kind}: ${entry.name.trim()}` : kind,
    action: undefined,
    subActions: [
      {
        name: t('feature.tabletop.contextMenu.unlock'),
        action: () => {
          entry.unlock();
          SoundEffect.play(PresetSound.unlock);
        },
      },
      { name: t('feature.floorPicture.menu.edit'), action: () => entry.edit() },
    ],
  }));
}
