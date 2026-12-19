import { inject, Injectable, Injector } from '@angular/core';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { StatusAilmentService } from '@axe/application/character/status-ailment.service';
import { ChatMessageService } from '@axe/application/chat/chat-message.service';
import { encodeI18nMessage } from '@axe/application/i18n/i18n-message';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { NamedCueService } from '@axe/application/media/named-cue.service';
import { TableBgmService } from '@axe/application/media/table-bgm.service';
import { TableHistoryService } from '@axe/application/tabletop/history/table-history.service';
import { MoveRangeService } from '@axe/application/tabletop/move-range.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import { RoomRulesService } from '@axe/application/tabletop/room-rules.service';
import { SwitchFlagService } from '@axe/application/tabletop/switch-flag.service';
import { TriggerRollOutcome, TriggerRollService } from '@axe/application/tabletop/trigger-roll.service';
import { emitPieceStepped } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { writeElementField } from '@axe/domain/character/alias-mate-follow';
import { GameCharacter } from '@axe/domain/character/game-character';
import { newStatusAilment } from '@axe/domain/character/status-ailment';
import { DataElement } from '@axe/domain/data/data-element';
import { findReferencedElement } from '@axe/domain/data/element-reference';
import { switchSheetValueOf } from '@axe/domain/tabletop/board-switch/switch-sheet';
import { cellCount, CellGrid } from '@axe/domain/tabletop/fog/cell-grid';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { CarryHeight } from '@axe/domain/tabletop/move/carry-height';
import { crossesWall } from '@axe/domain/tabletop/move/cell-walls';
import { cheapestPath } from '@axe/domain/tabletop/move/cheapest-path';
import { setDownHeightAt } from '@axe/domain/tabletop/move/landing-height';
import { cellHolding, isSquareGrid, moveGridOf, tableCellsOf } from '@axe/domain/tabletop/move/move-grid';
import { asMoveMode } from '@axe/domain/tabletop/move/move-mode';
import { pieceCellOf, pieceCornerInSquare, pieceCornerOn, standsAt } from '@axe/domain/tabletop/move/piece-on-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { TableTrigger, triggersOn } from '@axe/domain/tabletop/table-trigger';
import { triggerConditionsMet } from '@axe/domain/tabletop/trigger-conditions';
import { rollTriggerAmount, triggerCatches, TriggerMoment, triggerPassTake } from '@axe/domain/tabletop/trigger-event';
import { fillTriggerFormula, mayBeTriggerBotRoll, readTriggerTarget } from '@axe/domain/tabletop/trigger-formula';
import { fillTriggerLine, TriggerLineValues } from '@axe/domain/tabletop/trigger-line';
import { triggerReduceFormula, triggerResultFor } from '@axe/domain/tabletop/trigger-rules';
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

