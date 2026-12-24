import { inject, Injectable } from '@angular/core';
import { AdventureAfreshService } from '@axe/application/adventure/adventure-afresh.service';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureBreakingService } from '@axe/application/adventure/adventure-breaking.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureDescentService } from '@axe/application/adventure/adventure-descent.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureGearService } from '@axe/application/adventure/adventure-gear.service';
import { AdventureLockService } from '@axe/application/adventure/adventure-lock.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { AdventureLootService } from '@axe/application/adventure/adventure-loot.service';
import { AdventurePouchService } from '@axe/application/adventure/adventure-pouch.service';
import { AdventureRestService } from '@axe/application/adventure/adventure-rest.service';
import { AdventureRunService, HERE } from '@axe/application/adventure/adventure-run.service';
import { growSheet } from '@axe/application/adventure/adventure-sheet';
import { AdventureShopService } from '@axe/application/adventure/adventure-shop.service';
import { AdventureSnareService } from '@axe/application/adventure/adventure-snare.service';
import { AdventureSpellService } from '@axe/application/adventure/adventure-spell.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { dressFighter } from '@axe/application/adventure/battle-dress';
import { asHandOrder } from '@axe/application/adventure/hand-order';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import type { PartyDoing, PartyOrderEvent } from '@axe/core/event/domain-events';
import { GameObject } from '@axe/core/sync/game-object';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { readRulesKey } from '@axe/domain/adventure/rules-key';
import type { RunDeed } from '@axe/domain/adventure/run-asks';
import { keepFighters, type RunCast } from '@axe/domain/adventure/run-board';
import { readFightersKept, readRunFight } from '@axe/domain/adventure/run-records';
import { HANDLING_S } from '@axe/domain/adventure/run-time';
import { actsByItself } from '@axe/domain/adventure/turn-hand';
import { saidNameOf } from '@axe/domain/character/hidden-name';
import type { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { isItsOwn } from '@axe/domain/rules5e/battle';
import { COATING_S } from '@axe/domain/rules5e/coating';
import { recall } from '@axe/domain/rules5e/conditions';
import { rollToHide } from '@axe/domain/rules5e/hiding';
import { release } from '@axe/domain/rules5e/imprisoning';
import { giveUp, INSPIRATION, reward } from '@axe/domain/rules5e/inspiration';
import { isInJar } from '@axe/domain/rules5e/magic-jar';
import { inVariant } from '@axe/domain/rules5e/monster-variants';
import { bury } from '@axe/domain/rules5e/slain-rise';
import { unmaskByDoing } from '@axe/domain/rules5e/unmasking';

/**
 * What the party of an adventure does while no fight is on besides going about. A seat asks for it, and
 * the one that runs the adventure sees to it, so that one seat alone writes what comes of anything. What somebody may
 * have to be asked about is done as a deed (see `AdventureDeedsService`), and nothing else is done till they answered.
 */
@Injectable({ providedIn: 'root' })
export class AdventurePartyService {
  private readonly adventure = inject(AdventureRunService);
  private readonly afresh = inject(AdventureAfreshService);
  private readonly boards = inject(AdventureBoardService);
  private readonly deeds = inject(AdventureDeedsService);
  private readonly descent = inject(AdventureDescentService);
  private readonly fights = inject(AdventureFightService);
  private readonly lookout = inject(AdventureLookoutService);
  private readonly loot = inject(AdventureLootService);
  private readonly gears = inject(AdventureGearService);
  private readonly pouch = inject(AdventurePouchService);
  private readonly shop = inject(AdventureShopService);
  private readonly clock = inject(AdventureClockService);
  private readonly rests = inject(AdventureRestService);
  private readonly breaking = inject(AdventureBreakingService);
  private readonly locks = inject(AdventureLockService);
  private readonly snares = inject(AdventureSnareService);
  private readonly spells = inject(AdventureSpellService);
  private readonly stage = inject(AdventureStageService);
  private readonly chat = inject(ChatMessageService);
  private readonly t = inject(TRANSLATE_FN);

  constructor() {
    this.deeds.handle('party', (run, deed) => this.settleDoing(run, deed));
  }

  /**
   * Does what a seat asks for, unless that seat may not, a fight is going on, or somebody is being asked something.
   * Inspiration is given in a fight as well.
   */
  obey(run: DungeonRun, { doing, who, what = '', order }: Omit<PartyOrderEvent, 'run'>, seat: PeerCursor): void {
    if (doing === 'inspire' || doing === 'handOn') {
      this.inspireBy(run, { is: 'party', doing, who, what }, seat);
      return;
    }
    const isIdle = !run.isLost && !readRunFight(run.fight) && !this.deeds.isAsked(run);
    const board = isIdle ? this.boards.read(run) : null;
    if (!board) return;
    if (doing === 'descend') {
      if (this.descent.mayAsk(board, seat)) void this.descent.descend(run);
      return;
    }
    if (doing === 'shortRest' || doing === 'longRest') {
      if (this.adventure.mayLead(seat)) this.deeds.do(run, { is: 'party', doing });
      return;
    }
    if (doing === 'strikeFirst') {
      if (who && this.mayStrike(board, who, seat)) this.fights.begin(run, [who], { ambush: true });
      return;
    }
    if (doing === 'recall') {
      const away = board.cast.find(({ mark }) => mark === who);
      if (away && this.adventure.mayLead(seat)) this.recall(board, away);
      return;
    }
    if (doing === 'lair') {
      const foe = board.cast.find(({ mark, band }) => band && mark === who);
      if (foe?.fighter.creature.lair && this.adventure.mayLead(seat)) this.homeOf(board, foe, what === HERE);
      return;
    }
    if (doing === 'settle') {
      const foe = board.cast.find(({ mark, band }) => band && mark === who);
      if (foe && this.adventure.mayLead(seat)) this.settle(board, foe, what);
      return;
    }
    if (doing === 'bury' || doing === 'quell') {
      if (who !== undefined && this.adventure.mayLead(seat)) this.seeToBody(run, who, doing);
      return;
    }
    const one = board.cast.find(({ mark, band }) => !band && mark === who);
    if (!one || !this.adventure.mayPlay(one.piece, seat)) return;
    if (doing === 'trade') {
      this.shop.trade(board, one, what, seat);
      return;
    }
    if (doing !== 'cast') this.deeds.do(run, { is: 'party', doing, who, what });
    else if (order && !run.isPaused) this.spells.cast(board, one, asHandOrder(order));
  }

  /**
   * Has one of the party given inspiration for a seat that leads the adventure, or hand its own on for one that plays
   * it, once nobody is being asked anything.
   */
  private inspireBy(run: DungeonRun, deed: Extract<RunDeed, { is: 'party' }>, seat: PeerCursor): void {
    if (run.isLost || this.deeds.isAsked(run)) return;
    const one = heroesOf(this.boards.read(run)).find(({ mark }) => mark === deed.who);
    if (!one) return;
    const isTheirs = deed.doing === 'inspire' ? this.adventure.mayLead(seat) : this.adventure.mayPlay(one.piece, seat);
    if (isTheirs) this.deeds.do(run, deed);
  }

  /**
   * Gives one of the party inspiration, or has it hand its own on to another by the older rules, and says so: who of
   * them has it now, or that one who was given it had it already and nobody else would.
   */
  private inspire(board: AdventureBoard, { doing, who, what }: Extract<RunDeed, { is: 'party' }>): void {
    const heroes = heroesOf(board);
    const one = heroes.find(({ mark }) => mark === who);
    if (!one) return;
    const fighters = heroes.map(({ fighter }) => fighter);
    const other = heroes.find(({ mark }) => mark === what)?.fighter;
    const handed = other && giveUp(board.battle, one.fighter, other) ? other : undefined;
    const inspired = doing === 'handOn' ? handed : reward(board.battle, one.fighter, fighters);
    if (!inspired && doing === 'handOn') return;
    const now = heroes.find(({ fighter }) => fighter === inspired);
    if (now) this.write(board, [...new Set([one, now])]);
    const told = { name: saidNameOf(one.piece), what: board.words.doing(INSPIRATION[board.battle.edition]) };
    if (!now) this.chat.sendSystemNotice('adventure', say('inspiredAlready', told));
    else if (now === one) this.chat.sendSystemNotice('adventure', say('inspired', told));
    else this.chat.sendSystemNotice('adventure', say('handsOn', { ...told, to: saidNameOf(now.piece) }));
  }

  /** Has the party, or one of it, do something as the board stands now. */
  private settleDoing(run: DungeonRun, deed: Extract<RunDeed, { is: 'party' }>): void {
    const { doing, who, what = '' } = deed;
    const board = this.boards.read(run);
    if (board && (doing === 'shortRest' || doing === 'longRest')) {
      this.rests.rest(board, doing);
      return;
    }
    if (board && (doing === 'inspire' || doing === 'handOn')) {
      this.inspire(board, deed);
      return;
    }
    const one = board?.cast.find(({ mark, band }) => !band && mark === who);
    if (board && one) this.have(board, one, doing, what);
  }

  /**
   * Has one of the party sent off to another plane for good come back, or anybody a spell imprisoned be free again, as
   * whoever leads the adventure has it.
   */
  private recall(board: AdventureBoard, { piece, fighter, band }: RunCast): void {
    const freed = release(board.battle, fighter);
    const beats = freed.length > 0 || band ? freed : recall(board.battle, fighter);
    if (beats.length === 0) return;
    this.stage.showAtOnce(board, beats);
    this.write(board, [{ piece, fighter }]);
  }

  /**
   * Has one that lies dead and is to rise by itself be buried, for one that rises only then, or be kept from rising at
   * all, as whoever leads the adventure has it.
   */
  private seeToBody(run: DungeonRun, mark: string, doing: 'bury' | 'quell'): void {
    const kept = readFightersKept(run.fighters);
    const { waking, ...was } = kept[mark] ?? {};
    if (!waking || (doing === 'bury' && !waking.isUnburied)) return;
    kept[mark] = doing === 'bury' ? { ...was, waking: bury(waking, this.clock.timeOf(run).now) } : was;
    run.fighters = JSON.stringify(kept);
  }

  /** Has what its book leaves open of a foe be as written, and tells of it so on its sheet. */
  private settle({ shelf, words }: AdventureBoard, { piece }: RunCast, written: string): void {
    const key = readRulesKey(piece.rulesKey);
    if (!key || !('monster' in key)) return;
    const asWritten = shelf.monsters.find(({ id }) => id === key.monster);
    const was = shelf.creatureOf(key);
    if (!asWritten || !was) return;
    const { variant } = inVariant(asWritten, written, shelf.spells);
    const now = { ...key, variant };
    const is = shelf.creatureOf(now);
    if (!is || variant === key.variant) return;
    GameObject.unwatched(() => GameObject.batch(() => growSheet(piece, was, is, { key: now, t: this.t, words })));
  }

  /** Has all of the floor be the lair of a foe, or none of it, as whoever leads the adventure has it. */
  private homeOf(board: AdventureBoard, { piece, fighter }: RunCast, isHere: boolean): void {
    fighter.lair = isHere ? true : [];
    this.write(board, [{ piece, fighter }]);
  }

  /**
   * Has one of the party do something. Nothing is opened while the foes are held, as something may wait in it, and a
   * soul in a container has no hands for any of it: all it may do is choose what it has yet to.
   */
  private have(board: AdventureBoard, one: RunCast, doing: PartyDoing, what: string): void {
    const { run } = board;
    if (isInJar(one.fighter) && doing !== 'choose') return;
    if (doing !== 'sneak' && doing !== 'walkOpenly' && !run.isPaused) this.unmask(board, one);
    switch (doing) {
      case 'open':
        if (run.isPaused) break;
        this.clock.goBy(run, HANDLING_S);
        this.loot.open(board, one, what);
        if (actsByItself(one)) this.pouch.taste(board, one);
        break;
      case 'disarm':
        if (run.isPaused) break;
        this.snares.seeTo(board, one, what);
        this.clock.goBy(run, HANDLING_S);
        break;
      case 'unlock':
        if (run.isPaused) break;
        this.locks.pick(board, one, what);
        this.clock.goBy(run, HANDLING_S);
        break;
      case 'burst':
        if (!run.isPaused) this.clock.goBy(run, this.breaking.burst(board, one, what));
        break;
      case 'batter':
        if (!run.isPaused) this.clock.goBy(run, this.breaking.batter(board, one, what));
        break;
      case 'light':
        if (!run.isPaused) this.snares.light(board, one, what);
        break;
      case 'choose':
        if (!run.isPaused) this.afresh.choose(board, one, what);
        break;
      case 'drink':
        this.pouch.drink(board, one, what);
        break;
      case 'taste':
        this.pouch.taste(board, one);
        break;
      case 'focus':
        this.gears.focus(board, one, what);
        break;
      case 'putOn':
      case 'takeOff': {
        const took = this.pouch[doing](board, one, what);
        if (took > 0) this.clock.goBy(run, took);
        break;
      }
      case 'coat':
        if (!run.isPaused && this.pouch.coat(board, one, what)) this.clock.goBy(run, COATING_S);
        break;
      case 'sneak':
      case 'walkOpenly':
        this.goQuietly(board, one, doing === 'sneak');
    }
  }

  /** Whether a seat may have the party come at a band: one they see, unnoticed by it, with one of them up who is the seat's to play. */
  private mayStrike(board: AdventureBoard, band: string, seat: PeerCursor): boolean {
    if (board.run.isPaused || !this.lookout.unaware(board).some(({ id }) => id === band)) return false;
    return board.cast.some((one) => !one.band && isItsOwn(one.fighter) && this.adventure.mayPlay(one.piece, seat));
  }

  /**
   * Has one of the party go quietly from here on, or openly again. What they roll for it stands until there
   * is a fight or a rest, so that nothing is gained by stopping and beginning anew.
   */
  private goQuietly(board: AdventureBoard, { mark, piece, fighter }: RunCast, quietly: boolean): void {
    if (!isItsOwn(fighter) || (fighter.hidden !== undefined) === quietly) return;
    const roll = fighter.crept === undefined ? rollToHide(board.battle, fighter, this.fights.draw) : null;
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

  /** Has what is over on one of the party as soon as they do anything end, as they do something. */
  private unmask(board: AdventureBoard, { piece, fighter }: RunCast): void {
    if (unmaskByDoing(fighter).length > 0) this.write(board, [{ piece, fighter }]);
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

/** Those on a board that players play as adventurers of their own. */
function heroesOf(board: AdventureBoard | null): RunCast[] {
  return (board?.cast ?? []).filter(({ piece, band }) => {
    const key = band ? null : readRulesKey(piece.rulesKey);
    return key !== null && 'role' in key;
  });
}

function say(key: string, params: Record<string, unknown> = {}): string {
  return encodeI18nMessage(`feature.dungeonRun.said.${key}`, params);
}
