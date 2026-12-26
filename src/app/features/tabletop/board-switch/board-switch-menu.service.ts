import { inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ShelfMenuService } from '@axe/application/shelf/shelf-menu.service';
import { BoardSwitchService } from '@axe/application/tabletop/board-switch.service';
import { BoardSwitchMenu, BoardSwitchMenuOptions, SwitchHostNode } from '@axe/application/tabletop/board-switch-menu';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { BoardSwitch, switchesOf, switchWasPressed } from '@axe/domain/tabletop/board-switch/board-switch';
import { WHOLE_SWITCH_FACE } from '@axe/domain/tabletop/board-switch/switch-face';
import { canCarrySwitch } from '@axe/domain/tabletop/board-switch/switch-host';
import { TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { buildConcealMenu } from '@axe/features/disclosure/concealment-context-menu';
import { BlockFaceService } from '@axe/features/tabletop/board-switch/block-face.service';
import {
  buildBoardSwitchMenu,
  SwitchMenuEntry,
  SwitchMenuPlace,
} from '@axe/features/tabletop/board-switch/board-switch-context-menu';
import { BoardSwitchPanelService } from '@axe/features/tabletop/board-switch/board-switch-panel.service';
import { SwitchNoticeService } from '@axe/features/tabletop/board-switch/switch-notice.service';
import { SwitchPressOutcome, SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';

/**
 * The entries the menu of anything on the table offers for its switches, for every kind of thing a
 * switch may hang under: pressing them for anybody, and writing, trying, setting again and taking
 * off for the master (`buildBoardSwitchMenu`), and after them the master's entry for putting the
 * thing out of sight until a switch brings it back, where it can go (`ConcealmentService.canConceal`).
 * Last comes putting it on this browser's own shelf, which every kind's menu offers alike.
 * The composition root hands it to every menu as `BOARD_SWITCH_MENU`.
 */
@Injectable({ providedIn: 'root' })
export class BoardSwitchMenuService implements BoardSwitchMenu {
  private readonly switches = inject(BoardSwitchService);
  private readonly panels = inject(BoardSwitchPanelService);
  private readonly presses = inject(SwitchPressService);
  private readonly notices = inject(SwitchNoticeService);
  private readonly blockFaces = inject(BlockFaceService);
  private readonly concealment = inject(ConcealmentService);
  private readonly shelfMenu = inject(ShelfMenuService);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * The entries for the switches on something, and the master's entry for putting it out of sight
   * where it can go, for a thing that may carry a switch, with the entry for putting it on the shelf.
   *
   * A thing with faces, as a block is, is offered a new switch on the face the menu was opened on as
   * well as on the whole of it, and each switch on a face is named with the face it sits on.
   */
  entriesFor(host: SwitchHostNode, options: BoardSwitchMenuOptions = {}): ContextMenuAction[] {
    const shelf = this.shelfMenu.entriesFor([host]);
    if (!canCarrySwitch(host)) return shelf;
    const held = switchesOf(host);
    const places: SwitchMenuPlace[] = [];
    const face = options.face;
    if (face !== undefined && face !== WHOLE_SWITCH_FACE && !held.some((target) => target.faceName === face)) {
      places.push({
        label: this.t('feature.boardSwitch.menu.editFace', { face: this.blockFaces.labelOf(face) }),
        add: () => this.panels.open(host, face),
      });
    }
    if (!options.isDoor && !held.some((target) => target.faceName === WHOLE_SWITCH_FACE)) {
      const whole = face === undefined ? 'feature.boardSwitch.menu.edit' : 'feature.boardSwitch.menu.editWhole';
      places.push({ label: this.t(whole), add: () => this.panels.open(host) });
    }
    const canEdit = this.switches.canEdit();
    return [
      ...buildBoardSwitchMenu({ canEdit, switches: held.map((target) => this.entryOf(target)), places }, this.t),
      ...buildConcealMenu(canEdit && this.mayConceal(host), () => this.conceal(host), this.t),
      ...shelf,
    ];
  }

  /** Whether the master may put something out of sight from its menu (see `ConcealmentService.canConceal`). */
  private mayConceal(host: SwitchHostNode): boolean {
    return host instanceof TabletopObject && this.concealment.canConceal(host);
  }

  private conceal(host: SwitchHostNode): void {
    if (host instanceof TabletopObject) this.concealment.conceal(host);
  }

  /** Presses a switch by hand from a menu, saying why where it was turned away. */
  async pressFromMenu(target: BoardSwitch): Promise<void> {
    this.tell(await this.presses.press(target), target);
  }

  private entryOf(target: BoardSwitch): SwitchMenuEntry {
    const label = this.switches.labelOf(target);
    return {
      label: this.blockFaces.withFace(label, target.faceName),
      pressable: target.isPressable,
      pressed: switchWasPressed(target),
      press: () => void this.pressFromMenu(target),
      edit: () => this.panels.openSwitch(target),
      tryOut: () => void this.panels.tryOut(target).then((outcome) => this.tell(outcome, target)),
      reset: () => this.switches.reset(target),
      remove: () => this.switches.remove(target),
    };
  }

  private tell(outcome: SwitchPressOutcome, target: BoardSwitch): void {
    if (outcome !== 'pressed' && outcome !== 'busy')
      this.notices.showAtPointer(this.presses.refusalWords(outcome, target));
  }
}
