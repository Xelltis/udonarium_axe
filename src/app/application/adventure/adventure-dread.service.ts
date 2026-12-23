import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { AdventureFightService } from '@axe/application/adventure/adventure-fight.service';
import { AdventureStageService } from '@axe/application/adventure/adventure-stage.service';
import { adventureZoneOf } from '@axe/domain/adventure/adventure-zone';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import type { DreadDeed } from '@axe/domain/adventure/run-asks';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { dreadIn, isForAll } from '@axe/domain/adventure/run-dread';
import { readRunOptions } from '@axe/domain/adventure/run-records';
import { isBy, readRunThings, type RunThing } from '@axe/domain/adventure/run-things';
import { isHere, isUp } from '@axe/domain/rules5e/battle';
import { beholdDread, type PlaceDread } from '@axe/domain/rules5e/dread';

/** How far off, in cells, something that shows itself is seen well enough to be terrified of. */
const SEEN_WITHIN = 12;

/**
 * What terrifies those of the party who open what the dead lie in, drink of a spring or pray at a shrine, or frays their
 * minds, in an adventure that goes by what the newer book says of that. Only the seat that runs it has any of it happen.
 */
@Injectable({ providedIn: 'root' })
export class AdventureDreadService {
  private readonly boards = inject(AdventureBoardService);
  private readonly deeds = inject(AdventureDeedsService);
  private readonly fights = inject(AdventureFightService);
  private readonly stage = inject(AdventureStageService);

  constructor() {
    this.deeds.handle('dread', (run, deed) => this.stand(run, deed));
  }

  /** What of the kind waits in something, or null for nothing. */
  waitingIn({ run, shelf }: AdventureBoard, thing: RunThing): PlaceDread | null {
    return dreadIn({
      thing,
      zone: adventureZoneOf(run.zone).id,
      floor: run.floor,
      seed: Number(run.seed) || 0,
      edition: shelf.edition,
      dreads: readRunOptions(run.options).dreads,
    });
  }

  /** Has what waits in something come upon those who put a hand to it, or upon all who see it where it is for all. */
  comeOut(board: AdventureBoard, thing: RunThing, those: readonly RunCast[]): void {
    const of = this.waitingIn(board, thing);
    if (!of) return;
    const seers = this.partyOf(board).filter(({ fighter }) => isBy(board.battle.ground, thing, fighter, SEEN_WITHIN));
    const who = (isForAll(of) ? seers : those).map(({ mark }) => mark);
    if (who.length > 0) this.deeds.do(board.run, { is: 'dread', of, thing: thing.id, whom: who });
  }

  private stand(run: DungeonRun, { of, thing: id, whom }: DreadDeed): void {
    const board = this.boards.read(run);
    const thing = readRunThings(run.things).find((one) => one.id === id);
    if (!board || !thing) return;
    const those = this.partyOf(board).filter(({ mark }) => whom.includes(mark));
    const at = (thing.y + Math.floor(thing.h / 2)) * board.grid.cols + thing.x + Math.floor(thing.w / 2);
    this.stage.showAtOnce(
      board,
      beholdDread(
        board.battle,
        of,
        those.map(({ fighter }) => fighter),
        at,
        this.fights.draw
      )
    );
  }

  private partyOf({ cast }: AdventureBoard): RunCast[] {
    return cast.filter(({ band, fighter }) => !band && isUp(fighter) && isHere(fighter));
  }
}
