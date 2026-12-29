import { ChangeDetectionStrategy, Component, computed, inject, signal } from '@angular/core';
import { CardHandsService } from '@axe/application/card/card-hands.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { Card } from '@axe/domain/card/card';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { CardFacePreviewComponent } from '@axe/ui/components/card-face-preview/card-face-preview.component';
import { TranslocoModule } from '@jsverse/transloco';

/** How wide a card is drawn among the others, and on its own, in px; it is as high as a playing card is. */
const SMALL_PX = 100;
const LARGE_PX = 280;
const HIGH_AS_WIDE = 1.4;

/** The cards in the reader's hand, on the phone alone: each to be looked at large and laid on the table either way up. */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'handheld-hand',
  templateUrl: './handheld-hand.component.html',
  imports: [CardFacePreviewComponent, TranslocoModule],
})
export class HandheldHandComponent {
  private readonly hands = inject(CardHandsService);
  private readonly objectChange = inject(ObjectChangeService);

  protected readonly small = { width: SMALL_PX, height: SMALL_PX * HIGH_AS_WIDE };
  protected readonly large = { width: LARGE_PX, height: LARGE_PX * HIGH_AS_WIDE };
  private readonly chosenId = signal('');
  protected readonly cards = computed(() => {
    this.objectChange.trackMyCursor();
    this.objectChange.fileVersion();
    return this.hands
      .handOf(this.hands.myHolder())()
      .map((card) => {
        this.objectChange.versionOf(card.identifier)();
        return { card, name: card.name, url: card.frontImage?.url ?? '' };
      });
  });
  protected readonly chosen = computed(
    () => this.cards().find(({ card }) => card.identifier === this.chosenId()) ?? null
  );

  protected look({ card }: { readonly card: Card }): void {
    this.chosenId.set(card.identifier);
  }

  protected putBack(): void {
    this.chosenId.set('');
  }

  /** Lays a card in the middle of the table, where whoever sits round it sees it come. */
  protected play(card: Card, isFaceUp: boolean): void {
    if (!card.isInMyHand) return;
    const table = TableSelecter.instance.viewTable;
    const middle = (cells: number) => ((cells - card.size) / 2) * (table?.gridSize ?? 50);
    card.location.x = middle(table?.width ?? 20);
    card.location.y = middle(table?.height ?? 15);
    if (isFaceUp) card.playFaceUp();
    else card.playFaceDown();
    card.toTopmost();
    this.putBack();
  }
}
