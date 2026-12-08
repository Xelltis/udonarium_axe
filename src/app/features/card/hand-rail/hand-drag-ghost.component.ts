import { ChangeDetectionStrategy, Component, computed, ElementRef, inject } from '@angular/core';
import { CardFaceShown, CardGameService } from '@axe/application/card/card-game.service';
import { ImageService } from '@axe/application/storage/image.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { HandDragService } from '@axe/features/card/hand-rail/hand-drag.service';
import { CardFacePreviewComponent } from '@axe/ui/components/card-face-preview/card-face-preview.component';

/**
 * The card carried out of a hand, drawn under the pointer as it goes over the page this ghost stands
 * in: the side of it the reader is shown, as `CardGameService.shownFaceOf` answers, its front where
 * they may read it and its back otherwise, with the words of that side over it.
 *
 * One stands in the app's own page, and one is put into the window a list of the hands was moved out
 * into while a card is carried there (`CardEventHandlerService`); each draws only the card carried over
 * its own page, so the reader sees one ghost, beside the pointer, showing the same side whichever.
 */
@Component({
  changeDetection: ChangeDetectionStrategy.OnPush,
  selector: 'hand-drag-ghost',
  templateUrl: './hand-drag-ghost.component.html',
  imports: [CardFacePreviewComponent],
})
export class HandDragGhostComponent {
  protected readonly drag = inject(HandDragService);
  private readonly cardGame = inject(CardGameService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly imageService = inject(ImageService);
  private readonly ownPage = (inject(ElementRef).nativeElement as HTMLElement).ownerDocument;

  /** The card carried over the page this ghost stands in, or null while none is carried there. */
  protected readonly carried = computed(() => (this.drag.page() === this.ownPage ? this.drag.card() : null));

  /** The side of the carried card the reader is shown, read again as the card, this seat or the preview changes. */
  protected readonly face = computed<CardFaceShown | null>(() => {
    const card = this.carried();
    if (!card) return null;
    this.objectChange.versionOf(card.identifier)();
    this.objectChange.trackMyCursor();
    return this.cardGame.shownFaceOf(card);
  });

  /** The picture of the side shown, the empty image's where the card has none. */
  protected readonly imageUrl = computed(() => {
    this.objectChange.fileVersion();
    return this.imageService.getEmptyOr(this.face()?.image ?? null).url;
  });
}
