import { inject, Injectable } from '@angular/core';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { BattleLaunchLoaderService } from '@axe/application/battle/battle-launch-loader.service';
import { CardHandsService } from '@axe/application/card/card-hands.service';
import { PictureEffectService } from '@axe/application/character/picture-effect.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { PieceResetService } from '@axe/application/character/piece-reset.service';
import { ResourceSliderService } from '@axe/application/character/resource-slider.service';
import { StealthService } from '@axe/application/character/stealth.service';
import { CharacterDiceService } from '@axe/application/dice/character-dice.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { EffectLibraryService } from '@axe/application/effect/effect-library.service';
import { EffectTargetingService } from '@axe/application/effect/effect-targeting.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerCoordinate, PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { DisclosureService } from '@axe/application/permission/disclosure.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { BOARD_SWITCH_MENU } from '@axe/application/tabletop/board-switch-menu';
import { CastPlaceService } from '@axe/application/tabletop/cast-place/cast-place.service';
import { EngagementZoneService, ZoneMenuModel } from '@axe/application/tabletop/engagement-zone.service';
import { FirstPersonService } from '@axe/application/tabletop/first-person.service';
import { ModelActsService } from '@axe/application/tabletop/model-acts.service';
import { ModelNamesService } from '@axe/application/tabletop/model-names.service';
import { MovePlannerService } from '@axe/application/tabletop/move-planner.service';
import { MoveRangeService } from '@axe/application/tabletop/move-range.service';
import { hasPartLook, PiecePartsService } from '@axe/application/tabletop/piece-parts.service';
import { PieceQuickAction } from '@axe/application/tabletop/piece-quick-actions.service';
import { PieceTargetService } from '@axe/application/tabletop/piece-target.service';
import { RangeShapeInvokeService } from '@axe/application/tabletop/range-shape-invoke.service';
import { RideMenuModel, RideService } from '@axe/application/tabletop/ride.service';
import { RulerService } from '@axe/application/tabletop/ruler.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ThirdPersonService } from '@axe/application/tabletop/third-person.service';
import { ViewGatherService } from '@axe/application/tabletop/view-gather.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { buildCastMenu } from '@axe/application/ui/cast-context-menu';
import { ConfirmService } from '@axe/application/ui/confirm.service';
import { ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { buildOverlapContextMenu } from '@axe/application/ui/overlap-context-menu';
import { PanelOption, PanelService } from '@axe/application/ui/panel.service';
import { PICTURE_EFFECTS_OFFERED } from '@axe/application/ui/picture-effect-context-menu';
import { PieceContextMenuService } from '@axe/application/ui/piece-context-menu.service';
import { sheetPanelBox, sheetPanelTitle } from '@axe/application/ui/sheet-panel';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { buildSurfaceSwitchContextMenu } from '@axe/application/ui/surface-switch-context-menu';
import { TabletopOverlapService } from '@axe/application/ui/tabletop-overlap.service';
import { ModelStorage } from '@axe/core/storage/model-storage';
import { ObjectStore } from '@axe/core/sync/object-store';
import { putOnBattleSide, standingBattleSide } from '@axe/domain/battle/battle-side';
import { characterHolderOf } from '@axe/domain/card/hand-location';
import { type BuffViewMode } from '@axe/domain/character/buff-view-mode';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { ASKED_ROLES } from '@axe/domain/tabletop/model-asked-roles';
import { multiAngleFontScaleFactor } from '@axe/domain/tabletop/multi-angle-font-scale';
import { pieceModelOf } from '@axe/domain/tabletop/piece-model';
import { readPartTurns } from '@axe/domain/tabletop/ride/ride-rules';
import { benchIdOf } from '@axe/domain/tabletop/table-surface';
import { buildAdventureContextMenu } from '@axe/features/character/game-character/adventure-context-menu';
import { buildConditionContextMenu } from '@axe/features/character/game-character/condition-context-menu';
import {
  buildCharacterFaceMenu,
  buildGameCharacterContextMenuModel,
  buildUnviewableCharacterContextMenuModel,
  FightMenuEntries,
  type GameCharacterContextMenuCallbacks,
  type GameCharacterContextMenuModel,
  type ModelMotionEntry,
} from '@axe/features/character/game-character/game-character-context-menu';
import {
  type GameCharacterMenuHost,
  GameCharacterMenuOpenerService,
  screenCentreOf,
} from '@axe/features/character/game-character/game-character-menu-opener.service';
import { buildPartContextMenu } from '@axe/features/character/game-character/part-context-menu';
import {
  doesAnything,
  offeredPieceResets,
  type PieceResetChoice,
  resetRequestOf,
} from '@axe/features/character/game-character/piece-reset-context-menu';
import { buildReadOnlyCharacterContextMenuModel } from '@axe/features/character/game-character/read-only-character-context-menu';
import { buildRideContextMenu, RideMenuEntries } from '@axe/features/character/game-character/ride-context-menu';
import {
  buildZoneContextMenu,
  buildZoneManageContextMenu,
} from '@axe/features/character/game-character/zone-context-menu';
import { GameCharacterBuffViewComponent } from '@axe/features/character/game-character-buff-view/game-character-buff-view.component';
import { PictureEffectPanelOpenerService } from '@axe/features/character/picture-effect-panel/picture-effect-panel-opener.service';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';

/** What the battle stage's panel is asked, once it is open, without loading it to know its type. */
interface BattleCutInPanelHandle {
  focusOn(identifier: string): void;
}

/** How many of a model's own motions the menu of a piece offers to play. */
const MOST_MODEL_MOTIONS = 24;

/**
 * Where a right-click on a character arrives: the menu it opens, and the panels about the piece
 * that the menu opens in turn.
 */
@Injectable({ providedIn: 'root' })
export class GameCharacterMenuService {
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly cardHands = inject(CardHandsService);
  private readonly pieceContextMenu = inject(PieceContextMenuService);
  private readonly characterDice = inject(CharacterDiceService);
  private readonly panelService = inject(PanelService);
  private readonly objectPanels = inject(ObjectPanelService);
  private readonly pointerDeviceService = inject(PointerDeviceService);
  private readonly objectStore = inject(ObjectStore);
  private readonly inventoryService = inject(GameObjectInventoryService);
  private readonly pieceTarget = inject(PieceTargetService);
  private readonly tabletopService = inject(TabletopService);
  private readonly tabletopOverlap = inject(TabletopOverlapService);
  private readonly translateFn = inject(TRANSLATE_FN);
  private readonly switchMenus = inject(BOARD_SWITCH_MENU);
  private readonly snackbar = inject(SnackbarService);
  private readonly names = inject(PieceNameService);
  private readonly rangeShapeInvoke = inject(RangeShapeInvokeService);
  private readonly moveRangeService = inject(MoveRangeService);
  private readonly movePlan = inject(MovePlannerService);
  private readonly firstPerson = inject(FirstPersonService);
  private readonly thirdPerson = inject(ThirdPersonService);
  private readonly viewGather = inject(ViewGatherService);
  private readonly adventure = inject(AdventureRunService);
  private readonly effectLibrary = inject(EffectLibraryService);
  private readonly effectCast = inject(EffectCastService);
  private readonly effectTargeting = inject(EffectTargetingService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly modelActs = inject(ModelActsService);
  private readonly modelNames = inject(ModelNamesService);
  private readonly modelStorage = inject(ModelStorage);
  private readonly ruler = inject(RulerService);
  private readonly engagementZones = inject(EngagementZoneService);
  private readonly ride = inject(RideService);
  private readonly castPlaces = inject(CastPlaceService);
  private readonly parts = inject(PiecePartsService);
  private readonly turnOrder = inject(TurnOrderService);
  private readonly stealth = inject(StealthService);
  private readonly pictureEffects = inject(PictureEffectService);
  private readonly pictureEffectPanel = inject(PictureEffectPanelOpenerService);
  private readonly resourceSliders = inject(ResourceSliderService);
  private readonly disclosureService = inject(DisclosureService);
  private readonly battle = inject(BattleLaunchLoaderService);
  private readonly roomPanels = inject(RoomPanelService);
  private readonly pieceReset = inject(PieceResetService);
  private readonly confirm = inject(ConfirmService);
  /** What says which pieces are drawn, and what a piece's detail may offer of this menu. */
  private readonly opener = inject(GameCharacterMenuOpenerService);

  /**
   * Does one of the things a piece's detail offers of its menu (see
   * {@link GameCharacterMenuOpenerService.offered}), through what the entry of the menu itself calls.
   */
  run(char: GameCharacter, action: PieceQuickAction, at: PointerCoordinate): void {
    if (!this.opener.offered(char).includes(action)) return;
    switch (action) {
      case 'detail':
        return this.showDetail(char);
      case 'palette':
        return this.showChatPalette(char);
      case 'remote':
        return this.showRemoteController(char);
      case 'buff':
        return this.showBuffEdit(char);
      case 'target':
        return this.pieceTarget.toggle(char);
      case 'menu': {
        const host = this.opener.hostOf(char.identifier);
        if (host) this.open(char, host, at);
      }
    }
  }

  /**
   * Opens a character's menu at a position, if the reader may view the piece.
   *
   * When several pieces are selected the shared selection menu opens instead. Seen from above with
   * a radial menu style chosen, the menu opens as a radial menu around the piece, or around
   * `radialCenter` with its line drawn from `radialAnchor` where a right-drag let go of it.
   */
  open(
    char: GameCharacter,
    host: GameCharacterMenuHost,
    position: PointerCoordinate,
    radialCenter?: { x: number; y: number },
    radialAnchor?: { x: number; y: number }
  ): void {
    const viewable = this.disclosureService.canView(char);
    if (viewable && this.pieceContextMenu.openForSelection(char, this.tabletopService.gridSize(), position)) return;
    const overlapEntries = viewable
      ? buildOverlapContextMenu(this.tabletopOverlap, char, position.x, position.y, this.translateFn)
      : [];
    this.openInStyle(char, host, position, this.modelOf(char, host, overlapEntries), radialCenter, radialAnchor);
  }

  /**
   * What a character's face off the table, as on the turn order bar, offers of its menu for this seat
   * (see {@link buildCharacterFaceMenu}): aiming alone at a piece the reader may not view, its sheet too
   * for one they may not handle, and otherwise its buffs, the battle stage, its state and zones, its
   * chat palette and its remote controller as well, each as its menu on the table does it.
   */
  faceEntriesFor(char: GameCharacter): ContextMenuAction[] {
    const aim = {
      onToggleTarget: this.aimOf(char),
      onClearTargets: this.pieceTarget.anything() ? () => this.pieceTarget.clear() : undefined,
    };
    if (!this.disclosureService.canView(char)) return buildCharacterFaceMenu(char, aim, this.translateFn);
    const onShowDetail = () => this.showDetail(char);
    if (!this.rolePermission.canHandle(char)) {
      return buildCharacterFaceMenu(char, { ...aim, onShowDetail }, this.translateFn);
    }
    const zoneModel = this.engagementZones.menuOf(char);
    return buildCharacterFaceMenu(
      char,
      {
        ...aim,
        ...this.battleCallbacksOf(char),
        onShowBuffEdit: () => this.showBuffEdit(char),
        onShowDetail,
        onShowChatPalette: () => this.showChatPalette(char),
        onShowRemoteController: () => this.showRemoteController(char),
      },
      this.translateFn,
      [...this.fightEntriesOf(char, zoneModel), ...this.conditionMenuOf(char, zoneModel, this.ride.menuOf(char))]
    );
  }

  /**
   * The menu of a piece for this seat: what may be told of a piece the reader may not view, what reads
   * one they may not handle, and everything otherwise, with the pieces lying under the pointer after.
   */
  private modelOf(
    char: GameCharacter,
    host: GameCharacterMenuHost,
    overlapEntries: ContextMenuAction[]
  ): GameCharacterContextMenuModel {
    if (!this.disclosureService.canView(char)) return this.unviewableMenu(char);
    if (!this.rolePermission.canHandle(char)) return this.readOnlyMenu(char, overlapEntries);
    const gridSize = this.tabletopService.gridSize();
    const table = this.tabletopService.currentTable;
    const surfaceEntries = [
      ...buildSurfaceSwitchContextMenu(char, table, this.translateFn),
      ...this.switchMenus.entriesFor(char),
    ];
    return buildGameCharacterContextMenuModel(
      char,
      gridSize,
      this.inventoryService,
      {
        disclosure: this.disclosureService,
        onShowDetail: () => this.showDetail(char),
        onShowMemo: () => this.showMemo(char),
        onShowChatPalette: () => this.showChatPalette(char),
        onShowRemoteController: () => this.showRemoteController(char),
        onShowBuffEdit: () => this.showBuffEdit(char),
        onSelectBuffView: (mode: string) => host.setBuffViewMode(mode as BuffViewMode),
        onShowLightSettings: () => this.showLightSettings(char),
        onInvokeRangeShape: (value) => this.rangeShapeInvoke.spawnForCharacter(char, value),
        onInvokeEffect: (name) => this.invokeEffect(char, name),
        modelMotions: this.rolePermission.canEditTabletop() ? () => this.modelMotionsOf(char) : undefined,
        onPlayModelMotion: ({ word, named }) => this.modelActs.playForAll(char.identifier, word, { named }),
        onDeployDice: () => this.characterDice.deploy(char),
        ...this.battleCallbacksOf(char),
        onSetResourceSliders: this.resourceSliders.maySetAll(char)
          ? (shown) => this.resourceSliders.setAll(char, shown)
          : undefined,
        onPlanMove: this.mayPlanMove(char) ? () => void this.movePlan.begin(char) : undefined,
        onToggleTarget: this.aimOf(char),
        onClearTargets: this.pieceTarget.anything() ? () => this.pieceTarget.clear() : undefined,
        onSetUntargetable: (on) => this.pieceTarget.setUntargetable(char, on),
        onViewFirstPerson: this.firstPerson.canLookOutOf(char)
          ? () => this.firstPerson.enterSeat(char.identifier)
          : undefined,
        onMeasureFrom: this.rolePermission.canEditTabletop() ? () => this.ruler.startFrom(char) : undefined,
        onShareFirstPerson:
          this.firstPerson.isGameMaster() &&
          this.firstPerson.canLookOutOf(char) &&
          this.firstPerson.sharedPiece() !== char.identifier
            ? () => this.firstPerson.share(char.identifier)
            : undefined,
        onStopSharingFirstPerson:
          this.firstPerson.isGameMaster() && this.firstPerson.sharedPiece() === char.identifier
            ? () => this.firstPerson.share(null)
            : undefined,
        onGatherViews: () => void this.viewGather.gatherTo(char),
        onFollowFromBehind:
          this.firstPerson.canLookOutOf(char) && !this.thirdPerson.isFollowing(char.identifier)
            ? () => this.thirdPerson.follow(char.identifier)
            : undefined,
        onStopFollowing: this.thirdPerson.isFollowing(char.identifier) ? () => this.thirdPerson.stop() : undefined,
        onSetNameHidden: this.rolePermission.canSeeHidden() ? (hidden) => (char.hideName = hidden) : undefined,
        onResetPiece: this.rolePermission.canEditTabletop()
          ? (choice) => void this.resetPiece(char, choice)
          : undefined,
        resetOffers: this.rolePermission.canEditTabletop()
          ? offeredPieceResets((request) => this.pieceReset.count(this.pieceReset.withParts(char), request))
          : [],
        onSetHandHeld: this.cardHands.mayHoldHandFor(char)
          ? (held) => (held ? this.cardHands.holdHand(char) : this.cardHands.releaseHand(char))
          : undefined,
        handHasCards: this.cardHands.handOf(characterHolderOf(char.identifier))().length > 0,
        pictureEffects: PICTURE_EFFECTS_OFFERED ? this.pictureEffects : undefined,
        onChoosePictureEffectsInDetail: () => this.pictureEffectPanel.open(char),
      },
      this.translateFn,
      overlapEntries,
      host.buffViewMode(),
      surfaceEntries,
      this.fightMenuOf(char)
    );
  }

  /**
   * Opens a menu of a piece in the style the reader chose: a list, or, seen from above with a radial
   * style chosen, a radial menu around the piece, or around `radialCenter` with its line drawn from
   * `radialAnchor` where a right-drag let go of it. Every menu of a piece opens through here, those of
   * a piece the reader may not handle or may not view included.
   */
  private openInStyle(
    char: GameCharacter,
    host: GameCharacterMenuHost,
    position: PointerCoordinate,
    menu: GameCharacterContextMenuModel,
    radialCenter?: { x: number; y: number },
    radialAnchor?: { x: number; y: number }
  ): void {
    const display = this.tabletopService.display();
    if (!this.tabletopService.mode2d() || display.tabletopMenuStyle === 'standard') {
      this.contextMenuService.open(position, menu.actions, this.shownName(char));
      return;
    }

    const rootBounds = host.bounds();
    const menuCenter = radialCenter ?? screenCentreOf(rootBounds, position);
    const menuClearanceRadius = rootBounds ? host.clearanceRadius(rootBounds) : 0;
    const menuOcclusionHalfExtent = rootBounds ? Math.max(rootBounds.width, rootBounds.height) / 2 : 0;
    const args = [
      menuCenter,
      menu.actions,
      menu.radialGroups,
      this.shownName(char),
      display.tabletopMenuStyle === 'radial',
      display.radialMenuRotationSpeed,
      multiAngleFontScaleFactor(display.multiAngleFontScale),
      menuClearanceRadius,
      menuOcclusionHalfExtent,
    ] as const;
    if (radialAnchor) {
      this.contextMenuService.openRadial(...args, radialAnchor);
    } else {
      this.contextMenuService.openRadial(...args);
    }
  }

  /**
   * Resets a piece and the parts that go with it as its menu asked, once the reader has confirmed
   * what that reaches, and reports it in chat on a line the reset can be taken back from. Nothing
   * for a seat that may not edit the table, or where the reset would by now do nothing. The report
   * names the piece as everyone may be told it, and gives counts alone.
   */
  async resetPiece(char: GameCharacter, choice: PieceResetChoice): Promise<void> {
    if (!this.rolePermission.canEditTabletop()) return;
    const request = resetRequestOf(choice);
    const reach = this.pieceReset.count(this.pieceReset.withParts(char), request);
    if (!doesAnything(reach)) return;
    const asked = this.translateFn(`feature.character.contextMenu.resetConfirm_${choice}`, {
      name: this.shownName(char),
      buffs: reach.buffs,
      items: reach.items,
    });
    if (!(await this.confirm.ask({ message: asked, about: char }))) return;
    this.pieceReset.run(this.pieceReset.withParts(char), request, (done) =>
      doesAnything(done)
        ? encodeI18nMessage(`feature.character.contextMenu.resetDone_${choice}`, {
            name: saidNameOf(char),
            buffs: done.buffs,
            items: done.items,
          })
        : null
    );
  }

  /**
   * The menu of a piece the reader may view but not handle (`RolePermissionService.canHandle`): only
   * what reads it or aims from it, as `buildReadOnlyCharacterContextMenuModel` offers.
   */
  private readOnlyMenu(char: GameCharacter, overlapEntries: ContextMenuAction[]): GameCharacterContextMenuModel {
    return buildReadOnlyCharacterContextMenuModel(
      char,
      {
        onShowDetail: () => this.showDetail(char),
        onShowMemo: () => this.showMemo(char),
        onToggleTarget: this.aimOf(char),
        onClearTargets: this.pieceTarget.anything() ? () => this.pieceTarget.clear() : undefined,
        onViewFirstPerson: this.firstPerson.canLookOutOf(char)
          ? () => this.firstPerson.enterSeat(char.identifier)
          : undefined,
        onFollowFromBehind:
          this.firstPerson.canLookOutOf(char) && !this.thirdPerson.isFollowing(char.identifier)
            ? () => this.thirdPerson.follow(char.identifier)
            : undefined,
        onStopFollowing: this.thirdPerson.isFollowing(char.identifier) ? () => this.thirdPerson.stop() : undefined,
        onMeasureFrom: this.rolePermission.canEditTabletop() ? () => this.ruler.startFrom(char) : undefined,
      },
      this.translateFn,
      overlapEntries,
      this.switchMenus.entriesFor(char)
    );
  }

  /** The menu of a piece the reader may not view: only what aims at it. */
  private unviewableMenu(char: GameCharacter): GameCharacterContextMenuModel {
    return buildUnviewableCharacterContextMenuModel(
      char,
      {
        onToggleTarget: this.aimOf(char),
        onClearTargets: this.pieceTarget.anything() ? () => this.pieceTarget.clear() : undefined,
      },
      this.translateFn,
      this.switchMenus.entriesFor(char)
    );
  }

  /** The battle stage, from a piece: its panel on the piece, playing it, and the side the piece stands on. */
  private battleCallbacksOf(
    char: GameCharacter
  ): Pick<GameCharacterContextMenuCallbacks, 'onShowBattle' | 'onPlayBattle' | 'onSetBattleSide' | 'battleSide'> {
    return {
      onShowBattle: () =>
        this.roomPanels.open<BattleCutInPanelHandle>('battleCutIn', {}, (panel) => panel.focusOn(char.identifier)),
      onPlayBattle: this.rolePermission.canEditTabletop() ? () => void this.playBattle(char) : undefined,
      onSetBattleSide: this.rolePermission.isGameMaster() ? (side) => putOnBattleSide(char, side) : undefined,
      battleSide: standingBattleSide(char),
    };
  }

  /** What aims at a piece or takes the aim off it, or undefined for one waiting on a bench, which takes none. */
  private aimOf(char: GameCharacter): (() => void) | undefined {
    return benchIdOf(char) === '' ? () => this.pieceTarget.toggle(char) : undefined;
  }

  /** A piece's name as the reader may be told it: one whose name is kept from them goes unnamed. */
  private shownName(char: GameCharacter): string {
    return this.names.shown(char);
  }

  /**
   * The entries of a piece's menu that fights and mounts bring: coming into the scene or going back to a
   * bench, getting on or off, its fight, its state and its being a mount, and managing the zones.
   */
  private fightMenuOf(char: GameCharacter): FightMenuEntries {
    const zoneModel = this.engagementZones.menuOf(char);
    const rideModel = this.ride.menuOf(char);
    const ride = this.rideMenuOf(char, rideModel);
    return {
      onAndOff: [
        ...buildCastMenu([char], this.castPlaces, this.translateFn),
        ...ride.onAndOff,
        ...this.partMenuOf(char),
      ],
      fight: this.fightEntriesOf(char, zoneModel),
      handling: [...this.conditionMenuOf(char, zoneModel, rideModel), ...ride.group],
      manage: this.zoneManageMenuOf(char, zoneModel),
    };
  }

  /** What a piece does in a fight: on an adventure, whether it acts by itself and sneaks; and its zones. */
  private fightEntriesOf(char: GameCharacter, zoneModel: ZoneMenuModel): ContextMenuAction[] {
    return [
      ...buildAdventureContextMenu(
        {
          hand: this.adventure.handOn(char),
          sneaks: this.adventure.sneaks(char),
          isAway: this.adventure.isAway(char),
          imprisonedTill: this.adventure.imprisonedTill(char),
          hasLair: this.adventure.hasLair(char),
          maySettle: this.adventure.maySettle(char),
          rises: this.adventure.risesAs(char),
          mayInspire: this.adventure.mayInspire(char),
          handsOnTo: this.adventure.mayHandOnTo(char).map((one) => ({ mark: one.sceneKey, name: this.shownName(one) })),
        },
        {
          actsByItself: (byItself) => this.adventure.setActsByItself(char, byItself),
          sneaks: (quietly) => this.adventure.ask(quietly ? 'sneak' : 'walkOpenly', char.sceneKey),
          recall: () => this.adventure.ask('recall', char.sceneKey),
          hasLair: (isHere) => this.adventure.setLair(char, isHere),
          settle: () => this.objectPanels.openSettling(char),
          bury: () => this.adventure.ask('bury', char.sceneKey),
          quell: () => this.adventure.ask('quell', char.sceneKey),
          inspire: () => this.adventure.ask('inspire', char.sceneKey),
          handOn: (to) => this.adventure.ask('handOn', char.sceneKey, to),
        },
        this.translateFn
      ),
      ...this.zoneMenuOf(char, zoneModel),
    ];
  }

  /** Taking a piece off the body it is a part of, or making it a part of one it stands on. */
  private partMenuOf(char: GameCharacter): ContextMenuAction[] {
    const body = this.parts.bodyOf(char);
    const hasParts = this.parts.partsOf(char).length > 0;
    const holder = body ?? (hasParts ? char : null);
    const setsTurns = holder !== null && this.rolePermission.canHandle(holder);
    return buildPartContextMenu(
      {
        body: body ? this.shownName(body) : null,
        bodies: body ? [] : this.parts.bodiesFor(char).map((one) => ({ id: one.identifier, name: one.name })),
        hasParts,
        canEditLook: this.rolePermission.canEditTabletop(),
        partTurns: setsTurns
          ? { turns: readPartTurns(holder.partTurns), heldBack: this.turnOrder.partTurnsHeldBack() }
          : null,
      },
      {
        attach: (bodyId) => {
          const chosen = this.objectStore.get<GameCharacter>(bodyId);
          if (chosen instanceof GameCharacter) this.attachPart(char, chosen);
        },
        detach: this.rolePermission.canEditTabletop() ? () => this.parts.detach(char) : undefined,
        editLook: () => this.showPartLook(body ?? char, body ? char : null),
        setPartTurns: setsTurns ? (turns) => this.parts.setPartTurns(holder, turns) : undefined,
      },
      this.translateFn
    );
  }

  /**
   * Makes a piece a part of a body, saying so where how it was drawn on a body before was let go of,
   * with a press that puts that back while it is still a part of this body.
   */
  private attachPart(part: GameCharacter, body: GameCharacter): void {
    const was = this.parts.lookOf(part);
    if (!this.parts.attach(part, body) || !hasPartLook(was)) return;
    const kinds = [
      was.layer ? 'feature.ride.part.look.lookLayer' : '',
      was.mask ? 'feature.ride.part.look.lookMask' : '',
      was.faces ? 'feature.ride.part.look.lookFaces' : '',
    ]
      .filter((key) => key.length > 0)
      .map((key) => this.translateFn(key));
    const what =
      kinds.length > 1
        ? kinds.slice(0, -1).join(this.translateFn('feature.ride.part.look.lookJoin')) +
          this.translateFn('feature.ride.part.look.lookJoinLast') +
          kinds[kinds.length - 1]
        : (kinds[0] ?? '');
    this.snackbar.show(this.translateFn('feature.ride.part.look.letGo', { name: this.shownName(part), what }), {
      action: {
        label: this.translateFn('feature.ride.part.look.putBack'),
        run: () => this.parts.putBackLook(part, body, was),
      },
    });
  }

  private zoneMenuOf(char: GameCharacter, model: ZoneMenuModel): ContextMenuAction[] {
    const zones = this.engagementZones;
    return buildZoneContextMenu(
      model,
      this.rolePermission.canEditTabletop(),
      {
        declare: (foeId) => {
          const foe = this.objectStore.get<GameCharacter>(foeId);
          if (foe instanceof GameCharacter) zones.declare(char, foe);
        },
        join: (zoneId) => zones.join(char, zoneId),
        leave: () => zones.leave(char),
        prepareLeave: () => zones.prepareLeave(char),
        cancelLeave: () => zones.cancelLeave(char),
        toggleOffField: () => zones.toggleOffField(char),
        grab: (captiveId) => {
          const captive = this.objectStore.get<GameCharacter>(captiveId);
          if (captive instanceof GameCharacter) zones.grab(char, captive);
        },
        release: (captiveId) => {
          const captive = this.objectStore.get<GameCharacter>(captiveId);
          if (captive instanceof GameCharacter) zones.release(captive);
        },
        breakFree: () => zones.release(char),
        checkFire: () => this.showLineOfFire(char),
      },
      this.translateFn
    );
  }

  private zoneManageMenuOf(char: GameCharacter, model: ZoneMenuModel): ContextMenuAction[] {
    const zones = this.engagementZones;
    return buildZoneManageContextMenu(
      model,
      this.rolePermission.canEditTabletop(),
      this.rolePermission.isGameMaster(),
      {
        placeSides: () => this.showBattlePlacement(char),
        setSquare: (zoneId, square) => zones.setSquare(zoneId, square),
        setLimit: (zoneId, limit) => zones.setLimit(zoneId, limit),
        remove: (zoneId) => zones.remove(zoneId),
      },
      this.translateFn
    );
  }

  private conditionMenuOf(
    char: GameCharacter,
    zoneModel: ZoneMenuModel,
    rideModel: RideMenuModel
  ): ContextMenuAction[] {
    const zones = this.engagementZones;
    return buildConditionContextMenu(
      zoneModel,
      rideModel,
      this.stealth.mayToggle(char) ? { on: char.stealth === '1' } : null,
      this.rolePermission.canEditTabletop(),
      {
        setUnseen: (unseen) => zones.setUnseen(char, unseen),
        setDown: (down) => this.ride.setDown(char, down),
        setProne: (prone) => this.ride.setProne(char, prone),
        setHeld: (held) => zones.setHeld(char, held),
        setStealth: (stealth) => this.stealth.set(char, stealth),
      },
      this.translateFn
    );
  }

  /**
   * Whether a move can be worked out for a piece: by its mount where it rides in front, by none where
   * it rides otherwise, and none the rules on riding stop while turns are taken.
   */
  private mayPlanMove(char: GameCharacter): boolean {
    const mover = this.ride.moverFor(char);
    return mover !== null && this.ride.moveRefusal(char) === null && this.moveRangeService.canPlan(mover);
  }

  private rideMenuOf(char: GameCharacter, model: RideMenuModel): RideMenuEntries {
    const ride = this.ride;
    return buildRideContextMenu(
      model,
      this.rolePermission.canEditTabletop(),
      {
        getOn: (mountId, seat) => {
          const mount = this.objectStore.get<GameCharacter>(mountId);
          if (mount instanceof GameCharacter) ride.mount(char, mount, seat);
        },
        getOff: () => ride.dismount(char),
        setMountable: (mountable) => ride.setMountable(char, mountable),
        setPassenger: (passenger) => ride.setPassenger(char, passenger),
        setCargo: (cargo) => ride.setCargo(char, cargo),
        setAnyone: (anyone) => ride.setAnyone(char, anyone),
        setSeatHeight: (written) => ride.setSeatHeight(char, written),
        editSeatHeight: () => this.showSettings(char),
      },
      this.translateFn
    );
  }

  /**
   * Plays the battle stage with the piece striking: at the pieces aimed at, or, with none, at the
   * other side of the master's lineup.
   */
  private async playBattle(char: GameCharacter): Promise<void> {
    const targets = this.effectCast.candidateTargets().filter((target) => target !== char);
    const battle = await this.battle.load();
    if (targets.length > 0) battle?.play({ attacker: char, defenders: targets }, 'everywhere');
    else battle?.playLineupAs(char, 'everywhere');
  }

  /**
   * Fires an effect from a character sheet, or holds it ready from the piece where it needs a target
   * and nobody is aimed at. It is looked up by name, so the same row works in any room.
   */
  private invokeEffect(char: GameCharacter, name: string): void {
    const preset = this.effectLibrary.findByName(name);
    if (preset) this.effectTargeting.castFrom(preset, char);
  }

  /**
   * The motions a piece's model may be asked to play as a gesture: a blow, a spell and a blow taken,
   * and after them the model's own motions by name, as many as the menu has room for. None for a
   * piece drawn as no model held here.
   */
  private modelMotionsOf(char: GameCharacter): ModelMotionEntry[] {
    const model = pieceModelOf(char);
    if (!model || !this.modelStorage.get(model.identifier)?.isReady) return [];
    const roles = ASKED_ROLES.map((role) => ({
      word: role,
      label: this.translateFn(`ui.pieceModel.${role}`),
      named: false,
    }));
    const own = this.modelNames
      .namesOf(model.identifier)
      .motions.slice(0, MOST_MODEL_MOTIONS)
      .map((name) => ({ word: name, label: name, named: true }));
    return [...roles, ...own];
  }

  private showDetail(gameObject: GameCharacter) {
    if (!this.disclosureService.canView(gameObject)) return;
    const title = sheetPanelTitle(this.translateFn('feature.character.panel.sheet'), gameObject.name);
    this.objectPanels.openSheet(gameObject, title, { width: 800, height: 600 });
  }

  /** Opens the memo kept with a piece, fetched the first time it is asked for. */
  private showMemo(gameObject: GameCharacter) {
    if (!this.disclosureService.canView(gameObject)) return;
    const at = this.pointerDeviceService.pointers[0];
    this.panelService.openLazy(
      () =>
        import('@axe/features/character/character-memo/character-memo.component').then(
          (loaded) => loaded.CharacterMemoComponent
        ),
      {
        title: this.translateFn('feature.character.memo.title', { name: this.names.shown(gameObject) }),
        left: at.x - 160,
        top: at.y - 120,
        width: 320,
        height: 260,
        single: `character-memo:${gameObject.identifier}`,
        about: gameObject,
      },
      (memo) => memo.target.set(gameObject)
    );
  }

  /** Opens a piece's sheet on its settings, where how high a mount's riders stand is typed in. */
  private showSettings(gameObject: GameCharacter) {
    if (!this.disclosureService.canView(gameObject)) return;
    const title = sheetPanelTitle(this.translateFn('feature.character.panel.sheet'), gameObject.name);
    this.objectPanels.openSheetSettings(gameObject, title, { width: 800, height: 600 });
  }

  private showChatPalette(gameObject: GameCharacter) {
    if (!this.disclosureService.canView(gameObject)) return;
    this.objectPanels.openChatPalette(gameObject);
  }

  private showRemoteController(gameObject: GameCharacter) {
    if (!this.disclosureService.canView(gameObject)) return;
    this.objectPanels.openRemoteController(gameObject);
  }

  private showBuffEdit(gameObject: GameCharacter) {
    if (!this.disclosureService.canView(gameObject)) return;
    const coordinate = this.pointerDeviceService.pointers[0];
    const option: PanelOption = {
      left: coordinate.x,
      top: coordinate.y,
      width: 420,
      height: 300,
      about: gameObject,
    };
    option.title = this.translateFn('feature.character.panel.buffEditWithName', { name: this.names.shown(gameObject) });
    const component = this.panelService.open<GameCharacterBuffViewComponent>(GameCharacterBuffViewComponent, option);
    component.character.set(gameObject);
  }

  /** Opens the panel that sets the sides out at the start of a fight, with this piece leading its side. */
  private showBattlePlacement(gameObject: GameCharacter) {
    const coordinate = this.pointerDeviceService.pointers[0];
    const option: PanelOption = {
      left: coordinate.x,
      top: coordinate.y,
      width: 380,
      height: 420,
    };
    option.title = this.translateFn('feature.zone.placement.title');
    this.panelService.openLazy(
      () =>
        import('@axe/features/character/battle-placement-panel/battle-placement-panel.component').then(
          (m) => m.BattlePlacementPanelComponent
        ),
      { ...option, about: gameObject },
      (component) => component.leaderIdentifier.set(gameObject.identifier)
    );
  }

  /** Opens where the parts of a body are drawn on its picture worked on, the part given chosen. */
  private showPartLook(body: GameCharacter, part: GameCharacter | null) {
    const coordinate = this.pointerDeviceService.pointers[0];
    this.panelService.openLazy(
      () =>
        import('@axe/features/character/part-look-editor/part-look-editor.component').then(
          (m) => m.PartLookEditorComponent
        ),
      {
        title: this.translateFn('feature.ride.part.look.title', { name: this.shownName(body) }),
        ...sheetPanelBox(coordinate, 380, 560),
        about: body,
      },
      (component) => {
        component.bodyIdentifier.set(body.identifier);
        if (part) component.partIdentifier.set(part.identifier);
      }
    );
  }

  /** Opens the line of fire from this piece to every piece it aims at. */
  private showLineOfFire(gameObject: GameCharacter) {
    const coordinate = this.pointerDeviceService.pointers[0];
    const option: PanelOption = {
      left: coordinate.x,
      top: coordinate.y,
      width: 360,
      height: 280,
    };
    option.title = this.translateFn('feature.zone.fire.title', { name: this.names.shown(gameObject) });
    this.panelService.openLazy(
      () =>
        import('@axe/features/character/line-of-fire-panel/line-of-fire-panel.component').then(
          (m) => m.LineOfFirePanelComponent
        ),
      { ...option, about: gameObject },
      (component) => component.shooterIdentifier.set(gameObject.identifier)
    );
  }

  private showLightSettings(gameObject: GameCharacter) {
    const coordinate = this.pointerDeviceService.pointers[0];
    const option: PanelOption = {
      title: this.translateFn('feature.character.contextMenu.lightSettings'),
      ...sheetPanelBox(coordinate, 360, 460),
    };
    this.panelService.openLazy(
      () => import('@axe/features/light-settings/light-settings.component').then((m) => m.LightSettingsComponent),
      { ...option, about: gameObject },
      (component) => {
        component.target = gameObject;
        component.showVision = true;
      }
    );
  }
}
