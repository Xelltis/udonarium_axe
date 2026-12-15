import { inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { BoardSwitchService } from '@axe/application/tabletop/board-switch.service';
import { BOARD_SWITCH_MENU } from '@axe/application/tabletop/board-switch-menu';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { FloorPictureService } from '@axe/application/tabletop/floor-picture.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TabletopService } from '@axe/application/tabletop/tabletop.service';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { buildOverlapContextMenu } from '@axe/application/ui/overlap-context-menu';
import { PieceContextMenuService } from '@axe/application/ui/piece-context-menu.service';
import { TabletopOverlapService } from '@axe/application/ui/tabletop-overlap.service';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { FloorPicture } from '@axe/domain/tabletop/floor-picture';
import { ObjectPanelService } from '@axe/features/panels/object-panel.service';
import { CreateObjectMenuService } from '@axe/features/tabletop/create-menu/create-object-menu.service';
import {
  buildFloorPictureContextMenu,
  buildLockedFloorPictureMenu,
  FloorPictureMenuHands,
} from '@axe/features/tabletop/floor-picture/floor-picture-context-menu';
import { FloorPicturePickerService } from '@axe/features/tabletop/floor-picture/floor-picture-picker.service';

/**
 * Where the menus of the pictures laid on the floor are opened, and what their entries do: the menu of
 * a picture a press takes hold of, and the entries the table's menu adds for the locked ones under the
 * point it was opened at. Whether this seat may do any of it is asked of `FloorPictureService`.
 */
@Injectable({ providedIn: 'root' })
export class FloorPictureMenuService {
  private readonly rules = inject(FloorPictureService);
  private readonly createMenu = inject(CreateObjectMenuService);
  private readonly pieceContextMenu = inject(PieceContextMenuService);
  private readonly pointerDevice = inject(PointerDeviceService);
  private readonly tablePick = inject(TablePickService);
  private readonly tabletop = inject(TabletopService);
  private readonly overlap = inject(TabletopOverlapService);
  private readonly switches = inject(BoardSwitchService);
  private readonly concealment = inject(ConcealmentService);
  private readonly objectPanels = inject(ObjectPanelService);
  private readonly picker = inject(FloorPicturePickerService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly switchMenus = inject(BOARD_SWITCH_MENU);

  /**
   * Opens a picture's menu at the pointer, or the menu of the whole selection when it is part of one.
   * Nothing opens for a picture this seat may not take hold of. Of what the overlap menu offers, the
   * list of what lies over the point is kept; putting the picture over or under the rest is its own
   * menu's, which keeps it among the pictures of its table.
   */
  open(picture: FloorPicture): void {
    if (!this.pointerDevice.isAllowedToOpenContextMenu || !this.rules.canTake(picture)) return;
    const at = this.pointerDevice.pointers[0];
    if (this.pieceContextMenu.openForSelection(picture, this.tabletop.gridSize(), at)) return;
    const overlap = buildOverlapContextMenu(this.overlap, picture, at.x, at.y, this.t).filter(
      (entry) => entry.subActions !== undefined
    );
    const menu = buildFloorPictureContextMenu(
      picture,
      this.handsFor(picture),
      {
        overlap,
        create: this.createMenu.menuAt(this.tablePick.landingAtPointer()),
        switches: this.switchMenus.entriesFor(picture),
      },
      this.t
    );
    this.pieceContextMenu.openPieceMenu(at, menu, picture.name);
  }

  /**
   * The entries the table's menu adds at a point of the page for the pictures laid on the floor and
   * locked in place there, which this seat may change: none for any other seat.
   */
  lockedMenuAt(pageX: number, pageY: number): ContextMenuAction[] {
    const locked = this.tablePick.lockedFloorPicturesAt(pageX, pageY).map((picture) => ({
      name: picture.name,
      unlock: () => this.setLocked(picture, false),
      edit: () => this.openSheet(picture),
    }));
    return buildLockedFloorPictureMenu(locked, this.t);
  }

  /** Opens a picture's sheet, where this seat may change it. */
  openSheet(picture: FloorPicture): void {
    if (this.rules.canEdit()) this.objectPanels.openFloorPictureSheet(picture);
  }

  /**
   * Asks for another picture and lays it in place of a picture's own, keeping its size. Nothing changes
   * where the asking is dropped, where this seat may no longer change it, or where it is gone meanwhile.
   */
  async changePicture(picture: FloorPicture): Promise<void> {
    const source = await this.picker.pick(picture);
    if (!source || !this.rules.canEdit() || !picture.parent) return;
    picture.imageIdentifier = source.identifier;
  }

  private handsFor(picture: FloorPicture): FloorPictureMenuHands {
    return {
      edit: () => this.openSheet(picture),
      changePicture: () => void this.changePicture(picture),
      setLocked: (locked) => this.setLocked(picture, locked),
      bringToFront: () => this.rules.bringToFront(picture),
      sendToBack: () => this.rules.sendToBack(picture),
      copy: () => {
        if (this.rules.copy(picture)) SoundEffect.play(PresetSound.cardPut);
      },
      conceal: this.switches.canEdit() ? () => this.concealment.conceal(picture) : null,
    };
  }

  private setLocked(picture: FloorPicture, locked: boolean): void {
    if (this.rules.canEdit()) picture.isLock = locked;
  }
}
