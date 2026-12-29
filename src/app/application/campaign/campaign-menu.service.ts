import { inject, Injectable, Injector } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { ContextMenuAction } from '@axe/application/ui/context-menu.service';
import { ReloadNoticeService } from '@axe/application/ui/reload-notice.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { readLocal } from '@axe/core/storage/local-preference';
import { STORAGE_KEYS } from '@axe/core/storage/storage-keys';
import { GameCharacter } from '@axe/domain/character/game-character';

/**
 * The entry the menu of a piece offers for writing it into the campaign's book that stands open in this browser. What
 * works the books is fetched only once the entry is pressed.
 */
@Injectable({ providedIn: 'root' })
export class CampaignMenuService {
  private readonly injector = inject(Injector);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  /** The entry for the pieces among some things; none where no book stands open, nor for things of any other kind. */
  entriesFor(objects: readonly unknown[]): ContextMenuAction[] {
    const pieces = objects.filter((object): object is GameCharacter => object instanceof GameCharacter);
    if (pieces.length < 1 || !readLocal(STORAGE_KEYS.campaignOpen)) return [];
    return [{ name: this.t('feature.campaign.menu'), action: () => void this.note(pieces) }];
  }

  private async note(pieces: readonly GameCharacter[]): Promise<void> {
    const load = this.injector
      .get(ReloadNoticeService)
      .noticingFailure(() => import('@axe/application/campaign/campaign.service'));
    const campaigns = this.injector.get((await load()).CampaignService);
    let book: string | null = null;
    for (const piece of pieces) book = await campaigns.notePiece(piece);
    const name = pieces.map((piece) => piece.name).join(', ');
    this.snackbar.show(
      book === null ? this.t('feature.campaign.notNoted') : this.t('feature.campaign.noted', { name, book })
    );
  }
}
