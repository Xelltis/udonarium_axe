import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureBreakingService } from '@axe/application/adventure/adventure-breaking.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureGearService } from '@axe/application/adventure/adventure-gear.service';
import { AdventureIceService } from '@axe/application/adventure/adventure-ice.service';
import { AdventureLampsService } from '@axe/application/adventure/adventure-lamps.service';
import { AdventureLockService } from '@axe/application/adventure/adventure-lock.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { AdventureLoosenedService } from '@axe/application/adventure/adventure-loosened.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { AdventureSeatService } from '@axe/application/adventure/adventure-seat.service';
import { AdventureSpellService } from '@axe/application/adventure/adventure-spell.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { asHandOrder } from '@axe/application/adventure/hand-order';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TurnOrderService } from '@axe/application/turn/turn-order.service';
import type { HandOrderEvent } from '@axe/core/event/domain-events';
import { Logger } from '@axe/core/logging/logger';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { inSlices, type Slow } from '@axe/core/util/slices';
import { waitZeroTimeout } from '@axe/core/util/zero-timeout';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { type AskedDoing, askGoingOn, isRunDeed, type RunAsk } from '@axe/domain/adventure/run-asks';
import { keepBattle, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunFight, type RunFight } from '@axe/domain/adventure/run-records';
import { answererOf, playedBy } from '@axe/domain/adventure/turn-hand';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { orderWithSecond, secondDue, secondOf } from '@axe/domain/rules5e/acting-twice';
import { type Answer, AskedNow, askingWith } from '@axe/domain/rules5e/asking';
import { type Beat, type Fighter, isUp, winnerOf } from '@axe/domain/rules5e/battle';
import { standingAt, takingLegendary, takingStep } from '@axe/domain/rules5e/choose';
import { traitOf } from '@axe/domain/rules5e/conditions';
import { doByHand, type HandOrder, takenIn } from '@axe/domain/rules5e/hand';
import { orderOf } from '@axe/domain/rules5e/initiative';
import { swapInitiative } from '@axe/domain/rules5e/initiative-swap';
import { settleTie, tiedOf } from '@axe/domain/rules5e/initiative-ties';
import { wentLed } from '@axe/domain/rules5e/mounted';
import { bodyOf } from '@axe/domain/rules5e/possessing';
import { type Draw, taped } from '@axe/domain/rules5e/rules-dice';
import { soundsIn } from '@axe/domain/rules5e/sounds';
import { hasTurnInStoppedTime, minglesWithTime, startTime } from '@axe/domain/rules5e/stopped-time';
import { beginTurn, endTurn, goOnInStoppedTime, passTurns, wearOff } from '@axe/domain/rules5e/turn-bounds';

/** How many things somebody does by itself in one turn at the most, so that no turn can go on for ever. */
export const MOST_STEPS = 40;
/** How many rounds go by with nobody hurt before a fight everybody sees to by themselves is held. */
export const STILL_ROUNDS = 10;
/** How many presses of the round it takes at the most to come to somebody's turn, past the ends of two rounds. */
const MOST_PRESSES = 8;
/** How often in a row what somebody does is worked out again as the room was not still meanwhile. */
const MOST_STIRRED = 3;

/** What a hand asks for to have a turn done with. */
export const HAND_END = 'end';
/** What a hand says it is that answers what somebody was asked in the middle of something. */
export const HAND_ANSWER = 'answer';

/** What was drawn and answered already in something that is worked out all over. */
type Gone = Pick<RunAsk, 'tape' | 'answers'>;
const NOTHING_YET: Gone = { tape: [], answers: [] };

/**
 * Plays the turns of a fight on the seat that runs the adventure: what happens as each begins and ends,
 * whatever those who act by themselves do in theirs, and the round pressed on as they are done. The turn
 * of one a hand plays is begun and left to it, and whatever the hand asks for is done here as well, so that
 * one seat alone writes what comes of anything. Once it is won, those who act by themselves see to one another (see
 * the deed `tend` of `AdventureSpellService`).
 *
 * Everything is worked out anew from the table before each thing done, so a piece moved or healed by hand
 * meanwhile is taken as it stands, and another seat may take over between any two.
 *
 * Where the books leave it to somebody a hand plays what they do in the middle of something, they are asked, and
 * nothing comes of it until they have answered: it is worked out all over then, from the same draws (see `playOut`).
 * Their answers to what they are asked outside a turn are taken here as well (see `AdventureDeedsService`).
 */
