import { inject, Injectable } from '@angular/core';
import { GameClockService } from '@axe/application/game-clock/game-clock.service';
import type { SwitchClock } from '@axe/domain/tabletop/board-switch/switch-effect-action';

/**
 * Carries out what a switch does to the room as a whole, on the seat that pressed it: moves the
 * story's clock, as the master's switch does for whoever pressed it.
 */
@Injectable({ providedIn: 'root' })
export class SwitchRoomActionsService {
  private readonly clock = inject(GameClockService);

  /**
   * Moves the story's clock on or back so many steps, or sets it to a part of the day or a time of it.
   * A part of the day is left alone on a clock told by the hour, and a time on one told by the parts.
   */
  setClock(action: SwitchClock): void {
    switch (action.move) {
      case 'advance':
        this.clock.moveBy(action.steps, { trusted: true });
        return;
      case 'period':
        this.clock.setPeriod(action.period, { trusted: true });
        return;
      case 'minutes':
        this.clock.setMinutes(action.minutes, { trusted: true });
        return;
    }
  }
}
