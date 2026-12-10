import { inject, Injectable } from '@angular/core';
import { HotbarFillService } from '@axe/application/hotbar/hotbar-fill.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { PointerDeviceService } from '@axe/application/input/pointer-device.service';
import { type ContextMenuAction, ContextMenuService } from '@axe/application/ui/context-menu.service';
import { emptyHotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';
import type { MenuCommand } from '@axe/domain/ui/menu-command';
import { MenuCommandService } from '@axe/features/menu/menu-command.service';

/**
 * The menu a button of the menu or of a toolbar opens on a right-click, alike wherever the button
 * stands: one more of the panel it opens, for a panel that may stand several at a time, and putting
 * it on the hotbar, where a key presses it. A button that draws a menu of its own offers none.
 */
@Injectable({ providedIn: 'root' })
export class MenuEntryMenuService {
  private readonly menuCommands = inject(MenuCommandService);
  private readonly contextMenu = inject(ContextMenuService);
  private readonly hotbarFill = inject(HotbarFillService);
  private readonly pointers = inject(PointerDeviceService);
  private readonly t = inject(TRANSLATE_FN);

  /** Opens the menu of a button at the pointer, under the name the button goes by. */
  open(event: MouseEvent, command: MenuCommand, title: string): void {
    if (command.action.kind === 'custom' || !this.pointers.isAllowedToOpenContextMenu) return;
    event.preventDefault();
    event.stopPropagation();
    this.contextMenu.open(this.pointers.pointers[0], this.actionsOf(command), title);
  }

  /** What the menu of a button offers, in order. */
  actionsOf(command: MenuCommand): ContextMenuAction[] {
    const another: ContextMenuAction[] = this.menuCommands.opensAnother(command)
      ? [{ name: this.t('app.fab.openAnother'), action: () => this.menuCommands.run(command, { another: true }) }]
      : [];
    return [...another, { name: this.t('feature.hotbar.menu.fillFromHere'), action: () => this.putOnHotbar(command) }];
  }

  private putOnHotbar(command: MenuCommand): void {
    const draft = emptyHotbarSlotDraft('menu');
    draft.payload = { kind: 'menu', command: command.key };
    this.hotbarFill.fill(draft);
  }
}
