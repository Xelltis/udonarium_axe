import { inject, Injectable, Injector, Type } from '@angular/core';
import { TableBgmService } from '@axe/application/media/table-bgm.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { MoveRangeService } from '@axe/application/tabletop/move-range.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { RoomRulesService } from '@axe/application/tabletop/room-rules.service';
import { StoreyViewService } from '@axe/application/tabletop/storey-view.service';
import type { TriggerSpringService } from '@axe/application/tabletop/trigger-spring.service';
import { emitPieceStepped } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameCharacter } from '@axe/domain/character/game-character';
import { cellCount, CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { CarryHeight } from '@axe/domain/tabletop/move/carry-height';
import { crossesWall } from '@axe/domain/tabletop/move/cell-walls';
import { cheapestPath } from '@axe/domain/tabletop/move/cheapest-path';
import { setDownHeightAt } from '@axe/domain/tabletop/move/landing-height';
import { cellHolding, isSquareGrid, moveGridOf, tableCellsOf } from '@axe/domain/tabletop/move/move-grid';
import { pieceCellOf, pieceCornerInSquare, pieceCornerOn, standsAt } from '@axe/domain/tabletop/move/piece-on-grid';
import { storeyOf } from '@axe/domain/tabletop/storeys/storey-tag';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableTrigger, triggersOn } from '@axe/domain/tabletop/table-trigger';
import { triggerCatches, TriggerMoment } from '@axe/domain/tabletop/trigger-event';
import { TurnState } from '@axe/domain/tabletop/turn-state';

/** One piece of ground going off, and what it came to. */
export interface TriggerFiring {
  trigger: TableTrigger;
  /** What was taken, after the dice. Negative where the ground gave something back. */
  taken: number;
  /** The name of what it was taken from, or nothing where the piece carried no such thing. */
  from: string;
  /** What that resource holds after the change, or null where nothing was changed. */
  left: number | null;
  /** The full of that resource, or null where nothing was changed or it has none. */
  most: number | null;
  /** What was taken off the damage before it landed, or null where nothing was. */
  reduced: number | null;
  /** What the ground threw for the piece, or nothing where it asked rather than threw. */
  rolled: number | null;
  /** What it threw, its names in braces filled in from the piece's sheet; empty where it threw nothing. */
  formula: string;
  /** The number the throw had to reach, or null where nothing was thrown. */
  bar: number | null;
  /** Whether that throw reached what it had to reach. False wherever nothing was thrown. */
  made: boolean;
}

/**
 * Ground that goes off under a piece, set off by the seat that moved the piece.
 *
 * One seat has to be the one that springs a trap, or a room of five would spring it five
 * times. It is the seat doing the moving, since that is the one that knows a walk happened
 * at all, and what it changes is synced from there like any other change to a piece.
 */
@Injectable({ providedIn: 'root' })
export class TriggerFireService {
  private get tableSelecter(): TableSelecter {
    return TableSelecter.instance;
  }
  private readonly roomRules = inject(RoomRulesService);
  private readonly moveRange = inject(MoveRangeService);
  private readonly objectStore = inject(ObjectStore);
  private readonly tableBgm = inject(TableBgmService);
  private readonly links = inject(PieceLinksService);
  private readonly storeys = inject(StoreyViewService);
  private readonly history = inject(TableHistoryService);
  private readonly injector = inject(Injector);

  /** What sets ground off, once it has been fetched (`fetchSpringAhead`). */
  private spring: TriggerSpringService | null = null;

  /** Steps and turns that found ground before what sets it off was at hand, waiting on it in the order they came. */
  private waiting: Promise<void> | null = null;

  /** Where each piece was lifted from, so putting it down knows what it crossed to get here. */
  private readonly lifted = new Map<string, number>();

  /** Remembers the ground a piece was standing on before a hand took it off the table. */
  pickedUp(piece: GameCharacter): void {
    const cell = this.cellOf(piece);
    if (cell < 0) this.lifted.delete(piece.identifier);
    else this.lifted.set(piece.identifier, cell);
  }

