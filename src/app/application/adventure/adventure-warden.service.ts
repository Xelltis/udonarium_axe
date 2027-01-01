import { inject, Injectable, signal } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureLookoutService, type WalkPlan } from '@axe/application/adventure/adventure-lookout.service';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { PieceNameService } from '@axe/application/character/piece-name.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { HeldPlacesService } from '@axe/application/tabletop/held-places.service';
import type { MoveWarden } from '@axe/application/tabletop/move-warden.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { ObjectStore } from '@axe/core/sync/object-store';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import { askGoingOn } from '@axe/domain/adventure/run-asks';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { readRunFight, readRunOptions } from '@axe/domain/adventure/run-records';
import { cellDraggedTo, mountPieceOf, standOnMount } from '@axe/domain/adventure/run-riding';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { piecesByKey } from '@axe/domain/scene/scene-cast';
import { cellIndexAt, type CellPoint } from '@axe/domain/tabletop/fog/cell-grid';
import { footingHeightAt } from '@axe/domain/tabletop/move/landing-height';

/** A piece of the adventure this seat's hand is carrying, and what putting it down somewhere would come to. */
export interface HandCarry {
  readonly piece: GameCharacter;
  /** The adventure as it stood when the piece was taken up. */
  readonly board: AdventureBoard;
  /** The cell it was taken up from, and how high it stood there. */
  readonly from: number;
  readonly posZ: number;
  /**
   * What putting it down at a cell would come to, told before it is done as far as the party knows; null
   * where putting it down walks it nowhere by the lookout: in a fight, for a foe, or while anything goes.
   */
  readonly foresee: ((to: number) => WalkPlan | null) | null;
}

/**
 * How pieces get about by hand while the room is on an adventure, however the hand moves them: carried,
 * sent along a way, or stepped from their own eyes.
 *
 * With no fight on, one of the party goes as far as the lookout lets it. In a fight it moves in its own
 * turn alone, by the feet it has left, for which a piece put down somewhere is put back and asked to be
 * walked there as any walk is. A master who leads the adventure rather than going on it moves what it
 * likes, as everybody does while a fight is held, for what has gone wrong to be put right by hand.
 */
