import { DestroyRef, inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { EXPEL_MEMBER, ExpelService } from '@axe/application/lobby/expel.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { Network } from '@axe/core/network/network';
import { networkMessage$ } from '@axe/core/network/network-messaging';
import { AuthorityEvent } from '@axe/core/network/server/server-protocol';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { RoomBar } from '@axe/domain/peer/room-bar';
import { NetworkEventHandlerService } from '@axe/features/lobby/network-event-handler.service';

/**
 * Follows the game master's word that somebody leaves the room among peers: the one it names goes back to
 * waiting outside the room, and everybody else lets go of them, and of anybody kept out who comes back.
 * Only the word of a game master is followed, and none about another. On a room server, which closes the
 * seats itself, a request it turned down is told to the one who asked.
 */
@Injectable({ providedIn: 'root' })
export class ExpelEventHandlerService {
  private readonly expel = inject(ExpelService);
  private readonly network = inject(NetworkEventHandlerService);
  private readonly objectStore = inject(ObjectStore);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  constructor() {
    const destroyRef = inject(DestroyRef);
    Network.instance.refusesPeer = (peerId) => this.expel.isKeptOut(peerId);
    networkMessage$.subscribe((message) => {
      if (message.eventName === EXPEL_MEMBER && !message.isSendFromSelf) {
        this.follow(message.sendFrom, (message.data as { peerId?: unknown } | null)?.peerId);
      } else if (message.eventName === AuthorityEvent.EXPEL_REJECTED) {
        this.snackbar.show(this.t('feature.lobby.expel.rejected'));
      }
    }, destroyRef);
    inject(ObjectChangeService).onObjectChangedForAlias(['room-bar'], () => this.letGoOfKeptOut(), destroyRef);
  }

  private follow(from: string, peerId: unknown): void {
    if (Network.authorityPeerId !== null || typeof peerId !== 'string') return;
    if (!PeerCursor.findByPeerId(from)?.isGameMaster || PeerCursor.findByPeerId(peerId)?.isGameMaster) return;
    if (peerId === Network.peerId) this.network.leaveAsTold();
    else this.expel.letGo(peerId);
  }

  private letGoOfKeptOut(): void {
    for (const { peerId } of this.objectStore.getObjects(RoomBar)) {
      if (this.expel.isKeptOut(peerId)) this.expel.letGo(peerId);
    }
  }
}