  /**
   * Springs whatever the piece was put down on, and whatever it was carried over to get there.
   *
   * A piece carried by hand takes no way of its own: it leaves one cell and arrives at another,
   * and whatever lies between was never walked so far as the table is concerned. Left at that,
   * ground that waits for a walk to end and ground that goes off in passing come to the same
   * thing, and a hand crossing four cells of a swamp wades none of it.
   *
   * A room may ask for the way to be worked out instead: the shortest walk from where the piece
   * was lifted to where it was set down, going round whatever it could not have walked through.
   * Guessed rather than watched, which is why it is asked for rather than assumed — a master
   * shifting a dozen monsters into place would otherwise spring every trap between.
   */
  putDown(piece: GameCharacter): TriggerFiring[] {
    const from = this.lifted.get(piece.identifier);
    this.lifted.delete(piece.identifier);
    const table = this.tableSelecter.viewTable;
    if (from === undefined || !table || table.gridSize <= 0) return [];
    const grid = moveGridOf(table);
    const to = this.cellOf(piece);
    if (to < 0 || to === from) return [];
    return this.walked(piece, grid, this.carriedWay(piece, grid, from, to));
  }

  /**
   * The way a hand is taken to have carried a piece along, which is the shortest walk it could
   * have made. The two ends alone where the room has not asked, or where no such walk exists.
   */
  private carriedWay(piece: GameCharacter, grid: CellGrid, from: number, to: number): number[] {
    const rules = this.roomRules.rulesFor(this.tableSelecter.viewTable);
    if (!rules.handTracesWay) return [from, to];
    const terms = this.moveRange.termsOf(piece);
    if (!terms) return [from, to];
    // A hand is not spending movement, so nothing is priced: the only bound is the board, and
    // a way that ran out halfway would leave the far end of it unaccounted for.
    const budget = cellCount(grid);
    // Only the walls are kept. What an enemy holds and what a piece may stop on are answers
    // about walking, and a hand did not walk.
    const walls = terms.walls ?? null;
    const way = cheapestPath(grid, from, to, budget, (index) => terms.blocked.get(index), {
      diagonals: terms.options.diagonals,
      costOf: walls
        ? (index, step) => (crossesWall(grid, walls, step, index) ? Number.POSITIVE_INFINITY : 1)
        : undefined,
    });
    return way && way.length > 1 ? way : [from, to];
  }

  /**
   * The round the table is counting, or -1 where it is counting none.
   *
   * Read rather than asked of whoever keeps the round, so that the ground and the round do not
   * have to know about one another: the ground only needs a number that changes when the round
   * does.
   */
  private round(): number {
    const held = this.objectStore.get<TurnState>('TurnState');
    return held instanceof TurnState ? held.round : -1;
  }

  private cellOf(piece: GameCharacter): number {
    const table = this.tableSelecter.viewTable;
    if (!table || table.gridSize <= 0 || table.width <= 0 || table.height <= 0) return -1;
    const grid = moveGridOf(table);
    return pieceCellOf(grid, piece, table.gridSize);
  }

  /**
   * Springs whatever the piece walked onto, and answers with what went off.
   *
   * The way is given cell by cell, beginning where the piece set out from: ground under the
   * first cell is ground the piece was already standing on, and standing still springs
   * nothing. Ground that waits for the walk to end takes only the last cell.
   *
   * Ground that goes off the moment it is stepped on goes off for every cell of it that is
   * stepped on. Wading four cells of a poison swamp is four steps in poison, and a swamp that
   * charged once for the crossing would be a swamp it paid to wade the long way through.
   */
  walked(piece: GameCharacter, grid: CellGrid, way: readonly number[]): TriggerFiring[] {
    if (way.length < 2) return [];

    const walked = way.slice(1);
    const firings: TriggerFiring[] = [];
    for (const [index, cell] of walked.entries()) {
      firings.push(...this.stepped(piece, grid, cell, index === walked.length - 1, way[index]));
    }
    return firings;
  }

