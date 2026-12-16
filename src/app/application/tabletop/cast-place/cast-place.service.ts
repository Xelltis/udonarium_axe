import { DestroyRef, inject, Injectable, Injector } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import type { CastPlaceKeeperService } from '@axe/application/tabletop/cast-place/cast-place-keeper.service';
import { PieceLinksService } from '@axe/application/tabletop/piece-links.service';
import type { CastMove, CastMover } from '@axe/application/ui/cast-context-menu';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { trackLazyLoad } from '@axe/core/util/lazy-loads';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { locationFor } from '@axe/domain/tabletop/cast-place/bench-standing';
import {
  benchFor,
  castPlaceOf,
  isBench,
  isInScene,
  isMastersBench,
  isStage,
  keepsCast,
} from '@axe/domain/tabletop/cast-place/cast-place';
import { isOnStage } from '@axe/domain/tabletop/cast-place/stage-ground';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { pieceCentreOf } from '@axe/domain/tabletop/move/piece-on-grid';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { benchIdOf, boardSurfaceOf, isOffTheFloor } from '@axe/domain/tabletop/tabletop-object';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';

/**
 * The places set out for characters on the table in view, as everything that moves a piece asks after
 * them: who waits on a bench, who is in the scene, and a piece put down on a bench or off one. Nothing is
 * done on a table with none, and what keeps the benches in order is fetched only as a piece is put on one.
 */
@Injectable({ providedIn: 'root' })
export class CastPlaceService implements CastMover {
  private readonly permission = inject(RolePermissionService);
  private readonly objectStore = inject(ObjectStore);
  private readonly links = inject(PieceLinksService);
  private readonly injector = inject(Injector);
  private gone = false;

  constructor() {
    inject(DestroyRef).onDestroy(() => (this.gone = true));
  }

  /** Whether the table in view has any place for characters on it, a bench this seat does not see among them not counted. */
  keepsCast(): boolean {
    return keepsCast(this.boardsSeen());
  }

  /** The bench a piece waits on, or null where it waits on none or on one no longer in the room. */
  benchOf(piece: GameCharacter): WhiteBoard | null {
    const bench = piece.isSetOut ? this.objectStore.get(benchIdOf(piece)) : null;
    return bench instanceof WhiteBoard && isBench(bench) ? bench : null;
  }

  /** The bench of the table in view a piece goes to when it leaves the scene (`benchFor`), among those this seat sees. */
  benchFor(piece: GameCharacter): WhiteBoard | null {
    const boards = this.boardsSeen();
    const bench = benchFor(piece, boards);
    return boards.find((board) => board.identifier === bench?.identifier) ?? null;
  }

  /**
   * The ways this seat may take a piece out on the table: into the scene where it is not in it, and back to
   * a bench where it waits on none and one takes it. One on the floor beside a stage may go either way. None
   * where this seat may not move the piece, or there is no place for characters on the table.
   */
  movesOf(piece: GameCharacter): CastMove[] {
    if (!piece.isSetOut || !this.keepsCast() || !this.permission.canHandle(piece)) return [];
    const moves: CastMove[] = this.isInScene(piece) ? [] : ['enter'];
    if (benchIdOf(piece) === '' && this.benchFor(piece)) moves.push('leave');
    return moves;
  }

  /** Takes pieces into the scene or back to a bench, as `CastEntranceService` does. */
  move(pieces: readonly GameCharacter[], way: CastMove): void {
    void this.take(pieces, way);
  }

  private async take(pieces: readonly GameCharacter[], way: CastMove): Promise<void> {
    const { CastEntranceService } = await trackLazyLoad(
      import('@axe/application/tabletop/cast-place/cast-entrance.service')
    );
    if (!this.gone) this.injector.get(CastEntranceService)[way](pieces);
  }

