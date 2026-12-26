import { inject, Injectable } from '@angular/core';
import { GameClockService } from '@axe/application/game-clock/game-clock.service';
import { GameObjectInventoryService } from '@axe/application/inventory/game-object-inventory.service';
import { ProgressClockService } from '@axe/application/progress-clock/progress-clock.service';
import { ConcealmentService } from '@axe/application/tabletop/concealment.service';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import { GameCharacter } from '@axe/domain/character/game-character';
import type { SwitchClock, SwitchProgress, SwitchTurn } from '@axe/domain/tabletop/board-switch/switch-effect-action';

/**
 * Carries out what a switch does to the room as a whole, on the seat that pressed it: moves the
 * story's clock, the clocks of progress and the turn order, as the master's switch does for whoever pressed it.
 */
@Injectable({ providedIn: 'root' })
export class SwitchRoomActionsService {
  private readonly clock = inject(GameClockService);
  private readonly progress = inject(ProgressClockService);
  private readonly turns = inject(TurnOrderService);
  private readonly inventory = inject(GameObjectInventoryService);
  private readonly concealment = inject(ConcealmentService);

  /** Moves one of the room's clocks of progress; nothing where none goes by the name any more. */
  moveProgress(action: SwitchProgress): void {
    this.progress.moveNamed(action.name, action.by);
  }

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

  /**
   * Changes the turn order as a switch says, for whoever pressed it: puts pieces in it, moves the
   * round on without asking the presser about those still to move, or hands the turn on. The pieces
   * put in are those the same press set down, the presser's, or one standing on the table named; each
   * comes in where the room's order puts it, by the value the turn order is sorted by. A piece out of
   * sight or off the table is not put in.
   */
  async turn(action: SwitchTurn, presser: GameCharacter | null, made: readonly GameCharacter[]): Promise<void> {
    switch (action.move) {
      case 'round':
        await this.turns.advanceRound({ ask: false, trusted: true });
        return;
      case 'next':
        this.turns.next({ trusted: true });
        return;
      case 'add': {
        const coming = this.piecesFor(action, presser, made).filter(
          (piece) => piece.location.name === 'table' && piece.noTurn
        );
        for (const piece of coming) piece.noTurn = false;
        if (coming.length > 0) this.inventory.notifyInventoryUpdate();
        return;
      }
    }
  }

  /** The pieces a switch puts in the turn order: those the press set down, the presser's, or one named. */
  private piecesFor(
    action: SwitchTurn,
    presser: GameCharacter | null,
    made: readonly GameCharacter[]
  ): readonly GameCharacter[] {
    switch (action.who) {
      case 'made':
        return made;
      case 'presser':
        return presser ? [presser] : [];
      case 'target': {
        const found = this.concealment.find(action.target, this.concealment.concealable());
        return found instanceof GameCharacter ? [found] : [];
      }
    }
  }
}
