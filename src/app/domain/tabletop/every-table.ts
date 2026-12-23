/** What a board set to stand on every table of the room writes in `WhiteBoard.everyTable`. */
export const EVERY_TABLE = 'all';

/**
 * Whether what a board writes in `WhiteBoard.everyTable` sets it on every table, as a recording's copy of
 * the board is read too; anything else, a save from before there was the setting among it, is the one
 * table that holds it.
 */
export function isEveryTableMark(mark: unknown): boolean {
  return mark === EVERY_TABLE;
}
