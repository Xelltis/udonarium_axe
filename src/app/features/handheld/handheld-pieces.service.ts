import { computed, inject, Injectable, signal } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/** The pieces of whoever holds the phone, and the one of them it is turned to, for all of its pages alike. */
@Injectable({ providedIn: 'root' })
export class HandheldPiecesService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly chosen = signal('');

  readonly mine = computed<readonly GameCharacter[]>(
    () => {
      this.objectChange.trackMyCursor();
      this.objectChange.collectionOf(GameCharacter.aliasName)();
      const { myUserId } = PeerCursor;
      const pieces = this.objectStore.getObjects(GameCharacter);
      for (const piece of pieces) this.objectChange.fieldsVersionOf(piece.identifier)();
      return pieces.filter((piece) => piece.owner !== '' && piece.owner === myUserId && !isPutAway(piece));
    },
    { equal: () => false }
  );
  readonly current = computed<GameCharacter | null>(
    () => {
      const mine = this.mine();
      const piece = mine.find(({ identifier }) => identifier === this.chosen()) ?? mine[0] ?? null;
      if (piece) this.objectChange.versionOf(piece.identifier)();
      return piece;
    },
    { equal: () => false }
  );

  turnTo(piece: GameCharacter): void {
    this.chosen.set(piece.identifier);
  }
}

function isPutAway({ location }: GameCharacter): boolean {
  return location.name === 'graveyard';
}
