import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { CardFaceShown, CardGameService } from '@axe/application/card/card-game.service';
import { ImageService } from '@axe/application/storage/image.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { HandDragService } from '@axe/features/card/hand-rail/hand-drag.service';
import { CardFacePreviewComponent } from '@axe/ui/components/card-face-preview/card-face-preview.component';

/**
 * The card carried out of a hand, drawn under the pointer as it goes: the side of it this seat is
 * shown, as `CardGameService.shownFaceOf` answers, its front where this seat may read it and its back
 * otherwise, with the words of that side over it.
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

  /** The side of the carried card this seat is shown, read again as the card or this seat changes. */
  protected readonly face = computed<CardFaceShown | null>(() => {
    const card = this.drag.card();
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
