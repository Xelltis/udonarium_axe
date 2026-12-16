import { DestroyRef, inject, Injectable, InjectionToken, Injector, Type } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerCoordinate } from '@axe/application/input/pointer-device.service';
import { PartyService } from '@axe/application/party/party.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { FloorPictureService } from '@axe/application/tabletop/floor-picture.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import {
  type DiceCreateDialogOption,
  type DiceCreateRequest,
  getDiceMenuItems,
} from '@axe/application/tabletop/tabletop-action-helpers';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import type { CastPlace } from '@axe/domain/tabletop/cast-place/cast-place';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import type { DeckBuilderResult } from '@axe/features/card/deck-builder-dialog/deck-builder-dialog.component';
import {
  buildCreateObjectMenu,
  buildGatherPartyMenu,
  buildTableCreateMenuGroups,
  CreateEntry,
  createEntryGroups,
  CreateMenuHands,
  CreateObjectMenu,
} from '@axe/features/tabletop/create-menu/create-object-context-menu';
import { FloorPicturePickerService } from '@axe/features/tabletop/floor-picture/floor-picture-picker.service';

/**
 * Fetches the dialogue for making several dice at once, the first time it is asked for, being
 * seldom wanted. The specs hand in one of their own.
 */
export const DICE_CREATE_DIALOG_LOADER = new InjectionToken<() => Promise<Type<unknown>>>('DICE_CREATE_DIALOG_LOADER', {
  providedIn: 'root',
  factory: () => () =>
    import('@axe/features/dice/dice-symbol-create-dialog/dice-symbol-create-dialog.component').then(
      (m) => m.DiceSymbolCreateDialogComponent
    ),
});

/**
 * Fetches the dialogue for making a deck out of the pictures under a tag, the first time it is asked
 * for. The specs hand in one of their own.
 */
export const DECK_BUILDER_DIALOG_LOADER = new InjectionToken<() => Promise<Type<unknown>>>(
  'DECK_BUILDER_DIALOG_LOADER',
  {
    providedIn: 'root',
    factory: () => () =>
      import('@axe/features/card/deck-builder-dialog/deck-builder-dialog.component').then(
        (m) => m.DeckBuilderDialogComponent
      ),
  }
);

/**
 * What the table can have made on it, as its right-click menu and the dock of things to place offer
 * it, and its gather-a-party menu, with what they need from the room.
 */
