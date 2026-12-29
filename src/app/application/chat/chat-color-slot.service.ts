import { inject, Injectable } from '@angular/core';
import { ChatPreferencesService } from '@axe/application/chat/chat-preferences.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { clamp } from '@axe/core/util/clamp';
import { GameCharacter } from '@axe/domain/character/game-character';
import { chatColorSlotOf } from '@axe/domain/chat/chat-color';
import { speaksInPieceColors } from '@axe/domain/chat/chat-speaker-colors';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';

/**
 * Which of their three colours each speaker speaks in: a piece its own, kept on it, so that choosing one for a piece
 * whose palette is out leaves whoever the chat speaks as with theirs; and this seat speaking as itself, or as a
 * piece whose colours it may not use, the one kept in this browser.
 */
@Injectable({ providedIn: 'root' })
export class ChatColorSlotService {
  private readonly preferences = inject(ChatPreferencesService);
  private readonly objectChange = inject(ObjectChangeService);

  /** The slot a speaker speaks in, from 0, read again as it is chosen anew. */
  of(speaker: unknown): number {
    if (!this.speaksInItsOwn(speaker)) return this.preferences.colorSlot();
    this.objectChange.versionOf(speaker.identifier)();
    return chatColorSlotOf(speaker);
  }

  /** Has a speaker speak in a slot from now on; one out of bounds is taken as the nearest there is. */
  choose(speaker: unknown, slot: number): void {
    const chosen = clamp(slot, 0, 2);
    if (this.speaksInItsOwn(speaker)) speaker.chatColorSlot = chosen;
    else this.preferences.setColorSlot(chosen);
  }

  private speaksInItsOwn(speaker: unknown): speaker is GameCharacter {
    this.objectChange.trackMyCursor();
    return speaksInPieceColors(speaker, PeerCursor.myRole);
  }
}
