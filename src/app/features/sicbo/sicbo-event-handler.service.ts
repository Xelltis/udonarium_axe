import { DestroyRef, inject, Injectable, Injector } from '@angular/core';
import { MinigameViewService } from '@axe/application/minigame/minigame-view.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import { SICBO_TABLE_IDENTIFIER } from '@axe/domain/sicbo/sicbo-table';

/**
 * Settles this seat's sic bo bet the moment the throw it was on is shown, whether the panel is open or
 * not, so that a seat that bet and closed the panel is paid all the same. Nothing is said in chat. The
 * game's service is loaded only then, so that a screen that never bets holds none of it.
 */
@Injectable({ providedIn: 'root' })
export class SicboEventHandlerService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly view = inject(MinigameViewService);

  constructor() {
    this.objectChange.onObjectChangedForIdentifier(SICBO_TABLE_IDENTIFIER, () => this.settleMine(), this.destroyRef);
  }

  private settleMine(): void {
    if (!this.view.holdsBetOnThrow('sicbo')) return;
    void trackLazyLoad(import('@axe/application/sicbo/sicbo.service')).then(
      ({ SicboService }) => {
        if (!this.destroyRef.destroyed) this.injector.get(SicboService).settleMine();
      },
      () => undefined
    );
  }
}
