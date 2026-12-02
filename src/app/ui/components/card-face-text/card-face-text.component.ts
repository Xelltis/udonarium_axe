import { ChangeDetectionStrategy, Component, computed, inject, input } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { Card, CardSideShown } from '@axe/domain/card/card';
import { SafePipe } from '@axe/ui/pipes/safe.pipe';
import { decorateChatStyleText } from '@axe/ui/text-decoration/decorate-chat-text';
import { formattedTextHtml } from '@axe/ui/text-decoration/formatted-text-html';

/**
 * The words laid over a card's picture, as {@link Card.wordsShownOn} picks them for this seat: the
 * face text over the front it sees, the back text over the back where it does not. Both are drawn
 * alike, in the card's text size and colour, each as typed or with formatting as the card keeps it for
 * that side; formatted words make no links, as nothing on the card can be pressed.
 */
@Component({
  selector: 'card-face-text',
  templateUrl: './card-face-text.component.html',
  changeDetection: ChangeDetectionStrategy.OnPush,
  imports: [SafePipe],
})
export class CardFaceTextComponent {
  readonly card = input.required<Card>();
  readonly rotation = input(0);
  readonly scale = input(1);
  /** The side of the card the place draws under the words; the side this seat sees where not given. */
  readonly side = input<CardSideShown>('seen');
  private readonly objectChange = inject(ObjectChangeService);

  private trackCardFace(): Card {
    const card = this.card();
    // A version bumps for anything below it, so the card covers the elements its face is kept in.
    this.objectChange.versionOf(card.identifier)();
    return card;
  }

  readonly visibleText = computed(() => this.trackCardFace().wordsShownOn(this.side()));
  /** Whether the words drawn are formatted, as the card keeps it for the side they are on. */
  readonly formatted = computed(() => this.trackCardFace().wordsFormattedOn(this.side()));
  readonly decoratedText = computed(() =>
    this.formatted()
      ? formattedTextHtml(this.visibleText(), { links: false })
      : decorateChatStyleText(this.visibleText())
  );
  readonly fontSize = computed(() => {
    // Match TextNote's numeric font-size convention, then scale the whole face for previews.
    return (this.trackCardFace().faceFontSize + 9) * this.scale();
  });
  readonly fontColor = computed(() => this.trackCardFace().faceFontColor);
  readonly padding = computed(() => 8 * this.scale());
  readonly transformCss = computed(() => `rotateZ(${this.rotation()}deg)`);
}
