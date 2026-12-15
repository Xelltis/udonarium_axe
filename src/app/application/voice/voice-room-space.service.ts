import { computed, inject, Injectable } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { Config } from '@axe/domain/peer/config';
import type { VoiceRoomSpace } from '@axe/domain/voice/voice-room-space';

/**
 * The space the game master chooses for every voice of the room's call to ring in, kept on the room's
 * settings so it goes to every seat and with the room's save. Each seat rings the voices it hears in
 * it on its own speakers; what goes out of a microphone is left as it was.
 */
@Injectable({ providedIn: 'root' })
export class VoiceRoomSpaceService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);

  /** The space chosen just now, 'none' where the room has no settings yet. */
  readonly space = computed<VoiceRoomSpace>(() => {
    this.objectChange.versionOf('Config')();
    return this.objectStore.get<Config>('Config')?.voiceRoomSpace ?? 'none';
  });

  /** Whether this reader may choose the space: the game master alone. */
  readonly mayChoose = computed(() => this.permission.isGameMaster());

  /** Has every voice of the call ring in the space, where this reader is the game master. */
  choose(space: VoiceRoomSpace): void {
    if (!this.mayChoose()) return;
    Config.instance.voiceRoomSpace = space;
  }
}
