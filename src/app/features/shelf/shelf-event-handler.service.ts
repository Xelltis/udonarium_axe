import { DestroyRef, inject, Injectable } from '@angular/core';
import { shelfDropped$ } from '@axe/core/event/domain-events';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { ShelfInboxService } from '@axe/features/shelf/shelf-inbox.service';

/** Has the shelf open and take in what a zip of a whole one holds, as it is dropped on the page or loaded. */
@Injectable({ providedIn: 'root' })
export class ShelfEventHandlerService {
  constructor() {
    const inbox = inject(ShelfInboxService);
    const panels = inject(RoomPanelService);
    shelfDropped$.subscribe(({ entries }) => {
      inbox.dropped.set(entries);
      panels.show('shelf');
    }, inject(DestroyRef));
  }
}
