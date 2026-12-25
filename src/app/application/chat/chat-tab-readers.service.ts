import { inject, Injectable } from '@angular/core';
import { ServerFeaturesService } from '@axe/application/lobby/server-features.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { hasChosenReaders, isChosenReader } from '@axe/domain/chat/chat-tab-permission';
import { recipientsOf } from '@axe/domain/chat/whisper-recipients';
import { mayBeOffered } from '@axe/domain/peer/chosen-seat';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';

/** A seat a tab may be opened to, as the tab's settings list it. */
export interface ChatTabReaderSeat {
  readonly userId: string;
  readonly name: string;
  readonly isGuest: boolean;
  readonly chosen: boolean;
}

/** A reader chosen for a tab who is not in the room now, under the name they went by. */
export interface ChatTabAbsentReader {
  readonly userId: string;
  readonly name: string;
}

/**
 * Who may read a chat tab, chosen one by one: the seats offered, those chosen who have left, and
 * changing the choice. Only the game master chooses, and in a room server's room only where the server
 * is new enough to hand such a tab to those chosen.
 *
 * A seat is chosen by its user id. With SkyWay that id goes with the browser's tab, so somebody back
 * another day is another user: what they could read is handed to them by the game master, never by
 * itself, since anybody may go by any name.
 */
@Injectable({ providedIn: 'root' })
export class ChatTabReadersService {
  private readonly objectChange = inject(ObjectChangeService);
  private readonly features = inject(ServerFeaturesService);

  /** Whether this seat may choose who reads a tab; never the system tab, which everyone reads. */
  mayChoose(tab: ChatTab): boolean {
    this.objectChange.trackMyCursor();
    return PeerCursor.isMyselfGameMaster && !tab.isSystemTab && this.features.supports('chatTabReaders');
  }

  /**
   * The seats a tab may be opened to, those chosen among them: everyone in the room but the game
   * masters, who read every tab, and on a room server but those not logged in, whose id anybody may
   * take.
   */
  seats(tab: ChatTab): ChatTabReaderSeat[] {
    this.follow(tab);
    const chosen = recipientsOf(tab.readers);
    const seats = this.linked().filter((cursor) => cursor.role !== PeerRole.GameMaster && mayBeOffered(cursor, chosen));
    return seats.map((cursor) => ({
      userId: cursor.userId,
      name: cursor.name,
      isGuest: cursor.role === PeerRole.Guest,
      chosen: chosen.includes(cursor.userId),
    }));
  }

  /** The readers chosen for a tab who are not in the room now. */
  absent(tab: ChatTab): ChatTabAbsentReader[] {
    this.follow(tab);
    const here = new Set(this.linked().map((cursor) => cursor.userId));
    return recipientsOf(tab.readers)
      .filter((userId) => !here.has(userId))
      .map((userId) => ({ userId, name: tab.readerNameOf(userId) || userId.slice(0, SHOWN_ID_LENGTH) }));
  }

  /** The names of everyone chosen to read a tab, those who have left among them; none where the roles settle it. */
  names(tab: ChatTab): string[] {
    this.follow(tab);
    return recipientsOf(tab.readers).map(
      (userId) => PeerCursor.findByUserId(userId)?.name || tab.readerNameOf(userId) || userId.slice(0, SHOWN_ID_LENGTH)
    );
  }

  /** Opens a tab to a seat, or closes it to one it was opened to. The first one opened closes it to the roles. */
  toggle(tab: ChatTab, userId: string): void {
    if (!this.mayChoose(tab)) return;
    if (isChosenReader(tab, userId)) tab.dropReader(userId);
    else {
      const seat = this.seats(tab).find((one) => one.userId === userId);
      if (seat) tab.chooseReader(seat.userId, seat.name);
    }
  }

  /** Hands what a reader who left could read to a seat here, who takes their place among the readers. */
  handOver(tab: ChatTab, goneUserId: string, userId: string): void {
    if (!this.mayChoose(tab)) return;
    const seat = this.seats(tab).find((one) => one.userId === userId);
    if (seat && isChosenReader(tab, goneUserId)) tab.passReading(goneUserId, seat.userId, seat.name);
  }

  /** Leaves who reads a tab to the roles again, closed to them until each is opened. */
  leaveToRoles(tab: ChatTab): void {
    if (this.mayChoose(tab) && hasChosenReaders(tab)) tab.leaveToRoles();
  }

  /** The cursors of the seats in the room, each user once. */
  private linked(): PeerCursor[] {
    const seen = new Set<string>();
    return PeerCursor.linkedCursors().filter((cursor) => {
      if (!cursor.userId || seen.has(cursor.userId)) return false;
      seen.add(cursor.userId);
      return true;
    });
  }

  private follow(tab: ChatTab): void {
    this.objectChange.versionOf(tab.identifier)();
    this.objectChange.networkVersion();
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    for (const cursor of PeerCursor.linkedCursors()) this.objectChange.versionOf(cursor.identifier)();
  }
}

/** How much of the id of a reader with no name kept is shown, as a hand left behind shows it. */
const SHOWN_ID_LENGTH = 6;
