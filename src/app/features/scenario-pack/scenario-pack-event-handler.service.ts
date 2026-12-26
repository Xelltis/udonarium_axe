import { DestroyRef, inject, Injectable } from '@angular/core';
import { scenarioPackDropped$ } from '@axe/core/event/domain-events';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';
import { ScenarioPackInboxService } from '@axe/features/scenario-pack/scenario-pack-inbox.service';

/**
 * Has the panel of scenario parts open on a zip that was dropped or loaded, for what is in it to be picked
 * from. Reading the zip is the panel's, which is fetched with it.
 */
@Injectable({ providedIn: 'root' })
export class ScenarioPackEventHandlerService {
  constructor() {
    const inbox = inject(ScenarioPackInboxService);
    const panels = inject(RoomPanelService);
    scenarioPackDropped$.subscribe((event) => {
      inbox.dropped.set(event);
      panels.show('scenarioPack');
    }, inject(DestroyRef));
  }
}