  /** Whether a piece is in the scene played on the table in view (`isInScene`). */
  isInScene(piece: GameCharacter): boolean {
    const table = TableSelecter.instance.viewTable;
    if (!table) return false;
    return isInScene(piece, table.whiteBoards, {
      boardOf: () => {
        const board = this.objectStore.get(benchIdOf(piece) || boardSurfaceOf(piece));
        return board instanceof WhiteBoard ? board : null;
      },
      isOnStage: (_, stage) => isOnStage(stage, pieceCentreOf(piece, table.gridSize), table.gridSize),
    });
  }

  /**
   * Every piece on a place for characters, those riding others and the parts of a body among them: those
   * waiting on a bench, or those standing on the floor of the ground a stage marks out. None for any other
   * board.
   */
  standingOn(board: WhiteBoard): GameCharacter[] {
    const pieces = this.objectStore.getObjects<GameCharacter>(GameCharacter);
    if (isBench(board)) return pieces.filter((piece) => piece.isSetOut && benchIdOf(piece) === board.identifier);
    const table = board.parent;
    if (!isStage(board) || !(table instanceof GameTable)) return [];
    return pieces.filter(
      (piece) =>
        piece.isVisibleOnTable &&
        !isOffTheFloor(piece) &&
        benchIdOf(piece) === '' &&
        isOnStage(board, pieceCentreOf(piece, table.gridSize), table.gridSize)
    );
  }

  /**
   * Settles pieces where this seat put them down: one on the ground of a bench waits on it from then on,
   * and one put down off the bench it waited on is off it, what goes with each going with it. A piece
   * carried as part of another is settled with that one. The benches it left and came to are laid out
   * again a moment later.
   */
  settle(pieces: readonly GameCharacter[]): void {
    const table = TableSelecter.instance.viewTable;
    if (!table) return;
    const benches = this.boardsSeen().filter(isBench);
    const leaders = pieces.filter((piece) => piece.isSetOut && this.links.rideChainOf(piece).length < 2);
    const settled: GameCharacter[] = [];
    const disturbed = new Set<string>();
    GameObject.batch(() => {
      for (const piece of leaders) {
        const from = benchIdOf(piece);
        const middle = pieceCentreOf(piece, table.gridSize);
        const bench = isOffTheFloor(piece) ? undefined : benches.find((one) => isOnStage(one, middle, table.gridSize));
        if (!bench && from === '') continue;
        if (from !== '') disturbed.add(from);
        if (bench) disturbed.add(bench.identifier);
        settled.push(piece);
        if (bench?.identifier === from) continue;
        piece.location = locationFor(piece.location, bench ?? null);
        piece.update();
      }
      this.links.carryBoundAll(settled);
    });
    if (disturbed.size > 0) void this.layOut([...disturbed]);
  }

  /** Lays out the benches of some identifiers, as `CastPlaceKeeperService.layOut` does. */
  private async layOut(benches: readonly string[]): Promise<void> {
    const keeper = await this.keeper();
    if (!keeper) return;
    for (const identifier of benches) {
      const bench = this.objectStore.get(identifier);
      if (bench instanceof WhiteBoard) keeper.layOut(bench);
    }
  }

  private async keeper(): Promise<CastPlaceKeeperService | null> {
    const { CastPlaceKeeperService } = await trackLazyLoad(
      import('@axe/application/tabletop/cast-place/cast-place-keeper.service')
    );
    return this.gone ? null : this.injector.get(CastPlaceKeeperService);
  }

  /** The places for characters on the table in view that this seat is shown, which are none on most tables. */
  places(): WhiteBoard[] {
    return this.boardsSeen().filter((board) => castPlaceOf(board) !== null);
  }

  /** The boards of the table in view this seat is shown, which leaves a bench only the master sees to the master. */
  private boardsSeen(): WhiteBoard[] {
    const boards = TableSelecter.instance.viewTable?.whiteBoards ?? [];
    return PeerCursor.isMyselfGameMaster ? boards : boards.filter((board) => !isMastersBench(board));
  }
}