@Injectable({ providedIn: 'root' })
export class AdventureTurnService {
  private readonly adventure = inject(AdventureRunService);
  private readonly boards = inject(AdventureBoardService);
  private readonly deeds = inject(AdventureDeedsService);
  private readonly gears = inject(AdventureGearService);
  private readonly breaking = inject(AdventureBreakingService);
  private readonly lamps = inject(AdventureLampsService);
  private readonly ice = inject(AdventureIceService);
  private readonly locks = inject(AdventureLockService);
  private readonly loosened = inject(AdventureLoosenedService);
  private readonly fights = inject(AdventureFightService);
  private readonly lookout = inject(AdventureLookoutService);
  private readonly seat = inject(AdventureSeatService);
  private readonly spells = inject(AdventureSpellService);
  private readonly stage = inject(AdventureStageService);
  private readonly turns = inject(TurnOrderService);
  private readonly chat = inject(ChatMessageService);
  private readonly store = inject(ObjectStore);

  private isPlaying = false;
  /** What a hand asked for last while the fight was being played on, to be seen to next. */
  private next: (() => Promise<void>) | null = null;
  /** How many things the one whose turn it is has done by itself. */
  private steps = 0;
  /** How often the round was pressed since it last came to somebody of the fight; past the most, it is left to a hand. */
  private presses = 0;
  /** How many rounds have begun since anybody of the fight was last hurt. */
  private still = 0;
  /** How often in a row somebody was moved or healed by hand while something was worked out. */
  private stirred = 0;

  /** Plays the fight of an adventure on until it is over, stopped, or somebody's whose turn is played by hand. */
  play(run: DungeonRun): Promise<void> {
    return this.playing(() => this.playOn(run));
  }

  /**
   * Does what a seat's hand asks of whoever's turn it is, or goes on with what somebody was asked in the middle of as
   * they answer, and plays the fight on from there. What was asked before the last thing was done, or of somebody that
   * seat may not play, comes to nothing, and so does what is asked while something done is being shown. What comes in
   * while the fight is played on and nothing is shown any more is seen to right after that.
   */
  async obey(run: DungeonRun, order: Omit<HandOrderEvent, 'run'>, seat: PeerCursor): Promise<void> {
    const carry = async (): Promise<void> => {
      if (await this.carryOut(run, order, seat)) await this.playOn(run);
    };
    if (!this.isPlaying) await this.playing(carry);
    else if (!readRunFight(run.fight)?.busy) this.next = carry;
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
    const next = this.next;
    this.next = null;
    if (next) await this.playing(next);
  }

  /** Whether this seat may play an adventure's fight on now: its rounds are, or somebody may change places before them. */
  private mayGoOn(run: DungeonRun): boolean {
    if (DungeonRun.current() !== run || run.isPaused || !this.seat.runs()) return false;
    return this.turns.phase !== 'idle' || readRunFight(run.fight)?.swaps !== undefined;
  }

  /** Does what a hand asks for, and answers whether anything came of it. */
  private async carryOut(
    run: DungeonRun,
    { who, nth, answer, ...asked }: Omit<HandOrderEvent, 'run'>,
    seat: PeerCursor
  ): Promise<boolean> {
    const order = asHandOrder(asked);
    const ask = askGoingOn(run);
    if (ask && isRunDeed(ask.doing)) return ask.nth === nth && this.goOnWith(run, ask, answer && { who, answer, seat });
    const fight = readRunFight(run.fight);
    const board = this.mayGoOn(run) && fight && this.boards.read(run);
    if (!board || fight.nth !== nth || fight.busy || isToBegin(fight)) return false;
    if (order.key === HAND_ANSWER) {
      const isAnswer = ask && answer && isAnswerTo(ask, { who, answer }) && this.mayAnswer(board, who, seat);
      if (!isAnswer || isRunDeed(ask.doing)) return false;
      return this.playOut(run, ask.doing, { tape: ask.tape, answers: [...ask.answers, answer] });
    }
    const current = board.cast.find(({ piece }) => piece.identifier === this.turns.currentIdentifier);
    if (fight.who !== who || current?.mark !== who || !playedBy(board.cast, current)) return false;
    if (!this.adventure.mayPlay(current.piece, seat)) return false;
    if (order.key === HAND_END) return this.press();
    if (ask) return false;
    const struckAt = current.band ? [] : bandsStruckAt(board, current.fighter, order);
    if (struckAt.length > 0) this.fights.join(run, struckAt, { struckAt: true });
    const doing: AskedDoing = { is: 'order', who, order };
    return !this.deeds.waits(run, doing) && this.playOut(run, doing);
  }

