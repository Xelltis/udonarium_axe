import { DestroyRef, inject, Injectable } from '@angular/core';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { EffectPlaybackService } from '@axe/application/effect/effect-playback.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { piecesDefeated$, type PiecesDefeatedEvent } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readFighter } from '@axe/domain/battle/battle-reading';
import { GRAVEYARD_LOCATION } from '@axe/domain/character/character-control';
import { GameCharacter } from '@axe/domain/character/game-character';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import { isGaugeSpent } from '@axe/domain/character/piece-gauge';
import type { ChatMessage } from '@axe/domain/chat/chat-message';
import { ChatTab } from '@axe/domain/chat/chat-tab';
import { Config } from '@axe/domain/peer/config';
import { BattleCutInStateService } from '@axe/features/battle-cut-in/battle-cut-in-state.service';

/**
 * How long a fall is given to start being shown before the pieces are moved: the battle stage waits a
 * moment for the numbers to settle before it plays, and is fetched the first time it plays.
 */
export const DEFEAT_SHOW_START_MS = 1500;
/** How often a fall being shown is looked at, and how long it is waited for at most. */
export const DEFEAT_SHOW_POLL_MS = 250;
export const DEFEAT_SHOW_WAIT_MS = 30_000;

/** Whether a piece is one a fall moves off the table: on the table, with no owner, and not a part of another. */
function movesWhenDown(piece: unknown): piece is GameCharacter {
  return (
    piece instanceof GameCharacter && piece.location.name === 'table' && piece.owner === '' && !piece.isWrittenAsPart
  );
}

/** Whether a piece's resource of that name has run out, as a bar reads it. */
function isDownBy(piece: GameCharacter, resource: string): boolean {
  for (const reading of readFighter(piece).resources.values()) {
    if (reading.name.trim() === resource.trim()) return isGaugeSpent(reading.current, reading.max, reading.inverted);
  }
  return false;
}

/**
 * Moves the pieces with no owner that resource commands sent from this device brought down off the
 * table, where the room's battle stage says to, once their fall has been shown: the stage and the
 * effects playing over them are waited out, up to a limit, and one shown nowhere goes at once. A piece
 * that stands again meanwhile, was given an owner or left the table stays where it is. Each piece moved
 * is told in the tab the line was said in. Only the device that sent the line moves them, and takes
 * them back each on its own, but for those the AI brought down.
 */
@Injectable({ providedIn: 'root' })
export class DefeatMoveEventHandlerService {
  private readonly objectStore = inject(ObjectStore);
  private readonly stage = inject(BattleCutInStateService);
  private readonly history = inject(TableHistoryService);
  private readonly effects = inject(EffectPlaybackService);
  private readonly chat = inject(ChatMessageService);

  constructor() {
    piecesDefeated$.subscribe((event) => void this.moveAfterShow(event), inject(DestroyRef));
  }

  private async moveAfterShow(event: PiecesDefeatedEvent): Promise<void> {
    if (!this.moves()) return;
    const pieces = event.pieces.map((identifier) => this.objectStore.get(identifier)).filter(movesWhenDown);
    if (pieces.length < 1) return;

    await wait(DEFEAT_SHOW_START_MS);
    for (let waited = 0; waited < DEFEAT_SHOW_WAIT_MS && pieces.some((piece) => this.shown(piece));) {
      await wait(DEFEAT_SHOW_POLL_MS);
      waited += DEFEAT_SHOW_POLL_MS;
    }

    const settings = Config.instance.battleSettings;
    const move = this.moves();
    const tab = this.objectStore.get<ChatTab>(event.tabIdentifier);
    const byAi = this.objectStore.get<ChatMessage>(event.messageIdentifier)?.isByAi ?? false;
    for (const piece of pieces) {
      if (!move || !movesWhenDown(piece) || !isDownBy(piece, settings.defeatResource)) continue;
      this.history[byAi ? 'quietly' : 'recordApart'](() =>
        piece.setLocation(move === 'graveyard' ? GRAVEYARD_LOCATION : 'common')
      );
      const told = encodeI18nMessage(`feature.battleCutIn.defeatMoved.${move}`, { name: saidNameOf(piece) });
      if (tab instanceof ChatTab) this.chat.sendSystemMessageToTab(tab, told);
      else this.chat.sendSystemMessage(told);
    }
  }

  /** Where the room moves a piece brought down, or nothing where it brings nobody down or moves nobody. */
  private moves(): 'graveyard' | 'common' | '' {
    const settings = Config.instance.battleSettings;
    return settings.defeat ? settings.defeatMove : '';
  }

  /** Whether a piece's fall may still be playing: the battle stage is on, or an effect plays over it. */
  private shown(piece: GameCharacter): boolean {
    if (this.stage.active()) return true;
    return this.effects
      .activeCasts()
      .some((active) => active.cast.targets.some((target) => target.identifier === piece.identifier));
  }
}

function wait(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
