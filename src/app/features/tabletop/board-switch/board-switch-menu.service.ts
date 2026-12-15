import { inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { BoardSwitchService } from '@axe/application/tabletop/board-switch.service';
import { BoardSwitchMenu, BoardSwitchMenuOptions, SwitchHostNode } from '@axe/application/tabletop/board-switch-menu';
import { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { BoardSwitch, switchesOf, switchWasPressed } from '@axe/domain/tabletop/board-switch/board-switch';
import { WHOLE_SWITCH_FACE } from '@axe/domain/tabletop/board-switch/switch-face';
import { canCarrySwitch } from '@axe/domain/tabletop/board-switch/switch-host';
import {
  buildBoardSwitchMenu,
  SwitchMenuEntry,
  SwitchMenuPlace,
} from '@axe/features/tabletop/board-switch/board-switch-context-menu';
import { BoardSwitchPanelService } from '@axe/features/tabletop/board-switch/board-switch-panel.service';
import { SwitchNoticeService } from '@axe/features/tabletop/board-switch/switch-notice.service';
import { SwitchPressService } from '@axe/features/tabletop/board-switch/switch-press.service';

/**
 * The entries the menu of anything on the table offers for its switches, for every kind of thing a
 * switch may hang under: pressing them for anybody, and writing, trying, setting again and taking
 * off for the master (`buildBoardSwitchMenu`). The composition root hands it to every menu as
 * `BOARD_SWITCH_MENU`.
 */
@Injectable({ providedIn: 'root' })
export class BoardSwitchMenuService implements BoardSwitchMenu {
  private readonly switches = inject(BoardSwitchService);
  private readonly panels = inject(BoardSwitchPanelService);
  private readonly presses = inject(SwitchPressService);
  private readonly notices = inject(SwitchNoticeService);
  private readonly t = inject(TRANSLATE_FN);

  /** The entries for the switches on something, or none where it may carry none. */
  entriesFor(host: SwitchHostNode, options: BoardSwitchMenuOptions = {}): ContextMenuAction[] {
    if (!canCarrySwitch(host)) return [];
    const held = switchesOf(host);
    const places: SwitchMenuPlace[] = [];
    if (!options.isDoor && !held.some((target) => target.faceName === WHOLE_SWITCH_FACE)) {
      places.push({ label: this.t('feature.boardSwitch.menu.edit'), add: () => this.panels.open(host) });
    }
    return buildBoardSwitchMenu(
      { canEdit: this.switches.canEdit(), switches: held.map((target) => this.entryOf(target)), places },
      this.t
    );
  }

  /** Presses a switch by hand from a menu, saying why where it was turned away. */
  async pressFromMenu(target: BoardSwitch): Promise<void> {
    this.tell(await this.presses.press(target));
  }

  private entryOf(target: BoardSwitch): SwitchMenuEntry {
    return {
      label: target.def.label.trim() || this.t('feature.boardSwitch.unlabeled'),
      pressable: !target.retired,
      pressed: switchWasPressed(target),
      press: () => void this.pressFromMenu(target),
      edit: () => this.panels.openSwitch(target),
      tryOut: () => void this.panels.tryOut(target).then((outcome) => this.tell(outcome)),
      reset: () => this.switches.reset(target),
      remove: () => this.switches.remove(target),
    };
  }

  private tell(outcome: string): void {
    if (outcome !== 'pressed') this.notices.showAtPointer(this.t(`feature.boardSwitch.refused.${outcome}`));
  }
}