@Injectable({ providedIn: 'root' })
export class CreateObjectMenuService implements CreateObjectMenu {
  private readonly injector = inject(Injector);
  private readonly destroyRef = inject(DestroyRef);
  private readonly actions = inject(TabletopActionService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly selection = inject(SelectionSignalService);
  private readonly modalService = inject(ModalService);
  private readonly tabletopService = inject(TabletopService);
  private readonly vision = inject(VisionService);
  private readonly names = inject(PieceNameService);
  private readonly partyService = inject(PartyService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly loadDiceCreateDialog = inject(DICE_CREATE_DIALOG_LOADER);
  private readonly loadDeckBuilderDialog = inject(DECK_BUILDER_DIALOG_LOADER);
  private readonly floorPictures = inject(FloorPictureService);
  private readonly floorPicturePicker = inject(FloorPicturePickerService);

  private readonly hands: CreateMenuHands = {
    actions: this.actions,
    t: this.t,
    select: (made) => this.selection.selectObject(made.identifier, made.aliasName),
    makeManyDice: (position) => void this.openDiceCreateDialog(position),
    makeDeck: (position) => void this.openDeckBuilder(position),
    makeFloorPicture: (position) => void this.layFloorPicture(position),
    makeCastPlace: (place, position) => void this.setOutCastPlace(place, position),
    editsBoard: () => this.rolePermission.canEditBoard(),
    makes: (making) => this.rolePermission.canMake(making),
  };

  /** Everything the table can have made on it, in the order its menu lists it. */
  entries(): CreateEntry[] {
    return createEntryGroups(this.hands).flat();
  }

  /**
   * Whether this seat is offered an entry, as the dock of things to place draws a tile for each one
   * it is: a guide sends nobody to a tile the dock does not draw for them.
   */
  offers(id: string): boolean {
    return this.entries().some((entry) => entry.id === id);
  }

  /** Everything the menus of the objects standing on the table offer to make at a point, as one list. */
  menuAt(position: PointerCoordinate): ContextMenuAction[] {
    return buildCreateObjectMenu(position, this.hands);
  }

  /**
   * Everything the table's own menu offers to make at a point, in the two halves its rotating menu
   * spreads over two spokes.
   */
  tableMenuGroupsAt(position: PointerCoordinate): [ContextMenuAction[], ContextMenuAction[]] {
    return buildTableCreateMenuGroups(position, this.hands);
  }

  /** Gathering a party on the spot, which only the master is offered. */
  gatherPartyMenuAt(position: PointerCoordinate): ContextMenuAction[] {
    return buildGatherPartyMenu({
      isGameMaster: this.rolePermission.isGameMaster(),
      parties: this.partyService.parties(),
      membersOf: (party) => this.partyService.membersToSetOut(party.identifier),
      gather: (party, bringInAway) => this.actions.gatherParty(position, party, bringInAway),
      t: this.t,
    });
  }

  /**
   * Asks which pictures to make a deck of, then makes it. Nothing is made where the asking is dropped,
   * or where this seat may no longer make things by the time it is answered.
   */
  private async openDeckBuilder(position: PointerCoordinate): Promise<void> {
    const result = await this.modalService.openLazy<DeckBuilderResult | null>(this.loadDeckBuilderDialog);
    if (!result || !this.hands.makes('thing')) return;
    if (this.actions.createDeckFromTag(position, result.tag, result.useImageName)) {
      SoundEffect.play(PresetSound.cardPut);
    }
  }

  /**
   * Asks which picture to lay on the floor, then lays it with its middle at a point of the table in view.
   * Nothing is asked where this seat may not lay one, or where the table has no room for another, which
   * this seat is told, as it is where the table has come to have none by the time it is answered;
   * nothing is laid where the asking is dropped, or where the table in view or this seat's role has
   * changed meanwhile. Once one is laid, this seat is told whom in the room it does not reach.
   */
  private async layFloorPicture(position: PointerCoordinate): Promise<void> {
    const table = TableSelecter.instance.viewTable;
    if (!table || !this.floorPictures.canLay() || !this.floorPictures.hasRoomOn(table)) return;
    const source = await this.floorPicturePicker.pick();
    if (!source || !this.floorPictures.hasRoomOn(table) || !this.floorPictures.lay(table, source, position)) return;
    SoundEffect.play(PresetSound.cardPut);
    this.floorPictures.tellUnawareSeats();
  }

  /**
   * Sets out a place for characters on the table in view and picks it out. Nothing is set out where
   * this seat may no longer change the board by the time what does it has been fetched.
   */
  private async setOutCastPlace(place: CastPlace, position: PointerCoordinate): Promise<void> {
    const { CastPlaceMakingService } = await trackLazyLoad(
      import('@axe/application/tabletop/cast-place/cast-place-making.service')
    );
    if (this.destroyRef.destroyed || !this.hands.editsBoard() || !this.hands.makes('thing')) return;
    const making = this.injector.get(CastPlaceMakingService);
    const made = place === 'bench' ? making.makeBench() : making.makeStage(position);
    if (!made) return;
    SoundEffect.play(PresetSound.cardPut);
    this.hands.select(made);
  }

  /**
   * Asks which die and how many, then makes them. Nothing is made where the asking is dropped, or where
   * this seat may no longer make things by the time it is answered.
   */
  private async openDiceCreateDialog(position: PointerCoordinate): Promise<void> {
    const option: DiceCreateDialogOption = {
      defaultCount: 2,
      // The same pieces the menu of a die already offers to give it to.
      ownerCandidates: this.tabletopService.characters
        .filter((character) => this.vision.isTokenVisible(character) && !this.names.isKept(character))
        .map((character) => ({ identifier: character.identifier, name: character.name })),
    };
    const request = await this.modalService.openLazy<DiceCreateRequest | null>(this.loadDiceCreateDialog, {
      ...option,
      title: this.t('feature.dice.createDialog.title'),
      // A few fields in a frame half the screen wide read as a mistake. It takes the width
      // its own asking needs.
      fitWidth: true,
    });
    if (!request || !this.hands.makes('thing')) return;

    const item = getDiceMenuItems()[request.typeIndex];
    if (!item) return;
    const made = this.actions.createDiceSymbols(position, item, request.count, {
      ownerCharacterIdentifier: request.ownerCharacterIdentifier,
      hiddenToOthers: request.hiddenToOthers,
      sealed: request.sealed,
    });
    if (made.length > 0) SoundEffect.play(PresetSound.dicePut);
  }
}
