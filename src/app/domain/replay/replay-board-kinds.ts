/** The kind of object a room keeps its list of states as, which a recording keeps for the looks the pictures show. */
export const REPLAY_STATUS_AILMENT_LIST_ALIAS = 'status-ailment-catalog';
/** The kind of object a table is, which the board of a recording is read against. */
export const REPLAY_TABLE_ALIAS = 'game-table';
/** The kind of object a character's piece is, which the board of a recording draws. */
export const REPLAY_CHARACTER_ALIAS = 'character';

/**
 * Every kind of object the board of a recording draws, in the order the board reads them. How each is
 * drawn and who is shown it is the board's own (`replay-board-view`), which has a way for every kind
 * listed here and for no other.
 */
export const REPLAY_BOARD_PIECE_ALIASES = [
  REPLAY_CHARACTER_ALIAS,
  'card',
  'card-stack',
  'terrain',
  'table-mask',
  'text-note',
  'dice-symbol',
  'coin',
  'light-source',
  'floor-picture',
] as const;

/** A kind of object the board of a recording draws. */
export type ReplayBoardPieceAlias = (typeof REPLAY_BOARD_PIECE_ALIASES)[number];

const PIECE_KINDS: ReadonlySet<string> = new Set(REPLAY_BOARD_PIECE_ALIASES);

/**
 * The kinds the board is read against besides those it draws: the table, for its size, its grid, its
 * pictures, its dark and its fog; the parties, for who sees through whose eyes; the record of where the
 * party has walked; the raised ground, which the eyes look over and hide behind; the patches of air
 * laid over the table, a bank nobody sees through and a pool of light or of dark; and the room's list
 * of states, for the looks the pictures of the pieces wearing them show. Who is in the room as what,
 * and which table is in view, come with events of their own that carry their changes (`peer.role`,
 * `table.change`).
 */
const CONTEXT_KINDS: ReadonlySet<string> = new Set([
  REPLAY_TABLE_ALIAS,
  'party',
  'fog-memory',
  'ground-field',
  'ground-chunk',
  'table-ambience',
  REPLAY_STATUS_AILMENT_LIST_ALIAS,
]);

/** Whether objects of this kind are pieces drawn on the board. */
export function isReplayBoardPieceAlias(aliasName: string): boolean {
  return PIECE_KINDS.has(aliasName);
}

/**
 * Whether the board of a recording is rebuilt from objects of this kind: a kind it draws, or one it
 * is read against. A change to one of these, or to a part of one, has to reach the recording for the
 * board to stand as it did.
 */
export function isReplayBoardSourceAlias(aliasName: string): boolean {
  return PIECE_KINDS.has(aliasName) || CONTEXT_KINDS.has(aliasName);
}

/** Every kind of object the board draws. */
export function replayBoardKinds(): readonly string[] {
  return REPLAY_BOARD_PIECE_ALIASES;
}
