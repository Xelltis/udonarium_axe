import { inject, Injectable } from '@angular/core';
import { RecentWhisperGroupsService } from '@axe/application/chat/recent-whisper-groups.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { ChatMessage } from '@axe/domain/chat/chat-message';
import { recipientsOf, writeRecipients } from '@axe/domain/chat/whisper-recipients';
import { mayBeChosen } from '@axe/domain/peer/chosen-seat';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';

/** How many of the groups whispered to last are offered at once. */
export const WHISPER_GROUPS_OFFERED = 3;

/**
 * The seats a whisper may be sent to, and how a choice of them follows the room: every part that
 * picks whom a line goes to reads the seats, the groups and the game masters here, so that they all
 * offer the same.
 *
 * A choice is the chosen seats' cursors, as `writeRecipients` writes them, empty for everyone.
 */
@Injectable({ providedIn: 'root' })
export class WhisperTargetsService {
  private readonly objectStore = inject(ObjectStore);
  private readonly recent = inject(RecentWhisperGroupsService);

  /**
   * The seats offered: this seat's own, those chosen already, so that they can be taken off again, and
   * every other that may be chosen, which on a room server leaves out a seat not logged in, as whoever
   * names itself the same would be handed the whisper.
   */
  offered(chosen: string): PeerCursor[] {
    const already = recipientsOf(chosen);
    return this.objectStore
      .getObjects(PeerCursor)
      .filter((peer) => peer === PeerCursor.myCursor || already.includes(peer.identifier) || mayBeChosen(peer));
  }

  /**
   * The groups whispered to last whose members are all among `seats`, each as its members' cursors, as
   * a choice is written: a group with somebody missing would not reach whom it says.
   */
  recentGroups(seats: readonly PeerCursor[]): string[] {
    const byUser = new Map(seats.map((seat) => [seat.userId, seat.identifier]));
    return this.recent
      .groups()
      .map((group) => recipientsOf(group).map((userId) => byUser.get(userId) ?? ''))
      .filter((members) => members.every((identifier) => identifier.length > 0))
      .slice(0, WHISPER_GROUPS_OFFERED)
      .map(writeRecipients);
  }

  /**
   * Whom an answer to a line goes to: everyone in the exchange but this seat, for a whisper, its speaker
   * and those it was whispered to that are here; null for a line said to everyone, or a whisper nobody
   * else of is here, whose answer goes where the writer has it going.
   */
  answering(message: ChatMessage): string | null {
    if (!message.isDirect) return null;
    const me = PeerCursor.myCursor?.userId ?? '';
    const speaker = message.originFrom || message.from;
    const others = [speaker, ...message.sendTo].filter((userId) => userId !== me);
    return writeRecipients(others.map((userId) => PeerCursor.findByUserId(userId)?.identifier ?? '')) || null;
  }

  /** Notes a line as it is whispered to the seats chosen, so that their group is offered again. */
  noteWhispered(chosen: string): void {
    this.recent.note(recipientsOf(chosen).map((identifier) => PeerCursor.userIdOf(identifier)));
  }

  /**
   * Whether a whisper to the seats chosen is kept from the game master, which its writer is told: one
   * whispered by a player or a guest to no game master.
   */
  keptFromGameMaster(chosen: string): boolean {
    const whisperedTo = recipientsOf(chosen);
    if (whisperedTo.length < 1 || PeerCursor.myRole === PeerRole.GameMaster) return false;
    return !whisperedTo.some((identifier) => PeerCursor.standingFor(identifier)?.role === PeerRole.GameMaster);
  }

  /** The game masters among `seats`, for the button that lets them in on a whisper. */
  gameMasters(seats: readonly PeerCursor[]): PeerCursor[] {
    return seats.filter((seat) => seat !== PeerCursor.myCursor && seat.role === PeerRole.GameMaster);
  }

  /**
   * The choice with each seat's cursor as it stands now: one whose seat opened the page again is
   * followed onto the cursor it came back on, so that the choice shows who it still goes to.
   */
  followed(chosen: string): string {
    return writeRecipients(
      recipientsOf(chosen).map((identifier) => PeerCursor.standingFor(identifier)?.identifier ?? identifier)
    );
  }

  /** The choice without the seat of a peer that left, back to everyone where it was the only one. */
  without(chosen: string, peerId: string): string {
    return writeRecipients(
      recipientsOf(chosen).filter((identifier) => {
        const seat = this.objectStore.get(identifier);
        return !(seat instanceof PeerCursor && seat.peerId === peerId);
      })
    );
  }
}
