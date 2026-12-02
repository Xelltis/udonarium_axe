import { ChangeDetectionStrategy, Component, computed, DestroyRef, inject, signal } from '@angular/core';
import { CardHandsService, type HandHolder } from '@axe/application/card/card-hands.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { closeWhenOffTheTable } from '@axe/application/ui/close-when-off-the-table';
import { PanelService } from '@axe/application/ui/panel.service';
import { CardStack } from '@axe/domain/card/card-stack';
import { PeerRole, roleBadgeClass } from '@axe/domain/peer/peer-role';
import { CardDealService } from '@axe/features/card/card-deal.service';
import { UiEmptyStateComponent } from '@axe/ui/components/empty-state/empty-state.component';
import { TextTooltipDirective } from '@axe/ui/directives/text-tooltip.directive';
import { TranslocoModule } from '@jsverse/transloco';

/**
 * The choice of whom a stack is dealt out to: the participants it would deal to everyone, ticked
 * but for those the last deal picked here left out, and after them the characters holding hands
 * offered to this seat, none of them ticked, as dealing to everyone leaves them out; then dealt out to
 * those ticked as dealing to everyone does. A hand that leaves while it is open drops off the list,
 * and the panel closes once the stack is gone or this seat may no longer change the table.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'card-deal-panel',
  templateUrl: './card-deal-panel.component.html',
  host: { class: 'text-ui-text flex h-full flex-col p-3' },
  imports: [TextTooltipDirective, UiEmptyStateComponent, TranslocoModule],
})
export class CardDealPanelComponent {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly cardHands = inject(CardHandsService);
  private readonly cardDeal = inject(CardDealService);
  private readonly panelService = inject(PanelService);
  private readonly destroyRef = inject(DestroyRef);

  /** The stack dealt out, handed in by whoever opens the panel. */
  readonly stack = signal<CardStack | null>(null);

  private readonly leftOut = signal<ReadonlySet<string>>(this.cardDeal.leftOut());

  /** The characters ticked, which a deal leaves out until they are. */
  private readonly pickedIn = signal<ReadonlySet<string>>(new Set());

  /** The colours of the mark a game master's seat carries in the list. */
  protected readonly gameMasterBadge = roleBadgeClass(PeerRole.GameMaster);

  constructor() {
    closeWhenOffTheTable();
    this.objectChange.objectDeleted$.subscribe((event) => {
      if (this.stack()?.identifier === event.identifier) this.panelService.close();
    }, this.destroyRef);
  }

  /**
   * The hands the deal may go to, the participants first in the order a deal to everyone goes round
   * them, then the characters, as they come and go from the room.
   */
  readonly seats = computed<readonly HandHolder[]>(() => this.cardHands.dealReceivers());

  /** The hands ticked, which the deal goes to. */
  readonly chosen = computed<HandHolder[]>(() => this.seats().filter((seat) => this.isChosen(seat)));

  /** Whether a hand is ticked: a participant's unless it was left out, a character's once it is ticked. */
  isChosen(seat: HandHolder): boolean {
    return seat.kind === 'seat' ? !this.leftOut().has(seat.holder) : this.pickedIn().has(seat.holder);
  }

  /** Ticks a hand, or leaves it out where it is ticked. */
  toggle(seat: HandHolder): void {
    const flip = (held: ReadonlySet<string>) => {
      const next = new Set(held);
      if (!next.delete(seat.holder)) next.add(seat.holder);
      return next;
    };
    if (seat.kind === 'seat') this.leftOut.update(flip);
    else this.pickedIn.update(flip);
  }

  /**
   * Deals the stack out to the hands ticked, keeping which participants were left out for the next
   * deal picked in this room, and closes once it is dealt. Nothing happens while nobody is ticked.
   */
  async deal(): Promise<void> {
    const stack = this.stack();
    const chosen = this.chosen();
    if (!stack || chosen.length < 1) return;
    this.cardDeal.rememberLeftOut(this.leftOut());
    const dealt = await this.cardDeal.deal(
      stack,
      chosen.map((seat) => seat.holder)
    );
    if (dealt) this.panelService.close();
  }

  /** Closes the panel without dealing. */
  cancel(): void {
    this.panelService.close();
  }
}
