import { TranslateFn } from '@axe/application/i18n/translate.token';
import { buildCastMenu, type CastMover } from '@axe/application/ui/cast-context-menu';
import { ContextMenuAction, ContextMenuSeparator } from '@axe/application/ui/context-menu.service';
import { buildPictureEffectMenu, type PictureEffectChanger } from '@axe/application/ui/picture-effect-context-menu';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { copyBeside } from '@axe/application/ui/tabletop-context-menu-actions';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { canRoleSeeHidden } from '@axe/domain/peer/peer-role';
import { FloorPicture, hasRoomForFloorPicture } from '@axe/domain/tabletop/floor-picture';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { isLockedInPlace } from '@axe/domain/tabletop/lockable';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { isWithheldHere } from '@axe/domain/tabletop/withheld';

export interface MultiSelectionContextDeps {
  readonly t: TranslateFn;
  readonly selectionSignalService: SelectionSignalService;
  readonly gridSize: number;
  /** Whether this seat may copy or put away a selected object (`RolePermissionService.canHandle`). */
  readonly mayHandle: (object: TabletopObject) => boolean;
  /** Throws whatever dice are among the selection. Left out where nothing can throw them. */
  readonly rollDice?: (dice: DiceSymbol[]) => void;
  /** The pieces the selected dice can be put away into, and how to do it. */
  readonly diceOwners?: { identifier: string; name: string }[];
  readonly storeDice?: (dice: DiceSymbol[], ownerIdentifier: string) => void;
  /** Tells this seat that pictures laid on the floor were left out of the copies, their table holding as many as it may. */
  readonly tellNoRoomForFloorPictures?: () => void;
  /**
   * Changes the effects on the pictures of the pieces among the selection, those it lets this seat
   * change, all together (see {@link buildPictureEffectMenu}). Left out where they are not offered.
   */
  readonly pictureEffects?: PictureEffectChanger;
  /** Takes the pieces among the selection into the scene and back to a bench; see {@link buildCastMenu}. */
  readonly cast?: CastMover;
}

/**
 * Builds the context menu for several selected pieces at once.
 *
 * It offers copying the unlocked pieces this seat may handle, where it may make things besides
 * (`ContextMenuAction.makes`), and sending them to the graveyard, where it may handle any of the
 * selection at all, and clearing the selection.
 * A picture laid on the floor is copied while its table has room for it, counted again after each
 * copy, and is never sent to the graveyard: it lies on the map rather than standing on it, and is taken
 * away by deleting it. Where the caller supplies the means, it says once that pictures were left out,
 * throws or stores the dice among them whose faces this seat may read, as {@link DiceSymbol.isOpenTo}
 * says, takes the characters among them into the scene or back to a bench, and lays a state on their
 * pictures or takes their effects off, passing over the characters whose effects this seat may not change.
 */
