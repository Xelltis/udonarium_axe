import { inject, Injectable } from '@angular/core';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { isInVoiceCall, type VoiceSeat, voiceSeatOf } from '@axe/domain/voice/voice-seat';

/** A seat in the voice call, as the badge and the panel list it. */
export interface VoiceMember {
  readonly peerId: string;
  readonly userId: string;
  readonly name: string;
  readonly role: PeerRole;
  readonly seat: VoiceSeat;
  /** Whether it is this reader's own seat. */
  readonly mine: boolean;
  /** Whether it keeps the voices in its recording of the session just now. */
  readonly recording: boolean;
  /** The character it speaks as in the chat, whose piece is ringed as it speaks; empty for none. */
  readonly character: string;
}

/**
 * Who is in the room's voice call, read from the seats, whether or not this reader is in it.
 *
 * Every read follows what it reads, so a computed or a template asking it follows the seats.
 */
@Injectable({ providedIn: 'root' })
export class VoiceRosterService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);

  /** The seats in the call: the game master first, then the others as the room lists them. */
  members(): VoiceMember[] {
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    const members: VoiceMember[] = [];
    for (const cursor of this.objectStore.getObjects<PeerCursor>(PeerCursor)) {
      this.objectChange.versionOf(cursor.identifier)();
      const seat = voiceSeatOf(cursor.voice);
      if (!isInVoiceCall(seat) || !cursor.peerId) continue;
      members.push({
        peerId: cursor.peerId,
        userId: cursor.userId,
        name: cursor.name,
        role: cursor.role,
        seat,
        mine: cursor.isMine === true,
        recording: cursor.voiceRecording === true,
        character: cursor.voiceCharacter,
      });
    }
    return members.sort((a, b) => rankOf(a) - rankOf(b));
  }

  /** The seats keeping the voices in their recording just now, in the call or not. */
  recorders(): string[] {
    this.objectChange.collectionOf(PeerCursor.aliasName)();
    const names: string[] = [];
    for (const cursor of this.objectStore.getObjects<PeerCursor>(PeerCursor)) {
      this.objectChange.versionOf(cursor.identifier)();
      if (cursor.voiceRecording === true) names.push(cursor.name);
    }
    return names;
  }
}

function rankOf(member: VoiceMember): number {
  return member.role === PeerRole.GameMaster ? 0 : 1;
}
