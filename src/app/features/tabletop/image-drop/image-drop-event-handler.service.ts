import { DestroyRef, inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { TablePickService } from '@axe/application/tabletop/table-pick.service';
import { TabletopActionService } from '@axe/application/tabletop/tabletop-action.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { ImageDroppedEvent } from '@axe/core/event/domain-events';
import { PresetSound, SoundEffect } from '@axe/domain/media/sound-effect';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { characterNameFromFileName } from '@axe/features/tabletop/image-drop/dropped-image-name';
import { clampToTable, isTabletopDropTarget } from '@axe/ui/tabletop/table-drop-target';

/**
 * Makes a piece of a picture dropped on the table, where it lands, named after its file. The picture is
 * in the room's images either way. A seat that may not change the table makes none, and one the room
 * keeps from making things (`RolePermissionService.canMake`) makes none, which it is told.
 */
@Injectable({ providedIn: 'root' })
export class ImageDropEventHandlerService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly tabletopActionService = inject(TabletopActionService);
  private readonly tablePick = inject(TablePickService);
  private readonly history = inject(TableHistoryService);
  private readonly rolePermission = inject(RolePermissionService);
  private get tableSelecter(): TableSelecter {
    return TableSelecter.instance;
  }
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  constructor() {
    this.objectChange.imageDropped$.subscribe((event) => this.createCharacter(event), this.destroyRef);
  }

  private createCharacter(event: ImageDroppedEvent): void {
    if (!this.rolePermission.canEditTabletop()) return;

    const dropTarget = document.elementFromPoint(event.dropPoint.x, event.dropPoint.y) as HTMLElement | null;
    if (!isTabletopDropTarget(dropTarget)) return;
    if (!this.rolePermission.canMake('thing')) {
      this.snackbar.show(this.t('feature.roomSettings.pieceKeptFromPlayers'));
      return;
    }

    const position = clampToTable(
      this.tablePick.landingAt(event.dropPoint.x, event.dropPoint.y),
      this.tableSelecter.viewTable
    );
    const name = characterNameFromFileName(event.fileName, this.t('feature.tabletop.action.defaultCharacterName'));

    this.history.recordApart(() =>
      this.tabletopActionService.createGameCharacterWith(position, name, event.identifier)
    );
    SoundEffect.play(PresetSound.piecePut);
  }
}
