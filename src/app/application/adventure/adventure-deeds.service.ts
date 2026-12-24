import { inject, Injectable } from '@angular/core';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { GameObject } from '@axe/core/sync/game-object';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import {
  type AskedDoing,
  askGoingOn,
  isRunDeed,
  nthOf,
  type RunAsk,
  type RunDeed,
} from '@axe/domain/adventure/run-asks';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { answererOf, playedBy } from '@axe/domain/adventure/turn-hand';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { type Answer, AskedNow, type Asking, askingWith } from '@axe/domain/rules5e/asking';
import { type Draw, type SharedTape, tapeOf } from '@axe/domain/rules5e/rules-dice';

type DeedOf<Is extends RunDeed['is']> = Extract<RunDeed, { is: Is }>;
type Doing = AskedDoing | RunDeed;

/** What it took to get as far as somebody was asked: the draws so far, and what was answered before. */
type Gone = Pick<RunAsk, 'tape' | 'answers'>;

/** A deed that is being done. */
interface Going {
  readonly tape: SharedTape;
  readonly asking: Asking;
  /** Those on the floor, as the board was read last. */
  cast: readonly RunCast[];
  /** Whether everybody settles everything for itself in it as things stand (see {@link AdventureDeedsService.unasked}). */
  isUnasked: boolean;
  /** What is to be done after it, before anything that was to come already. */
  readonly next: RunDeed[];
}

const NOTHING_YET: Gone = { tape: [], answers: [] };

/**
 * What is done in an adventure outside the turns of a fight, one deed after another: a fight that begins, a trap that
 * goes off, a lock that is picked, time going by. Where the books leave it to somebody a hand plays what they do in the
 * middle of one, they are asked, and nothing comes of it until they have answered: it is worked out all over then, from
 * the same draws, and what was to be done after it is done.
 *
 * For that a deed is begun from nothing but what is told of it (see `RunDeed`), and **writes nothing before the last
 * thing somebody may be asked in it**: it works everything out on the board it reads, and writes it down once that is
 * done. What follows from it is a deed of its own, handed on with {@link do}.
 *
 * Asked of the seat that runs the adventure alone.
 */
@Injectable({ providedIn: 'root' })
export class AdventureDeedsService {
  private readonly adventure = inject(AdventureRunService);

  private readonly ways = new Map<RunDeed['is'], (run: DungeonRun, deed: RunDeed) => void>();
  private going: Going | null = null;

  /** Has one kind of deed done one way from now on. */
  handle<Is extends RunDeed['is']>(is: Is, way: (run: DungeonRun, deed: DeedOf<Is>) => void): void {
    this.ways.set(is, way as (run: DungeonRun, deed: RunDeed) => void);
  }

  /**
   * Does something: at once where nothing else is being done, once what is being done is over otherwise, and once
   * somebody has answered where they are asked something.
   */
  do(run: DungeonRun, deed: RunDeed): void {
    if (this.going) this.going.next.push(deed);
    else if (!this.waits(run, deed)) this.goThrough(run, [deed]);
  }

  /**
   * Has something done once what somebody is asked in the middle of is over, and answers whether anybody is asked
   * anything in the middle of a deed.
   */
  waits(run: DungeonRun, doing: Doing): boolean {
    const ask = askGoingOn(run);
    if (!ask || !isRunDeed(ask.doing)) return false;
    this.write(run, { ...ask, then: [...(ask.then ?? []), doing] });
    return true;
  }

  /** Whether somebody is being asked something, for nothing else to be done till they have answered. */
  isAsked(run: DungeonRun): boolean {
    return askGoingOn(run) !== null;
  }

  /**
   * Goes on with the deed somebody was asked in the middle of as they answer, or by itself where nobody is there to.
   * Answers what is to be done in the turn of somebody after it, which is not for here to do; null for nothing.
   */
  goOn(run: DungeonRun, { doing, then = [], tape, answers }: RunAsk, answer?: Answer): AskedDoing | null {
    GameObject.unwatched(() => (run.asks = ''));
    return this.goThrough(run, [doing, ...then], { tape, answers: answer ? [...answers, answer] : answers });
  }

  /**
   * Whether somebody is there to be asked what one of those on a floor does, and it does not settle that for itself: it
   * takes its turns by hand, its will is its own, and a seat of the room may play it; or whoever answers for it does so
   * (see `answererOf`).
   */
  isAskable(cast: readonly RunCast[], who: string): boolean {
    const one = cast.find(({ mark }) => mark === who);
    const by = one && answererOf(cast, one);
    if (!by || !playedBy(cast, by)) return false;
    return PeerCursor.linkedCursors().some((seat) => this.adventure.mayPlay(by.piece, seat));
  }

  /** Who is asked on the board of the deed being done, those on the floor being who they are; nobody with none. */
  askedOn(cast: readonly RunCast[]): Asking | undefined {
    if (!this.going || this.going.isUnasked) return undefined;
    this.going.cast = cast;
    return this.going.asking;
  }

  /** Draws from a hand, kept for the deed being done to be worked out all over from. */
  drawing(draw: Draw): Draw {
    return this.going ? this.going.tape.through(draw) : draw;
  }

  /** Has something worked out with everybody settling everything for itself, nobody being asked. */
  unasked(work: () => void): void {
    const { going } = this;
    const was = going?.isUnasked ?? false;
    if (going) going.isUnasked = true;
    try {
      work();
    } finally {
      if (going) going.isUnasked = was;
    }
  }

  /**
   * Does one thing after another, what each of them leads to before the rest, till somebody has to be asked, the
   * adventure is lost, or what is next is for somebody's turn, which it answers.
   */
  private goThrough(run: DungeonRun, doings: readonly Doing[], from: Gone = NOTHING_YET): AskedDoing | null {
    let [doing, ...rest] = doings;
    let gone = from;
    while (doing && !run.isLost) {
      if (!isRunDeed(doing)) return doing;
      const next = this.goInto(run, doing, rest, gone);
      if (!next) return null;
      [doing, ...rest] = [...next, ...rest];
      gone = NOTHING_YET;
    }
    return null;
  }

  /** Does one deed, and answers what it leads to; null where somebody has to be asked first, what that is written down. */
  private goInto(run: DungeonRun, deed: RunDeed, then: readonly Doing[], gone: Gone): readonly RunDeed[] | null {
    const tape = tapeOf(gone.tape);
    const byItself: Asking['byItself'] = ({ id }) => !this.isAskable(going.cast, id);
    const going: Going = { tape, asking: askingWith(byItself, gone.answers), cast: [], isUnasked: false, next: [] };
    this.going = going;
    try {
      this.ways.get(deed.is)?.(run, deed);
      return going.next;
    } catch (error) {
      if (!(error instanceof AskedNow)) throw error;
      const { asked, answers } = error;
      this.write(run, { asked, doing: deed, then, nth: nthOf(run.fight), tape: tape.drawn, answers });
      return null;
    } finally {
      this.going = null;
    }
  }

  private write(run: DungeonRun, { then = [], ...ask }: RunAsk): void {
    GameObject.unwatched(() => (run.asks = JSON.stringify({ ...ask, ...(then.length > 0 ? { then } : {}) })));
  }
}
