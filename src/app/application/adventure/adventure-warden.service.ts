import { inject, Injectable } from '@angular/core';
import { type AdventureBoard, AdventureBoardService } from '@axe/application/adventure/adventure-board.service';
import { AdventureLookoutService } from '@axe/application/adventure/adventure-lookout.service';
import { HandTurnService } from '@axe/application/adventure/hand-turn.service';
import { TRANSLATE_FN } from '@axe/application/i18n/translate.token';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { HeldPlacesService } from '@axe/application/tabletop/held-places.service';
import type { MoveWarden } from '@axe/application/tabletop/move-warden.service';
import { SnackbarService } from '@axe/application/ui/snackbar.service';
import { DungeonRun } from '@axe/domain/adventure/dungeon-run';
import type { RunCast } from '@axe/domain/adventure/run-board';
import { readRunFight, readRunOptions } from '@axe/domain/adventure/run-records';
import type { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { cellIndexAt, type CellPoint } from '@axe/domain/tabletop/fog/cell-grid';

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
  private readonly lookout = inject(AdventureLookoutService);
  private readonly hand = inject(HandTurnService);
  private readonly held = inject(HeldPlacesService);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly snackbar = inject(SnackbarService);
  private readonly t = inject(TRANSLATE_FN);

  /** Where everybody stood as the hand took a piece up, by the marks of their pieces. */
  private lifting = new Map<string, number>();
  /** The piece this seat's hand is carrying, by identifier; null while it carries none. */
  private carried: string | null = null;

  lifted(piece: GameCharacter): void {
    const board = this.board();
    const taken = board?.cast.find((one) => one.piece === piece);
    if (!board || !taken) return;
    this.lifting = new Map(board.cast.map(({ mark, fighter }) => [mark, fighter.at]));
    this.held.hold(piece);
    this.carried = piece.identifier;
    const mine = PeerCursor.myCursor;
    if (mine) mine.carrying = taken.mark;
  }

  released(): void {
    const mine = PeerCursor.myCursor;
    if (mine?.carrying) mine.carrying = '';
    this.lifting.clear();
    if (this.carried !== null) this.held.letGo(this.carried);
    this.carried = null;
  }

  /**
   * Holds the pieces of the adventure the hands in the room are carrying, this seat's own among them, to
   * where each stood as it was taken up, and lets every other go: nobody's seat looks from a piece in
   * a hand until it is put down.
   */
  holdCarried(marks: ReadonlySet<string>): void {
    const cast = this.board()?.cast ?? [];
    this.held.holdOnly(cast.filter(({ mark }) => marks.has(mark)).map(({ piece }) => piece));
  }

  setDown(pieces: readonly GameCharacter[]): void {
    const board = this.board();
    if (!board || this.isLax(board)) return;
    const moved = board.cast.flatMap((one) => {
      const from = this.lifting.get(one.mark);
      return pieces.includes(one.piece) && from !== undefined && from !== one.fighter.at ? [{ ...one, from }] : [];
    });
    if (!isFight(board)) {
      this.lookout.setDown(
        board,
        moved.filter(({ band }) => !band)
      );
      return;
    }
    for (const one of moved) {
      if (!this.hasSay(one)) continue;
      const to = one.fighter.at;
      this.boards.stand(board, one.piece, one.from);
      this.walkInTurn(one, to);
    }
  }

  walk(piece: GameCharacter, way: readonly CellPoint[]): Promise<boolean> | null {
    const board = this.board();
    const walker = board?.cast.find((one) => one.piece === piece);
    if (!board || !walker || this.isLax(board)) return null;
    const cells = way.map(({ x, y }) => cellIndexAt(board.grid, x, y));
    if (isFight(board)) {
      if (!this.hasSay(walker)) return null;
      const isAsked = this.walkInTurn(walker, cells[cells.length - 1]);
      return this.hand.quiet().then(() => isAsked);
    }
    return walker.band ? null : this.lookout.walk(board, walker, cells);
  }

  saysHowFar(piece: GameCharacter): boolean {
    const run = DungeonRun.current();
    if (!run) return false;
    this.objectChange.versionOf(run.identifier)();
    const board = this.boards.read(run);
    const one = board?.cast.find((other) => other.piece === piece);
    return !!board && !!one && isFight(board) && !this.isLax(board) && this.hasSay(one);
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

function isFight({ run }: AdventureBoard): boolean {
  return readRunFight(run.fight) !== null;
}
