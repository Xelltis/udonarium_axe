import { DestroyRef, inject, Injectable, signal } from '@angular/core';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { GameObject } from '@axe/core/sync/game-object';
import { ObjectStore } from '@axe/core/sync/object-store';
import { benchIdOf, boardSurfaceOf, TabletopObject } from '@axe/domain/tabletop/tabletop-object';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';
import { detachFromBoard, standingOnBoard } from '@axe/domain/tabletop/white-board-contents';

/**
 * What is set on the white boards, and taking it off them, however this seat asks: the board's menu,
 * its editor, putting the tutorial away, taking a table down, an AI.
 *
 * Every way reads the room through here, so none of them leaves a kind of thing behind on a board that
 * is taken away, to fall to the floor at the place it held on the board. Taking a thing off writes
 * where it stands, so this seat takes off only what it may handle (`RolePermissionService.canHandle`),
 * and takes a board away only where it may take off everything set on it.
 */
@Injectable({ providedIn: 'root' })
export class WhiteBoardService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);

  /**
   * The kinds of thing the room has held that can lie out on the table, which a list read in a computed
   * follows; the first of a kind new to the room adds it as it arrives.
   */
  private readonly kinds = signal<ReadonlySet<string>>(kindsAmong(this.objectStore.getObjects()));

  constructor() {
    this.objectChange.objectAdded$.subscribe((event) => {
      if (this.kinds().has(event.aliasName)) return;
      if (!(this.objectStore.get(event.identifier) instanceof TabletopObject)) return;
      this.kinds.update((kinds) => new Set([...kinds, event.aliasName]));
    }, inject(DestroyRef));
  }

  /**
   * Everything set on a board (see `standingOnBoard`). Read in a computed, it follows things of every
   * kind being added, taken away or moved from one face to another.
   */
  standingOn(board: WhiteBoard): TabletopObject[] {
    for (const kind of this.kinds()) this.objectChange.collectionOf(kind)();
    return standingOnBoard(board, this.objectStore.getObjects());
  }

  /** Whether this seat may take a thing set on a board off it: one it may handle. */
  mayTakeOff(object: TabletopObject): boolean {
    return this.permission.canHandle(object);
  }

  /** What this seat may take off a board of all that is set on it (see {@link mayTakeOff}). */
  takenOffBy(board: WhiteBoard): TabletopObject[] {
    return this.standingOn(board).filter((object) => this.mayTakeOff(object));
  }

  /**
   * Whether this seat may take a board away: only where it may take off everything set on it, which goes
   * back to the table first, rather than leave a thing it may not handle on a board that is gone.
   */
  mayTakeDown(board: WhiteBoard): boolean {
    return this.standingOn(board).every((object) => this.mayTakeOff(object));
  }

  /**
   * Takes one thing set on a board back to the table, where it appeared to be; nothing for one not on
   * that board, or one this seat may not take off.
   */
  takeOff(board: WhiteBoard, object: TabletopObject): void {
    if (!isSetOn(board, object) || !this.mayTakeOff(object)) return;
    detachFromBoard(board, object);
  }

  /** Puts everything set on a board that this seat may take off back on the table, each where it appeared to be. */
  clear(board: WhiteBoard): void {
    for (const object of this.takenOffBy(board)) detachFromBoard(board, object);
  }

  /**
   * Takes a board away, first putting everything set on it back on the table where it appeared to be,
   * where this seat may (see {@link mayTakeDown}); answers whether it did.
   */
  takeDown(board: WhiteBoard): boolean {
    if (!this.mayTakeDown(board)) return false;
    this.clear(board);
    board.destroy();
    return true;
  }
}

/** Whether a thing stands on a board or waits on it as a bench. */
function isSetOn(board: WhiteBoard, object: TabletopObject): boolean {
  return boardSurfaceOf(object) === board.identifier || benchIdOf(object) === board.identifier;
}

/** The kinds of thing among `objects` that can lie out on the table. */
function kindsAmong(objects: readonly GameObject[]): ReadonlySet<string> {
  const kinds = new Set<string>();
  for (const object of objects) if (object instanceof TabletopObject) kinds.add(object.aliasName);
  return kinds;
}
