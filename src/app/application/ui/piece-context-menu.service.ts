import { inject, Injectable } from '@angular/core';
import { PictureEffectService } from '@axe/application/character/picture-effect.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { CharacterDiceService } from '@axe/application/dice/character-dice.service';
import { DiceRollService } from '@axe/application/dice/dice-roll.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerCoordinate } from '@axe/application/input/pointer-device.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { CastPlaceService } from '@axe/application/tabletop/cast-place/cast-place.service';
import { FloorPictureService } from '@axe/application/tabletop/floor-picture.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import {
  ContextMenuAction,
  ContextMenuRadialGroup,
  ContextMenuService,
} from '@axe/application/ui/context-menu.service';
import { tryBuildMultiSelectionContextMenu } from '@axe/application/ui/multi-selection-context-menu';
import { PICTURE_EFFECTS_OFFERED } from '@axe/application/ui/picture-effect-context-menu';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { DiceSymbol } from '@axe/domain/dice/dice-symbol';
import { multiAngleFontScaleFactor } from '@axe/domain/tabletop/multi-angle-font-scale';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';

/** A piece's menu as its builder hands it over: the plain list, and the groups the rotating menu shows. */
export interface PieceMenuModel {
  readonly actions: ContextMenuAction[];
  readonly radialGroups: ContextMenuRadialGroup[];
}

/**
 * Where a right-click on something on the board arrives.
 *
 * A group selection gets the bulk actions; only a single object earns the menu
 * built for that object alone.
 */
@Injectable({ providedIn: 'root' })
export class PieceContextMenuService {
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly selectionSignalService = inject(SelectionSignalService);
  private readonly objectStore = inject(ObjectStore);
  private readonly diceRollService = inject(DiceRollService);
  private readonly characterDice = inject(CharacterDiceService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly names = inject(PieceNameService);
  private readonly vision = inject(VisionService);
  private readonly tabletopService = inject(TabletopService);
  private readonly floorPictures = inject(FloorPictureService);
  private readonly pictureEffects = inject(PictureEffectService);
  private readonly permissions = inject(RolePermissionService);
  private readonly castPlaces = inject(CastPlaceService);

  /** True when the bulk menu was opened. The caller stops there. */
  openForSelection(self: TabletopObject, gridSize: number, position: PointerCoordinate): boolean {
    const multi = tryBuildMultiSelectionContextMenu({
      self,
      selectionSignalService: this.selectionSignalService,
      objectStore: this.objectStore,
      t: this.t,
      gridSize,
      mayHandle: (object) => this.permissions.canHandle(object),
      rollDice: (dice) => this.diceRollService.roll(dice),
      diceOwners: this.objectStore
        .getObjects<GameCharacter>(GameCharacter)
        .filter((character) => character.isVisibleOnTable && this.vision.isTokenVisible(character))
        .filter((character) => !this.names.isKept(character) && this.permissions.canHandle(character))
        .map((character) => ({ identifier: character.identifier, name: character.name })),
      storeDice: (dice, ownerIdentifier) => this.storeDice(dice, ownerIdentifier),
      tellNoRoomForFloorPictures: () => this.floorPictures.tellTableFull(),
      pictureEffects: PICTURE_EFFECTS_OFFERED ? this.pictureEffects : undefined,
      cast: this.castPlaces,
    });
    if (!multi) return false;

    this.contextMenuService.open(position, multi, this.t('feature.tabletop.selection.title'));
    return true;
  }

  /**
   * Opens a piece's own menu at a place on the screen: in the flat view with a rotating style chosen,
   * as the rotating menu the seat asked for, and otherwise as the plain list.
   */
  openPieceMenu(position: PointerCoordinate, menu: PieceMenuModel, title: string): void {
    const display = this.tabletopService.display();
    if (this.tabletopService.mode2d() && display.tabletopMenuStyle !== 'standard') {
      this.contextMenuService.openRadial(
        position,
        menu.actions,
        menu.radialGroups,
        title,
        display.tabletopMenuStyle === 'radial',
        display.radialMenuRotationSpeed,
        multiAngleFontScaleFactor(display.multiAngleFontScale)
      );
      return;
    }
    this.contextMenuService.open(position, menu.actions, title);
  }

  private storeDice(dice: DiceSymbol[], ownerIdentifier: string): void {
    const owner = this.objectStore.get<GameCharacter>(ownerIdentifier);
    if (!(owner instanceof GameCharacter)) return;

    for (const die of dice) this.characterDice.store(owner, die);
    this.selectionSignalService.clearSelection();
  }
}
