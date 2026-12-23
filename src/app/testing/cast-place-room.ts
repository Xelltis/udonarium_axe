import { objectChanged$ } from '@axe/core/sync/object-event-extension';
import { GameCharacter } from '@axe/domain/character/game-character';
import { PeerCursor } from '@axe/domain/peer/peer-cursor';
import { PeerRole } from '@axe/domain/peer/peer-role';
import { GameTable } from '@axe/domain/tabletop/game-table';
import { TableSelecter } from '@axe/domain/tabletop/table-selecter';
import { WhiteBoard } from '@axe/domain/tabletop/white-board';

/** How many pixels across a cell of the table of {@link castPlaceRoom} is. */
export const CAST_CELL = 50;

/** A table in view with room for benches and stages, and this reader's seat at it. */
export interface CastPlaceRoom {
  readonly table: GameTable;
  /** Sits this reader down as a role, and tells of it as the seat changing. */
  seat(role: PeerRole): void;
  /** Sets out a bench or a stage at a cell. */
  place(kind: 'bench' | 'stage', col: number, row: number, width: number, height?: number): WhiteBoard;
  /**
   * Sets out a bench or a stage at a cell of another table, set on every table, so that this table
   * shows it at the same cell.
   */
  placeOnEveryTable(kind: 'bench' | 'stage', col: number, row: number, width: number, height?: number): WhiteBoard;
  /** Stands a piece on the floor at a cell, on a bench where one is given. */
  piece(name: string, col: number, row: number, size?: number, bench?: WhiteBoard): GameCharacter;
  /** The cell a piece stands at, counted from the corner of the table. */
  cellOf(piece: GameCharacter): [number, number];
  /** Puts back the seat, the table in view and everything made. */
  leave(): void;
}

/** Sets up a table twenty cells square, seen by the master, for a spec of the places for characters. */
export function castPlaceRoom(): CastPlaceRoom {
  const wasMe = PeerCursor.myCursor;
  const wasView = TableSelecter.instance.viewTableIdentifier;
  const pieces: GameCharacter[] = [];
  let elsewhere: GameTable | null = null;
  const table = new GameTable();
  table.width = 20;
  table.height = 20;
  table.gridSize = CAST_CELL;
  table.initialize();
  TableSelecter.instance.viewTableIdentifier = table.identifier;
  const room: CastPlaceRoom = {
    table,
    seat(role) {
      PeerCursor.myCursor = {
        identifier: 'PeerCursor_me',
        peerId: 'peer-me',
        userId: 'me',
        role,
        isGameMaster: role === PeerRole.GameMaster,
      } as PeerCursor;
      objectChanged$.emit({ identifier: 'PeerCursor_me', aliasName: 'PeerCursor', isSendFromSelf: true });
    },
    place(kind, col, row, width, height = 1) {
      const board = WhiteBoard.create(kind, width, height, 0.2);
      board.place = kind;
      board.location = { name: 'table', x: col * CAST_CELL, y: row * CAST_CELL };
      table.appendChild(board);
      return board;
    },
    placeOnEveryTable(kind, col, row, width, height = 1) {
      if (!elsewhere) {
        elsewhere = new GameTable();
        elsewhere.width = table.width;
        elsewhere.height = table.height;
        elsewhere.gridSize = CAST_CELL;
        elsewhere.initialize();
      }
      const board = room.place(kind, col, row, width, height);
      board.standsOnEveryTable = true;
      elsewhere.appendChild(board);
      return board;
    },
    piece(name, col, row, size = 1, bench) {
      const piece = GameCharacter.create(name, size, '');
      piece.location = { name: 'table', x: col * CAST_CELL, y: row * CAST_CELL };
      if (bench) piece.location = { ...piece.location, bench: bench.identifier };
      pieces.push(piece);
      return piece;
    },
    cellOf(piece) {
      const cells = (px: number) => Math.round((px / CAST_CELL) * 100) / 100;
      return [cells(piece.location.x), cells(piece.location.y)];
    },
    leave() {
      PeerCursor.myCursor = wasMe;
      for (const piece of pieces) piece.destroy();
      table.destroy();
      elsewhere?.destroy();
      TableSelecter.instance.viewTableIdentifier = wasView;
    },
  };
  room.seat(PeerRole.GameMaster);
  return room;
}
