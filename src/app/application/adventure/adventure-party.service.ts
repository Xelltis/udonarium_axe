import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureDescentService } from '@axe/application/adventure/adventure-descent.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { AdventureLootService } from '@axe/application/adventure/adventure-loot.service';
import { AdventurePouchService } from '@axe/application/adventure/adventure-pouch.service';
import { AdventureRollsService } from '@axe/application/adventure/adventure-rolls.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureSnareService } from '@axe/application/adventure/adventure-snare.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { dressFighter } from '@axe/application/adventure/battle-dress';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { EffectCastService } from '@axe/application/effect/effect-cast.service';
import { EffectLibraryService } from '@axe/application/effect/effect-library.service';
import { encodeI18nList, encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import type { PartyDoing, PartyOrderEvent } from '@axe/core/event/domain-events';
import { GameObject } from '@axe/core/sync/game-object';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { restSeen } from '@axe/domain/adventure/rolls-seen';
import { keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunFight } from '@axe/domain/adventure/run-records';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import type { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { isUp } from '@axe/domain/rules5e/battle';
import { hitDiceLeft, restLong, restShort } from '@axe/domain/rules5e/resting';
import { rollToHide } from '@axe/domain/rules5e/uses';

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
  private readonly descent = inject(AdventureDescentService);
  private readonly fights = inject(AdventureFightService);
  private readonly lookout = inject(AdventureLookoutService);
  private readonly loot = inject(AdventureLootService);
  private readonly pouch = inject(AdventurePouchService);
  private readonly rolls = inject(AdventureRollsService);
  private readonly snares = inject(AdventureSnareService);
  private readonly stage = inject(AdventureStageService);
  private readonly presets = inject(EffectLibraryService);
  private readonly casts = inject(EffectCastService);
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
      if (this.adventure.mayLead(seat)) this.rest(board, doing);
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
        if (!board.run.isPaused) this.loot.open(board, one, what);
        break;
      case 'disarm':
        if (!board.run.isPaused) this.snares.seeTo(board, one, what);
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

  /** Has the whole party rest, and tells what came back to whom. */
  private rest(board: AdventureBoard, kind: 'shortRest' | 'longRest'): void {
    const party = board.cast.filter(({ band }) => !band);
    const before = new Map(party.map(({ mark, fighter }) => [mark, { hp: fighter.hp, dice: hitDiceLeft(fighter) }]));
    const rolled = party.flatMap(({ mark, fighter }) => {
      if (kind === 'longRest') {
        restLong(fighter);
        return [];
      }
      const thrown = restShort(fighter, this.fights.draw);
      return thrown ? [restSeen(mark, thrown)] : [];
    });
    this.write(board, party);
    this.rolls.sum(board, rolled, false);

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
