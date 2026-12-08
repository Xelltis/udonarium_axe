import { effect, inject, Injectable, signal, untracked } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Card } from '@axe/domain/card/card';
import { isHeldBy } from '@axe/domain/card/hand-location';

@Injectable({ providedIn: 'root' })
export class HandDragService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);

  /**
   * The card carried out of a hand; null while none is. A card is carried only while it stays in the
   * hand it was taken up from: one played, given or drawn from there meanwhile, or taken away, stops
   * being carried, its ghost and the lit hands going with it, as the tile or the card of the rail it was
   * pressed on is gone and is told of no letting go.
   */
  readonly card = signal<Card | null>(null);
  /** Whose hand the carried card was taken up from; empty while none is carried. */
  readonly from = signal('');
  /**
   * The page the carried card goes over: the app's own, or that of a window a list of the hands was
   * moved out into, where the pointer that carries it is and where its drag ghost is drawn. Null while
   * none is carried.
   */
  readonly page = signal<Document | null>(null);
  readonly x = signal(0);
  readonly y = signal(0);
  readonly tableCard = signal<Card | null>(null);

  constructor() {
    effect(() => {
      const card = this.card();
      if (!card || this.stillHeld(card)) return;
      untracked(() => this.end());
    });
  }

  /**
   * Starts carrying a card out of a hand, `from` naming whose, over `page`, with the drag ghost drawn
   * at the given point of that page's window.
   */
  begin(card: Card, from: string, x = 0, y = 0, page: Document = document): void {
    this.card.set(card);
    this.from.set(from);
    this.page.set(page);
    this.x.set(x);
    this.y.set(y);
  }

  /**
   * Whether a card is still in the room and in the hand it was taken up from, read from the card's own
   * place, as the hands of the room are found, so that the app starts without the service that lists
   * them.
   */
  private stillHeld(card: Card): boolean {
    this.objectChange.collectionOf(Card.aliasName)();
    this.objectChange.versionOf(card.identifier)();
    return this.objectStore.get(card.identifier) === card && isHeldBy(card.location.name, this.from());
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
    this.page.set(null);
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
