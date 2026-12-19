import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import type { HandOrderEvent } from '@axe/core/event/domain-events';
import { Logger } from '@axe/core/logging/logger';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { waitZeroTimeout } from '@axe/core/util/zero-timeout';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { keepBattle, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunFight, type RunFight } from '@axe/domain/adventure/run-records';
import { actsByItself } from '@axe/domain/adventure/turn-hand';
import { GameCharacter } from '@axe/domain/character/game-character';
import type { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { type Beat, type Fighter, isUp, winnerOf } from '@axe/domain/rules5e/battle';
import { standingAt, takeLegendary, takeStep } from '@axe/domain/rules5e/choose';
import { doByHand, type HandOrder, takenBy } from '@axe/domain/rules5e/hand';
import { beginTurn, endTurn } from '@axe/domain/rules5e/turn-bounds';

/** How many things somebody does by itself in one turn at the most, so that no turn can go on for ever. */
export const MOST_STEPS = 40;
/** How many rounds go by with nobody hurt before a fight everybody sees to by themselves is held. */
export const STILL_ROUNDS = 10;
/** How many presses of the round it takes at the most to come to somebody's turn, past the ends of two rounds. */
const MOST_PRESSES = 8;

/** What a hand asks for to have a turn done with. */
export const HAND_END = 'end';

/**
 * Plays the turns of a fight on the seat that runs the adventure: what happens as each begins and ends,
 * whatever those who act by themselves do in theirs, and the round pressed on as they are done. The turn
 * of one a hand plays is begun and left to it, and whatever the hand asks for is done here as well, so that
 * one seat alone writes what comes of anything.
 *
 * Everything is worked out anew from the table before each thing done, so a piece moved or healed by hand
 * meanwhile is taken as it stands, and another seat may take over between any two.
 */
@Injectable({ providedIn: 'root' })
export class AdventureTurnService {
  private readonly adventure = inject(AdventureRunService);
  private readonly boards = inject(AdventureBoardService);
  private readonly fights = inject(AdventureFightService);
  private readonly lookout = inject(AdventureLookoutService);
  private readonly seat = inject(AdventureSeatService);
  private readonly stage = inject(AdventureStageService);
  private readonly turns = inject(TurnOrderService);
  private readonly chat = inject(ChatMessageService);
  private readonly store = inject(ObjectStore);

  private isPlaying = false;
  /** How many things the one whose turn it is has done by itself. */
  private steps = 0;
  /** How often the round was pressed since it last came to somebody of the fight; past the most, it is left to a hand. */
  private presses = 0;
  /** How many rounds have begun since anybody of the fight was last hurt. */
  private still = 0;

  /** Plays the fight of an adventure on until it is over, stopped, or somebody's whose turn is played by hand. */
  play(run: DungeonRun): Promise<void> {
    return this.playing(() => this.playOn(run));
  }

  /**
   * Does what a seat's hand asks of whoever's turn it is, and plays the fight on from there. What was asked
   * before the last thing was done, or of somebody that seat may not play, comes to nothing.
   */
  obey(run: DungeonRun, order: Omit<HandOrderEvent, 'run'>, seat: PeerCursor): Promise<void> {
    return this.playing(async () => {
      if (await this.carryOut(run, order, seat)) await this.playOn(run);
    });
  }

  /** Does one thing after another, the rest of the app let in between any two however little time they take. */
  private async playOn(run: DungeonRun): Promise<void> {
    while (await this.goOn(run)) await waitZeroTimeout();
  }

  private async playing(work: () => Promise<void>): Promise<void> {
    if (this.isPlaying) return;
    this.isPlaying = true;
    try {
      await work();
    } catch (error) {
      Logger.warn('[Adventure] a turn could not be played', error);
    } finally {
      this.isPlaying = false;
    }
  }

  /** Whether this seat may play an adventure's fight on now. */
  private mayGoOn(run: DungeonRun): boolean {
    return DungeonRun.current() === run && !run.isPaused && this.seat.runs() && this.turns.phase !== 'idle';
  }

  /** Does what a hand asks for, and answers whether anything came of it. */
  private async carryOut(
    run: DungeonRun,
    { who, nth, ...order }: Omit<HandOrderEvent, 'run'>,
    seat: PeerCursor
  ): Promise<boolean> {
    const fight = readRunFight(run.fight);
    const board = this.mayGoOn(run) && fight && this.boards.read(run);
    if (!board || fight.who !== who || fight.nth !== nth || fight.busy) return false;
    const current = board.cast.find(({ piece }) => piece.identifier === this.turns.currentIdentifier);
    if (current?.mark !== who || actsByItself(current) || !this.adventure.mayPlay(current.piece, seat)) return false;
    if (order.key === HAND_END) return this.press();
    const struckAt = current.band ? [] : bandsStruckAt(board, current.fighter, order);
    if (struckAt.length > 0) this.fights.join(run, struckAt, { struckAt: true });
    return this.doOrder(run, who, order);
  }

  /** Does what a hand asks for, as the fight stands now. */
  private async doOrder(run: DungeonRun, who: string, order: HandOrder): Promise<boolean> {
    const fight = readRunFight(run.fight);
    const board = fight && this.boards.read(run);
    const current = board?.cast.find(({ mark }) => mark === who);
    const beats = board && current && doByHand(board.battle, current.fighter, order, this.fights.draw);
    if (!beats) return false;
    await this.show(board, fight, beats);
    return true;
  }

  /** Does the next thing there is to do, and answers whether there may be more. */
  private async goOn(run: DungeonRun): Promise<boolean> {
    if (this.turns.phase === 'idle') this.presses = 0;
    if (!this.mayGoOn(run)) return false;
    if (readRunFight(run.fight)?.busy) this.settle(run);
    const fight = readRunFight(run.fight);
    const board = fight && this.boards.read(run);
    if (!fight || !board) return false;

    for (const one of board.cast) if (one.band && one.fighter.dead) this.stage.fall(board, one);
    const winner = winnerOf(board.battle);
    if (winner) {
      this.fights.finish(run, winner);
      return false;
    }
    if (this.turns.phase !== 'acting' || !this.turns.currentIdentifier) return this.press();

    const current = board.cast.find(({ piece }) => piece.identifier === this.turns.currentIdentifier);
    if (!current || !board.battle.fighters.includes(current.fighter)) {
      const piece = this.store.get(this.turns.currentIdentifier);
      const isOfIt = piece instanceof GameCharacter && fight.order.includes(piece.sceneKey);
      return (current !== undefined || isOfIt || !piece) && this.press();
    }
    this.presses = 0;
    if (current.fighter.dead) return this.press();
    if (fight.who !== current.mark || fight.round !== board.battle.round) {
      if (fight.round !== board.battle.round) this.still = fight.who === '' ? 0 : this.still + 1;
      if (this.still >= STILL_ROUNDS && board.cast.every((one) => isSeenToByItself(board, one))) return this.hold(run);
      return this.open(board, fight, current);
    }

    if (!isUp(current.fighter)) return this.press();
    if (!actsByItself(current) && current.fighter.home === undefined) return false;
    if (!current.band) board.battle.rouses = this.lookout.wouldRouse(board);
    const beats = this.steps < MOST_STEPS ? takeStep(board.battle, current.fighter, this.fights.draw) : null;
    if (!beats) return this.press();
    this.steps++;
    await this.show(board, fight, beats);
    return true;
  }

  /** Ends the turn played last and begins the one the round is at, whoever has seen the party meanwhile joining in. */
  private async open(board: AdventureBoard, fight: RunFight, current: RunCast): Promise<boolean> {
    const { run, battle } = board;
    const { draw } = this.fights;
    const before = board.cast.find(({ mark, fighter }) => mark === fight.who && battle.fighters.includes(fighter));
    const beats: Beat[] = before ? endTurn(battle, before.fighter, draw) : [];
    if (before) {
      for (const one of board.cast) {
        if (one === before || !battle.fighters.includes(one.fighter) || !actsByItself(one)) continue;
        beats.push(...takeLegendary(battle, one.fighter, draw));
      }
    }
    beats.push(...beginTurn(battle, current.fighter, draw));
    this.steps = 0;
    await this.show(board, { ...fight, who: current.mark, round: battle.round }, beats);
    const now = this.boards.read(run);
    if (now) this.fights.join(run, this.lookout.noticing(now));
    return true;
  }

  /**
   * Holds a fight in which nobody gets at anybody, as across a gap neither side can cross: left to
   * themselves they would stand there for ever.
   */
  private hold(run: DungeonRun): false {
    this.still = 0;
    this.adventure.pause(run, true);
    this.chat.sendSystemNotice(
      'adventure',
      encodeI18nMessage('feature.dungeonRun.said.still', { rounds: STILL_ROUNDS })
    );
    return false;
  }

  private async show(board: AdventureBoard, fight: RunFight, beats: readonly Beat[]): Promise<void> {
    if (beats.some((beat) => beat.is === 'hurt' && beat.amount > 0)) this.still = 0;
    const going = { ...fight, nth: fight.nth + 1, busy: true };
    GameObject.unwatched(() => GameObject.batch(() => keepBattle(board.run, board.battle, going)));
    await this.stage.show(board, beats);
    this.settle(board.run);
  }

  /** Says that what was done last has been shown, as is so of whatever a seat that has left was showing. */
  private settle(run: DungeonRun): void {
    const fight = readRunFight(run.fight);
    if (fight?.busy) GameObject.unwatched(() => (run.fight = JSON.stringify({ ...fight, busy: false })));
  }

  private press(): boolean {
    if (++this.presses > MOST_PRESSES) return false;
    this.turns.next({ trusted: true });
    return true;
  }
}

/** Whether no hand has anything to do for one of an adventure, being no part of the fight or acting by itself. */
function isSeenToByItself({ battle }: AdventureBoard, one: RunCast): boolean {
  return !battle.fighters.includes(one.fighter) || !isUp(one.fighter) || actsByItself(one);
}

/** The bands that are no part of the fight yet and are struck at by what a hand asks for, by their names. */
function bandsStruckAt({ battle, cast }: AdventureBoard, fighter: Fighter, order: HandOrder): string[] {
  const { key, targets = [], at, to = fighter.at } = order;
  const { fighters, about = [] } = battle;
  const all = { ...battle, fighters: [...fighters, ...about] };
  const taken = standingAt(fighter, to, () => takenBy(all, fighter, key, at ?? to));
  const struck = new Set([...targets, ...(taken?.caught ?? []).map(({ who }) => who)]);
  return [
    ...new Set(
      cast.flatMap(({ mark, band, fighter: one }) => (band && about.includes(one) && struck.has(mark) ? [band.id] : []))
    ),
  ];
}