export function buildMultiSelectionContextMenu(
  objects: readonly TabletopObject[],
  deps: MultiSelectionContextDeps
): ContextMenuAction[] {
  const { t, selectionSignalService, gridSize, rollDice, diceOwners, storeDice, tellNoRoomForFloorPictures } = deps;
  const count = objects.length;
  const handled = objects.filter((o) => deps.mayHandle(o));
  const movable = handled.filter((o) => !isLockedInPlace(o));
  const seesHidden = canRoleSeeHidden(PeerCursor.myRole);
  const dice = objects.filter((o): o is DiceSymbol => o instanceof DiceSymbol && o.isOpenTo(seesHidden));
  const characters = objects.filter((o): o is GameCharacter => o instanceof GameCharacter);
  const pictureEffects = deps.pictureEffects ? buildPictureEffectMenu(characters, deps.pictureEffects, t) : [];
  const castMoves = deps.cast ? buildCastMenu(characters, deps.cast, t) : [];

  const putAway: ContextMenuAction[] =
    handled.length < 1
      ? []
      : [
          {
            name: t('feature.tabletop.selection.copyAll'),
            makes: 'thing',
            action: () => {
              // A part whose body is copied too comes with the body's copy, not as one more part of the body.
              const withBody = (obj: TabletopObject) =>
                obj instanceof GameCharacter &&
                obj.isWrittenAsPart &&
                movable.some((one) => one.identifier === obj.ridingOn);
              const cloned: string[] = [];
              let leftOut = false;
              for (const obj of movable.filter((one) => !isWithheldHere(one) && !withBody(one))) {
                if (obj instanceof FloorPicture && !roomBeside(obj)) leftOut = true;
                else cloned.push(copyBeside(obj, gridSize).identifier);
              }
              if (leftOut) tellNoRoomForFloorPictures?.();
              if (cloned.length > 0) selectionSignalService.replaceSelection(cloned);
            },
          },
          {
            name: t('feature.tabletop.selection.moveAllGraveyard'),
            action: () => {
              for (const obj of movable) {
                if (!(obj instanceof FloorPicture)) obj.setLocation('graveyard');
              }
              selectionSignalService.clearSelection();
            },
          },
          ContextMenuSeparator,
        ];

  return [
    {
      name: t('feature.tabletop.selection.countLabel', { count }),
      action: undefined,
    },
    ContextMenuSeparator,
    // One throw of a handful, which reads as one line in the chat.
    ...(rollDice && dice.length > 0
      ? [
          {
            name: t('feature.tabletop.selection.rollAllDice', { count: dice.length }),
            action: () => rollDice(dice),
          },
        ]
      : []),
    // A handful is put away in one go, which is how it was laid out.
    ...(storeDice && dice.length > 0 && (diceOwners ?? []).length > 0
      ? [
          {
            name: t('feature.tabletop.selection.storeAllDice', { count: dice.length }),
            action: undefined,
            subActions: (diceOwners ?? []).map((owner) => ({
              name: owner.name,
              action: () => storeDice(dice, owner.identifier),
            })),
          } as ContextMenuAction,
        ]
      : []),
    ...(rollDice && dice.length > 0 ? [ContextMenuSeparator] : []),
    ...(castMoves.length > 0 ? [...castMoves, ContextMenuSeparator] : []),
    ...(pictureEffects.length > 0 ? [...pictureEffects, ContextMenuSeparator] : []),
    ...putAway,
    {
      name: t('feature.tabletop.selection.clear'),
      action: () => selectionSignalService.clearSelection(),
    },
  ];
}

/** Whether the table a picture lies on has room for one more beside it, as a copy of it would be. */
function roomBeside(picture: FloorPicture): boolean {
  const table = picture.parent;
  return table instanceof GameTable && hasRoomForFloorPicture(table);
}

export interface TryBuildMultiSelectionContextMenuOptions {
  readonly self: TabletopObject;
  readonly selectionSignalService: SelectionSignalService;
  readonly objectStore: ObjectStore;
  readonly t: TranslateFn;
  readonly gridSize: number;
  readonly mayHandle: (object: TabletopObject) => boolean;
  readonly rollDice?: (dice: DiceSymbol[]) => void;
  readonly diceOwners?: { identifier: string; name: string }[];
  readonly storeDice?: (dice: DiceSymbol[], ownerIdentifier: string) => void;
  readonly tellNoRoomForFloorPictures?: () => void;
  readonly pictureEffects?: PictureEffectChanger;
  readonly cast?: CastMover;
}

/**
 * The multi-selection menu for a right-click on a piece, or null where the piece should get its own
 * menu.
 *
 * Null unless the clicked piece is part of a selection of more than one piece that can still be
 * found in the object store.
 */
export function tryBuildMultiSelectionContextMenu(
  options: TryBuildMultiSelectionContextMenuOptions
): ContextMenuAction[] | null {
  const {
    self,
    selectionSignalService,
    objectStore,
    t,
    gridSize,
    mayHandle,
    rollDice,
    diceOwners,
    storeDice,
    tellNoRoomForFloorPictures,
    pictureEffects,
    cast,
  } = options;
  if (selectionSignalService.selectionSize() <= 1) return null;
  const selected = selectionSignalService.selectedObjects();
  if (!selected.has(self.identifier)) return null;
  const objects: TabletopObject[] = [];
  for (const id of selected) {
    const obj = objectStore.get<TabletopObject>(id);
    if (obj) objects.push(obj);
  }
  if (objects.length <= 1) return null;
  return buildMultiSelectionContextMenu(objects, {
    t,
    selectionSignalService,
    gridSize,
    mayHandle,
    rollDice,
    diceOwners,
    storeDice,
    tellNoRoomForFloorPictures,
    pictureEffects,
    cast,
  });
}
