import { computed, inject, Injectable } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PieceGaugeNames } from '@axe/domain/character/piece-gauge';
import { Config } from '@axe/domain/peer/config';

/**
 * The names of the resources the room shows as bars over every piece, read once for every piece and
 * every screen that draws one.
 */
@Injectable({ providedIn: 'root' })
export class PieceGaugeNamesService {
  private readonly objectChange = inject(ObjectChangeService);

  /**
   * The room's names as they stand, followed so that whatever draws a bar draws it again when the room
   * changes them. The same set comes back while the room's text stays the same, so a change to the rest
   * of the room's config is no change to it.
   */
  readonly roomNames = computed<PieceGaugeNames>(() => {
    this.objectChange.collectionOf('config')();
    this.objectChange.versionOf('Config')();
    return Config.pieceGaugeNamesInRoom();
  });
}
