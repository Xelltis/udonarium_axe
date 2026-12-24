import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureMarchService } from '@axe/application/adventure/adventure-march.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { DoorService } from '@axe/application/tabletop/door.service';
import { MOVE_STEP_MS, PieceStepService } from '@axe/application/tabletop/piece-step.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import {
  makesOut,
  NOTICED_FEET,
  NOTICED_IN_FIGHT_FEET,
  stepsUnseen,
  type Watcher,
} from '@axe/domain/adventure/lookout';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { readRunFight, readRunOptions } from '@axe/domain/adventure/run-records';
import { stepsIntoFilth, stepsToKnownSnare, stepsToSnare } from '@axe/domain/adventure/run-snares';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { type Fighter, isHere, isUnbeaten, isUp } from '@axe/domain/rules5e/battle';
import {
  footprintOf,
  GROUND,
  groundIs,
  isEthereal,
  type Reach,
  reachOf,
  wayTo,
} from '@axe/domain/rules5e/battle-ground';
import { cryingOf, hearsCry } from '@axe/domain/rules5e/cries';
import { strollerOf } from '@axe/domain/rules5e/gait';
import { isInJar } from '@axe/domain/rules5e/magic-jar';
import { shutBySnares } from '@axe/domain/rules5e/snares';
import { cellsOfFilth, FILTH_DREAD } from '@axe/domain/rules5e/trodden-ground';
import { holdOn } from '@axe/domain/rules5e/uses';

/** One a hand has carried, with the cell it was taken up from. */
export interface Carried extends RunCast {
  readonly from: number;
}

/**
 * What ends a walk short of where it was meant to end: being held fast, a trap, a shut door, the end of the
 * floor that has been seen, a foe making the walker out, somebody standing where it would stop, or there
 * being no way there at all.
 */
export type WalkStop = 'held' | 'snare' | 'filth' | 'door' | 'unseen' | 'noticed' | 'crowded' | 'noWay';

/** How a walk along a way goes: how many of its steps are taken, and what ends it short of its end. */
export interface WalkPlan {
  readonly way: readonly number[];
  readonly steps: number;
  /** What ends it short of its end; null for a walk that goes all the way. */
  readonly stop: WalkStop | null;
  /** The cell of the shut door it stops at and opens, or null. */
  readonly door: number | null;
  /** Whether a foe makes the walker out on the way, for a fight to begin. */
  readonly isNoticed: boolean;
}

/**
 * The party going about a floor while no fight is on: a piece put down or walked along a way goes as far
 * as it could walk, by what has been seen of the floor, and stops where a foe first makes it out, or at
 * a shut door, which it opens.
 *
 * The seat that moves a piece sees to this itself, so that the piece never stands where it could not
 * have come; whether a foe has made anybody out is then for the seat that runs the adventure to say.
 */