  /**
   * Goes on with a deed somebody was asked in the middle of, as they answer, or by itself where nobody is there to answer
   * for them any more, and with what somebody was to do in their turn after it. Answers whether anything came of it.
   */
  private async goOnWith(run: DungeonRun, ask: RunAsk, given?: AnswerGiven): Promise<boolean> {
    const isIdle = DungeonRun.current() !== run || run.isPaused || !this.seat.runs();
    const board = isIdle ? null : this.boards.read(run);
    if (!board) return false;
    const { who } = ask.asked;
    if (
      given ? !isAnswerTo(ask, given) || !this.mayAnswer(board, who, given.seat) : this.deeds.isAskable(board.cast, who)
    )
      return false;
    const after = this.deeds.goOn(run, ask, given?.answer);
    if (after) await this.playOut(run, after);
    return true;
  }

  /** Whether a seat may answer for one of those on a board: whoever plays the one who answers for it. */
  private mayAnswer({ cast }: AdventureBoard, who: string, seat: PeerCursor): boolean {
    const one = cast.find(({ mark }) => mark === who);
    return one !== undefined && this.adventure.mayPlay(answererOf(cast, one).piece, seat);
  }

  /**
   * Works out one thing done in a fight as everything stands now and shows what came of it, and answers whether
   * there may be more to do. Where somebody has to be asked first, nothing comes of it yet: what they are asked is
   * written on the adventure for their seat to see, with the draws it took so far, and the same is worked out all over
   * from those as they answer.
   *
   * What somebody does by itself may take long to work out, which is done a little at a time. Whatever was moved or
   * healed by hand meanwhile counts: what was worked out before that comes to nothing, and is worked out again.
   */
  private async playOut(run: DungeonRun, doing: AskedDoing, gone: Gone = NOTHING_YET): Promise<boolean> {
    const fight = readRunFight(run.fight);
    const board = fight && this.boards.read(run);
    const current = board?.cast.find(({ mark }) => mark === doing.who);
    if (!fight || !board || !current) return false;
    const tape = taped(this.fights.draw, gone.tape);
    board.battle.asking = askingWith(({ id }) => !this.deeds.isAskable(board.cast, id), gone.answers);
    const stood = standingOf(board);
    let done: { readonly fight: RunFight; readonly beats: readonly Beat[] } | null;
    try {
      const { value, isBroken } = await inSlices(this.workOut(board, fight, current, doing, tape.draw));
      if (isBroken && !this.stands(run, fight, stood)) return this.mayGoOn(run);
      done = value;
    } catch (error) {
      if (!(error instanceof AskedNow)) throw error;
      if (!this.stands(run, fight, stood)) return this.mayGoOn(run);
      const ask: RunAsk = { asked: error.asked, answers: error.answers, doing, nth: fight.nth, tape: tape.drawn };
      GameObject.unwatched(() => (run.asks = JSON.stringify(ask)));
      return false;
    }
    if (!done) {
      GameObject.unwatched(() => (run.asks = ''));
      return doing.is === 'step' && this.press();
    }
    if (doing.is === 'open') this.steps = 0;
    if (doing.is === 'step') this.steps++;
    const isLedAnew = done.beats.some((beat) => (beat.is === 'mounts' || beat.is === 'reins') && beat.leads);
    if (doing.is === 'swap' || doing.is === 'tie' || isLedAnew) {
      const inIt = board.cast.filter(({ fighter }) => board.battle.fighters.includes(fighter));
      GameObject.unwatched(() => this.fights.writeInitiative(inIt));
    }
    await this.show(board, done.fight, done.beats);
    const now = doing.is === 'open' ? this.boards.read(run) : null;
    if (now) this.fights.join(run, this.lookout.noticing(now));
    return true;
  }

