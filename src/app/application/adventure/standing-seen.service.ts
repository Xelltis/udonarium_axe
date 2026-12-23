import { computed, effect, inject, Injectable, signal, untracked } from '@angular/core';
import { AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureRunService } from '@axe/application/adventure/adventure-run.service';
import type { RulesWords } from '@axe/application/adventure/rules-words';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { VisionService } from '@axe/application/tabletop/vision.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { readFightersKept, readRunFight, readRunStanding } from '@axe/domain/adventure/run-records';
import { GameCharacter } from '@axe/domain/character/game-character';
import type { Battle } from '@axe/domain/rules5e/battle';
import { type SpellSeen, spellsSeen } from '@axe/domain/rules5e/standing-looks';
import { type CellGrid, cellGridOf } from '@axe/domain/tabletop/fog/cell-grid';
import type { GameTable } from '@axe/domain/tabletop/game-table';

/** What the spells still going on have left on the table, as this seat is shown it. */
export interface StandingSeen {
  readonly table: GameTable;
  readonly grid: CellGrid;
  readonly words: RulesWords;
  readonly battle: Battle;
  readonly spells: readonly SpellSeen[];
  /** What whoever cast one is called here, as everybody at the table may be told it. */
  readonly nameOf: (mark: string) => string;
  /** How high off the floor of the table somebody stands, in table pixels. */
  readonly heightOf: (mark: string) => number;
}

/**
 * What the spells still going on have left standing and lying on the table of an adventure, in a fight or out of one,
 * the same for every seat but for the cells it is not shown. The board is read for it only while there is any, and
 * anew only as the adventure changes or one of its pieces comes to another cell, as what goes about with somebody does.
 */
@Injectable({ providedIn: 'root' })
export class StandingSeenService {
  private readonly adventure = inject(AdventureRunService);
  private readonly boards = inject(AdventureBoardService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly store = inject(ObjectStore);
  private readonly vision = inject(VisionService);

  /** The edition whose rules have been read. */
  private readonly read = signal<string | null>(null);

  /** The adventure while a spell of it is still going on, or null. */
  private readonly run = computed(
    () => {
      const run = this.adventure.run();
      if (!run) return null;
      const left = readRunFight(run.fight)?.standing ?? readRunStanding(run.standing);
      return left.length > 0 || hasPhantasms(run.fighters) ? run : null;
    },
    { equal: () => false }
  );

  /** The cell each piece of the adventure is on, told as one word that changes as one comes to another. */
  private readonly places = computed(() => {
    const table = this.run()?.table;
    if (!table) return '';
    this.objectChange.collectionOf(GameCharacter.aliasName)();
    const { gridSize } = table;
    return this.store
      .getObjects<GameCharacter>(GameCharacter)
      .filter(({ sceneKey }) => sceneKey)
      .map((piece) => {
        this.objectChange.versionOf(piece.identifier)();
        const { x, y } = piece.location;
        return `${piece.sceneKey}:${Math.round(x / gridSize)}:${Math.round(y / gridSize)}:${piece.location.name}`;
      })
      .join('/');
  });

  /** Everything seen of what is left, wherever it is. */
  private readonly whole = computed<StandingSeen | null>(() => {
    const run = this.run();
    if (!run || this.read() !== run.edition) return null;
    this.places();
    return untracked(() => {
      const board = this.boards.read(run);
      if (!board) return null;
      const { table, grid, words, battle, cast } = board;
      return {
        table,
        grid,
        words,
        battle,
        spells: spellsSeen(battle),
        nameOf: (mark) => this.boards.saidName(board, mark),
        heightOf: (mark) => cast.find((one) => one.mark === mark)?.piece.posZ ?? 0,
      };
    });
  });

  /** What this seat is shown of it, or null where there is none. */
  readonly seen = computed<StandingSeen | null>(() => {
    const whole = this.whole();
    if (!whole || whole.spells.length < 1) return null;
    const { table } = whole;
    const grid = cellGridOf(table.width, table.height, table.gridSize, table.gridType);
    const isShown = (cell: number): boolean => this.vision.isCellShown(grid, cell);
    const spells = whole.spells.flatMap((one): SpellSeen[] => {
      const cells = one.cells.filter(isShown);
      const shown: SpellSeen = {
        ...one,
        cells,
        walls: one.walls.map((wall) => ({ ...wall, on: wall.on.filter(isShown) })).filter(({ on }) => on.length > 0),
        floors: one.floors
          .map((floor) => ({ ...floor, cells: floor.cells.filter(isShown) }))
          .filter((floor) => floor.cells.length > 0),
        signs: one.signs.filter(({ at }) => isShown(at)),
      };
      return shown.walls.length + shown.floors.length + shown.signs.length > 0 ? [shown] : [];
    });
    return spells.length > 0 ? { ...whole, spells } : null;
  });

  constructor() {
    effect(() => {
      const run = this.run();
      if (!run || this.read() === run.edition) return;
      const { edition } = run;
      void this.boards.ready(run).then((isReady) => isReady && this.read.set(edition));
    });
  }
}

/** Whether a spell has put anything before the mind of one of an adventure (see `Festering.stands`). */
function hasPhantasms(fighters: string): boolean {
  return Object.values(readFightersKept(fighters)).some(({ effects = [] }) =>
    effects.some(({ festers }) => festers?.place)
  );
}
