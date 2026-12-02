import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { CardGameService, CardSeat, seatLabelOf } from '@axe/application/card/card-game.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { closeWhenOffTheTable } from '@axe/application/ui/close-when-off-the-table';
import { PanelService } from '@axe/application/ui/panel.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { CardStack } from '@axe/domain/card/card-stack';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole, roleBadgeClass } from '@axe/domain/peer/peer-role';
import { CardDealService } from '@axe/features/card/card-deal.service';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The choice of whom a stack is dealt out to: the participants it would deal to everyone, ticked
 * but for those the last deal picked here left out, then dealt out to those ticked as dealing to
 * everyone does. A participant who leaves while it is open drops off the list, and the panel closes
 * once the stack is gone or this seat may no longer change the table.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'card-deal-panel',
  templateUrl: './card-deal-panel.component.html',
  host: { class: 'text-ui-text flex h-full flex-col p-3' },
  imports: [TextTooltipDirective, UiEmptyStateComponent, TranslocoModule],
})
export class CardDealPanelComponent {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly cardGame = inject(CardGameService);
  private readonly cardDeal = inject(CardDealService);
  private readonly panelService = inject(PanelService);
  private readonly destroyRef = inject(DestroyRef);

  /** The stack dealt out, handed in by whoever opens the panel. */
  readonly stack = signal<CardStack | null>(null);

  private readonly leftOut = signal<ReadonlySet<string>>(this.cardDeal.leftOut());

  /** The colours of the mark a game master's seat carries in the list. */
  protected readonly gameMasterBadge = roleBadgeClass(PeerRole.GameMaster);

  constructor() {
    closeWhenOffTheTable();
    this.objectChange.objectDeleted$.subscribe((event) => {
      if (this.stack()?.identifier === event.identifier) this.panelService.close();
    }, this.destroyRef);
  }

  /** The participants a deal to everyone would go to, in its order, as they come and go from the room. */
  readonly seats = computed<CardSeat[]>(() => {
    this.objectChange.networkVersion();
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    this.objectChange.trackMyCursor();
    for (const cursor of this.objectStore.getObjects<PeerCursor>(PeerCursor)) {
      this.objectChange.versionOf(cursor.identifier)();
    }
    return this.cardGame.participants();
  });

  /** The participants ticked, whom the deal goes to. */
  readonly chosen = computed<CardSeat[]>(() => this.seats().filter((seat) => !this.leftOut().has(seat.userId)));

  /** Whether a participant is ticked. */
  isChosen(seat: CardSeat): boolean {
    return !this.leftOut().has(seat.userId);
  }

  /** The name a participant is listed under. */
  labelOf(seat: CardSeat): string {
    return seatLabelOf(seat);
  }

  /** Ticks a participant, or leaves them out where they are ticked. */
  toggle(seat: CardSeat): void {
    this.leftOut.update((leftOut) => {
      const next = new Set(leftOut);
      if (!next.delete(seat.userId)) next.add(seat.userId);
      return next;
    });
  }

  /**
   * Deals the stack out to the participants ticked, keeping who was left out for the next deal picked
   * in this room, and closes once it is dealt. Nothing happens while nobody is ticked.
   */
  async deal(): Promise<void> {
    const stack = this.stack();
    const chosen = this.chosen();
    if (!stack || chosen.length < 1) return;
    this.cardDeal.rememberLeftOut(this.leftOut());
    const dealt = await this.cardDeal.deal(
      stack,
      chosen.map((seat) => seat.userId)
    );
    if (dealt) this.panelService.close();
  }

  /** Closes the panel without dealing. */
  cancel(): void {
    this.panelService.close();
  }
}
