import { DestroyRef, inject, Injectable } from '@angular/core';
import { TurnBegunService } from '@axe/application/turn/turn-begun.service';
import { TURN_SE_SIGNAL, TURN_SE_TICK } from '@axe/core/audio/turn-chime';
import { Config } from '@axe/domain/peer/config';
import { TurnChimePlayer } from '@axe/features/media/turn-sound/turn-chime-player';

/**
 * Chimes when a turn begins: a signal on the screen of whoever owns the piece, and a tick on
 * everyone else's, each as the room has them on.
 *
 * A piece of the master's side, or one nobody owns, is everyone's tick, the master's included. Which
 * turns are told of at all is `TurnBegunService`'s to say.
 */
@Injectable({ providedIn: 'root' })
export class TurnSoundEventHandlerService {
  private readonly chime = inject(TurnChimePlayer);

  constructor() {
    inject(TurnBegunService).begun$.subscribe(({ mine }) => {
      const config = Config.instance;
      if (mine) {
        if (config.turnSignalEnabled) this.chime.play(TURN_SE_SIGNAL);
      } else if (config.turnTickEnabled) {
        this.chime.play(TURN_SE_TICK);
      }
    }, inject(DestroyRef));
  }
}
