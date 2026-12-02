import { DestroyRef, inject, Injectable, Injector } from '@angular/core';
import { LOAD_FAILURE_NOTICE } from '@axe/application/ui/overlay-components';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { stampPackDropped$, StampPackDroppedEvent } from '@axe/core/event/domain-events';

/**
 * Adds the stamp set a dropped zip carries as a new set of the room's, as the panel of sets does with
 * one chosen there, and says at the foot of the screen what was added or why nothing was.
 *
 * What reads the set is fetched with the first set dropped, as most sessions never drop one.
 */
@Injectable({ providedIn: 'root' })
export class StampPackDropEventHandlerService {
  private readonly injector = inject(Injector);
  private readonly snackbar = inject(SnackbarService);
  private readonly loadFailureNotice = inject(LOAD_FAILURE_NOTICE);

  constructor() {
    stampPackDropped$.subscribe((event) => void this.bringIn(event), inject(DestroyRef));
  }

  private async bringIn(event: StampPackDroppedEvent): Promise<void> {
    const archive = await import('@axe/features/chat/stamp-pack-panel/stamp-pack-archive.service').then(
      (m) => this.injector.get(m.StampPackArchiveService),
      () => null
    );
    if (!archive) {
      this.loadFailureNotice();
      return;
    }
    const message = archive.messageOf(await archive.importEntries(event.entries));
    if (message) this.snackbar.show(message);
  }
}
