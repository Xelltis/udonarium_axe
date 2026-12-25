import { DestroyRef, inject, Injectable, Injector } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { LOAD_FAILURE_NOTICE } from '@axe/application/ui/overlay-components';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { mapFileDropped$ } from '@axe/core/event/domain-events';

/**
 * Has a table made of a map that was dropped or loaded, for a seat that may change the board. Reading the map
 * and asking what of it is wanted are fetched with the first one, being seldom wanted.
 */
@Injectable({ providedIn: 'root' })
export class MapImportEventHandlerService {
  private readonly injector = inject(Injector);
  private readonly permission = inject(RolePermissionService);
  private readonly snackbar = inject(SnackbarService);
  private readonly loadFailureNotice = inject(LOAD_FAILURE_NOTICE);
  private readonly t = inject(TRANSLATE_FN);

  constructor() {
    mapFileDropped$.subscribe(({ file }) => void this.import(file), inject(DestroyRef));
  }

  private async import(file: File): Promise<void> {
    if (!this.permission.canEditBoard() || !this.permission.canMake('thing')) {
      this.snackbar.show(this.t('feature.roomSettings.roomKeptFromPlayers'));
      return;
    }
    const maps = await import('@axe/features/map-import/map-import.service').then(
      ({ MapImportService }) => this.injector.get(MapImportService),
      () => null
    );
    if (maps) await maps.take(file);
    else this.loadFailureNotice();
  }
}
