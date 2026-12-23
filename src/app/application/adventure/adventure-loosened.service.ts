import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { BundledModelIntakeService } from '@axe/application/tabletop/bundled-model-intake.service';
import { GameObject } from '@axe/core/sync/game-object';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { blockOf, readRunThings } from '@axe/domain/adventure/run-things';
import { livingPlantAt } from '@axe/domain/adventure/table-ground';
import type { Beat } from '@axe/domain/rules5e/battle';
import type { Shoved } from '@axe/domain/rules5e/loose-things';
import { cellColRow } from '@axe/domain/tabletop/fog/cell-grid';
import type { Terrain } from '@axe/domain/tabletop/terrain';

/** The model a plant that is dead is drawn as, whatever it was. */
const DEAD_PLANT = 'tree_dead';

/**
 * What came of what happened to the things of a floor on the table: what was pushed about moved to where it came to
 * rest, and the plants that withered dead where they stand. Only the seat that runs it does so.
 */
@Injectable({ providedIn: 'root' })
export class AdventureLoosenedService {
  private readonly boards = inject(AdventureBoardService);
  private readonly models = inject(BundledModelIntakeService);

  /** Has what some things that happened did to those of a floor come to pass, and writes down where its furniture is. */
  settle(run: DungeonRun, beats: readonly Beat[]): void {
    const things = beats.flatMap((beat) => (beat.is === 'shoves' ? beat.things : []));
    const withered = beats.flatMap((beat) =>
      beat.is === 'works' && beat.wrought.is === 'withered' ? [beat.wrought.at] : []
    );
    const board = things.length + withered.length > 0 ? this.boards.read(run) : null;
    if (!board) return;
    GameObject.unwatched(() =>
      GameObject.batch(() => {
        for (const one of things) this.move(board, one);
      })
    );
    const plants = withered.flatMap((at) => livingPlantAt(board.grid, board.table.terrains, at) ?? []);
    if (plants.length > 0) void this.wither(plants);
  }

  /** Has some plants stand there dead, as soon as how that looks is read; where it cannot be, they stay as they were. */
  private async wither(plants: readonly Terrain[]): Promise<void> {
    const model = await this.models.identifierOf(DEAD_PLANT);
    if (!model) return;
    GameObject.unwatched(() => {
      for (const plant of plants) plant.modelIdentifier = model;
    });
  }

  private move({ run, table, grid }: AdventureBoard, one: Shoved): void {
    if (!('id' in one)) return;
    const [from, to] = [cellColRow(grid, one.from), cellColRow(grid, one.to)];
    const things = readRunThings(run.things);
    const { w = 1, h = 1 } = things.find(({ id }) => id === one.id) ?? {};
    const block = blockOf(table.terrains, { x: from.col, y: from.row, w, h }, grid.sizePx);
    if (block) {
      const { location } = block;
      const x = location.x + (to.col - from.col) * grid.sizePx;
      block.location = { ...location, x, y: location.y + (to.row - from.row) * grid.sizePx };
    }
    const moved = things.map((thing) => (thing.id === one.id ? { ...thing, x: to.col, y: to.row } : thing));
    if (things.some(({ id }) => id === one.id)) run.things = JSON.stringify(moved);
  }
}
