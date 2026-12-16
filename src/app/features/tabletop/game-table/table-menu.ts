import { TranslateFn } from '@axe/application/i18n/translate.token';
import { PointerCoordinate } from '@axe/application/input/pointer-device.service';
import { BoardSwitchService } from '@axe/application/tabletop/board-switch.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { DisplayCalibrationService } from '@axe/application/ui/display-calibration.service';
import { MobileLayoutService } from '@axe/application/ui/mobile-layout.service';
import { ModalService } from '@axe/application/ui/modal.service';
import { PieceContextMenuService } from '@axe/application/ui/piece-context-menu.service';
import { ViewLockService } from '@axe/application/ui/view-lock.service';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { listedThingLabel } from '@axe/features/disclosure/concealment-context-menu';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { ArrangePiecesMenuService } from '@axe/features/tabletop/arrange/arrange-pieces-menu.service';
import { SwitchFlagPanelService } from '@axe/features/tabletop/board-switch/switch-flag-panel.service';
import { CreateObjectMenuService } from '@axe/features/tabletop/create-menu/create-object-menu.service';
import { FloorPictureMenuService } from '@axe/features/tabletop/floor-picture/floor-picture-menu.service';
import { buildGameTableContextMenu, GameTableMenu } from '@axe/features/tabletop/game-table/game-table-context-menu';
import { TableViewMode } from '@axe/features/tabletop/game-table/table-view-mode';

/** The size the character generator opens at from the table's menu. */
const CHARACTER_GENERATOR_PANEL = { width: 460, height: 420 };

/** What the table's menu is built from and what its entries reach. */
export interface TableMenuSources {
  readonly createMenu: CreateObjectMenuService;
  readonly arrangeMenu: ArrangePiecesMenuService;
  readonly floorPictureMenus: FloorPictureMenuService;
  readonly pieceContextMenu: PieceContextMenuService;
  readonly boardSwitches: BoardSwitchService;
  readonly concealment: ConcealmentService;
  readonly switchFlags: SwitchFlagPanelService;
  readonly mobileLayout: MobileLayoutService;
  readonly roomPanels: RoomPanelService;
  readonly modal: ModalService;
  readonly tabletop: TabletopService;
  readonly viewLock: ViewLockService;
  readonly calibration: DisplayCalibrationService;
  readonly t: TranslateFn;
  /** How the table is looked at, which the menu's view entries change. */
  readonly view: TableViewMode;
  /** The table in use, whose name heads the menu. */
  readonly table: () => GameTable;
}

/** The table's own right-click menu: what it lists for a point on the table, and opening it there. */
export class TableMenu {
  constructor(private readonly from: TableMenuSources) {}

  /**
   * The table's right-click menu for a point on the table, both as a plain list and as the groups of
   * the rotating menu, as `buildGameTableContextMenu` builds it from the table and the reader now; with
   * the point of the page it was opened at, the locked pictures laid on the floor there as well.
   */
  build(objectPosition: PointerCoordinate, menuPosition?: PointerCoordinate): GameTableMenu {
    const from = this.from;
    const t = from.t;
    const canEditSwitches = from.boardSwitches.canEdit();
    return buildGameTableContextMenu(
      {
        lockedFloorPictures: menuPosition ? from.floorPictureMenus.lockedMenuAt(menuPosition.x, menuPosition.y) : [],
        create: from.createMenu.tableMenuGroupsAt(objectPosition),
        party: from.createMenu.gatherPartyMenuAt(objectPosition),
        arrange: from.arrangeMenu.menuAt(objectPosition),
        canEditSwitches,
        concealed: from.concealment.concealed().map((object) => ({
          label: listedThingLabel(object.name, t(`feature.boardSwitch.thing.${object.aliasName}`), t),
          reveal: () => from.concealment.revealByHand(object),
        })),
        pressedGround: from.boardSwitches.pressedGround().map((ground) => ({
          label: listedThingLabel(
            ground.pressSwitch?.def.label.trim() || ground.name,
            t(ground.pressSwitch?.retired ? 'feature.boardSwitch.groundRetired' : 'feature.boardSwitch.groundPressed'),
            t
          ),
          reset: () => {
            if (ground.pressSwitch) from.boardSwitches.reset(ground.pressSwitch);
          },
        })),
        mobile: from.mobileLayout.isActive(),
        mode2d: from.tabletop.mode2d(),
        isometric: from.tabletop.isometric(),
        viewLocked: from.viewLock.locked(),
        canSnapToRealSize: from.calibration.isCalibrated() && from.tabletop.orthographicProjection(),
      },
      {
        openCharacterGenerator: () => from.roomPanels.open('characterGenerator', CHARACTER_GENERATOR_PANEL),
        openTableSetting: () => void this.openTableSetting(),
        openSwitchFlags: () => from.switchFlags.open(),
        turnQuarter: (way) => from.view.turnQuarter(way),
        setViewLocked: (locked) => {
          from.viewLock.set(locked);
          from.view.syncLock();
        },
        snapToRealSize: () => {
          from.calibration.setRealSizeEnabled(true);
          from.view.snapToRealSize();
          from.view.syncLock();
        },
      },
      t
    );
  }

  /**
   * Opens the table's menu at a place on the screen for a point on the table. In 2D with a rotating
   * style chosen it opens as the rotating menu; otherwise as a plain list.
   */
  open(menuPosition: PointerCoordinate, objectPosition: PointerCoordinate): void {
    const menu = this.build(objectPosition, menuPosition);
    this.from.pieceContextMenu.openPieceMenu(
      menuPosition,
      { actions: menu.actions, radialGroups: menu.rotatingGroups },
      this.from.table().name
    );
  }

  private async openTableSetting(): Promise<void> {
    const { GameTableSettingComponent } =
      await import('@axe/features/tabletop/game-table-setting/game-table-setting.component');
    await this.from.modal.open(GameTableSettingComponent);
  }
}