  /**
   * Whether everybody in a fight stands as they did as something began to be worked out. Where the room is never still
   * long enough for that, what was worked out last is taken as it is.
   */
  private stands(run: DungeonRun, fight: RunFight, stood: string): boolean {
    const now = this.mayGoOn(run) ? this.boards.read(run) : null;
    if (!now || readRunFight(run.fight)?.nth !== fight.nth) return false;
    const isStill = standingOf(now) === stood || this.stirred >= MOST_STIRRED;
    this.stirred = isStill ? 0 : this.stirred + 1;
    return isStill;
  }

  /** What comes of one thing done in a fight, and how far that brings it; nothing where there is nothing to do. */
  private *workOut(
    board: AdventureBoard,
    fight: RunFight,
    current: RunCast,
    doing: AskedDoing,
    draw: Draw
  ): Slow<{ readonly fight: RunFight; readonly beats: readonly Beat[] } | null> {
    const { battle } = board;
    if (doing.is === 'swap') {
      const beats = swapInitiative(battle, current.fighter);
      const swaps = fight.swaps?.filter((mark) => mark !== current.mark) ?? [];
      return { fight: { ...fight, order: orderOf(battle).map(({ id }) => id), swaps }, beats };
    }
    if (doing.is === 'tie') {
      const beats = settleTie(battle);
      return { fight: { ...fight, order: orderOf(battle).map(({ id }) => id) }, beats };
    }
    if (doing.is === 'open') {
      const beats = yield* passedOn(board, fight, current, draw);
      const { second, ...going } = fight;
      const on = second === 'due' ? { second: 'on' as const } : {};
      return { fight: { ...going, ...on, who: current.mark, round: battle.round }, beats };
    }
    if (doing.is === 'step' && !current.band) battle.rouses = this.lookout.wouldRouse(board);
    const beats =
      doing.is === 'order'
        ? doByHand(battle, current.fighter, doing.order, draw)
        : yield* takingStep(battle, current.fighter, draw);
    const { order = fight.order } = battle;
    return (
      beats && { fight: { ...fight, order }, beats: [...beats, ...minglesWithTime(battle, current.fighter, beats)] }
    );
  }

  /** Does the next thing there is to do, and answers whether there may be more. */
  private async goOn(run: DungeonRun): Promise<boolean> {
    if (this.turns.phase === 'idle') this.presses = 0;
    const asked = askGoingOn(run);
    if (asked && isRunDeed(asked.doing)) return this.goOnWith(run, asked);
    if (!this.mayGoOn(run)) return false;
    if (readRunFight(run.fight)?.busy) {
      this.breaking.settle(run);
      this.settle(run);
    }
    const fight = readRunFight(run.fight);
    const board = fight && this.boards.read(run);
    if (!fight || !board) return false;

    for (const one of board.cast) if ((one.band || one.ally) && one.fighter.dead) this.stage.fall(board, one);
    const winner = winnerOf(board.battle);
    if (winner) {
      this.fights.finish(run, winner);
      this.deeds.do(run, { is: 'broken' });
      this.deeds.do(run, { is: 'tend' });
      return false;
    }
    if (this.turns.phase === 'idle') return this.arrange(run, board, fight);
    if (this.turns.phase !== 'acting' || !this.turns.currentIdentifier) return this.press();

    const current = board.cast.find(({ piece }) => piece.identifier === this.turns.currentIdentifier);
    if (!current || !board.battle.fighters.includes(current.fighter)) {
      const piece = this.store.get(this.turns.currentIdentifier);
      const isOfIt = piece instanceof GameCharacter && fight.order.includes(piece.sceneKey);
      return (current !== undefined || isOfIt || !piece) && this.press();
    }
    this.presses = 0;
    if (asked && isTurnOf(asked, current.mark)) return this.askAgain(run, board, asked);
    if (current.fighter.dead || (fight.who !== current.mark && wentLed(board.battle, current.fighter)))
      return this.press();
    if (isToBegin(fight) || fight.who !== current.mark || fight.round !== board.battle.round) {
      if (fight.round !== board.battle.round) this.still = fight.who === '' ? 0 : this.still + 1;
      if (this.still >= STILL_ROUNDS && board.cast.every((one) => isSeenToByItself(board, one))) return this.hold(run);
      return this.playOut(run, { is: 'open', who: current.mark });
    }

    if (!isUp(current.fighter) && !bodyOf(board.battle, current.fighter)) return this.press();
    if (playedBy(board.cast, current)) return false;
    return this.steps < MOST_STEPS ? this.playOut(run, { is: 'step', who: current.mark }) : this.press();
  }

