import { DestroyRef, inject, Injectable } from '@angular/core';
import { campaignDropped$ } from '@axe/core/event/domain-events';
import { CampaignInboxService } from '@axe/features/campaign/campaign-inbox.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';

/** Has the notebook open and take in the book a zip holds, as it is dropped on the page or loaded. */
@Injectable({ providedIn: 'root' })
export class CampaignEventHandlerService {
  constructor() {
    const inbox = inject(CampaignInboxService);
    const panels = inject(RoomPanelService);
    campaignDropped$.subscribe(({ entries }) => {
      inbox.dropped.set(entries);
      panels.show('campaign');
    }, inject(DestroyRef));
  }
}
