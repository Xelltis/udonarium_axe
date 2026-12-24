import { effect, inject, Injectable, untracked } from '@angular/core';
import { PictureEffectService } from '@axe/application/character/picture-effect.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { CharacterDiceService } from '@axe/application/dice/character-dice.service';
import { DiceRollService } from '@axe/application/dice/dice-roll.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerCoordinate } from '@axe/application/input/pointer-device.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { CastPlaceService } from '@axe/application/tabletop/cast-place/cast-place.service';
import { FloorPictureService } from '@axe/application/tabletop/floor-picture.service';
import { PartJoinService } from '@axe/application/tabletop/part-join.service';
import { PiecePartsService } from '@axe/application/tabletop/piece-parts.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import {
  ContextMenuAction,
  ContextMenuRadialGroup,
  ContextMenuService,
} from '@axe/application/ui/context-menu.service';
import { tryBuildMultiSelectionContextMenu } from '@axe/application/ui/multi-selection-context-menu';
import { PICTURE_EFFECTS_OFFERED } from '@axe/application/ui/picture-effect-context-menu';
import { SELECTION_MENU_GROUPS, type SelectionMenuGroups } from '@axe/application/ui/selection-menu-groups';
import { SelectionSignalService } from '@axe/application/ui/selection-signal.service';
import { StartupLoadingService } from '@axe/application/ui/startup-loading.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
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
 * built for that object alone. The groups the bulk menu offers for how the things selected are shown
 * and disclosed (see `SELECTION_MENU_GROUPS`) are fetched ahead once the loading screen has gone; a
 * menu asked for before they have come opens once they have, and without them where they cannot be.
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
  private readonly parts = inject(PiecePartsService);
  private readonly partJoin = inject(PartJoinService);
  private readonly fetchGroups = inject(SELECTION_MENU_GROUPS);
  private groups: SelectionMenuGroups | null = null;
  /** Whether the groups have come, or there are none to fetch. */
  private groupsSettled = this.fetchGroups === null;
  private loadingGroups: Promise<void> | null = null;

  constructor() {
    const startup = inject(StartupLoadingService);
    effect(() => {
      if (startup.finished()) untracked(() => void this.loadGroups());
    });
  }

  /** True when the bulk menu was opened, or is to open once its groups have come. The caller stops there. */
  openForSelection(self: TabletopObject, gridSize: number, position: PointerCoordinate): boolean {
    const multi = this.buildForSelection(self, gridSize);
    if (!multi) return false;
    if (this.groupsSettled) {
      this.openSelectionMenu(position, multi);
      return true;
    }
    void this.loadGroups().then(() => {
      const ready = this.buildForSelection(self, gridSize);
      if (ready) this.openSelectionMenu(position, ready);
    });
    return true;
  }

  private openSelectionMenu(position: PointerCoordinate, menu: ContextMenuAction[]): void {
    this.contextMenuService.open(position, menu, this.t('feature.tabletop.selection.title'));
  }

  /** Fetches what builds the groups of the bulk menu; where it cannot be, it is asked for again next time. */
  private loadGroups(): Promise<void> {
    const fetchGroups = this.fetchGroups;
    if (this.groupsSettled || !fetchGroups) return Promise.resolve();
    this.loadingGroups ??= trackLazyLoad(
      fetchGroups().then(
        (groups) => {
          this.groups = groups;
          this.groupsSettled = true;
        },
        () => {
          this.loadingGroups = null;
        }
      )
    );
    return this.loadingGroups;
  }

  private buildForSelection(self: TabletopObject, gridSize: number): ContextMenuAction[] | null {
    const groups = this.groups;
    return tryBuildMultiSelectionContextMenu({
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
      groups: groups ? (objects) => groups.groupsFor(objects) : undefined,
      partsOf: (body, others) => this.partsMenuOf(body, others),
    });
  }

  /** Making the others chosen parts of the piece clicked, those of them that may be; none where none may. */
  private partsMenuOf(body: TabletopObject, others: readonly TabletopObject[]) {
    if (!(body instanceof GameCharacter)) return undefined;
    const joining = others.filter(
      (one): one is GameCharacter => one instanceof GameCharacter && this.parts.mayJoin(one, body)
    );
    if (joining.length < 1) return undefined;
    return {
      count: joining.length,
      body: this.names.shown(body),
      join: () => void this.partJoin.join(joining, body),
    };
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
