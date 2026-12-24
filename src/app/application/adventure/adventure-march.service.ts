import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import { MOVE_STEP_MS, PieceStepService } from '@axe/application/tabletop/piece-step.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { GameObject } from '@axe/core/sync/game-object';
import { stepsUnseen, type Watcher } from '@axe/domain/adventure/lookout';
import { planMarch } from '@axe/domain/adventure/march';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { readRunOptions } from '@axe/domain/adventure/run-records';
import { stepsToSnare } from '@axe/domain/adventure/run-snares';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { isHere, isItsOwn } from '@axe/domain/rules5e/battle';
import { footprintOf, isEthereal } from '@axe/domain/rules5e/battle-ground';
import { strollerOf } from '@axe/domain/rules5e/gait';
import { shutBySnares } from '@axe/domain/rules5e/snares';
import { cellsOfFilth } from '@axe/domain/rules5e/trodden-ground';
import { holdOn } from '@axe/domain/rules5e/uses';

/**
 * The rest of the party going along with the one of them a hand moves while no fight is on, so that four
 * need not be moved one by one. The seat that moves the one sees to the others it may move as well.
 */
@Injectable({ providedIn: 'root' })
export class AdventureMarchService {
  private readonly adventure = inject(AdventureRunService);
  private readonly boards = inject(AdventureBoardService);
  private readonly steps = inject(PieceStepService);
  private readonly vision = inject(VisionService);

  /** The last walk each was sent on, by the marks of their pieces: one sent on another leaves off the one before. */
  private readonly walks = new Map<string, Promise<void>>();

  /**
   * Those who go along with one of the party: whoever can walk and is not somebody else's, on the plane that one is on,
   * and with one who goes quietly only those who do so too. A disk that floats after its caster goes by that spell, and
   * whoever rides by where its mount goes.
   */
  companions({ run, cast }: AdventureBoard, leader: RunCast): RunCast[] {
    if (leader.band || !readRunOptions(run.options).marchesTogether) return [];
    return cast.filter(
      ({ band, mark, piece, fighter }) =>
        !band &&
        mark !== leader.mark &&
        isItsOwn(fighter) &&
        !fighter.riding &&
        fighter.creature.id !== 'floating-disk' &&
        isEthereal(fighter) === isEthereal(leader.fighter) &&
        (leader.fighter.hidden === undefined || fighter.hidden !== undefined) &&
        this.adventure.mayPlay(piece) &&
        !this.adventure.isAnothers(piece)
    );
  }

  /** Has one who went along go their own way from now on. */
  leave({ mark }: RunCast): void {
    this.walks.delete(mark);
  }

  /**
   * Walks those who go along up beside the cell the one they go with ends on. None sets foot on ground that
   * has yet to be seen, and each stops short of where it would be noticed.
   */
  async follow(
    board: AdventureBoard,
    { mark, fighter }: RunCast,
    at: number,
    companions: readonly RunCast[],
    watchers: readonly Watcher[]
  ): Promise<void> {
    if (companions.length < 1) return;
    const { battle, grid, cast } = board;
    const others = cast.filter((one) => one.mark !== mark && !companions.includes(one) && isHere(one.fighter));
    const shut = new Set(
      companions.flatMap(({ fighter: one }) => [...shutBySnares(battle, one), ...cellsOfFilth(battle, one)])
    );
    for (let cell = 0; cell < battle.ground.cells.length; cell++)
      if (!this.vision.isCellShown(grid, cell)) shut.add(cell);
    const ways = planMarch(
      battle.ground,
      { at, span: fighter.span },
      companions.map((one) => strollerOf(one.fighter, one.fighter.at, false)),
      {
        taken: new Set(others.flatMap((one) => footprintOf(grid, one.fighter))),
        shut,
        stepsOf: (index, way) => this.unnoticed(board, companions[index], way, watchers),
      }
    );
    await Promise.all(companions.map((one, index) => this.send(board, one, ways[index])));
  }

  /** How many steps of a way one takes before the next would have them noticed, or a trap ends their walk. */
  private unnoticed(
    board: AdventureBoard,
    { piece, fighter }: RunCast,
    way: readonly number[],
    watchers: readonly Watcher[]
  ): number {
    if (way.length < 2 || holdOn(fighter)) return 0;
    if (!piece.lightEnabled) this.boards.shade(board, way);
    const party = board.cast.flatMap(({ band, fighter: one }) => (band ? [] : [one]));
    const trapped = stepsToSnare(board.battle, fighter, way, party) ?? way.length - 1;
    const seen = stepsUnseen(board.battle, watchers, fighter, way);
    return Math.min(trapped, seen === null ? way.length - 1 : seen - 1);
  }

  /** Sends one along a way, once the step of the last way they are on is done. */
  private send(board: AdventureBoard, one: RunCast, way: readonly number[]): Promise<void> {
    const before = this.walks.get(one.mark);
    const isStill = (): boolean => this.walks.get(one.mark) === walk;
    const walk: Promise<void> = Promise.resolve(before).then(() => this.walk(board, one, way, isStill));
    this.walks.set(one.mark, walk);
    return walk;
  }

  private async walk(
    board: AdventureBoard,
    { mark, piece, fighter }: RunCast,
    way: readonly number[],
    isStill: () => boolean
  ): Promise<void> {
    const { table, grid } = board;
    for (let step = 1; step < way.length; step++) {
      if (!isStill() || !this.boards.isExplored(board) || isCarried(mark)) return;
      await GameObject.unwatched(() => this.steps.step(piece, table, grid, way[step], step === way.length - 1));
      GameObject.unwatched(() => this.boards.bringRiders(board, piece));
      if (fighter.hidden !== undefined) await new Promise((rest) => setTimeout(rest, MOVE_STEP_MS));
    }
  }
}

function isCarried(mark: string): boolean {
  return PeerCursor.linkedCursors().some(({ carrying }) => carrying === mark);
}