@Injectable({ providedIn: 'root' })
export class AdventureLookoutService {
  private readonly boards = inject(AdventureBoardService);
  private readonly march = inject(AdventureMarchService);
  private readonly vision = inject(VisionService);
  private readonly doors = inject(DoorService);
  private readonly steps = inject(PieceStepService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  /**
   * Puts those of the party a hand has just put down, each told with the cell it was taken up from, where
   * their walk there would have ended. The rest of the party goes along with the first of them.
   */
  setDown(board: AdventureBoard, moved: readonly Carried[]): void {
    let isStuck = false;
    const [first] = moved;
    const companions = first
      ? this.march.companions(board, first).filter(({ mark }) => !moved.some((one) => one.mark === mark))
      : [];
    for (const { from, ...one } of moved) {
      const to = one.fighter.at;
      this.march.leave(one);
      const way = wayTo(this.reachAfoot(board, one.fighter, from), to);
      const steps = way.length > 1 ? this.stepsOf(board, one, way, companions) : 0;
      if (way.length < 2) isStuck = true;
      if (way.length < 2 || steps < way.length - 1) this.boards.stand(board, one.piece, way[steps] ?? from);
      if (one.mark === first.mark && steps > 0) this.lead(board, one, way[steps], companions);
    }
    if (isStuck) this.snackbar.show(this.t('feature.dungeonRun.noWay'));
  }

  /**
   * Walks one of the party as far along a way as it goes, twice as long if quietly, with the rest going along;
   * answers whether that was anywhere.
   */
  async walk(board: AdventureBoard, walker: RunCast, way: readonly number[]): Promise<boolean> {
    const companions = this.march.companions(board, walker);
    const cells = way.slice(1, this.stepsOf(board, walker, way, companions) + 1);
    this.march.leave(walker);
    if (cells.length > 0) this.lead(board, walker, cells[cells.length - 1], companions);
    for (const [index, cell] of cells.entries()) {
      if (!this.boards.isExplored(board)) break;
      await this.steps.step(walker.piece, board.table, board.grid, cell, index === cells.length - 1);
      this.boards.bringRiders(board, walker.piece);
      if (walker.fighter.hidden !== undefined) await new Promise((rest) => setTimeout(rest, MOVE_STEP_MS));
    }
    return cells.length > 0;
  }

  /**
   * What putting one of the party down on a cell would come to, taken up from another: told before it is
   * done, by what the party knows. A trap nobody knows of and a foe nobody has seen are left out, for the
   * telling not to give them away, so the walk itself may yet end sooner. The way is found once, from the
   * cell it was taken up from; null is told of the cell it was taken up from, where nothing is walked.
   */
  foresee(board: AdventureBoard, one: RunCast, from: number): (to: number) => WalkPlan | null {
    const companions = this.march.companions(board, one);
    const reach = this.reachAfoot(board, one.fighter, from);
    return (to) => {
      if (to === from) return null;
      const way = wayTo(reach, to);
      if (way.length < 2) return { way, steps: 0, stop: 'noWay', door: null, isNoticed: false };
      return this.planOf(board, one, way, companions, true);
    };
  }

  /**
   * The bands that make out one of the party now, by their names, pieces still carried by a hand left out.
   * With a fight going on, only one that is close by does, and one that hears a creature cry out (see `hearsCry`).
   */
  noticing(board: AdventureBoard): string[] {
    const within = readRunFight(board.run.fight) ? NOTICED_IN_FIGHT_FEET : NOTICED_FEET;
    const carried = new Set(PeerCursor.linkedCursors().map(({ carrying }) => carrying));
    const party = board.cast.filter(({ mark, band, fighter }) => !band && isUp(fighter) && !carried.has(mark));
    const criers = board.cast.flatMap(({ fighter }) => (cryingOf(fighter) ? [fighter] : []));
    const bands = new Set<string>();
    for (const { band, fighter } of board.cast) {
      if (!band || band.roused || bands.has(band.id)) continue;
      const watcher = { fighter, mood: band.mood };
      const isMadeOut = party.some((hero) => makesOut(board.battle, watcher, hero.fighter, within));
      if (isMadeOut || criers.some((crier) => hearsCry(board.battle, fighter, crier))) bands.add(band.id);
    }
    return [...bands];
  }

  /** Whether a band that is no part of the fight going on would make one of the party out on a cell. */
  wouldRouse(board: AdventureBoard): (hero: Fighter, cell: number) => boolean {
    const watchers = this.watchersOf(board);
    return (hero, at) =>
      watchers.some((watcher) => makesOut(board.battle, watcher, { ...hero, at }, NOTICED_IN_FIGHT_FEET));
  }

  /**
   * The bands the party sees and has not been noticed by, each by its name and with those of it that are seen: those
   * who are up, or who lie helpless in their resting places.
   */
  unaware({ cast, seen }: AdventureBoard): { readonly id: string; readonly seen: readonly RunCast[] }[] {
    const bands = new Map<string, RunCast[]>();
    for (const one of cast) {
      const { band, fighter, mark } = one;
      if (!band || band.roused || band.stung || !isUnbeaten(fighter) || !seen.has(mark)) continue;
      bands.set(band.id, [...(bands.get(band.id) ?? []), one]);
    }
    return [...bands].map(([id, seen]) => ({ id, seen }));
  }

  /** Has the rest go along with one of the party to the cell they end on. */
  private lead(board: AdventureBoard, leader: RunCast, at: number, companions: readonly RunCast[]): void {
    void this.march.follow(board, leader, at, companions, this.watchersOf(board));
  }

  /**
   * How many steps of a way one of the party takes, opening the door that stops it. Those who go along make
   * room as it comes.
   */
  private stepsOf(board: AdventureBoard, one: RunCast, way: readonly number[], companions: readonly RunCast[]): number {
    const plan = this.planOf(board, one, way, companions, false);
    if (plan.stop === 'held') this.snackbar.show(this.t('feature.dungeonRun.snare.held'));
    const shut = plan.door !== null ? this.boards.doorAt(board, plan.door) : null;
    if (shut) this.doors.setOpenByMechanism(shut, true);
    return plan.steps;
  }

  /** Where one of the party gets to from a cell afoot: round the traps it knows of, and round filth where it can. */
  private reachAfoot({ battle }: AdventureBoard, fighter: Fighter, from: number): Reach {
    const shut = shutBySnares(battle, fighter);
    const filth = cellsOfFilth(battle, fighter);
    const dread = (_: number, to: number): number => {
      const under = footprintOf(battle.ground.grid, { at: to, span: fighter.span });
      return under.some((cell) => filth.has(cell)) ? FILTH_DREAD : 0;
    };
    return reachOf(battle.ground, strollerOf(fighter, from), Infinity, { shut, ...(filth.size > 0 ? { dread } : {}) });
  }

  /**
   * How a walk along a way goes, and what ends it short of its end: as it is walked, or, told before it is,
   * by the traps the party knows of and the foes it has seen alone. A container with a soul in it is carried along one.
   */
  private planOf(
    board: AdventureBoard,
    { fighter, piece }: RunCast,
    way: readonly number[],
    companions: readonly RunCast[],
    isTold: boolean
  ): WalkPlan {
    const { battle } = board;
    if ((fighter.gone && !isInJar(fighter)) || holdOn(fighter))
      return { way, steps: 0, stop: 'held', door: null, isNoticed: false };
    let steps = way.length - 1;
    let stop: WalkStop | null = null;
    const cut = (to: number, why: WalkStop): void => {
      if (to >= steps) return;
      steps = to;
      stop = why;
    };
    const party = board.cast.flatMap(({ band, fighter: one }) => (band ? [] : [one]));
    const snare = isTold ? stepsToKnownSnare(battle, fighter, way) : stepsToSnare(battle, fighter, way, party);
    if (snare !== null) cut(snare, 'snare');
    const filth = stepsIntoFilth(battle, fighter, way);
    if (filth !== null) cut(filth, 'filth');
    const isThrough = isEthereal(fighter);
    const door = isThrough ? -1 : way.findIndex((cell) => groundIs(battle.ground, cell, GROUND.door));
    if (door > 0) cut(door - 1, 'door');
    const unseen = way.findIndex((cell, at) => at > 0 && !this.vision.isCellShown(board.grid, cell));
    if (unseen > 0 && !isThrough) cut(unseen - 1, 'unseen');
    let isNoticed = false;
    if (readRunOptions(board.run.options).stopsAtNotice) {
      if (!piece.lightEnabled) this.boards.shade(board, way);
      const watchers = this.watchersOf(board, isTold);
      const seen = stepsUnseen(battle, watchers, { ...fighter, at: way[0] }, way.slice(0, steps + 1));
      if (seen !== null) {
        isNoticed = true;
        cut(seen, 'noticed');
      }
    }
    const others = new Set(
      board.cast
        .filter((one) => one.piece !== piece && isHere(one.fighter) && !companions.includes(one))
        .filter((one) => isEthereal(one.fighter) === isThrough)
        .map((one) => one.fighter.at)
    );
    while (steps > 0 && others.has(way[steps])) {
      steps--;
      stop = 'crowded';
    }
    return { way, steps, stop, door: door > 0 && steps === door - 1 ? way[door] : null, isNoticed };
  }

  /** The foes that may make the party out: those of bands not roused, and only those the party sees where it is told. */
  private watchersOf({ cast, seen }: AdventureBoard, isTold = false): Watcher[] {
    return cast.flatMap(({ band, fighter, mark }) =>
      band && !band.roused && (!isTold || seen.has(mark)) ? [{ fighter, mood: band.mood }] : []
    );
  }
}
