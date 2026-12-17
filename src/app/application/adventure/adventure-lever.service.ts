import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DoorService } from '@axe/application/tabletop/door.service';
import { callPieceWord } from '@axe/core/event/domain-events';
import { GameObject } from '@axe/core/sync/game-object';
import type { RunCast } from '@axe/domain/adventure/run-board';
import type { RunThing } from '@axe/domain/adventure/run-things';
import { saidNameOf } from '@axe/domain/character/hidden-name';

/**
 * The lever of a floor, which unlocks a door somewhere else and throws it open. Only the seat that runs the
 * adventure has it do so.
 */
@Injectable({ providedIn: 'root' })
export class AdventureLeverService {
  private readonly boards = inject(AdventureBoardService);
  private readonly chat = inject(ChatMessageService);
  private readonly doors = inject(DoorService);
  private readonly t = inject(TRANSLATE_FN);

  /** Has one of the party pull a lever, opens all the doors it holds shut, and tells the room. */
  pull(board: AdventureBoard, { piece }: RunCast, { opens = [] }: RunThing): void {
    const held = new Set(opens.flatMap((cell) => this.boards.doorAt(board, cell) ?? []));
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        for (const door of held) {
          door.isDoorLocked = false;
          if (door.name === this.nameOf('doorLocked')) door.name = this.nameOf('door');
          this.doors.setOpenByMechanism(door, true);
        }
      })
    );
    const word = encodeI18nMessage('feature.dungeonRun.over.pulled');
    callPieceWord({ identifier: piece.identifier, word, tone: 'good' });
    const said = encodeI18nMessage('feature.dungeonRun.said.pulled', { name: saidNameOf(piece) });
    this.chat.sendSystemNotice('adventure', said);
  }

  private nameOf(kind: 'door' | 'doorLocked'): string {
    return this.t(`feature.tabletop.dungeonGenerator.piece.${kind}`);
  }
}
