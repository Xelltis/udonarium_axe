import { inject, Injectable } from '@angular/core';
import { RulesLibraryService, type RulesShelf } from '@axe/application/adventure/rules-library.service';
import type { RulesWords } from '@axe/application/adventure/rules-words';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { Logger } from '@axe/core/logging/logger';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { battleOf, castOf, type RunCast } from '@axe/domain/adventure/run-board';
import { readRunFight } from '@axe/domain/adventure/run-records';
import { darkenGround, groundOfTable } from '@axe/domain/adventure/table-ground';
import { GameCharacter } from '@axe/domain/character/game-character';
import { SAID_HIDDEN_NAME, saidNameOf } from '@axe/domain/character/hidden-name';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { homeOf } from '@axe/domain/rules5e/battle';
import { canSee } from '@axe/domain/rules5e/conditions';
import { asRulesEdition, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { cellCenterOf, cellColRow, type CellGrid, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { GameTable } from '@axe/domain/tabletop/game-table';
import { walkedHeightAt } from '@axe/domain/tabletop/move/landing-height';
import { TableMoveCost } from '@axe/domain/tabletop/table-move-cost';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { triggersOn } from '@axe/domain/tabletop/table-trigger';
import { Terrain } from '@axe/domain/tabletop/terrain';
import { terrainCovers } from '@axe/domain/tabletop/terrain-box';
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
  /** What its rules are told in, in the language this screen was in as they were read. */
  readonly words: RulesWords;
  /** Everybody of it who stands on the floor, the party first. */
  readonly cast: readonly RunCast[];
  /** The fight going on with those in it, or, while there is none, everybody on the floor. */
  readonly battle: Battle;
  /** Who of them the party could see as it was read, by their marks (see {@link AdventureBoardService.isKnown}). */
  readonly seen: ReadonlySet<string>;
}

/** Reads the adventure the room is on off its table and its pieces, once the rules it is played by are here. */
@Injectable({ providedIn: 'root' })
export class AdventureBoardService {
  private readonly library = inject(RulesLibraryService);
  private readonly store = inject(ObjectStore);
  private readonly vision = inject(VisionService);

  private readonly books = new Map<RulesEdition, { readonly shelf: RulesShelf; readonly words: RulesWords }>();

  /** Reads the rules an adventure is played by, which {@link read} answers nothing without. */
  async prepare(run: DungeonRun): Promise<void> {
    const edition = asRulesEdition(run.edition);
    if (this.books.has(edition)) return;
    const [shelf, words] = await Promise.all([this.library.shelf(edition), this.library.words(edition)]);
    this.books.set(edition, { shelf, words });
  }

  /**
   * Reads the rules an adventure is played by as {@link prepare} does, for whatever only looks on: where they
   * cannot be read, says so in the log rather than failing. Answers whether they were read.
   */
  async ready(run: DungeonRun): Promise<boolean> {
    try {
      await this.prepare(run);
      return true;
    } catch (error: unknown) {
      Logger.warn('[Adventure] the rules could not be read', error);
      return false;
    }
  }

  /** The adventure as it stands now, or null where its floor is gone or its rules are not read yet. */
  read(run: DungeonRun): AdventureBoard | null {
    const book = this.books.get(asRulesEdition(run.edition));
    const { table } = run;
    if (!book || !table) return null;
    const { shelf, words } = book;
    const grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
    const pieces = this.store.getObjects<GameCharacter>(GameCharacter);
    const cast = castOf(run, pieces, grid, shelf);
    const terrains = table.children.filter((child): child is Terrain => child instanceof Terrain);
    const slow = table.children.filter((child): child is TableMoveCost => child instanceof TableMoveCost);
    const ground = groundOfTable(grid, terrains, slow, triggersOn(table));
    const battle = battleOf(run, cast, ground, shelf, Math.max(1, TurnState.instance.round));
    const seen = new Set<string>();
    const board = { run, table, grid, shelf, words, cast, battle, seen };
    this.shade(
      board,
      cast.map(({ fighter }) => fighter.at)
    );
    for (const { mark, fighter } of cast) if (this.isSeen(board, fighter)) seen.add(mark);
    return board;
  }

  /**
   * Whether the party still goes about the floor a board was read off, with no fight on: whoever walks about
   * it goes no farther once they do not.
   */
  isExplored({ run, table }: AdventureBoard): boolean {
    return DungeonRun.current() === run && !run.isLost && run.table === table && !readRunFight(run.fight);
  }

  /** Whether anybody of the party, the fallen with them, sees somebody where they stand now, which the party always are. */
  isSeen({ cast, battle }: AdventureBoard, who: Fighter): boolean {
    return homeOf(who) === 'party' || cast.some(({ band, fighter }) => !band && canSee(battle, fighter, who));
  }

  /**
   * Whether the room may be told of one of those on the floor: the party see them now, or saw them as the
   * board was read, so that one who slips away is still told of as they do.
   */
  isKnown(board: AdventureBoard, mark: string): boolean {
    const one = board.cast.find((other) => other.mark === mark);
    return one !== undefined && (board.seen.has(mark) || this.isSeen(board, one.fighter));
  }

  /** The name one of those on the floor goes by in what is said to the room, where not all of it may see them. */
  saidName(board: AdventureBoard, mark: string): string {
    const piece = board.cast.find((one) => one.mark === mark)?.piece;
    if (!piece) return '';
    return this.isKnown(board, mark) ? saidNameOf(piece) : SAID_HIDDEN_NAME;
  }

  /**
   * Marks which of some cells are too dark for somebody on them to be seen without eyes for the dark.
   * Only the cells somebody stands on, or may come to stand on, are asked about, as the light on a cell
   * is dear to work out. A table without darkness has no cell too dark. The shadows pieces cast are left
   * out of it: whoever stands in the light would stand in a shadow of its own.
   */
  shade({ table, battle }: AdventureBoard, cells: Iterable<number>): void {
    if (TableSelecter.instance.viewTable !== table) return;
    const scene = this.vision.scene();
    if (!scene?.darknessEnabled) return;
    const { grid } = battle.ground;
    const isDark = (cell: number): boolean => {
      const { x, y } = cellCenterOf(grid, cell);
      return lightLevelAt(scene, x, y, true) < SEEN_BY;
    };
    battle.ground = darkenGround(battle.ground, isDark, cells);
  }

  /** Puts a piece walking down on a cell, on top of whatever stands there and under what hangs over it. */
  stand({ table, grid }: AdventureBoard, piece: GameCharacter, cell: number): void {
    const { col, row } = cellColRow(grid, cell);
    const x = col * grid.sizePx;
    const y = row * grid.sizePx;
    const half = (Math.max(1, piece.size) * grid.sizePx) / 2;
    piece.location = { ...piece.location, x, y };
    piece.posZ = walkedHeightAt(table.terrains, grid.sizePx, x + half, y + half, grid.type, piece.posZ);
  }

  /** The door on a cell, or null where there is none. */
  doorAt({ table, grid }: AdventureBoard, cell: number): Terrain | null {
    const { x, y } = cellCenterOf(grid, cell);
    const door = table.terrains.find((terrain) => terrain.isDoor && terrainCovers(terrain, grid.sizePx, x, y));
    return door instanceof Terrain ? door : null;
  }
}