  /** Goes on with what somebody was asked in the middle of, where nobody is there to answer for them any more. */
  private async askAgain(run: DungeonRun, board: AdventureBoard, ask: TurnAsk): Promise<boolean> {
    return !this.deeds.isAskable(board.cast, ask.asked.who) && this.playOut(run, ask.doing, ask);
  }

  /**
   * Has the next who may change places in the order do so, and then those who rolled the same say who of them acts first,
   * or gives the first turn once there are none left.
   */
  private async arrange(run: DungeonRun, board: AdventureBoard, { swaps }: RunFight): Promise<boolean> {
    const who = swaps?.find((one) => board.cast.some(({ mark }) => mark === one));
    const [tied] = who === undefined ? tiedOf(board.battle) : [];
    const doing: AskedDoing | null =
      who !== undefined ? { is: 'swap', who } : tied ? { is: 'tie', who: tied.id } : null;
    if (!doing) {
      this.fights.startRounds();
      return true;
    }
    const ask = askGoingOn(run);
    const isAsked = ask !== null && ask.doing.is === doing.is && isTurnOf(ask, doing.who);
    return isAsked ? this.askAgain(run, board, ask) : this.playOut(run, doing);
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
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        this.lamps.settle(board);
        this.ice.settle(board);
        keepBattle(board.run, board.battle, going);
        this.gears.settle(board);
        this.locks.keep(board);
        board.run.asks = '';
      })
    );
    await this.stage.show(board, beats);
    this.breaking.settle(board.run, board.battle.turn);
    this.loosened.settle(board.run, beats);
    this.settle(board.run);
    this.fights.hear(board.run, soundsIn(beats));
  }

  /** Says that what was done last has been shown, as is so of whatever a seat that has left was showing. */
  private settle(run: DungeonRun): void {
    const fight = readRunFight(run.fight);
    if (fight?.busy) GameObject.unwatched(() => (run.fight = JSON.stringify({ ...fight, busy: false })));
  }

  /**
   * Presses the round on, or gives a turn once more to one that has another while time stands still for everybody else,
   * or whose second of the first round comes before that.
   */
  private press(): boolean {
    if (++this.presses > MOST_PRESSES) return false;
    if (!this.giveStopped() && !this.giveSecond()) this.turns.next({ trusted: true });
    return true;
  }

  /** Gives another turn right away to whoever's turn it is, where time stands still for everybody else. */
  private giveStopped(): boolean {
    const run = DungeonRun.current();
    const fight = run && readRunFight(run.fight);
    if (!run || !fight || this.turns.phase !== 'acting') return false;
    const one = this.boards.read(run)?.cast.find(({ mark }) => mark === fight.who);
    if (one?.piece.identifier !== this.turns.currentIdentifier || !hasTurnInStoppedTime(one.fighter)) return false;
    GameObject.unwatched(() => (run.fight = JSON.stringify({ ...fight, second: 'still' } satisfies RunFight)));
    return true;
  }

  /** Gives the turn once more to whoever has a second one coming ahead of the next in the round, if anybody. */
  private giveSecond(): boolean {
    const run = DungeonRun.current();
    const fight = run && readRunFight(run.fight);
    if (!run || !fight?.again?.length || this.turns.phase !== 'acting') return false;
    const board = this.boards.read(run);
    const next = this.turns.peekNextIdentifier();
    const after = board?.cast.find(({ piece }) => piece.identifier === next);
    if (!board || (next && !after)) return false;
    const due = secondDue(board.battle, fight.again, after?.fighter);
    const one = board.cast.find(({ mark }) => mark === due);
    if (!one) return false;
    const again = fight.again.filter((mark) => mark !== due);
    GameObject.unwatched(() => (run.fight = JSON.stringify({ ...fight, again, second: 'due' } satisfies RunFight)));
    this.turns.takeAgain(one.piece.identifier, { trusted: true });
    return true;
  }
}

