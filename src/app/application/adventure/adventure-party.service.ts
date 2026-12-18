import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDescentService } from '@axe/application/adventure/adventure-descent.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { AdventureLootService } from '@axe/application/adventure/adventure-loot.service';
import { AdventurePouchService } from '@axe/application/adventure/adventure-pouch.service';
import { AdventureRestService } from '@axe/application/adventure/adventure-rest.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureSnareService } from '@axe/application/adventure/adventure-snare.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { dressFighter } from '@axe/application/adventure/battle-dress';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import type { PartyDoing, PartyOrderEvent } from '@axe/core/event/domain-events';
import { GameObject } from '@axe/core/sync/game-object';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunFight } from '@axe/domain/adventure/run-records';
import { HANDLING_S } from '@axe/domain/adventure/run-time';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import type { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { isUp } from '@axe/domain/rules5e/battle';
import { rollToHide } from '@axe/domain/rules5e/uses';

/**
 * What the party of an adventure does while no fight is on besides going about. A seat asks for it, and
 * the one that runs the adventure sees to it, so that one seat alone writes what comes of anything.
 */
@Injectable({ providedIn: 'root' })
export class AdventurePartyService {
  private readonly adventure = inject(AdventureRunService);
  private readonly boards = inject(AdventureBoardService);
  private readonly descent = inject(AdventureDescentService);
  private readonly fights = inject(AdventureFightService);
  private readonly lookout = inject(AdventureLookoutService);
  private readonly loot = inject(AdventureLootService);
  private readonly pouch = inject(AdventurePouchService);
  private readonly clock = inject(AdventureClockService);
  private readonly rests = inject(AdventureRestService);
  private readonly snares = inject(AdventureSnareService);
  private readonly stage = inject(AdventureStageService);
  private readonly chat = inject(ChatMessageService);

  /** Does what a seat asks for, unless that seat may not, or a fight is going on. */
  obey(run: DungeonRun, { doing, who, what = '' }: Omit<PartyOrderEvent, 'run'>, seat: PeerCursor): void {
    const board = run.isLost || readRunFight(run.fight) ? null : this.boards.read(run);
    if (!board) return;
    if (doing === 'descend') {
      if (this.descent.mayAsk(board, seat)) void this.descent.descend(run);
      return;
    }
    if (doing === 'shortRest' || doing === 'longRest') {
      if (this.adventure.mayLead(seat)) this.rests.rest(board, doing);
      return;
    }
    if (doing === 'strikeFirst') {
      if (who && this.mayStrike(board, who, seat)) this.fights.begin(run, [who], { ambush: true });
      return;
    }
    const one = board.cast.find(({ mark, band }) => !band && mark === who);
    if (one && this.adventure.mayPlay(one.piece, seat)) this.have(board, one, doing, what);
  }

  /** Has one of the party do something. Nothing is opened while the foes are held, as something may wait in it. */
  private have(board: AdventureBoard, one: RunCast, doing: PartyDoing, what: string): void {
    switch (doing) {
      case 'open':
        if (board.run.isPaused) break;
        this.loot.open(board, one, what);
        this.clock.pass(board, HANDLING_S);
        break;
      case 'disarm':
        if (board.run.isPaused) break;
        this.snares.seeTo(board, one, what);
        this.clock.pass(board, HANDLING_S);
        break;
      case 'light':
        if (!board.run.isPaused) this.snares.light(board, one, what);
        break;
      case 'drink':
        this.pouch.drink(board, one, what);
        break;
      case 'putOn':
        this.pouch.putOn(board, one, what);
        break;
      case 'takeOff':
        this.pouch.takeOff(board, one, what);
        break;
      default:
        this.goQuietly(board, one, doing === 'sneak');
    }
  }

  /** Whether a seat may have the party come at a band: one they see, unnoticed by it, with one of them up who is the seat's to play. */
  private mayStrike(board: AdventureBoard, band: string, seat: PeerCursor): boolean {
    if (board.run.isPaused || !this.lookout.unaware(board).some(({ id }) => id === band)) return false;
    return board.cast.some((one) => !one.band && isUp(one.fighter) && this.adventure.mayPlay(one.piece, seat));
  }

  /**
   * Has one of the party go quietly from here on, or openly again. What they roll for it stands until there
   * is a fight or a rest, so that nothing is gained by stopping and beginning anew.
   */
  private goQuietly(board: AdventureBoard, { mark, piece, fighter }: RunCast, quietly: boolean): void {
    if (!isUp(fighter) || (fighter.hidden !== undefined) === quietly) return;
    const roll = fighter.crept === undefined ? rollToHide(fighter, this.fights.draw) : null;
    const total = fighter.crept ?? roll!.total;
    fighter.crept = total;
    fighter.hidden = quietly ? total : undefined;
    this.write(board, [{ piece, fighter }]);
    if (quietly) {
      this.stage.showAtOnce(board, [{ is: 'hide', who: mark, total, ...(roll ? { roll } : {}) }], { isTold: false });
    }
    const told = { name: saidNameOf(piece), total };
    this.chat.sendSystemNotice('adventure', say(quietly ? 'sneaks' : 'walksOpenly', told));
  }

  /** Writes how some of the party stand now, on their sheets and with the adventure. */
  private write({ run, words }: AdventureBoard, party: readonly Pick<RunCast, 'piece' | 'fighter'>[]): void {
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        for (const { piece, fighter } of party) dressFighter(piece, fighter, () => true, words);
        keepFighters(
          run,
          party.map(({ fighter }) => fighter)
        );
      })
    );
  }
}

function say(key: string, params: Record<string, unknown> = {}): string {
  return encodeI18nMessage(`feature.dungeonRun.said.${key}`, params);
}
