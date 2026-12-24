import { inject, Injectable } from '@angular/core';
import { CutInService } from '@axe/application/media/cut-in.service';
import { TableBgmService } from '@axe/application/media/table-bgm.service';
import { RolePermissionService } from '@axe/application/permission/role-permission.service';
import { ObjectChangeService } from '@axe/application/sync/object-change.service';
import { WhiteBoardService } from '@axe/application/tabletop/white-board.service';
import { emitSelectGameTable } from '@axe/core/event/domain-events';
import { ObjectStore } from '@axe/core/sync/object-store';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';

/**
 * Showing everyone another table and taking a table away, however this seat asks: the table settings
 * panel, its list and its delete button, an AI.
 *
 * Every way goes through here, so none of them leaves the room with no table to stand on, and each is
 * held to whether this seat may change the board (`RolePermissionService.canEditBoard`), which a player
 * may not where the room keeps it to the game master. What the game master set up to show one, as a
 * switch or a scene does, shows it on its own.
 */
@Injectable({ providedIn: 'root' })
export class GameTableService {
  private readonly objectStore = inject(ObjectStore);
  private readonly objectChange = inject(ObjectChangeService);
  private readonly permission = inject(RolePermissionService);
  private readonly boards = inject(WhiteBoardService);
  private readonly cutIns = inject(CutInService);
  private readonly tableBgm = inject(TableBgmService);

  /**
   * Whether this seat may take a table away: one still in the room and not its last, on a seat that may
   * change the board and may take each board going with the table away (`WhiteBoardService.mayTakeDown`,
   * {@link boardsGoingWith}). Read in a computed, it follows tables and boards being made and taken away.
   */
  mayRemove(table: GameTable | null): boolean {
    this.objectChange.collectionOf(GameTable.aliasName)();
    this.objectChange.collectionOf(WhiteBoard.aliasName)();
    if (!table || !this.permission.canEditBoard()) return false;
    const tables = this.objectStore.getObjects(GameTable);
    if (tables.length < 2 || !tables.includes(table)) return false;
    return this.boardsGoingWith(table).every((board) => this.boards.mayTakeDown(board));
  }

  /**
   * The boards taken away with a table: all it holds but those set to stand on every table
   * (`WhiteBoard.standsOnEveryTable`), which stay in the room on another table.
   */
  boardsGoingWith(table: GameTable): WhiteBoard[] {
    return table.whiteBoards.filter((board) => !board.standsOnEveryTable);
  }

  /**
   * Takes a table away with everything it carries, where this seat may (see {@link mayRemove}); answers
   * whether it did. What stands on its boards without being carried by the table, as a piece does, is put
   * back on the table where it appeared to be first, rather than left on a board that is gone. A board set
   * to stand on every table is handed to another table first, and stays where it stood with what is on it.
   */
  remove(table: GameTable): boolean {
    if (!this.mayRemove(table)) return false;
    const staying = this.objectStore.getObjects(GameTable).find((other) => other !== table);
    for (const board of table.whiteBoards) {
      if (board.standsOnEveryTable && staying) staying.appendChild(board);
      else this.boards.clear(board);
    }
    table.destroy();
    return true;
  }

  /**
   * Shows everyone a table in place of the one in view, where this seat may change the board, and
   * answers whether it did. A table other than the one in view starts the cut-ins and the music it is
   * set to start with as it comes into view; the one in view is shown again quietly.
   */
  show(table: GameTable): boolean {
    if (!this.permission.canEditBoard()) return false;
    const was = TableSelecter.instance.viewTableIdentifier;
    emitSelectGameTable({ identifier: table.identifier });
    if (table.identifier === was) return true;
    this.cutIns.launchForTable(table);
    this.tableBgm.playFor(table);
    return true;
  }
}
