import { inject, Injectable } from '@angular/core';
import { AdventureDeedsService } from '@axe/application/adventure/adventure-deeds.service';
import { floorFactsOf } from '@axe/application/adventure/floor-holdings';
import { RulesLibraryService, type RulesShelf } from '@axe/application/adventure/rules-library.service';
import type { RulesWords } from '@axe/application/adventure/rules-words';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { Logger } from '@axe/core/logging/logger';
import { ObjectStore } from '@axe/core/sync/object-store';
import { adventureZoneOf } from '@axe/domain/adventure/adventure-zone';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { askGoingOn } from '@axe/domain/adventure/run-asks';
import { battleOf, castOf, type RunCast, standingOf } from '@axe/domain/adventure/run-board';
import { objectsOfTable } from '@axe/domain/adventure/run-objects';
import { readRunFight } from '@axe/domain/adventure/run-records';
import { bonesOfTable, carcassesOf, remainsOf } from '@axe/domain/adventure/run-remains';
import { aboard, standOnMount } from '@axe/domain/adventure/run-riding';
import { readRunTime } from '@axe/domain/adventure/run-time';
import { stoneOnTable } from '@axe/domain/adventure/stone-blocks';
import { ceilingOfTable } from '@axe/domain/adventure/table-ceiling';
import {
  type CellLight,
  darkenGround,
  groundOfTable,
  locksOfTable,
  plantsOfTable,
  treesOfTable,
} from '@axe/domain/adventure/table-ground';
import { withWaters } from '@axe/domain/adventure/table-water';
import { skyOfTable } from '@axe/domain/adventure/table-weather';
import { GameCharacter } from '@axe/domain/character/game-character';
import { SAID_HIDDEN_NAME, saidNameOf } from '@axe/domain/character/hidden-name';
import type { Battle, Fighter } from '@axe/domain/rules5e/battle';
import { homeOf } from '@axe/domain/rules5e/battle';
import { footprintOf, shareLines } from '@axe/domain/rules5e/battle-ground';
import { canSee, mindsLight } from '@axe/domain/rules5e/conditions';
import { withSeals } from '@axe/domain/rules5e/door-spells';
import { isNightAt } from '@axe/domain/rules5e/item-charges';
import { cellsWithin } from '@axe/domain/rules5e/light-sources';
import { asRulesEdition, type RulesEdition } from '@axe/domain/rules5e/rules-data';
import { isWatched } from '@axe/domain/rules5e/spell-eyes';
import { breakSection, sectionIn } from '@axe/domain/rules5e/wall-sections';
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

/** The light from which a cell is brightly lit. */
const BRIGHT_FROM = 1;

/** How far about one that minds the light, in feet, the light is looked at, for wherever it may go in a turn. */
const MINDS_WITHIN = 60;

/**
 * The cells to look at the light on for one of those on a floor: its space, and all about it where it minds the light.
 */
