import { inject, Injectable } from '@angular/core';
import { HotbarFillService } from '@axe/application/hotbar/hotbar-fill.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ContextMenuService } from '@axe/application/ui/context-menu.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PaletteRow } from '@axe/domain/chat/palette-rows';
import { emptyHotbarSlotDraft } from '@axe/domain/hotbar/hotbar-draft';

/**
 * The menu of a line of a chat palette, wherever the palette is listed or searched: a line worth
 * pressing twice belongs on the bar, where it can be reached without the palette.
 */
@Injectable({ providedIn: 'root' })
export class PaletteLineMenuService {
  private readonly contextMenuService = inject(ContextMenuService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly hotbarFill = inject(HotbarFillService);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * Opens the menu of a line of the piece's palette where it was asked for.
   *
   * Only for a line that is actually said: a heading names a group and a variable line sets a
   * number, and putting either on the bar would send the palette's own syntax to the room. Nor for a
   * reader who may not change the table. The browser's own menu is left alone where nothing of ours
   * is offered in its place.
   */
  open(row: PaletteRow, character: GameCharacter | null, event: MouseEvent): void {
    if (row.kind !== 'command') return;
    if (!this.rolePermission.canEditTabletop()) return;
    event.preventDefault();
    event.stopPropagation();

    this.contextMenuService.open(
      { x: event.clientX, y: event.clientY },
      [
        {
          name: this.t('feature.hotbar.menu.fillFromHere'),
          action: () => {
            const draft = emptyHotbarSlotDraft('chat');
            draft.value = row.text.trim();
            draft.characterIdentifier = character?.identifier ?? '';
            draft.characterName = character?.name ?? '';
            this.hotbarFill.fill(draft);
          },
        },
      ],
      row.text.trim()
    );
  }
}
