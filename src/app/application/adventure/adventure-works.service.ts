import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureClockService } from '@axe/application/adventure/adventure-clock.service';
import { AdventureLockService } from '@axe/application/adventure/adventure-lock.service';
import { AdventureLootService } from '@axe/application/adventure/adventure-loot.service';
import { DoorService } from '@axe/application/tabletop/door.service';
import { GameObject } from '@axe/core/sync/game-object';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { purifiedAt, readRunThings } from '@axe/domain/adventure/run-things';
import type { Beat } from '@axe/domain/rules5e/battle';
import { secondsBack } from '@axe/domain/rules5e/travelling';
import { cellColRow } from '@axe/domain/tabletop/fog/cell-grid';

/**
 * What a spell cast with no fight on comes to on the table and in the time of the adventure: a door locked or free of
 * its lock, a door, a chest or a lever a hand of magic puts itself to from afar, water made pure, and the hours those it
 * set down miles off take to walk back.
 *
 * Asked of the seat that runs the adventure alone.
 */
@Injectable({ providedIn: 'root' })
export class AdventureWorksService {
  private readonly boards = inject(AdventureBoardService);
  private readonly clock = inject(AdventureClockService);
  private readonly doors = inject(DoorService);
  private readonly locks = inject(AdventureLockService);
  private readonly loot = inject(AdventureLootService);

  /** Has what came of a spell somebody cast come to pass on the table, and the time it took go by. */
  settle(board: AdventureBoard, one: RunCast, beats: readonly Beat[]): void {
    const wrought = beats.flatMap((beat) => (beat.is === 'works' ? [beat.wrought] : []));
    if (wrought.length < 1) return;
    this.locks.keep(board);
    for (const each of wrought) {
      if (each.is === 'handled') this.handle(board, one, each.at);
      if (each.is === 'purified') this.purify(board, each.at);
    }
    this.clock.goBy(board.run, secondsBack(beats));
  }

  /** Has the water about a cell be tainted no more. */
  private purify({ run, grid }: AdventureBoard, cell: number): void {
    const pure = purifiedAt(readRunThings(run.things), cellColRow(grid, cell));
    if (pure) GameObject.unwatched(() => (run.things = JSON.stringify(pure)));
  }

  /** Has a hand of magic open the door on a cell, or whatever else there is there to be opened or pulled. */
  private handle(board: AdventureBoard, one: RunCast, cell: number): void {
    const door = this.boards.doorAt(board, cell);
    if (door) {
      this.doors.setOpenByMechanism(door, true);
      return;
    }
    const { cols } = board.grid;
    const [col, row] = [cell % cols, Math.floor(cell / cols)];
    const found = this.loot
      .untouched(board)
      .find(({ thing: { x, y, w, h } }) => col >= x && col < x + w && row >= y && row < y + h);
    if (found) this.loot.open(board, one, found.thing.id, { afar: true });
  }
}
