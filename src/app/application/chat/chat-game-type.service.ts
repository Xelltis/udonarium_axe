import { inject, Injectable, signal } from '@angular/core';
import { ChatPaletteWriteService } from '@axe/application/chat/chat-palette-write.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatPalette } from '@axe/domain/chat/chat-palette';
import { gameTypeSpoken } from '@axe/domain/dice/room-game-type';
import type { Config } from '@axe/domain/peer/config';

/** A game system this seat picked for a piece, and what the piece's palette held once it had. */
interface PickedForPiece {
  readonly gameType: string;
  readonly besides: string;
}

/**
 * The game system whose dice bot reads a line said in chat: the palette's of the piece it is said as,
 * else the one this seat holds, else the room's (see `gameTypeSpoken`).
 *
 * Every chat box and every palette asks here, so that a line is checked and rolled under the same one
 * wherever it is written.
 */
@Injectable({ providedIn: 'root' })
export class ChatGameTypeService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly paletteWrite = inject(ChatPaletteWriteService);

  private readonly pickedForSelf = signal<string | null>(null);
  private readonly pickedForPieces = signal<ReadonlyMap<string, PickedForPiece>>(new Map());

  private paletteOf(speaker: string): ChatPalette | null {
    const piece = this.objectStore.get(speaker);
    return piece instanceof GameCharacter ? piece.chatPalette : null;
  }

  /**
   * The game system a line said as someone is rolled with. Read in a computed or a template, it
   * follows the palette of the piece it is said as and the room's default.
   *
   * @param speaker The identifier of who says it, a piece or this seat's own cursor.
   * @param held The game system this seat holds for its own lines.
   */
  of(speaker: string, held: string): string {
    this.objectChange.versionOf(speaker)();
    this.objectChange.versionOf('Config')();
    const palette = this.paletteOf(speaker);
    const picked = this.pickedForPieces().get(speaker);
    if (palette && picked?.besides === palette.dicebot) return picked.gameType;
    return gameTypeSpoken(palette?.dicebot ?? '', {
      own: held,
      pickedByUser: this.pickedForSelf() === held,
      roomDefault: this.objectStore.get<Config>('Config')?.defaultDiceBot,
    });
  }

  /**
   * Picks the game system for lines said as someone. One for a piece is written to its palette, to
   * stay with it, where this seat may rewrite that, and is this seat's alone where it may not. Whether
   * it was one for a piece: one for this seat itself is left for whoever asks to hold.
   */
  pick(speaker: string, gameType: string): boolean {
    const palette = this.paletteOf(speaker);
    if (!palette) {
      this.pickedForSelf.set(gameType);
      return false;
    }
    this.paletteWrite.setDiceBot(palette, gameType);
    const picked = { gameType, besides: palette.dicebot };
    this.pickedForPieces.update((all) => new Map(all).set(speaker, picked));
    return true;
  }
}
