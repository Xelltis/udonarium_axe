import { DestroyRef, inject, Injectable } from '@angular/core';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { EXPEL_MEMBER, ExpelService } from '@axe/application/lobby/expel.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { Network } from '@axe/core/network/network';
import { LINK_REFUSED, networkMessage$ } from '@axe/core/network/network-messaging';
import { AuthorityEvent } from '@axe/core/network/server/server-protocol';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { RoomBar } from '@axe/domain/peer/room-bar';
import { NetworkEventHandlerService } from '@axe/features/lobby/network-event-handler.service';

/** How long the rest of a room may take to answer once somebody in it has refused this seat. */
export const REFUSED_WAIT_MS = 5_000;

/**
 * Follows the game master's word that somebody leaves the room among peers: the one it names goes back to
 * waiting outside the room, and everybody else lets go of them, and of anybody kept out who comes back.
 * Only the word of a game master is followed, and none about another. On a room server, which closes the
 * seats itself, a request it turned down is told to the one who asked.
 *
 * A seat kept out that comes back is told so as the others refuse its links, and goes back to waiting
 * outside as well. It goes only where nobody in the room keeps a link with it: one peer refusing a seat the
 * others take in has no say in whether it may be there.
 */
@Injectable({ providedIn: 'root' })
export class ExpelEventHandlerService {
  private readonly expel = inject(ExpelService);
  private readonly network = inject(NetworkEventHandlerService);
  private readonly objectStore = inject(ObjectStore);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);
  /** Those of the room this seat last came into that refused a link with it. */
  private readonly refusedBy = new Set<string>();
  private waitForRest: ReturnType<typeof setTimeout> | undefined;

  constructor() {
    const destroyRef = inject(DestroyRef);
    Network.instance.refusesPeer = (peerId) => this.expel.isKeptOut(peerId);
    networkMessage$.subscribe((message) => {
      if (message.eventName === EXPEL_MEMBER && !message.isSendFromSelf) {
        this.follow(message.sendFrom, (message.data as { peerId?: unknown } | null)?.peerId);
      } else if (message.eventName === AuthorityEvent.EXPEL_REJECTED) {
        this.snackbar.show(this.t('feature.lobby.expel.rejected'));
      } else if (message.eventName === LINK_REFUSED) {
        this.refused((message.data as { peerId: string }).peerId);
      } else if (message.eventName === 'OPEN_NETWORK' && Network.instance.requestedRoomId !== '') {
        this.forgetRefusals();
      }
    }, destroyRef);
    destroyRef.onDestroy(() => this.forgetRefusals());
    inject(ObjectChangeService).onObjectChangedForAlias(['room-bar'], () => this.letGoOfKeptOut(), destroyRef);
  }

  private follow(from: string, peerId: unknown): void {
    if (Network.authorityPeerId !== null || typeof peerId !== 'string') return;
    if (!PeerCursor.findByPeerId(from)?.isGameMaster || PeerCursor.findByPeerId(peerId)?.isGameMaster) return;
    if (peerId === Network.peerId) this.network.leaveAsTold();
    else this.expel.letGo(peerId);
  }

  /** Leaves once everybody in the room has refused this seat, or those who have not said nothing for a while. */
  private refused(peerId: string): void {
    this.refusedBy.add(peerId);
    clearTimeout(this.waitForRest);
    const unanswered = Network.instance.unreachablePeerIds.filter((other) => !this.refusedBy.has(other));
    if (unanswered.length < 1) this.leaveUnlessLinked();
    else this.waitForRest = setTimeout(() => this.leaveUnlessLinked(), REFUSED_WAIT_MS);
  }

  private leaveUnlessLinked(): void {
    if (Network.peerIds.length > 0) return;
    this.forgetRefusals();
    this.network.leaveAsTold();
  }

  private forgetRefusals(): void {
    clearTimeout(this.waitForRest);
    this.refusedBy.clear();
  }

  private letGoOfKeptOut(): void {
    for (const { peerId } of this.objectStore.getObjects(RoomBar)) {
      if (this.expel.isKeptOut(peerId)) this.expel.letGo(peerId);
    }
  }
}
