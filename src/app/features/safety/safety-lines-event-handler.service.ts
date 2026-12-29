import { DestroyRef, inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { safetyLinesAsked$ } from '@axe/core/event/domain-events';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';

/** How long the word to read the lines stays, long enough to be noticed in the middle of something else. */
const ASKED_MS = 20_000;

/**
 * Tells each screen that the game master would have everybody read what the table agreed to leave out, with a way to
 * it, and the game master that they were asked. Nothing is opened over what somebody is doing, and nobody is told who
 * has read it. The word of any seat but the game master's moves nothing.
 */
@Injectable({ providedIn: 'root' })
export class SafetyLinesEventHandlerService {
  private readonly snackbar = inject(SnackbarService);
  private readonly panels = inject(RoomPanelService);
  private readonly t = inject(TRANSLATE_FN);

  constructor() {
    safetyLinesAsked$.subscribe(({ from }) => {
      const asker = PeerCursor.findByPeerId(from);
      if (!asker?.isGameMaster) return;
      if (asker === PeerCursor.myCursor) {
        this.snackbar.show(this.t('feature.safety.askedAll'));
        return;
      }
      this.snackbar.show(this.t('feature.safety.asked'), {
        ms: ASKED_MS,
        action: { label: this.t('feature.safety.askedRead'), run: () => this.panels.show('safety') },
      });
    }, inject(DestroyRef));
  }
}