  /**
   * One step of a walk, sprung as the piece arrives on the cell rather than once it is done.
   *
   * A walk drawn cell by cell is walked cell by cell, and a trap under the second cell of it
   * goes off while the piece is standing on the second cell. Springing them all at the end
   * would land four explosions on the far side of a swamp the piece waded through.
   *
   * Only the two moments a walk reaches are asked about. Ground that answers to the round is not
   * ground a walk reaches, since crossing a fire is not standing in one, and ground that is a
   * switch goes off when it is pressed, never underfoot. The step is told on this device after the
   * ground has gone off (`pieceStepped$`), for what answers a piece coming near, with the cell it
   * came from: -1 where that is not known. What the ground did is taken back on its own, ahead of the
   * move that set it off.
   */
  stepped(piece: GameCharacter, grid: CellGrid, cell: number, ending: boolean, from = -1): TriggerFiring[] {
    const wants = (trigger: TableTrigger) => trigger.firesOn === 'enter' || (trigger.firesOn === 'stop' && ending);
    return this.springing(piece, grid, cell, wants, () => {
      const firings = this.history.recordApart(() => this.fire(piece, grid, cell, ending, wants));
      emitPieceStepped({ piece: piece.identifier, from, cell, ending });
      return firings;
    });
  }

  /**
   * Springs the ground over a cell that goes off only as a walk ends, for a piece that has come to rest there
   * after steps none of which was known to be the last.
   */
  rested(piece: GameCharacter, grid: CellGrid, cell: number): TriggerFiring[] {
    const wants = (trigger: TableTrigger) => trigger.firesOn === 'stop';
    return this.springing(piece, grid, cell, wants, () => {
      const firings = this.history.recordApart(() => this.fire(piece, grid, cell, true, wants));
      emitPieceStepped({ piece: piece.identifier, from: cell, cell, ending: true });
      return firings;
    });
  }

  /**
   * Springs whatever the piece is standing on as a turn of theirs opens or closes.
   *
   * Ground that burns, chokes or heals is ground a piece stands in rather than ground it
   * crosses, and no counting of steps says how long it stood there. The round says it: the
   * piece that is up is the piece the ground has hold of.
   *
   * The round hands the moment in rather than being asked for it, so that nothing here has to
   * know how a table counts its turns.
   */
  standingOn(piece: GameCharacter, moment: TriggerMoment): TriggerFiring[] {
    const table = this.tableSelecter.viewTable;
    if (!table || table.gridSize <= 0 || table.width <= 0 || table.height <= 0) return [];
    const grid = moveGridOf(table);
    const cell = pieceCellOf(grid, piece, table.gridSize);
    if (cell < 0) return [];
    const wants = (trigger: TableTrigger) => trigger.firesOn === moment;
    return this.springing(piece, grid, cell, wants, () => this.fire(piece, grid, cell, true, wants));
  }

  /** Fetches what sets ground off ahead of the first piece of ground a piece walks into, as the table has it once the app has started. */
  fetchSpringAhead(): Promise<void> {
    return fetchSpring().then(
      (type) => {
        this.spring ??= this.injector.get(type);
      },
      () => undefined
    );
  }

  /**
   * Runs `work`, which sets off the ground over a cell, and answers with what went off.
   *
   * Run at once where what sets ground off is at hand, or where no ground over the cell would go off
   * and nothing is waiting on it. Otherwise it waits for that to be fetched, behind whatever was
   * already waiting, and nothing is answered: the step or the turn still springs what it found, in
   * the order it came, and is still told after it.
   */
  private springing(
    piece: GameCharacter,
    grid: CellGrid,
    cell: number,
    wants: (trigger: TableTrigger) => boolean,
    work: () => TriggerFiring[]
  ): TriggerFiring[] {
    if (this.spring || (!this.waiting && !this.anyAnswers(piece, grid, cell, wants))) return work();
    const waiting = (this.waiting ?? this.fetchSpringAhead())
      .then(() => {
        work();
      })
      .catch(() => undefined);
    this.waiting = waiting;
    void waiting.then(() => {
      if (this.waiting === waiting) this.waiting = null;
    });
    return [];
  }

  /** Whether any ground over the cell answers to `wants` and would go off under the piece, what it asks of the piece aside. */
  private anyAnswers(
    piece: GameCharacter,
    grid: CellGrid,
    cell: number,
    wants: (trigger: TableTrigger) => boolean
  ): boolean {
    const under = tableCellsOf(grid, cell);
    const round = this.round();
    return triggersOn(this.tableSelecter.viewTable).some((trigger) =>
      this.answers(trigger, piece, under, round, wants)
    );
  }