/** What a firing changed where no resource was changed, or none yet. */
const UNCHANGED: Pick<TriggerFiring, 'taken' | 'from' | 'left' | 'most' | 'reduced'> = {
  taken: 0,
  from: '',
  left: null,
  most: null,
  reduced: null,
};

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
  private readonly chat = inject(ChatMessageService);
  private readonly ailments = inject(StatusAilmentService);
  private readonly moveRange = inject(MoveRangeService);
  private readonly cues = inject(NamedCueService);
  private readonly objectStore = inject(ObjectStore);
  private readonly tableBgm = inject(TableBgmService);
  private readonly t = inject(TRANSLATE_FN);
  private readonly names = inject(PieceNameService);
  private readonly links = inject(PieceLinksService);
  private readonly history = inject(TableHistoryService);
  private readonly flags = inject(SwitchFlagService);
  private readonly injector = inject(Injector);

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
    const firings = this.history.recordApart(() =>
      this.fire(
        piece,
        grid,
        cell,
        ending,
        (trigger) => trigger.firesOn === 'enter' || (trigger.firesOn === 'stop' && ending)
      )
    );
    emitPieceStepped({ piece: piece.identifier, from, cell, ending });
    return firings;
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
    return this.fire(piece, grid, cell, true, (trigger) => trigger.firesOn === moment);
  }

  /**
   * Every piece of ground over one cell that answers to `wants`, sprung in the order it is laid. On
   * a grid of squares, ground over any of the table's cells in the square is sprung, once each.
   * Ground whose conditions the piece does not meet is passed over, its goes kept.
   */
  private fire(
    piece: GameCharacter,
    grid: CellGrid,
    cell: number,
    ending: boolean,
    wants: (trigger: TableTrigger) => boolean
  ): TriggerFiring[] {
    const table = this.tableSelecter.viewTable;
    const under = tableCellsOf(grid, cell);
    const firings: TriggerFiring[] = [];
    const round = this.round();
    for (const trigger of triggersOn(table)) {
      // Asked again each time: ground with one go in it is spent by the first cell of it.
      if (!trigger.hasGoFor(piece.identifier, round)) continue;
      if (!under.some(({ col, row }) => trigger.covers(col, row))) continue;
      if (!wants(trigger)) continue;
      if (!triggerCatches(trigger.catches, piece.isNpc)) continue;
      if (!this.meets(trigger, piece)) {
        this.passOver(trigger, piece);
        continue;
      }
      firings.push(this.spring(trigger, piece, ending, round));
    }
    return firings;
  }

  /** Whether everything the ground asks of the piece walking in holds, so that it goes off. */
  private meets(trigger: TableTrigger, piece: GameCharacter): boolean {
    const conditions = trigger.ruleBook.conditions;
    if (conditions.length < 1) return true;
    return triggerConditionsMet(conditions, {
      sheet: (name) => switchSheetValueOf(piece, name)?.amount ?? null,
      carries: (name) => name.length > 0 && piece.buffs.find(name) !== null,
      moveMode: asMoveMode(piece.moveMode),
      flag: (name) => this.flags.valueOf(name),
    });
  }

  /**
   * Says the line the ground was given for a piece it did not go off under, if any. Nothing else
   * happens: the piece keeps what it has, and the ground keeps its goes.
   */
  private passOver(trigger: TableTrigger, piece: GameCharacter): void {
    const said = trigger.ruleBook.unmetSay.trim();
    if (said.length < 1) return;
    try {
      this.tell(
        trigger,
        fillTriggerLine(said, {
          piece: this.names.said(piece),
          resource: '',
          amount: 0,
          reduced: null,
          left: null,
          most: null,
        })
      );
    } catch {
      // Unsaid, the ground has still let the piece by.
    }
  }

  /**
   * Sets the ground off under the piece. Where it asks for a roll the dice bot makes, the roll is made
   * as the piece and the resource is left alone until the dice are in (`rollThenChange`); everything
   * else the ground does is done at once.
   */
  private spring(trigger: TableTrigger, piece: GameCharacter, ending: boolean, round: number): TriggerFiring {
    const sheet = this.sheetOf(piece);
    const asked = this.botRollOf(trigger);
    const thrown = asked === null ? this.throwFor(trigger, sheet.fill) : null;
    const change = asked === null ? this.change(trigger, piece, sheet.fill, thrown?.made ?? false) : UNCHANGED;
    this.leave(trigger, piece);
    trigger.spend(piece.identifier, round);
    // Ground that was to give itself away does so by being seen, which is the one change to it
    // the room is allowed to notice.
    if (trigger.reveals && !trigger.found) trigger.found = true;
    const firing: TriggerFiring = {
      trigger,
      ...change,
      rolled: thrown ? thrown.rolled : null,
      formula: thrown ? thrown.formula : '',
      bar: thrown ? thrown.bar : null,
      made: thrown ? thrown.made : false,
    };
    // Neither the show nor the telling is what the ground is for, so neither is allowed to
    // stop it: a room with no chat tab yet, or an effect that will not play, still takes the
    // damage it was walked into.
    try {
      this.play(firing, piece);
    } catch {
      // The effect is a flourish; the ground did its work either way.
    }
    try {
      this.announce(firing, piece, asked !== null);
    } catch {
      // Said or unsaid, the resource has already changed.
    }
    if (asked === null) this.followUp(firing, piece);
    this.tellMissing(trigger, piece, sheet.missing);
    if (asked !== null) void this.rollThenChange(trigger, piece, asked);
    // Last of all, so the room reads what happened before the piece is gone from the place it
    // happened in.
    if (ending) this.carry(trigger, piece);
    return firing;
  }

  /**
   * Reads numbers off the piece's sheet by name into what the ground writes in braces, noting each
   * name the sheet holds none under.
   */
  private sheetOf(piece: GameCharacter): { fill: (formula: string) => string; missing: string[] } {
    const missing: string[] = [];
    const fill = (formula: string): string => {
      const filled = fillTriggerFormula(formula, (name) => switchSheetValueOf(piece, name)?.amount ?? null);
      for (const name of filled.missing) if (!missing.includes(name)) missing.push(name);
      return filled.text;
    };
    return { fill, missing };
  }

  /**
   * Changes the resource the ground names by what it takes, or by what it takes where the roll was
   * made, and answers with what changed. Damage has what the ground takes off it for the piece taken
   * off first, and is never brought below nought by it; what is given back has nothing taken off.
   */
  private change(
    trigger: TableTrigger,
    piece: GameCharacter,
    fill: (formula: string) => string,
    made: boolean
  ): Pick<TriggerFiring, 'taken' | 'from' | 'left' | 'most' | 'reduced'> {
    const full = rollTriggerAmount(fill(trigger.amount));
    const landing = made ? triggerPassTake(fill(trigger.passAmount), full) : full;
    const reduced = landing > 0 ? this.reductionOf(trigger, fill) : null;
    const taken = reduced === null ? landing : Math.max(0, landing - reduced);
    const held = this.resourceOf(piece, trigger.element);
    if (!held) return { ...UNCHANGED, taken, reduced };
    const current = Number(held.currentValue);
    const start = Number.isFinite(current) ? current : 0;
    const most = Number(held.value);
    const next = start - taken;
    // Given back rather than taken, a resource stops at the full it was written with, and one already
    // past it is not brought down.
    writeElementField(
      held,
      'currentValue',
      taken < 0 && Number.isFinite(most) ? Math.max(start, Math.min(most, next)) : next
    );
    const now = Number(held.currentValue);
    return {
      taken,
      reduced,
      from: held.name,
      left: Number.isFinite(now) ? now : null,
      most: String(held.value).trim().length > 0 && Number.isFinite(most) ? most : null,
    };
  }

  /**
   * What the ground takes off damage for the piece: a number, or a value on its sheet, read as nought
   * where the sheet holds none. Null where the ground takes nothing off.
   */
  private reductionOf(trigger: TableTrigger, fill: (formula: string) => string): number | null {
    const formula = triggerReduceFormula(trigger.ruleBook.reduce);
    if (formula.length < 1) return null;
    return readTriggerTarget(fill(formula)) ?? 0;
  }

  /** Does what follows the change, as `follow` tells, without letting it stop the ground. */
  private followUp(firing: TriggerFiring, piece: GameCharacter): void {
    try {
      this.follow(firing, piece);
    } catch {
      // What follows is told and shown; the ground did its work either way.
    }
  }

  /**
   * The line the ground asks the piece to roll through the dice bot, or null where it asks no such
   * thing: where it asks nothing, throws for itself, or asks in words no dice bot rolls.
   */
  private botRollOf(trigger: TableTrigger): string | null {
    const asked = trigger.check.trim();
    if (asked.length < 1 || this.throwsItself(trigger)) return null;
    return mayBeTriggerBotRoll(asked) ? asked : null;
  }

  /** Whether the ground throws its own dice against a number, rather than asking for a roll. */
  private throwsItself(trigger: TableTrigger): boolean {
    return trigger.checkRoll.trim().length > 0 && trigger.checkTarget.trim().length > 0;
  }

  /**
   * Rolls what the ground asks as the piece through its dice bot, secretly where the ground is quiet,
   * and once the dice are in changes the resource by how the roll came out: by what is taken where the
   * roll was made, and by the whole amount otherwise. A roll nothing answers in time counts as missed,
   * and the master alone is told so; a line the dice bot will not roll after all is asked for as words
   * are, the whole amount being taken. The change is taken back on its own, and is not made to a piece
   * no longer in the room.
   */
  private async rollThenChange(trigger: TableTrigger, piece: GameCharacter, line: string): Promise<void> {
    let outcome: TriggerRollOutcome;
    try {
      outcome = await this.injector.get(TriggerRollService).roll(piece, trigger.silent ? `S${line}` : line);
    } catch {
      outcome = 'unanswered';
    }
    if (this.objectStore.get(piece.identifier) !== piece) return;
    this.history.recordApart(() => {
      const sheet = this.sheetOf(piece);
      const made = outcome === 'made';
      const firing: TriggerFiring = {
        trigger,
        ...this.change(trigger, piece, sheet.fill, made),
        rolled: null,
        formula: '',
        bar: null,
        made,
      };
      try {
        const called = this.calledOf(trigger);
        if (outcome === 'unanswered') this.tellMaster(this.said('unanswered', trigger, piece));
        if (outcome === 'unrolled') this.ask(trigger, piece, called);
        this.announceChange(firing, piece, called);
      } catch {
        // Said or unsaid, the resource has already changed.
      }
      this.followUp(firing, piece);
      this.tellMissing(trigger, piece, sheet.missing);
    });
  }

  /** Tells the master alone which names the ground wrote that the piece's sheet holds no number under. */
  private tellMissing(trigger: TableTrigger, piece: GameCharacter, missing: readonly string[]): void {
    if (missing.length < 1) return;
    try {
      this.tellMaster(
        encodeI18nMessage('feature.tabletop.trigger.missingValue', {
          trigger: this.calledOf(trigger),
          piece: this.names.said(piece),
          names: missing.map((name) => `{${name}}`).join(' '),
        })
      );
    } catch {
      // Untold, the names were still read as nought.
    }
  }

  /** A line naming the ground and the piece, under one of the ground's keys. */
  private said(key: string, trigger: TableTrigger, piece: GameCharacter): string {
    return encodeI18nMessage(`feature.tabletop.trigger.${key}`, {
      trigger: this.calledOf(trigger),
      piece: this.names.said(piece),
    });
  }

  /** What the ground is called in the chat: its name, or the word for an unnamed one. */
  private calledOf(trigger: TableTrigger): string {
    const name = trigger.name.trim();
    return name.length > 0 ? name : encodeI18nMessage('feature.tabletop.trigger.unnamed');
  }

  /** Writes one line the master alone reads, sent from nobody, as a quiet trap's lines are. */
  private tellMaster(text: string): void {
    this.chat.sendSystemNotice('trigger', text, { secret: true });
  }

  /**
   * The roll the ground makes for itself, or nothing where it asks for one instead.
   *
   * Thrown only where the ground has both dice to throw and a number to reach: a throw with
   * nothing to clear settles nothing, and the ground is better off asking for it.
   */
  private throwFor(
    trigger: TableTrigger,
    fill: (formula: string) => string
  ): { rolled: number; made: boolean; formula: string; bar: number } | null {
    if (!this.throwsItself(trigger)) return null;
    const bar = readTriggerTarget(fill(trigger.checkTarget));
    if (bar === null) return null;
    const formula = fill(trigger.checkRoll.trim());
    const rolled = rollTriggerAmount(formula);
    return { rolled, made: rolled >= bar, formula, bar };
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
    const z =
      height === null
        ? setDownHeightAt(table.terrains, table.gridSize, corner.x + half, corner.y + half, table.gridType)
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

  /**
   * Leaves the piece in whatever state the ground was told to leave it in.
   *
   * The state is looked up in the room's list so that a poison painted once is the same poison
   * everywhere. A name the room has never heard of is put on all the same, as a plain mark: a
   * master who types one in is naming a state rather than asking the room for one.
   */
  private leave(trigger: TableTrigger, piece: GameCharacter): void {
    const named = trigger.ailment.trim();
    if (named.length < 1) return;
    const known = this.ailments.ailments().find((held) => held.name === named);
    const held = known ?? newStatusAilment(named);
    const rounds = Math.max(0, Math.floor(trigger.ailmentRounds));
    this.ailments.plant(piece, rounds > 0 ? { ...held, rounds } : held);
  }

  /**
   * Sets off whatever the ground was told to play, on the piece that set it off.
   *
   * Each of the three is tried on its own, so a cut-in nobody has made does not take the sound
   * down with it.
   */
  private play(firing: TriggerFiring, piece: GameCharacter): void {
    const trigger = firing.trigger;
    this.cues.playEffect(trigger.effect, [piece]);
    this.cues.playSound(trigger.sound);
    this.cues.launchCutIn(trigger.cutIn);
  }

  /**
   * Says in the room that the ground went off.
   *
   * Ground that nobody was shown is still ground that took something, and a table that is not
   * told has no way of knowing whether anything happened at all. What is said is what was
   * taken and from whom, never where the ground was: a trap that announces its own cell is a
   * trap the party has found.
   *
   * Ground given a line of its own says that instead of saying merely that it went off, and
   * still says what it took on a line after it: the description is the master's telling, and
   * what a piece lost is the table's reckoning (`announceChange`).
   *
   * Ground rolling through the dice bot asks for nothing and does not say it was walked into, the
   * roll saying both; what it took is said once the dice are in.
   */
  private announce(firing: TriggerFiring, piece: GameCharacter, rolling: boolean): void {
    const trigger = firing.trigger;
    const called = this.calledOf(trigger);
    const said = trigger.say.trim();
    if (said.length > 0)
      this.tell(trigger, encodeI18nMessage('feature.tabletop.trigger.said', { trigger: called, say: said }));
    if (firing.rolled !== null) {
      this.tell(
        trigger,
        encodeI18nMessage('feature.tabletop.trigger.rolled', {
          trigger: called,
          piece: this.names.said(piece),
          formula:
            firing.formula.length > 0
              ? encodeI18nMessage('feature.tabletop.trigger.rolledFormula', { formula: firing.formula })
              : '',
          rolled: firing.rolled,
          target: firing.bar ?? '',
          outcome: encodeI18nMessage(firing.made ? 'feature.tabletop.trigger.made' : 'feature.tabletop.trigger.missed'),
        })
      );
    }
    if (!rolling) this.ask(trigger, piece, called);
    if (this.announceChange(firing, piece, called)) return;
    // Ground that took nothing and described nothing still says it was walked into, or a table
    // would have no way of telling a trap that did nothing from ground that is not trapped.
    if (said.length < 1 && !rolling)
      this.tell(
        trigger,
        encodeI18nMessage('feature.tabletop.trigger.sprang', { trigger: called, piece: this.names.said(piece) })
      );
  }

  /**
   * Says what the ground took from or gave back to the resource, ending with what is left of it, or
   * the line the ground was given for that (`tookSay`), its words in braces filled in. Answers whether
   * it said anything, which it does not where no resource was changed.
   */
  private announceChange(firing: TriggerFiring, piece: GameCharacter, called: string): boolean {
    if (firing.from.length < 1) return false;
    const written = firing.trigger.tookSay.trim();
    this.tell(
      firing.trigger,
      written.length > 0
        ? fillTriggerLine(written, this.lineValues(firing, piece))
        : encodeI18nMessage('feature.tabletop.trigger.tookFrom', {
            trigger: called,
            piece: this.names.said(piece),
            amount: Math.abs(firing.taken),
            element: firing.from,
            verb: encodeI18nMessage(
              firing.taken < 0 ? 'feature.tabletop.trigger.gave' : 'feature.tabletop.trigger.took'
            ),
            cut:
              firing.reduced === null
                ? ''
                : encodeI18nMessage('feature.tabletop.trigger.reducedBy', { amount: firing.reduced }),
            after: this.leftLine(firing),
          })
    );
    return true;
  }

  /**
   * What is left of the resource the ground changed, as the room's own line ends with it: the full
   * after it where the resource has one. Nothing where nothing was changed.
   */
  private leftLine(firing: TriggerFiring): string {
    if (firing.left === null) return '';
    const key = firing.most === null ? 'feature.tabletop.trigger.leftOnly' : 'feature.tabletop.trigger.leftOf';
    return encodeI18nMessage(key, { element: firing.from, left: firing.left, most: firing.most });
  }

  /** What a line written for the ground fills its words in braces with. */
  private lineValues(firing: TriggerFiring, piece: GameCharacter): TriggerLineValues {
    return {
      piece: this.names.said(piece),
      resource: firing.from,
      amount: Math.abs(firing.taken),
      reduced: firing.reduced,
      left: firing.left,
      most: firing.most,
    };
  }

  /**
   * Does the first of the ground's results, from the top, that the piece now passes: says its line,
   * plays its sound and its cut-in. What is weighed is the piece as the ground left it.
   */
  private follow(firing: TriggerFiring, piece: GameCharacter): void {
    const result = triggerResultFor(firing.trigger.ruleBook.results, {
      left: firing.left,
      most: firing.most,
      sheet: (name) => switchSheetValueOf(piece, name)?.amount ?? null,
    });
    if (!result) return;
    const said = result.say.trim();
    if (said.length > 0) this.tell(firing.trigger, fillTriggerLine(said, this.lineValues(firing, piece)));
    this.cues.playSound(result.sound);
    this.cues.launchCutIn(result.cutIn);
  }

  /**
   * Asks whoever walked in for the roll the ground wants of them.
   *
   * Asked for rather than rolled. Which dice a table throws, and what counts as making it, are
   * the game's business: a piece of ground that rolled for itself would have to know one game's
   * terms, and a room playing another would be handed an answer in the wrong language.
   */
  private ask(trigger: TableTrigger, piece: GameCharacter, called: string): void {
    const asked = trigger.check.trim();
    if (asked.length < 1) return;
    // Ground that threw for itself has already said what it rolled; asking as well would have
    // the room roll for something already settled.
    if (this.throwsItself(trigger)) return;
    const target = trigger.checkTarget.trim();
    const key = target.length > 0 ? 'feature.tabletop.trigger.asksFor' : 'feature.tabletop.trigger.asks';
    this.tell(
      trigger,
      encodeI18nMessage(key, { trigger: called, piece: this.names.said(piece), check: asked, target })
    );
  }

  /**
   * Writes one line for a piece of ground, held back from the room where the ground is quiet.
   *
   * A held-back line is sent whole and kept from the room by the view, so the master reads it
   * and nobody else does. It is sent from nobody in particular on purpose: sent from the seat
   * that moved, the very player who was not to notice would be the one who could read it.
   */
  private tell(trigger: TableTrigger, text: string): void {
    this.chat.sendSystemNotice('trigger', text, { secret: trigger.silent });
  }

  private resourceOf(piece: GameCharacter, name: string): DataElement | null {
    const root = piece.rootDataElement;
    if (!root || name.length < 1) return null;
    const held = findReferencedElement(root, name);
    return held && held.isNumberResource ? held : null;
  }
}