/** Somebody asked something in the middle of a turn of the fight. */
type TurnAsk = RunAsk & { readonly doing: AskedDoing };

/** What was answered to an ask, for whom, and by the seat of whom. */
interface AnswerGiven {
  readonly who: string;
  readonly answer: Answer;
  readonly seat: PeerCursor;
}

/** How those of a fight stand, as far as a hand may change it: where, and how whole. */
function standingOf({ battle }: AdventureBoard): string {
  const told = battle.fighters.map(({ id, at, up, hp, maxHp, tempHp, dead, gone, effects }) => {
    return [id, at, up, hp, maxHp, tempHp, dead, gone, effects.length];
  });
  return JSON.stringify(told);
}

/** Whether an answer is to what is being asked, and by whoever that is asked of. */
function isAnswerTo({ asked }: RunAsk, { who, answer }: Pick<AnswerGiven, 'who' | 'answer'>): boolean {
  return asked.who === who && asked.key === answer.key;
}

/** Whether somebody is asked in the middle of the turn of one of a fight. */
function isTurnOf(ask: RunAsk, who: string): ask is TurnAsk {
  return !isRunDeed(ask.doing) && ask.doing.who === who;
}

/** Whether another turn of somebody who has had one already is to begin yet. */
function isToBegin({ second }: RunFight): boolean {
  return second === 'due' || second === 'still';
}

/**
 * Ends the turn played last and begins the one the round is at, with what those of legend do between the two; and says
 * by what somebody has a turn that is its second of the round. Nobody else does anything between two turns somebody
 * takes while time stands still for them.
 */
function* passedOn({ battle, cast }: AdventureBoard, fight: RunFight, current: RunCast, draw: Draw): Slow<Beat[]> {
  if (fight.second === 'still') return goOnInStoppedTime(battle, current.fighter, draw);
  const before = cast.find(({ mark, fighter }) => mark === fight.who && battle.fighters.includes(fighter));
  const beats: Beat[] = before ? endTurn(battle, before.fighter, draw) : wearOff(battle, fight.who, draw);
  beats.push(...startTime(battle));
  if (before) {
    for (const one of cast) {
      if (one === before || !battle.fighters.includes(one.fighter)) continue;
      beats.push(...(yield* takingLegendary(battle, one.fighter, draw)));
    }
  }
  const { who, second } = fight;
  const isSecond = second === 'due';
  const [after, till] = [second === 'on' ? secondOf(who) : who, isSecond ? secondOf(current.mark) : current.mark];
  const order = second ? orderWithSecond(battle, isSecond ? current.mark : who) : undefined;
  const by = isSecond ? traitOf(current.fighter, 'actsTwice')?.name : undefined;
  if (by) beats.push({ is: 'use', who: current.mark, name: by, as: 'trait', targets: [] });
  return [...beats, ...passTurns(battle, after, till, draw, order), ...beginTurn(battle, current.fighter, draw)];
}

/** Whether no hand has anything to do for one of an adventure, being no part of the fight or acting by itself. */
function isSeenToByItself({ battle, cast }: AdventureBoard, one: RunCast): boolean {
  return !battle.fighters.includes(one.fighter) || !isUp(one.fighter) || !playedBy(cast, one);
}

/** The bands that are no part of the fight yet and are struck at by what a hand asks for, by their names. */
function bandsStruckAt({ battle, cast }: AdventureBoard, fighter: Fighter, order: HandOrder): string[] {
  const { targets = [], at, to = fighter.at } = order;
  const { fighters, about = [] } = battle;
  const all = { ...battle, fighters: [...fighters, ...about] };
  const taken = standingAt(all, fighter, to, () => takenIn(all, fighter, order, at ?? to));
  const struck = new Set([...targets, ...taken]);
  return [
    ...new Set(
      cast.flatMap(({ mark, band, fighter: one }) => (band && about.includes(one) && struck.has(mark) ? [band.id] : []))
    ),
  ];
}
