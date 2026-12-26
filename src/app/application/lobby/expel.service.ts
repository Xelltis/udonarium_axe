import { computed, DestroyRef, inject, Injectable, signal } from '@angular/core';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { Network } from '@axe/core/network/network';
import { networkMessage$, networkSend } from '@axe/core/network/network-messaging';
import { PeerContext } from '@axe/core/network/peer-context';
import { AuthorityEvent } from '@axe/core/network/server/server-protocol';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { RoomBar } from '@axe/domain/peer/room-bar';

/** The word among peers that the game master has somebody leave: `{ peerId }`. */
export const EXPEL_MEMBER = 'EXPEL_MEMBER';

/** How long the word is given to go out before the one who sent it lets go of the peer it is about. */
const LAST_WORD_MS = 1500;

/** Somebody kept out of the room, as the game master is shown them. */
export interface BarredMember {
  /** What they are let back in by: the record of them among peers, their user id on a room server. */
  readonly key: string;
  readonly name: string;
  readonly barredAt: number;
}

/**
 * Having somebody leave the room, and keeping them out of it, which is the game master's to do.
 *
 * A room server closes the seats itself and keeps the list of those kept out. Among peers everybody is told,
 * and each lets go of the one who is to leave and takes no link from anybody kept out: a page that comes
 * back reloaded goes by the same id, and is known by it. One opened anew is somebody else to the room, whom
 * nothing here can tell apart.
 */
@Injectable({ providedIn: 'root' })
export class ExpelService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly features = inject(ServerFeaturesService);
  /** Those kept out of a room server's room, as it last told a game master. */
  private readonly told = signal<readonly BarredMember[]>([]);

  /** Everybody kept out of this room, the last first. */
  readonly barred = computed<readonly BarredMember[]>(() => {
    this.objectChange.collectionOf('room-bar')();
    const held = this.objectStore
      .getObjects(RoomBar)
      .map(({ identifier, name, barredAt }) => ({ key: identifier, name, barredAt }));
    return [...this.told(), ...held].sort((a, b) => b.barredAt - a.barredAt);
  });

  constructor() {
    networkMessage$.subscribe((message) => {
      if (message.eventName === AuthorityEvent.BARRED_MEMBERS) this.told.set(readBarred(message.data));
      else if (message.eventName === 'OPEN_NETWORK') this.told.set([]);
    }, inject(DestroyRef));
  }

  /** Whether the reader may have a peer leave: as the game master of a room, anybody in it but another game master. */
  mayExpel(peerId: string): boolean {
    const cursor = PeerCursor.findByPeerId(peerId);
    return (
      PeerCursor.isMyselfGameMaster &&
      Network.peerContext.isRoom &&
      this.features.supports('expelMember') &&
      cursor !== null &&
      !cursor.isMine &&
      !cursor.isGameMaster
    );
  }

  /** Has a peer leave the room, and with `bar` keeps them from coming back into it. */
  expel(peerId: string, bar: boolean): void {
    if (!this.mayExpel(peerId)) return;
    const authority = Network.authorityPeerId;
    if (authority) {
      networkSend(AuthorityEvent.EXPEL_REQUEST, { peerId, bar }, authority);
      return;
    }
    const cursor = PeerCursor.findByPeerId(peerId);
    networkSend(EXPEL_MEMBER, { peerId });
    setTimeout(() => {
      if (bar) this.keepOut(peerId, cursor?.userId ?? '', cursor?.name ?? '');
      this.letGo(peerId);
    }, LAST_WORD_MS);
  }

  /** Lets somebody kept out come back into the room. */
  admit(member: BarredMember): void {
    if (!PeerCursor.isMyselfGameMaster) return;
    const held = this.objectStore.get(member.key);
    if (held instanceof RoomBar) held.destroy();
    else if (Network.authorityPeerId)
      networkSend(AuthorityEvent.ADMIT_REQUEST, { userId: member.key }, Network.authorityPeerId);
  }

  /** Whether a peer is kept out of this room among peers, so that no link with it is made or taken. */
  isKeptOut(peerId: string): boolean {
    return (
      !(PeerCursor.findByPeerId(peerId)?.isGameMaster ?? false) &&
      this.objectStore.getObjects(RoomBar).some((bar) => bar.peerId === peerId)
    );
  }

  /** Lets go of the link with a peer. */
  letGo(peerId: string): void {
    if (peerId !== Network.peerId) Network.instance.disconnect(PeerContext.parse(peerId));
  }

  private keepOut(peerId: string, userId: string, name: string): void {
    if (this.isKeptOut(peerId)) return;
    const bar = new RoomBar();
    bar.peerId = peerId;
    bar.userId = userId;
    bar.name = name;
    bar.barredAt = Date.now();
    bar.initialize();
  }
}

function readBarred(data: unknown): BarredMember[] {
  const { members } = (data ?? {}) as { members?: unknown };
  if (!Array.isArray(members)) return [];
  return members.flatMap((member: Partial<Record<'userId' | 'name' | 'barredAt', unknown>> | null) =>
    typeof member?.userId === 'string'
      ? [{ key: member.userId, name: `${member.name ?? ''}`, barredAt: Number(member.barredAt) || 0 }]
      : []
  );
}
