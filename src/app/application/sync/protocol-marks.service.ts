import { effect, inject, Injectable, untracked } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { markProtocols, type ProtocolMark, runsProtocol } from '@axe/domain/peer/protocol-marks';

/**
 * Says on this seat's cursor which protocols its version runs, from the moment the cursor is here
 * rather than the first time one of them is needed: the room counts on the marks to keep zones in
 * order, to tell whom the shaped ground reaches, and to count a turn down again, and a seat that
 * said nothing would be taken for an older version.
 */
@Injectable({ providedIn: 'root' })
export class ProtocolMarksService {
  private readonly objectChange = inject(ObjectChangeService);

  constructor() {
    effect(() => {
      this.objectChange.collectionOf(PeerCursor.aliasName)();
      const mine = PeerCursor.myCursor;
      if (mine) untracked(() => markProtocols(mine));
    });
  }

  /**
   * The others linked to the room now whose version does not run a protocol, by the mark its cursor
   * says: a seat that has just come back under the same peer id is counted once, and one that has
   * left is not. Every notice of seats on an older version, of the ground, of characters' hands, of
   * the pictures laid on the floor or of the limits a room puts on its players and guests, counts them
   * here. Read in a computed or a template, it follows the
   * seats coming and going and what they say.
   */
  seatsWithout(mark: ProtocolMark): PeerCursor[] {
    this.objectChange.networkVersion();
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    const mine = PeerCursor.myCursor;
    return PeerCursor.linkedCursors().filter((cursor) => {
      this.objectChange.versionOf(cursor.identifier)();
      return cursor !== mine && !runsProtocol(cursor, mark);
    });
  }
}
