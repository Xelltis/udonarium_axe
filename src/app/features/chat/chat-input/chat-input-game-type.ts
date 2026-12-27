import { computed, inject, signal } from '@angular/core';
import { ChatPaletteWriteService } from '@axe/application/chat/chat-palette-write.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { ChatPalette } from '@axe/domain/chat/chat-palette';
import { gameTypeSpoken } from '@axe/domain/dice/room-game-type';
import type { Config } from '@axe/domain/peer/config';

/** What the game system of a chat input's lines is worked out from. */
export interface ChatInputGameTypeHost {
  /** The identifier of who is speaking, a character or this seat's own cursor. */
  sendFrom(): string;
  /** The game system the window the input is in holds. */
  held(): string;
  /** Tells the window of a game system picked for it, as this seat speaks as itself. */
  picked(gameType: string): void;
}

/** A game system picked in an input for the piece it speaks as, and what the piece's palette held then. */
interface PickedForPiece {
  readonly speaker: string;
  readonly gameType: string;
  readonly besides: string;
}

/**
 * The game system whose dice bot reads the lines of one chat input: the palette's of the piece the
 * line is said as, else the one picked in the window, else the room's (see {@link gameTypeSpoken}).
 *
 * Made where services can be injected, as a field of the input it belongs to.
 */
export class ChatInputGameType {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly paletteWrite = inject(ChatPaletteWriteService);

  constructor(private readonly host: ChatInputGameTypeHost) {}

  private readonly pickedHere = signal<string | null>(null);
  private readonly pickedForPiece = signal<PickedForPiece | null>(null);

  /** The palette of the piece a line is said as, or null where it is said as no piece. */
  private paletteOf(speaker: string): ChatPalette | null {
    const piece = this.objectStore.get(speaker);
    return piece instanceof GameCharacter ? piece.chatPalette : null;
  }

  /**
   * The game system the lines are rolled with, read afresh as the piece's palette and the room's
   * default change.
   */
  readonly rolled = computed(() => {
    const speaker = this.host.sendFrom();
    this.objectChange.versionOf(speaker)();
    this.objectChange.versionOf('Config')();
    const palette = this.paletteOf(speaker);
    if (palette) this.objectChange.versionOf(palette.identifier)();
    const picked = this.pickedForPiece();
    if (palette && picked?.speaker === speaker && picked.besides === palette.dicebot) return picked.gameType;
    const held = this.host.held();
    return gameTypeSpoken(palette?.dicebot ?? '', {
      own: held,
      pickedByUser: this.pickedHere() === held,
      roomDefault: this.objectStore.get<Config>('Config')?.defaultDiceBot,
    });
  });

  /**
   * Picks the game system. Said as a piece, the pick is the piece's: it is written to its palette, to
   * stay with it, where this seat may rewrite that, and rolls the lines of this input alone where it
   * may not. Said as this seat itself, it is the window's.
   */
  pick(gameType: string): void {
    const speaker = this.host.sendFrom();
    const palette = this.paletteOf(speaker);
    if (!palette) {
      this.pickedHere.set(gameType);
      this.host.picked(gameType);
      return;
    }
    this.paletteWrite.setDiceBot(palette, gameType);
    this.pickedForPiece.set({ speaker, gameType, besides: palette.dicebot });
  }
}
