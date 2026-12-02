import { Injectable, signal } from '@angular/core';
import { Card } from '@axe/domain/card/card';

@Injectable({ providedIn: 'root' })
export class HandDragService {
  readonly card = signal<Card | null>(null);
  /** Whose hand the carried card was taken up from; empty while none is carried. */
  readonly from = signal('');
  readonly x = signal(0);
  readonly y = signal(0);
  readonly tableCard = signal<Card | null>(null);

  /**
   * Starts carrying a card out of a hand, `from` naming whose, with the drag ghost drawn at the given
   * viewport point.
   */
  begin(card: Card, from: string, x = 0, y = 0): void {
    this.card.set(card);
    this.from.set(from);
    this.x.set(x);
    this.y.set(y);
  }

  /** Moves the drag ghost of the carried hand card to a new viewport point. */
  move(x: number, y: number): void {
    this.x.set(x);
    this.y.set(y);
  }

  /** Stops carrying a hand card, which takes the drag ghost away. */
  end(): void {
    this.card.set(null);
    this.from.set('');
  }

  /**
   * Marks a card from the table as being dragged, so the hand rail and the hands of the list of
   * everyone's hands light up as places it can drop into.
   */
  armTableDrag(card: Card): void {
    this.tableCard.set(card);
  }

  /** Clears the table card being dragged, turning the highlights off. */
  disarmTableDrag(): void {
    this.tableCard.set(null);
  }
}
