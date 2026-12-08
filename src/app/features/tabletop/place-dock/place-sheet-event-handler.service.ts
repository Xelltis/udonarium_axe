import { effect, inject, Injectable, untracked } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { PlacingService } from '@axe/application/tabletop/placing.service';
import { BottomSheetService } from '@axe/application/ui/bottom-sheet.service';

/**
 * Brings the things to place up in a sheet when a small screen's menu asks for them.
 *
 * The menu of a small screen only asks; the sheet and its tiles are fetched the first time they are
 * wanted. A seat that may make nothing on the table (`RolePermissionService.canMakeAnything`) is brought
 * nothing.
 */
@Injectable({ providedIn: 'root' })
export class PlaceSheetEventHandlerService {
  private readonly placing = inject(PlacingService);
  private readonly bottomSheet = inject(BottomSheetService);
  private readonly rolePermission = inject(RolePermissionService);
  private readonly t = inject(TRANSLATE_FN);

  constructor() {
    effect(() => {
      if (this.placing.sheetRequests() < 1) return;
      untracked(() => void this.open());
    });
  }

  private async open(): Promise<void> {
    if (!this.rolePermission.canMakeAnything()) return;
    const { PlaceSheetComponent } = await import('@axe/features/tabletop/place-dock/place-sheet.component');
    this.bottomSheet.open(PlaceSheetComponent, { title: this.t('feature.placeDock.title') });
  }
}
