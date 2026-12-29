import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { Network } from '@axe/core/network/network';
import { PeerContext } from '@axe/core/network/peer-context';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** Somebody who plays at a table kept for days and is not here now. */
export interface AwaySeat {
  /** The peer id they have in this room whenever they are in it. */
  readonly peerId: string;
  /** The names of their characters, which is what they are known by while they are gone. */
  readonly name: string;
}

/**
 * Those who play at a table kept for play over days but are not in the room now, known by the characters they own. In any
 * other room there are none, as whoever leaves it is not waited for.
 */
@Injectable({ providedIn: 'root' })
export class AwaySeatsService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly peerIds = signal<ReadonlyMap<string, string>>(new Map());

  /** The names of the characters of each owner who is not here, by user id. */
  private readonly owners = computed<ReadonlyMap<string, string>>(
    () => {
      this.objectChange.networkVersion();
      if (Network.keptDays === null) return new Map();
      this.objectChange.collectionOf(PeerCursor.aliasName)();
      this.objectChange.collectionOf(GameCharacter.aliasName)();
      // The cursor of somebody who left stands for a while yet, in case they come back at once.
      const here = new Set(PeerCursor.linkedCursors().map(({ userId }) => userId));
      const names = new Map<string, string>();
      for (const piece of this.objectStore.getObjects(GameCharacter)) {
        this.objectChange.fieldsVersionOf(piece.identifier)();
        if (!piece.owner || piece.isNpc || here.has(piece.owner)) continue;
        names.set(piece.owner, [names.get(piece.owner), piece.name].filter(Boolean).join('・'));
      }
      return names;
    },
    { equal: (a, b) => a.size === b.size && [...a].every(([userId, name]) => b.get(userId) === name) }
  );
  readonly seats = computed<readonly AwaySeat[]>(() =>
    [...this.owners()].flatMap(([userId, name]) => {
      const peerId = this.peerIds().get(userId);
      return peerId ? [{ peerId, name }] : [];
    })
  );

  constructor() {
    // What tells a seat is worked out from the user id, which takes a moment.
    effect(() => {
      const userIds = [...this.owners().keys()].filter((userId) => !untracked(this.peerIds).has(userId));
      if (userIds.length > 0) void this.learn(userIds);
    });
  }

  nameOf(peerId: string): string {
    return this.seats().find((seat) => seat.peerId === peerId)?.name ?? '';
  }

  private async learn(userIds: readonly string[]): Promise<void> {
    const room = PeerContext.parse(Network.peerId);
    const learned = await Promise.all(userIds.map(async (userId) => [userId, await room.seatOf(userId)] as const));
    if (PeerContext.parse(Network.peerId).roomId !== room.roomId) return;
    this.peerIds.update((known) => new Map([...known, ...learned]));
  }
}
