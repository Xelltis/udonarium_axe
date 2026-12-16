import { inject, Injectable } from '@angular/core';
import { RulesLibraryService, type RulesShelf } from '@axe/application/adventure/rules-library.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import type { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { battleOf, castOf, type RunCast } from '@axe/domain/adventure/run-board';
import { darkenGround, groundOfTable } from '@axe/domain/adventure/table-ground';
import { GameCharacter } from '@axe/domain/character/game-character';
import type { Battle } from '@axe/domain/rules5e/battle';
import { asRulesEdition, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { cellCenterOf, type CellGrid, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { GameTable } from '@axe/domain/tabletop/game-table';
import { TableMoveCost } from '@axe/domain/tabletop/table-move-cost';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { TurnState } from '@axe/domain/tabletop/turn-state';
import { lightLevelAt } from '@axe/domain/tabletop/vision-scene';

/** The least light on a cell that somebody standing there is seen by: that of the far reach of a torch. */
const SEEN_BY = 0.5;

/** An adventure as it stands on the table at one moment, read off the pieces for the rules to go by. */
export interface AdventureBoard {
  readonly run: DungeonRun;
  readonly table: GameTable;
  readonly grid: CellGrid;
  readonly shelf: RulesShelf;
  /** Everybody of it who stands on the floor, the party first. */
  readonly cast: readonly RunCast[];
  /** The fight going on with those in it, or, while there is none, everybody on the floor. */
  readonly battle: Battle;
}

/** Reads the adventure the room is on off its table and its pieces, once the rules it is played by are here. */
@Injectable({ providedIn: 'root' })
export class AdventureBoardService {
  private readonly library = inject(RulesLibraryService);
  private readonly store = inject(ObjectStore);
  private readonly vision = inject(VisionService);

  private readonly shelves = new Map<RulesEdition, RulesShelf>();

  /** Reads the rules an adventure is played by, which {@link read} answers nothing without. */
  async prepare(run: DungeonRun): Promise<void> {
    const edition = asRulesEdition(run.edition);
    if (!this.shelves.has(edition)) this.shelves.set(edition, await this.library.shelf(edition));
  }

  /** The adventure as it stands now, or null where its floor is gone or its rules are not read yet. */
  read(run: DungeonRun): AdventureBoard | null {
    const shelf = this.shelves.get(asRulesEdition(run.edition));
    const { table } = run;
    if (!shelf || !table) return null;
    const grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
    const pieces = this.store.getObjects<GameCharacter>(GameCharacter);
    const cast = castOf(run, pieces, grid, shelf);
    const terrains = table.children.filter((child): child is Terrain => child instanceof Terrain);
    const slow = table.children.filter((child): child is TableMoveCost => child instanceof TableMoveCost);
    const ground = groundOfTable(grid, terrains, slow);
    const battle = battleOf(run, cast, ground, shelf, Math.max(1, TurnState.instance.round));
    const board = { run, table, grid, shelf, cast, battle };
    this.shade(
      board,
      cast.map(({ fighter }) => fighter.at)
    );
    return board;
  }

  /**
   * Marks which of some cells are too dark for somebody on them to be seen without eyes for the dark.
   * Only the cells somebody stands on, or may come to stand on, are asked about, as the light on a cell
   * is dear to work out. The shadows pieces cast are left out of it: whoever stands in the light would
   * stand in a shadow of its own.
   */
  shade({ table, battle }: AdventureBoard, cells: Iterable<number>): void {
    if (TableSelecter.instance.viewTable !== table) return;
    const scene = this.vision.scene();
    if (!scene) return;
    const { grid } = battle.ground;
    const isDark = (cell: number): boolean => {
      const { x, y } = cellCenterOf(grid, cell);
      return lightLevelAt(scene, x, y, true) < SEEN_BY;
    };
    battle.ground = darkenGround(battle.ground, isDark, cells);
  }
}
