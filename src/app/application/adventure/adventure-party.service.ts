import { inject, Injectable } from '@angular/core';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { seatToAsk } from '@axe/application/adventure/adventure-seat.service';
import { dressFighter } from '@axe/application/adventure/battle-dress';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { EffectLibraryService } from '@axe/application/effect/effect-library.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { callPartyOrder, type PartyDoing, type PartyOrderEvent } from '@axe/core/event/domain-events';
import { GameObject } from '@axe/core/sync/game-object';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunFight } from '@axe/domain/adventure/run-records';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import type { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { hitDiceLeft, restLong, restShort } from '@axe/domain/rules5e/adventurers';

/** The effect those who come round at a rest are shown in. */
const RESTED_IN = 'EffectPreset_heal_2';

/**
 * What the party of an adventure does while no fight is on besides going about. A seat asks for it, and
 * the one that runs the adventure sees to it, so that one seat alone writes what comes of anything.
 */
@Injectable({ providedIn: 'root' })
export class AdventurePartyService {
  private readonly adventure = inject(AdventureRunService);
  private readonly boards = inject(AdventureBoardService);
  private readonly fights = inject(AdventureFightService);
  private readonly presets = inject(EffectLibraryService);
  private readonly casts = inject(EffectCastService);
  private readonly chat = inject(ChatMessageService);

  /** Asks the seat that runs the adventure to have the party do something. */
  ask(doing: PartyDoing): void {
    const run = this.adventure.run();
    if (run) callPartyOrder({ run: run.identifier, doing }, seatToAsk(run));
  }

  /** Does what a seat asks for, unless that seat may not, or a fight is going on. */
  obey(run: DungeonRun, { doing }: Omit<PartyOrderEvent, 'run'>, seat: PeerCursor): void {
    if (readRunFight(run.fight) || !this.adventure.mayLead(seat)) return;
    this.rest(run, doing);
  }

  /** Has the whole party rest, and tells what came back to whom. */
  private rest(run: DungeonRun, kind: PartyDoing): void {
    const board = this.boards.read(run);
    if (!board) return;
    const party = board.cast.filter(({ band }) => !band);
    const before = new Map(party.map(({ mark, fighter }) => [mark, { hp: fighter.hp, dice: hitDiceLeft(fighter) }]));
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        for (const { piece, fighter } of party) {
          if (kind === 'longRest') restLong(fighter);
          else restShort(fighter, this.fights.draw);
          dressFighter(piece, fighter, () => true, board.words);
        }
        keepFighters(
          run,
          party.map(({ fighter }) => fighter)
        );
      })
    );

    const better = party.filter(({ mark, fighter }) => fighter.hp > before.get(mark)!.hp);
    const preset = this.presets.get(RESTED_IN);
    if (preset && better.length > 0) {
      this.casts.fire(
        preset,
        better.map(({ piece }) => piece),
        null
      );
    }
    const lineOf = ({ mark, piece, fighter }: RunCast): string => {
      const { hp, dice } = before.get(mark)!;
      const left = hitDiceLeft(fighter);
      return say(kind === 'shortRest' && left < dice ? 'restedOnDice' : 'rested', {
        name: saidNameOf(piece),
        before: hp,
        after: fighter.hp,
        spent: dice - left,
        left,
      });
    };
    this.chat.sendSystemNotice('adventure', encodeI18nList([say(kind), ...better.map(lineOf)], '\n'));
  }
}

function say(key: string, params: Record<string, unknown> = {}): string {
  return encodeI18nMessage(`feature.dungeonRun.said.${key}`, params);
}
