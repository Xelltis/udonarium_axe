import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureBreakingService } from '@axe/application/adventure/adventure-breaking.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureGearService } from '@axe/application/adventure/adventure-gear.service';
import { AdventureIceService } from '@axe/application/adventure/adventure-ice.service';
import { AdventureLampsService } from '@axe/application/adventure/adventure-lamps.service';
import { AdventureLoosenedService } from '@axe/application/adventure/adventure-loosened.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { AdventureWallsService } from '@axe/application/adventure/adventure-walls.service';
import { AdventureWorksService } from '@axe/application/adventure/adventure-works.service';
import { GameObject } from '@axe/core/sync/game-object';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import {
  keepCarried,
  keepFighters,
  keepSnares,
  keepStanding,
  keepWorn,
  type RunCast,
} from '@axe/domain/adventure/run-board';
import { readRunFight } from '@axe/domain/adventure/run-records';
import { keepCarcasses } from '@axe/domain/adventure/run-remains';
import { actsByItself } from '@axe/domain/adventure/turn-hand';
import type { Battle, Beat, Fighter } from '@axe/domain/rules5e/battle';
import { doAside, mayDoAside, minutesAside, secondsAside } from '@axe/domain/rules5e/casting-aside';
import type { HandOrder } from '@axe/domain/rules5e/hand';
import { rollDice } from '@axe/domain/rules5e/rules-dice';
import { soundsIn } from '@axe/domain/rules5e/sounds';
import { tendingOf } from '@axe/domain/rules5e/tending-aside';

const MINUTE_S = 60;

/** How many things one who acts by itself does of its own accord after a fight at the most. */
const MOST_TENDED = 20;

/**
 * What the party casts, ends and does by what it knows while no fight is on, each taking the time it takes, a ritual
 * ten minutes more. Whoever of the foes that comes to harm by it comes at the party.
 *
 * Asked of the seat that runs the adventure alone.
 */
@Injectable({ providedIn: 'root' })
export class AdventureSpellService {
  private readonly boards = inject(AdventureBoardService);
  private readonly breaking = inject(AdventureBreakingService);
  private readonly clock = inject(AdventureClockService);
  private readonly deeds = inject(AdventureDeedsService);
  private readonly fights = inject(AdventureFightService);
  private readonly loosened = inject(AdventureLoosenedService);
  private readonly stage = inject(AdventureStageService);
  private readonly walls = inject(AdventureWallsService);
  private readonly gears = inject(AdventureGearService);
  private readonly lamps = inject(AdventureLampsService);
  private readonly ice = inject(AdventureIceService);
  private readonly works = inject(AdventureWorksService);

  constructor() {
    this.deeds.handle('cast', (run, { who, order }) => {
      const board = this.boards.read(run);
      const beats = board && this.carryOut(board, who, order);
      if (beats) this.settle(board, beats);
    });
    this.deeds.handle('tend', (run, { times, beats, next }) => this.settleTending(run, times, beats, next));
  }

  /**
   * Has one of those on the floor do something of its own, where it can as things stand: the time that takes goes by
   * first, and what comes of it is written down and shown. Answers whether there was anything to be done.
   */
  cast({ run, battle }: AdventureBoard, { mark, fighter }: RunCast, order: HandOrder): boolean {
    if (!mayDoAside(battle, fighter, order)) return false;
    this.clock.goBy(run, this.secondsFor(battle, fighter, order.key));
    this.deeds.do(run, { is: 'cast', who: mark, order });
    return true;
  }

  /** The seconds something done of one’s own takes, rolled for where the rules have them be. */
  private secondsFor(battle: Battle, fighter: Fighter, key: string): number {
    const minutes = minutesAside(battle, fighter, key);
    return minutes ? rollDice(minutes, this.fights.draw).total * MINUTE_S : secondsAside(battle, fighter, key);
  }

  /**
   * Has those of the party who act by themselves see to one another once a fight is won, each as they would of their
   * own accord (see `tendingOf`), one after another till nobody would do anything more, and shows all of it at once.
   */
  private settleTending(
    run: DungeonRun,
    times: Readonly<Record<string, number>> = {},
    done: readonly Beat[] = [],
    next?: { readonly who: string; readonly order: HandOrder }
  ): void {
    const board = readRunFight(run.fight) ? null : this.boards.read(run);
    if (!board) return;
    if (next) {
      const beats = this.carryOut(board, next.who, next.order) ?? [];
      if (beats.length > 0) {
        this.write(board);
        this.stage.dress(board);
      }
      const been = (times[next.who] ?? 0) + 1;
      this.deeds.do(run, { is: 'tend', times: { ...times, [next.who]: been }, beats: [...done, ...beats] });
      return;
    }
    for (const { band, mark, piece, fighter } of board.cast) {
      if (band || !actsByItself({ band, piece }) || (times[mark] ?? 0) >= MOST_TENDED) continue;
      const order = tendingOf(board.battle, fighter);
      if (!order || !mayDoAside(board.battle, fighter, order)) continue;
      this.clock.goBy(run, this.secondsFor(board.battle, fighter, order.key));
      this.deeds.do(run, { is: 'tend', times, beats: done, next: { who: mark, order } });
      return;
    }
    if (done.length > 0) this.settle(board, done);
  }

  /** What comes of one of those on the floor doing something of its own; null where it cannot any more. */
  private carryOut(board: AdventureBoard, who: string, order: HandOrder): readonly Beat[] | null {
    const one = board.cast.find(({ mark }) => mark === who);
    if (!one || !mayDoAside(board.battle, one.fighter, order)) return null;
    const beats = doAside(board.battle, one.fighter, order, this.fights.draw) ?? [];
    this.works.settle(board, one, beats);
    return beats;
  }

  /**
   * Writes and shows what came of something done, and has whoever of the foes came to harm by it come at the party.
   */
  settle(board: AdventureBoard, beats: readonly Beat[]): void {
    const { run } = board;
    this.write(board);
    if (beats.length > 0) this.stage.showAtOnce(board, beats);
    this.breaking.settle(run);
    const met = [...new Set(bandsMet(board, beats))];
    this.loosened.settle(run, beats);
    if (met.length > 0) this.fights.harmed(run, met);
    this.fights.hear(run, soundsIn(beats));
  }

  /** Writes down how everybody stands, what spells have left, what the party carries and how the traps are. */
  private write(board: AdventureBoard): void {
    const { run, battle } = board;
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        keepFighters(run, battle.fighters);
        this.walls.settle(board);
        keepStanding(run, battle.standing);
        this.lamps.settle(board);
        this.ice.settle(board);
        keepCarried(run, battle);
        this.gears.settle(board);
        if (battle.snares) keepSnares(run, battle.snares);
        keepWorn(run, battle.worn);
        keepCarcasses(run, battle.carcasses);
      })
    );
  }
}

/** What happening to somebody tells them that somebody means them harm. */
const MET_BY: readonly Beat['is'][] = ['hurt', 'save', 'condition'];

/**
 * The bands of which somebody was hurt, had to save against something, was laid under a condition, or has a body again
 * that the soul of another was in.
 */
function bandsMet({ cast }: AdventureBoard, beats: readonly Beat[]): string[] {
  const isMet = (beat: Beat): boolean => MET_BY.includes(beat.is) || (beat.is === 'soul' && beat.does === 'back');
  const met = new Set(beats.flatMap((beat) => (isMet(beat) ? [beat.who] : [])));
  return cast.flatMap(({ band, mark }) => (band && met.has(mark) ? [band.id] : []));
}