function cellsLookedAt(grid: CellGrid, fighter: Fighter): number[] {
  return mindsLight(fighter) ? cellsWithin(grid, fighter, MINDS_WITHIN) : footprintOf(grid, fighter);
}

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
  private readonly deeds = inject(AdventureDeedsService);
  private readonly library = inject(RulesLibraryService);
  private readonly store = inject(ObjectStore);
  private readonly vision = inject(VisionService);

  private readonly books = new Map<RulesEdition, { readonly shelf: RulesShelf; readonly words: RulesWords }>();

  /** Reads the rules an adventure is played by, which {@link read} answers nothing without. */
  async prepare(run: DungeonRun): Promise<void> {
    await this.prepareBook(asRulesEdition(run.edition));
  }

  /** Reads the rules of a book, for an adventure yet to begin that is to be played by it (see {@link prepare}). */
  async prepareBook(edition: RulesEdition): Promise<void> {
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

  /**
   * What the rules an adventure is played by are told in, or null where they are not read yet (see {@link prepare}).
   */
  wordsOf(run: DungeonRun): RulesWords | null {
    return this.books.get(asRulesEdition(run.edition))?.words ?? null;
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
    const stood = table.children.filter((child): child is Terrain => child instanceof Terrain);
    const stone = stoneOnTable(grid, standingOf(run), stood);
    const terrains = stood.filter((one) => !stone.blocks.has(one));
    const slow = table.children.filter((child): child is TableMoveCost => child instanceof TableMoveCost);
    const { land } = adventureZoneOf(run.zone);
    const [trees, plants] = [treesOfTable(grid, terrains), plantsOfTable(grid, terrains)];
    const lies = groundOfTable(grid, terrains, slow, triggersOn(table));
    const sky = skyOfTable(table);
    const over = sky.outdoors ? sky : { ...sky, ...ceilingOfTable(grid, terrains) };
    const ground = { ...withWaters(lies, grid, table), ...over, land, trees, plants };
    const battle = battleOf(run, cast, ground, shelf, Math.max(1, TurnState.instance.round));
    for (const id of stone.gone) {
      const section = sectionIn(battle, id);
      if (section) breakSection(battle, section);
    }
    battle.locks = withSeals(battle, locksOfTable(grid, terrains));
    battle.floor = floorFactsOf({ run, cast, shelf }, grid, terrains, {
      land,
      isKnown: (cell) => this.isExploredAt(table, cell),
    });
    battle.remains = [
      ...remainsOf(run, pieces, grid, shelf),
      ...bonesOfTable(grid, terrains).map((one) => ({ ...one })),
    ];
    battle.carcasses = carcassesOf(run, pieces, shelf);
    battle.objects = objectsOfTable(run, grid, terrains);
    battle.isNight = isNightAt(readRunTime(run.storyTime).now);
    battle.asking = this.deeds.askedOn(cast);
    shareLines(battle.ground);
    const seen = new Set<string>();
    const board = { run, table, grid, shelf, words, cast, battle, seen };
    this.shade(
      board,
      cast.flatMap(({ fighter }) => cellsLookedAt(grid, fighter))
    );
    for (const { mark, fighter } of cast) if (this.isSeen(board, fighter)) seen.add(mark);
    return board;
  }

  /**
   * Whether the party still goes about the floor a board was read off, with no fight on and nobody asked anything:
   * whoever walks about it goes no farther once they do not.
   */
  isExplored({ run, table }: AdventureBoard): boolean {
    if (DungeonRun.current() !== run || run.isLost || run.table !== table) return false;
    return !readRunFight(run.fight) && !askGoingOn(run);
  }

  /**
   * Whether anybody of the party, the fallen with them, sees somebody where they stand now, which the party always are,
   * or an eye one of their spells put somewhere does.
   */
  isSeen({ cast, battle }: AdventureBoard, who: Fighter): boolean {
    if (homeOf(who) === 'party') return true;
    return cast.some(({ band, fighter }) => !band && canSee(battle, fighter, who)) || isWatched(battle, who);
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
   * Marks which of some cells are too dark for somebody on them to be seen without eyes for the dark, and which are
   * dim. Only the cells somebody stands on, or may come to stand on, are asked about, as the light on a cell is dear to
   * work out. A table without darkness has no cell too dark. The shadows pieces cast are left out of it: whoever stands
   * in the light would stand in a shadow of its own.
   */
  shade({ table, battle }: AdventureBoard, cells: Iterable<number>): void {
    if (TableSelecter.instance.viewTable !== table) return;
    const scene = this.vision.scene();
    if (!scene?.darknessEnabled) return;
    const { grid } = battle.ground;
    const lightOn = (cell: number): CellLight => {
      const { x, y } = cellCenterOf(grid, cell);
      const level = lightLevelAt(scene, x, y, true);
      return level < SEEN_BY ? 'dark' : level < BRIGHT_FROM ? 'dim' : 'bright';
    };
    battle.ground = darkenGround(battle.ground, lightOn, cells);
    shareLines(battle.ground);
  }

  /**
   * Puts a piece walking down on a cell, on top of whatever stands there and under what hangs over it, with whoever rides
   * it.
   */
  stand(board: AdventureBoard, piece: GameCharacter, cell: number): void {
    const { table, grid } = board;
    const { col, row } = cellColRow(grid, cell);
    const x = col * grid.sizePx;
    const y = row * grid.sizePx;
    const half = (Math.max(1, piece.size) * grid.sizePx) / 2;
    piece.location = { ...piece.location, x, y };
    piece.posZ = walkedHeightAt(table.terrains, grid.sizePx, x + half, y + half, grid.type, piece.posZ);
    this.bringRiders(board, piece);
  }

  /** Has whoever rides a piece of an adventure be on it where it has come to stand. */
  bringRiders({ cast, grid }: AdventureBoard, piece: GameCharacter): void {
    for (const rider of aboard(cast, { piece })) standOnMount(rider, piece, grid.sizePx);
  }

  /** Whether the party has seen a cell of a table, all of which they have where it keeps nothing from them. */
  private isExploredAt(table: GameTable, cell: number): boolean {
    if (!table.fogEnabled) return true;
    return TableSelecter.instance.viewTable === table && this.vision.exploredCells()?.get(cell) === true;
  }

  /** The door on a cell, or null where there is none. */
  doorAt({ table, grid }: AdventureBoard, cell: number): Terrain | null {
    const { x, y } = cellCenterOf(grid, cell);
    const door = table.terrains.find((terrain) => terrain.isDoor && terrainCovers(terrain, grid.sizePx, x, y));
    return door instanceof Terrain ? door : null;
  }
}