@Injectable({ providedIn: 'root' })
export class AdventureWardenService implements MoveWarden {
  private readonly boards = inject(AdventureBoardService);
  private readonly store = inject(ObjectStore);
  private readonly lookout = inject(AdventureLookoutService);
  private readonly hand = inject(HandTurnService);
  private readonly held = inject(HeldPlacesService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly snackbar = inject(SnackbarService);
  private readonly names = inject(PieceNameService);
  private readonly t = inject(TRANSLATE_FN);

  /** Where everybody stood as the hand took a piece up, by the marks of their pieces. */
  private lifting = new Map<string, number>();
  private readonly carrying = signal<HandCarry | null>(null);
  /** The piece of the adventure this seat's hand is carrying, or null. */
  readonly carry = this.carrying.asReadonly();

  lifted(piece: GameCharacter): void {
    const board = this.board();
    const taken = board?.cast.find((one) => one.piece === piece);
    if (!board || !taken) return;
    this.lifting = new Map(board.cast.map(({ mark, fighter }) => [mark, fighter.at]));
    this.held.hold(piece);
    const from = taken.fighter.at;
    const isForeseen = !isFight(board) && !this.isLax(board) && !taken.band && !taken.fighter.riding;
    const foresee = isForeseen ? this.lookout.foresee(board, taken, from) : null;
    this.carrying.set({ piece, board, from, posZ: piece.posZ, foresee });
    const mine = PeerCursor.myCursor;
    if (mine) mine.carrying = taken.mark;
  }

  released(): void {
    const mine = PeerCursor.myCursor;
    if (mine?.carrying) mine.carrying = '';
    this.lifting.clear();
    const carried = this.carrying();
    if (carried) this.held.letGo(carried.piece.identifier);
    this.carrying.set(null);
  }

  /**
   * Holds the pieces of the adventure the hands in the room are carrying, this seat's own among them, to
   * where each stood as it was taken up, and lets every other go: nobody's seat looks from a piece in
   * a hand until it is put down. Nothing else of the adventure is read for it, as it is asked with every move of a
   * hand in the room.
   */
  holdCarried(marks: ReadonlySet<string>): void {
    const named = piecesByKey(marks.size > 0 ? this.store.getObjects<GameCharacter>(GameCharacter) : []);
    this.held.holdOnly([...marks].flatMap((mark) => named.get(mark) ?? []));
  }

  setDown(pieces: readonly GameCharacter[]): void {
    const board = this.board();
    if (!board || this.isLax(board)) return;
    const moved = this.movedBy(board, pieces);
    if (!isFight(board)) {
      if (this.waitsForAnswer(board)) {
        for (const { piece, from } of moved) this.boards.stand(board, piece, from);
        return;
      }
      this.lookout.setDown(
        board,
        moved.filter(({ band }) => !band)
      );
      return;
    }
    for (const one of moved) {
      const goer = goerOf(board, one);
      if (!this.hasSay(goer)) continue;
      const to = one.fighter.at;
      this.boards.stand(board, one.piece, one.from);
      if (!this.asksFirst(goer, to)) this.walkInTurn(goer, to);
    }
  }

  /**
   * Those of an adventure a hand has moved, each with the cell it was taken up from. One who rides is put back on its
   * mount: where it leads that, it is the mount that has been moved, as far as the hand moved the one on it, and else
   * nobody is, as it goes only where that does.
   */
  private movedBy(board: AdventureBoard, pieces: readonly GameCharacter[]): (RunCast & { readonly from: number })[] {
    const { cast, grid } = board;
    const moved = cast.flatMap((one) => {
      const from = this.lifting.get(one.mark);
      return pieces.includes(one.piece) && from !== undefined && from !== one.fighter.at ? [{ ...one, from }] : [];
    });
    for (const one of cast) {
      const mount = pieces.includes(one.piece) && one.fighter.riding ? mountPieceOf(cast, one) : undefined;
      if (!mount || pieces.includes(mount.piece)) continue;
      const to = cellDraggedTo(grid, one, mount.piece);
      const { at: from } = mount.fighter;
      standOnMount(one, mount.piece, grid.sizePx);
      if (to === from) continue;
      if (one.fighter.riding?.leads && to >= 0) {
        this.boards.stand(board, mount.piece, to);
        moved.push({ ...mount, fighter: { ...mount.fighter, at: to }, from });
      } else {
        const [name, on] = [one, mount].map(({ piece }) => this.names.shown(piece));
        this.snackbar.show(this.t('feature.ride.carriedInPlace', { name, mount: on }));
      }
    }
    return moved;
  }

  walk(piece: GameCharacter, way: readonly CellPoint[]): Promise<boolean> | null {
    const board = this.board();
    const taken = board?.cast.find((one) => one.piece === piece);
    const walker = board && taken && goerOf(board, taken);
    if (!board || !walker || this.isLax(board)) return null;
    const cells = way.map(({ x, y }) => cellIndexAt(board.grid, x, y));
    if (isFight(board)) {
      if (!this.hasSay(walker)) return null;
      const isAsked = this.walkInTurn(walker, cells[cells.length - 1]);
      return this.hand.quiet().then(() => isAsked);
    }
    if (walker.band) return null;
    return this.waitsForAnswer(board) ? Promise.resolve(false) : this.lookout.walk(board, walker, cells);
  }

  saysHowFar(piece: GameCharacter): boolean {
    const run = DungeonRun.current();
    if (!run) return false;
    this.objectChange.versionOf(run.identifier)();
    const board = this.boards.read(run);
    const one = board?.cast.find((other) => other.piece === piece);
    return !!board && !!one && isFight(board) && !this.isLax(board) && this.hasSay(goerOf(board, one));
  }

  /**
   * One of the adventure stands as it is carried on the floor it would walk onto, from the height it was
   * taken up at, and never on a wall, an arch or anything else too high to step onto, as putting it down
   * walks it there, or puts it back, in a fight as out of one. Asked of one about to be taken up, it is
   * told from where it stands.
   */
  footingAt(piece: GameCharacter, x: number, y: number): number | null {
    const carried = this.carrying()?.piece === piece ? this.carrying() : null;
    const board = carried?.board ?? this.board();
    if (!board || this.isLax(board) || !board.cast.some((one) => one.piece === piece)) return null;
    const { table, grid } = board;
    return footingHeightAt(table.terrains, grid.sizePx, x, y, grid.type, carried?.posZ ?? piece.posZ);
  }

  /** Whether nobody goes anywhere with no fight on, as somebody is asked something, which is said then. */
  private waitsForAnswer({ run }: AdventureBoard): boolean {
    if (!askGoingOn(run)) return false;
    this.snackbar.show(this.t('feature.dungeonRun.waitsForAnswer'));
    return true;
  }

  /** Asks for one to be walked to a cell in its turn, or says why it stays, and answers whether it was asked. */
  private walkInTurn(one: RunCast, to: number): boolean {
    if (!this.isInHand(one)) {
      this.snackbar.show(this.t('feature.dungeonRun.notItsTurn'));
      return false;
    }
    if (this.hand.isBusy()) return false;
    if (this.hand.walkTo(to)) return true;
    this.snackbar.show(this.t('feature.dungeonRun.tooFar'));
    return false;
  }

  /**
   * Asks first whether to walk one in its turn to a cell it was put down at, where leaving a foe on the way
   * would draw a blow, and answers whether it asks.
   */
  private asksFirst(one: RunCast, to: number): boolean {
    const turn = this.hand.turn();
    if (!this.isInHand(one) || this.hand.isBusy() || !turn?.reach.cells.includes(to)) return false;
    if (!turn.reach.isDaring(to)) return false;
    this.hand.offer(to);
    return true;
  }

  /** Whether one of a fight moves by its rules alone: the party, and a foe whose turn this seat plays by hand. */
  private hasSay(one: RunCast): boolean {
    return one.band === null || this.isInHand(one);
  }

  private isInHand({ mark }: RunCast): boolean {
    return this.hand.turn()?.current.mark === mark;
  }

  /** Whether pieces are moved about as anybody likes now. */
  private isLax({ run }: AdventureBoard): boolean {
    const leads = PeerCursor.isMyselfGameMaster && !readRunOptions(run.options).masterExplores;
    return leads || (run.isPaused && readRunFight(run.fight) !== null);
  }

  private board(): AdventureBoard | null {
    const run = DungeonRun.current();
    return run && this.boards.read(run);
  }
}

/**
 * Whose turn it is to have one of an adventure go somewhere: in a fight that of whoever leads it, where it is ridden, and
 * its own else.
 */
function goerOf(board: AdventureBoard, one: RunCast): RunCast {
  if (!isFight(board)) return one;
  return board.cast.find(({ fighter: { riding } }) => riding?.leads && riding.on === one.mark) ?? one;
}

function isFight({ run }: AdventureBoard): boolean {
  return readRunFight(run.fight) !== null;
}
