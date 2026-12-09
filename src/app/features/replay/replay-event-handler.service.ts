import { DestroyRef, inject, Injectable, Injector } from '@angular/core';
import { ReplayStateService } from '@axe/application/replay/replay-state.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { Network } from '@axe/core/network/network';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/**
 * Stops a recording once the table it was made of is left, as for another room or for none. It
 * reads only whether a recording is being made and of which room, and takes the recording itself
 * only to stop it, its code having come with the replay's panels where it was started, so that the
 * first load of the page goes without it.
 */
@Injectable({ providedIn: 'root' })
export class ReplayEventHandlerService {
  private readonly destroyRef = inject(DestroyRef);
  private readonly injector = inject(Injector);
  private readonly replay = inject(ReplayStateService);
  private readonly objectChange = inject(ObjectChangeService);

  constructor() {
    this.objectChange.networkOpen$.subscribe(() => this.evaluate(), this.destroyRef);
    this.objectChange.onObjectChangedForSingleAlias(PeerCursor.aliasName, () => this.evaluate(), this.destroyRef);
  }

  private evaluate(): void {
    const recording = this.replay.recordingRoom();
    if (recording === null || recording === currentRoomName()) return;
    void trackLazyLoad(import('@axe/application/replay/replay-recorder.service'))
      .then(({ ReplayRecorderService }) => this.injector.get(ReplayRecorderService).stop())
      .catch(() => undefined);
  }
}

function currentRoomName(): string {
  return Network.peerContext?.roomName ?? '';
}
