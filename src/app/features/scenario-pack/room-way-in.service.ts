import { inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ModalService } from '@axe/application/ui/modal.service';
import type { RoomWayIn } from '@axe/domain/peer/reload-check';

/** The ways a saved room may go, in the order they are offered. */
export const ROOM_WAYS_IN: readonly RoomWayIn[] = ['replace', 'pick', 'leave'];

/**
 * Asks what becomes of a saved room brought into the one in play: whether it takes the room's place, some
 * of it is picked to be added, or it is left alone, as closing the box leaves it. The box is fetched the
 * first time it is asked.
 */
@Injectable({ providedIn: 'root' })
export class RoomWayInService {
  private readonly modal = inject(ModalService);
  private readonly t = inject(TRANSLATE_FN);

  async ask(): Promise<RoomWayIn> {
    const way = await this.modal.openLazy<RoomWayIn>(
      () => import('@axe/features/scenario-pack/room-way-in-dialog.component').then((m) => m.RoomWayInDialogComponent),
      { title: this.t('feature.scenarioPack.way.title') }
    );
    return way && ROOM_WAYS_IN.includes(way) ? way : 'leave';
  }
}