  /**
   * Whether a piece of ground over the cells, on the storey the piece is on, answers to `wants` and has a go left for
   * the piece this round, what it asks of the piece aside. Asked again for each piece of ground as the ground over a
   * cell is sprung: ground with one go in it is spent by the first cell of it.
   */
  private answers(
    trigger: TableTrigger,
    piece: GameCharacter,
    under: readonly { col: number; row: number }[],
    round: number,
    wants: (trigger: TableTrigger) => boolean
  ): boolean {
    return (
      trigger.hasGoFor(piece.identifier, round) &&
      under.some(({ col, row }) => trigger.covers(col, row)) &&
      wants(trigger) &&
      triggerCatches(trigger.catches, piece.isNpc) &&
      storeyOf(trigger) === this.storeys.storeyOf(piece)
    );
  }

  /**
   * Every piece of ground over one cell that answers to `wants`, sprung in the order it is laid. On
   * a grid of squares, ground over any of the table's cells in the square is sprung, once each.
   * Ground whose conditions the piece does not meet is passed over, its goes kept. Nothing goes off
   * where what sets ground off could not be fetched.
   */
  private fire(
    piece: GameCharacter,
    grid: CellGrid,
    cell: number,
    ending: boolean,
    wants: (trigger: TableTrigger) => boolean
  ): TriggerFiring[] {
    const spring = this.spring;
    const table = this.tableSelecter.viewTable;
    const under = tableCellsOf(grid, cell);
    const firings: TriggerFiring[] = [];
    const round = this.round();
    if (!spring) return firings;
    for (const trigger of triggersOn(table)) {
      if (!this.answers(trigger, piece, under, round, wants)) continue;
      if (!spring.meets(trigger, piece)) {
        spring.passOver(trigger, piece);
        continue;
      }
      firings.push(spring.spring(trigger, piece, round));
      // Last of all, so the room reads what happened before the piece is gone from the place it
      // happened in.
      if (ending) this.carry(trigger, piece);
    }
    return firings;
  }

  /**
   * Carries the piece away to the cell the ground names.
   *
   * Only ground a walk ends on carries anybody. A piece lifted off the board halfway along a
   * way it was drawn would leave the rest of that way to be walked from somewhere it no longer
   * is, and the walk would finish in a place nobody chose. It also settles what happens when
   * one pitfall opens onto another: the walk is over, so the second is ground for another
   * move to find.
   *
   * While {@link carryingAfter} holds the carrying back, the carry is noted rather than made, once
   * for whatever is carried as one, the first ground to carry it winning.
   */
  private carry(trigger: TableTrigger, piece: GameCharacter): void {
    if (!trigger.warps) return;
    const landing = this.landing(trigger);
    const height = trigger.warpLanding;
    if (this.heldCarries) {
      const carried = this.links.rideChainOf(piece).at(-1) ?? piece;
      if (!this.heldCarries.has(carried.identifier)) {
        this.heldCarries.set(carried.identifier, {
          piece,
          col: trigger.warpCol,
          row: trigger.warpRow,
          table: landing,
          height,
        });
      }
      return;
    }
    this.carryTo(piece, trigger.warpCol, trigger.warpRow, landing, height);
  }

  /** The carries ground made while {@link carryingAfter} holds them back, by what is carried; null otherwise. */
  private heldCarries: Map<
    string,
    { piece: GameCharacter; col: number; row: number; table: GameTable | null; height: CarryHeight }
  > | null = null;

  /**
   * Runs `work`, holding back every carry the ground sprung in it makes until it is done, then
   * carrying whatever is carried as one once. Ground sprung for the pieces taking or leaving one turn
   * all goes off where they stand, a rider and its mount and its parts alike, before any of them is
   * carried away; and ground where they land is ground for another move to find.
   */
  carryingAfter<T>(work: () => T): T {
    if (this.heldCarries) return work();
    this.heldCarries = new Map();
    try {
      return work();
    } finally {
      const held = [...this.heldCarries.values()];
      this.heldCarries = null;
      for (const carry of held) {
        try {
          this.carryTo(carry.piece, carry.col, carry.row, carry.table, carry.height);
        } catch {
          // A carry that will not go is no reason for the others, or the round, to stop.
        }
      }
    }
  }

