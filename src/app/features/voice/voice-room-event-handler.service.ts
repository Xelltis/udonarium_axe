import { effect, inject, Injectable, untracked } from '@angular/core';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { RoomPanelService } from '@axe/features/panels/room-panel.service';

/**
 * Closes the voice call's panel wherever the room stops carrying the call, as the room server's admin
 * takes it away, or as a room without one is entered: no menu offers it there, and the badge that
 * opens it draws nothing.
 */
@Injectable({ providedIn: 'root' })
export class VoiceRoomEventHandlerService {
  constructor() {
    const serverFeatures = inject(ServerFeaturesService);
    const roomPanels = inject(RoomPanelService);
    effect(() => {
      if (!serverFeatures.carriesVoice()) untracked(() => roomPanels.close('voiceCall'));
    });
  }
}