  /**
   * Sets a piece down on a cell of a table, and turns the room's view to that table where it is not
   * the one being looked at, since a piece stands on every table at once and what changes is which
   * one the room is looking at.
   *
   * A piece riding a mount, or a part of a body, is carried as the mount or the body it goes with,
   * set down on the cell itself; one held on to by another on the table is carried alone. On a table
   * counting squares of several cells what is carried goes on the square holding the cell, and where
   * the table keeps its pieces to the cells, on the cell itself as near as the square allows. What
   * goes where it goes, its parts, what rides it and what it holds, goes along, stood by the cells of
   * the table the room then looks at; the piece and what it rides go along held fast or not.
   *
   * The piece is set down on top of whatever stands on the cell of the table it lands on, as walking
   * onto it would stand it, a face too sheer to climb included (`setDownHeightAt`), or at the height
   * given, in cells. What goes along keeps its own height, as it does when the piece walks.
   */
  carryTo(piece: GameCharacter, col: number, row: number, table: GameTable | null, height: CarryHeight = null): void {
    if (!table || table.gridSize <= 0 || table.width <= 0 || table.height <= 0) return;
    const grid = moveGridOf(table);
    const at = { col: Math.round(col), row: Math.round(row) };
    const to = cellHolding(grid, at.col, at.row);
    // Ground pointing off the board carries nobody: a piece set down outside it would be a
    // piece nothing on the table could reach.
    if (to < 0) return;
    const chain = this.links.rideChainOf(piece);
    const carried = chain[chain.length - 1];
    const floors = table.identifier !== this.tableSelecter.viewTableIdentifier;
    const keeps = isSquareGrid(grid) && grid.keepsToCells;
    const corner = keeps
      ? pieceCornerInSquare(grid, carried, table.gridSize, to, {
          x: (at.col + 0.5) * table.gridSize,
          y: (at.row + 0.5) * table.gridSize,
        })
      : pieceCornerOn(grid, carried, table.gridSize, to);
    const there = keeps ? standsAt(carried, corner) : pieceCellOf(grid, carried, table.gridSize) === to;
    const half = (Math.max(1, carried.size) * table.gridSize) / 2;
    // Nobody is carried up through the floor over them by not being told how high.
    const storey = floors ? 1 : this.storeys.storeyOf(carried);
    const under = table.terrains.filter((terrain) => storeyOf(terrain) <= storey);
    const z =
      height === null
        ? setDownHeightAt(under, table.gridSize, corner.x + half, corner.y + half, table.gridType)
        : height * table.gridSize;
    if (!floors && there) {
      if (carried.posZ !== z) {
        carried.posZ = z;
        carried.update();
      }
      this.links.carryBound(carried);
      this.links.standChainOn(chain);
      return;
    }
    carried.location = { name: carried.location.name, x: corner.x, y: corner.y };
    carried.posZ = z;
    carried.update();
    // Turned to last, so that the room arrives to find the piece already standing where it fell.
    if (floors) {
      this.tableSelecter.viewTableIdentifier = table.identifier;
      this.tableBgm.playFor(table);
    }
    this.links.carryBoundOntoFloor([carried]);
    this.links.standChainOn(chain);
  }

  /**
   * The table a pitfall opens onto: the one it names, or the one it is painted on.
   *
   * Ground naming a table this room has never had - a scene painted in one room and opened in
   * another - opens onto the table it lies on instead, which is a hole in the floor rather
   * than a hole in nothing.
   */
  private landing(trigger: TableTrigger): GameTable | null {
    const named = trigger.warpTable.trim();
    if (named.length > 0) {
      const found = this.objectStore.get<GameTable>(named);
      if (found instanceof GameTable) return found;
    }
    return this.tableSelecter.viewTable;
  }
}

let fetchingSpring: Promise<Type<TriggerSpringService>> | null = null;

/** Fetches what sets ground off, once for the app, and again where it failed. */
function fetchSpring(): Promise<Type<TriggerSpringService>> {
  fetchingSpring ??= import('@axe/application/tabletop/trigger-spring.service').then(
    (m) => m.TriggerSpringService,
    (error: unknown) => {
      fetchingSpring = null;
      throw error;
    }
  );
  return fetchingSpring;
}
